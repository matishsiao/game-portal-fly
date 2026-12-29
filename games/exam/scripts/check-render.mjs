// 逐題畫面檢查：用真正的瀏覽器把題庫的每一題都顯示並作答一次（模擬考、闖關答錯與答對、家長頁與附圖放大），檢查文字與附圖沒有超出、選項與短文都看得到。
// 用法：node scripts/check-render.mjs [--webkit] [--size 320x568] [--dark] [--subject math,chinese]
// 需要本機的 Chrome；--webkit 改用系統內建的 WebKit（macOS）。題數多，不在 CI 執行；改版面或新增題目後在本機執行。

import { readFileSync } from 'node:fs';
import { findChrome, launch } from '../../../tests/cdp.mjs';
import { serveSource } from '../../../tests/server.mjs';
import { launchWebKit } from '../../../tests/webkit.mjs';
import { createGame } from '../src/js/game.js';
import { createBank } from '../src/js/exam/bank.js';
import { buildBanks } from './bank.mjs';

/** 一次檢查幾題；太多會讓存檔變大、變慢。 */
const CHUNK = 60;

/**
 * 讀取命令列選項。
 * @param {string} name 選項名稱。
 * @param {string} fallback 沒有指定時的值。
 * @returns {string} 值。
 */
const option = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);

const webkit = process.argv.includes('--webkit');
const dark = process.argv.includes('--dark');
const [width, height] = option('--size', '320x568').split('x').map(Number);
const subjects = option('--subject', 'math,chinese,science,social').split(',');
const bank = createBank(buildBanks());
const site = await serveSource();
const url = `${site.url}exam/`;

let page;
let close;
if (webkit) {
  const kit = await launchWebKit();
  await kit.view(width, height, dark);
  page = { evaluate: kit.evaluate, until: kit.until, load: (path = '') => kit.open(url + path) };
  close = kit.close;
} else {
  const chrome = await launch(findChrome());
  const tab = await chrome.open(`${url}manifest.webmanifest`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  page = { evaluate: tab.evaluate, until: tab.until, load: (path = '') => tab.send('Page.navigate', { url: url + path }) };
  close = chrome.close;
}

/**
 * 放入本機資料後重新載入，等到首頁完成。
 * @param {Record<string, any>} data 儲存鍵 → 內容。
 */
async function start(data) {
  // 先離開遊戲再放資料，遊戲離開時存檔才不會蓋掉。
  await page.load('icons/icon.svg');
  await page.until('!document.getElementById("home")', '離開遊戲');
  await page.evaluate(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(data)})) localStorage.setItem(k, JSON.stringify(v)); })()`);
  await page.load();
  await page.until('document.querySelectorAll(".category-card").length > 3', '首頁載入');
  await page.evaluate(`import(URL.createObjectURL(new Blob([${JSON.stringify(readFileSync(new URL('render-page.js', import.meta.url), 'utf8'))}], { type: 'text/javascript' }))).then((m) => { window.check = m; return 1; })`);
}

/**
 * 把「第 N 題」換成題目 id。
 * @param {object[]} list 題目。
 * @param {{id: string}[]} rows 檢查結果。
 * @returns {object[]} 檢查結果。
 */
const named = (list, rows) => rows.map((r) => ({ ...r, id: list[Number(r.id.match(/\d+/)[0]) - 1].id }));

const found = [];
let screens = 0;
try {
  await page.load();
  await page.until('document.querySelectorAll(".category-card").length > 3', '首頁載入');
  const settings = { theme: dark ? 'dark' : 'light', rest: false };
  for (const id of subjects) {
    const all = bank.subject(id).questions;
    for (let at = 0; at < all.length; at += CHUNK) {
      const list = all.slice(at, at + CHUNK);
      const questions = Object.fromEntries(list.map((q) => [q.id, q]));
      const [first] = list;
      for (const mode of ['mock', 'quest']) {
        const save = createGame({ difficulty: first.difficulty, mode, subject: id, level: first.level, scopes: [first.scope], size: 24, ids: list.map((q) => q.id), stages: [list.length], lookup: bank.lookup, now: 1 });
        await start({ 'exam.settings': settings, 'exam.save': save });
        await page.evaluate('(document.getElementById("continue-btn").click(), document.getElementById("game").hidden && document.getElementById("map-go").click(), 1)');
        found.push(...(await page.evaluate(`window.check.walk(${JSON.stringify(questions)}, "${mode}")`)));
        screens += list.length * 3;
        if (mode !== 'mock') continue;
        await page.evaluate('(window.check.submit(), 1)');
        await page.until('document.querySelectorAll("#modal-body .result-item").length', '交卷結果');
        found.push(...named(list, await page.evaluate('window.check.walkList("交卷結果", "#modal-body")')));
      }
      const entry = { id: 1, at: 1, mode: 'quest', subject: id, level: first.level, correct: 0, total: list.length, ms: 1, scopes: [{ subject: id, scope: first.scope, correct: 0, total: list.length }], wrong: list.map((q) => q.id), fixed: false };
      await start({ 'exam.settings': settings, 'exam.history': [entry] });
      await page.evaluate('(document.getElementById("parent-btn").click(), 1)');
      await page.until('document.querySelector(".history")', '家長頁');
      found.push(...named(list, await page.evaluate('window.check.walkList("家長頁", "#history")')));
      screens += list.length;
    }
  }
} finally {
  await close();
  site.stop();
}

/** 只是提醒、不算錯誤的項目（作答區本來就可以捲動）。 */
const isNote = (text) => text.startsWith('（提醒）');
const errors = found.map((f) => ({ ...f, problems: f.problems.filter((p) => !isNote(p)) })).filter((f) => f.problems.length);
const notes = found.filter((f) => f.problems.some(isNote));
for (const f of errors) console.log(`✕ ${f.id}（${f.state}）：${[...new Set(f.problems)].join('；')}`);
if (process.argv.includes('--notes')) for (const f of notes) console.log(`· ${f.id}：${f.problems.filter(isNote).join('；')}`);
console.log(`${webkit ? 'WebKit' : 'Chrome'} ${width}×${height} ${dark ? '深色' : '淺色'}：${screens} 個畫面，${errors.length} 個問題，${notes.length} 題的作答區需要捲動`);
process.exit(errors.length ? 1 : 0);
