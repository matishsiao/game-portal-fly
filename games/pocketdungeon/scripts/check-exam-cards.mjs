// 評量錯題的逐題畫面檢查：用真正的瀏覽器把每一題適合戰鬥的評量題放進破綻題目卡，檢查作答與答錯看解說時不跑版、選項按得到。
// 用法：node scripts/check-exam-cards.mjs [--webkit] [--sizes 320x568,375x667,430x932] [--themes light,dark] [--subject math] [--measure]
//   --measure 不套用字數上限，列出各字數上限下需要捲動的題數（用來決定 examReview.js 的上限）。
// 題數多，不在 CI 執行；新增評量題目或改題目卡版面後在本機執行。

import { findChrome, launch } from '../../../tests/cdp.mjs';
import { serveSource } from '../../../tests/server.mjs';
import { launchWebKit } from '../../../tests/webkit.mjs';
import { buildBanks } from '../../exam/scripts/bank.mjs';
import { EXAM_SUBJECTS, examQuestion, isBattleReady } from '../src/js/pd/examReview.js';
import { plainText } from '../src/js/exam/text.js';
import { seededRng } from '../src/js/pd/rules.js';

/**
 * 讀取命令列選項。
 * @param {string} name 選項名稱。
 * @param {string} fallback 沒有指定時的值。
 * @returns {string[]} 以逗號分開的值。
 */
const option = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback).split(',');
const webkit = process.argv.includes('--webkit');
const measure = process.argv.includes('--measure');
/** 一次在頁面裡檢查幾題。 */
const CHUNK = 60;
const rng = seededRng(20261229);

/** 沒有字數上限時的條件，只在量測時使用。 */
const plainChoice = (q) => q.type === 'choice' && !q.figure && !q.passage && !q.material && !q.asOf;
const list = buildBanks().filter((b) => option('--subject', 'math,chinese,science,social').includes(b.id)).flatMap((b) => {
  const ready = b.questions.filter(measure ? plainChoice : isBattleReady);
  console.log(`${b.title}：${b.questions.length} 題中有 ${ready.length} 題${measure ? '是單純的選擇題' : '符合條件'}`);
  return ready.map((q) => examQuestion(q, rng));
});

/** 在頁面執行：逐題顯示題目卡、量測，再答錯看解說、按繼續。回傳有問題的題目與需要捲動的題目。 */
const WALK = `async (questions) => {
  const app = window.__app, $ = (s) => document.querySelector(s), out = [];
  const card = $('.quiz-card');
  /** 檢查目前畫面：文字不超出按鈕與卡片、按鈕都在畫面內而且沒有被蓋住。 */
  const look = () => {
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth || card.scrollWidth > card.clientWidth + 1) bad.push('左右超出');
    const range = document.createRange();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const b = (node.parentElement.closest('button') || card).getBoundingClientRect();
      if (r.left < b.left - 1 || r.right > b.right + 1) bad.push('文字左右超出：' + node.data.trim().slice(0, 12));
      if (node.parentElement.closest('button') && (r.top < b.top - 1 || r.bottom > b.bottom + 1)) bad.push('文字上下超出：' + node.data.trim().slice(0, 12));
    }
    for (const b of card.querySelectorAll('button')) {
      if (!b.getClientRects().length) continue;
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (r.height < 44 || !hit || hit.closest('button') !== b) bad.push('按不到：' + b.textContent.slice(0, 12));
    }
    card.scrollTop = 0;
    return bad;
  };
  for (const q of questions) {
    Object.assign(app.world.brk, { asking: true, question: q, count: 1 });
    app.world.events.push({ type: 'break', name: '' });
    window.__step();
    if (!app.quiz || app.quiz.question !== q) throw new Error('沒有出題：' + q.key);
    const over = card.scrollHeight - card.clientHeight;
    const bad = look();
    if (card.querySelectorAll('#quiz-options button').length !== 4) bad.push('選項不是 4 個');
    if (!$('.exam-tag')) bad.push('沒有標示');
    app.quiz.ready = 0;
    $('#quiz-options button:nth-child(' + ((q.answer + 1) % 4 + 1) + ')').click();
    if (!$('#quiz-explain').textContent || app.quiz.phase !== 'result') bad.push('沒有解說');
    bad.push(...look().map((b) => '解說：' + b));
    out.push({ key: q.key, over, more: card.scrollHeight - card.clientHeight, bad: [...new Set(bad)] });
    app.quiz.ready = 0;
    $('#quiz-next').click();
  }
  return out;
}`;

const site = await serveSource();
const chrome = webkit ? null : await launch(findChrome());
let failed = 0;

/**
 * 以一種大小與主題檢查所有題目。
 * @param {string} size 例如 `320x568`。
 * @param {string} theme `light` 或 `dark`。
 * @param {number} slot 第幾個工作（測試存檔各自一份）。
 */
async function check(size, theme, slot) {
  const [width, height] = size.split('x').map(Number);
  const url = `${site.url}pocketdungeon/dev/ui-check.html?card=break-ask&slot=${slot}&theme=${theme}${webkit ? '&timer=1' : ''}`;
  const kit = webkit ? await launchWebKit() : null;
  const page = kit || await chrome.open('about:blank');
  try {
    if (kit) {
      await page.view(width, height, theme === 'dark');
      await page.open(url);
    } else {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
      await page.send('Page.navigate', { url });
    }
    await page.until('document.documentElement.dataset.ready === "1"', '載入檢查頁', 60000);
    await page.evaluate("(document.querySelector('#continue-btn').click(), 1)");
    await page.until('!!window.__app.quiz', '題目卡', 30000);
    // 收起原本的題目，並讓世界停住，只由這裡出題。
    // 影格改由這裡逐一推進，不等計時器（沒有顯示在螢幕上的 WebKit 每秒只觸發一次）。
    await page.evaluate("(() => { const a = window.__app; let frame, ts = performance.now(); window.requestAnimationFrame = (f) => { frame = f; return 1; }; window.__step = () => frame(ts += 20); a.world.update = () => {}; a.renderer.draw = () => {}; document.querySelector('#resume-btn').click(); a.quiz.ready = 0; document.querySelector('#quiz-next').click(); a.quiz.ready = 0; document.querySelector('#quiz-next').click(); return 1; })()");
    await page.until('(() => { try { window.__step(); return true; } catch { return false; } })()', '影格');
    const rows = [];
    for (let at = 0; at < list.length; at += CHUNK) rows.push(...(await page.evaluate(`(${WALK})(${JSON.stringify(list.slice(at, at + CHUNK))})`)));
    report(size, theme, rows);
  } finally {
    if (kit) kit.close();
    else await page.send('Page.close');
  }
}

/**
 * 印出一種大小與主題的結果，並累計問題數。
 * @param {string} size 大小。
 * @param {string} theme 主題。
 * @param {{key: string, over: number, more: number, bad: string[]}[]} rows 各題的結果。
 */
function report(size, theme, rows) {
  const bad = rows.filter((r) => r.bad.length);
  const scroll = rows.filter((r) => r.over > 0);
  failed += bad.length + (measure ? 0 : scroll.length);
  for (const r of bad.slice(0, 20)) console.log(`✗ ${r.key}：${r.bad.join('；')}`);
  if (!measure) for (const r of scroll.slice(0, 20)) console.log(`✗ ${r.key}：作答時要捲動 ${r.over}px`);
  console.log(`${webkit ? 'WebKit' : 'Chrome'} ${size} ${theme}：${rows.length} 題，${bad.length} 題有問題；作答要捲動 ${scroll.length} 題，看解說要捲動 ${rows.filter((r) => r.more > 0).length} 題`);
  if (!measure) return;
  /** 各題的題幹與選項字數。 */
  const text = new Map(list.map((q) => [q.key, [q.prompt, ...q.options].map((t) => [...plainText(t, EXAM_SUBJECTS[q.subject].format)].length)]));
  for (const p of [40, 44, 48, 52, 60]) {
    console.log(`  題幹 ${p}：${[10, 12, 14, 16].map((o) => {
      const fit = rows.filter((r) => text.get(r.key)[0] <= p && Math.max(...text.get(r.key).slice(1)) <= o);
      return `選項 ${o}＝${fit.length} 題、捲動 ${fit.filter((r) => r.over > 0).length}`;
    }).join('；')}`);
  }
}

try {
  const jobs = option('--sizes', '320x568,375x667,430x932').flatMap((size) => option('--themes', 'light,dark').map((theme) => [size, theme]));
  // 每種大小與主題各開一個畫面，同時最多 6 個。
  await Promise.all([0, 1, 2, 3, 4, 5].map(async (slot) => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await check(...job, slot);
  }));
} finally {
  if (chrome) await chrome.close();
  site.stop();
}
process.exit(failed ? 1 : 0);
