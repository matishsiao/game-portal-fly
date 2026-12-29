// 以真正的 Chrome 驗證評量闖關的錯題接進口袋地城：換題的數量與時機、重新整理後同一題、解說、評量闖關的資料不變、離線，以及沒有錯題或資料損毀時與原本的出題完全相同。
// 用法：node --test tests/exam-dungeon.browser.mjs（需要本機 Chrome；使用兩款遊戲的建置結果，含 Service Worker）。

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { findChrome, launch, sleep } from './cdp.mjs';
import { buildBanks } from '../games/exam/scripts/bank.mjs';
import { EXAM_SUBJECTS, isBattleReady } from '../games/pocketdungeon/src/js/pd/examReview.js';
import { makeQuestion } from '../games/pocketdungeon/src/js/pd/quiz.js';
import { altarRng } from '../games/pocketdungeon/src/js/pd/altar.js';
import { pickStudy, studyHistory } from '../games/pocketdungeon/src/js/pd/study.js';
import { seededRng } from '../games/pocketdungeon/src/js/pd/rules.js';

const ROOT = new URL('../games/', import.meta.url);
const CHROME = findChrome();
/** 沒有 Chrome 時略過；CI 上一定要執行。 */
const skip = !CHROME && !process.env.CI ? '找不到 Chrome' : false;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
/** 各科適合戰鬥的題目。 */
const READY = Object.fromEntries(buildBanks().map((b) => [b.id, b.questions.filter(isBattleReady)]));
/** 求知祭壇原本的自然與社會短題。 */
const STUDY = JSON.parse(readFileSync(new URL('pocketdungeon/src/data/study.json', ROOT), 'utf8'));
/** 還沒學會、很久以前就到期的錯題紀錄。 */
const WRONG = { seen: 1, last: 1, review: true, box: 1, due: '2026-01-01' };
/** 固定的亂數種子。 */
const SEED = 20261229;

let chrome;

/**
 * 提供兩款遊戲的建置結果；各測試使用不同的埠號，儲存資料互不影響。
 * @param {import('node:test').TestContext} t 測試。
 * @param {{bank?: 'ok' | 'missing' | 'broken'}} [options] 題庫檔案是否正常、不存在或損毀。
 * @returns {Promise<{url: string, stop: () => Promise<void>, asked: string[]}>} 網址、停止函式與要求過的題庫檔案。
 */
async function serve(t, { bank = 'ok' } = {}) {
  const asked = [];
  const server = http.createServer(async (req, res) => {
    const [, dir, file] = new URL(req.url, 'http://localhost').pathname.match(/^\/([a-z]+)\/(.*)$/) || [];
    const isBank = dir === 'exam' && file.startsWith('data/bank-');
    if (isBank) asked.push(file);
    try {
      if (!['exam', 'pocketdungeon'].includes(dir) || (isBank && bank === 'missing')) throw new Error('沒有這個檔案');
      const name = file || 'index.html';
      const body = isBank && bank === 'broken' ? '{"questions":[' : await readFile(new URL(`${dir}/dist/${name}`, ROOT));
      res.writeHead(200, { 'Content-Type': MIME[extname(name)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, resolve));
  /** 停止伺服器並中斷所有連線。 */
  const stop = () => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  t.after(stop);
  return { url: `http://localhost:${server.address().port}`, stop, asked };
}

/** 依序點按開新探險會遇到的按鈕，直到進入地城。 */
const ENTER = `(() => {
  const modal = document.getElementById('modal');
  const pick = (sel) => document.querySelector(sel);
  const b = !modal.hidden ? modal.querySelector('button.primary') : !document.getElementById('home').hidden ? pick('[data-create="warrior"]') : pick('[data-map-node$=":1"]') || pick('[data-gate-area]');
  if (b) b.click();
  return !document.getElementById('game').hidden;
})()`;

/** 在頁面執行：等防誤觸時間過去後點某個選項。 */
const pick = (index) => `(async () => { while (performance.now() < __pd().quiz.ready) await new Promise((r) => setTimeout(r, 30)); document.querySelectorAll('#quiz-options button')[${index}].click(); return 1; })()`;

/** 評量闖關的所有資料。 */
const EXAM_DATA = "JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('exam.')).sort())";

/**
 * 放入評量闖關的資料，開新角色並進入地城。
 * @param {object} site 伺服器。
 * @param {Record<string, any>} data 儲存鍵 → 內容（字串原樣存入）。
 * @returns {Promise<object>} 分頁。
 */
async function enter(site, data) {
  const page = await chrome.open(`${site.url}/pocketdungeon/icons/icon.svg`);
  await page.until('document.readyState === "complete"', '同網域的檔案');
  const items = Object.entries({ 'pocketdungeon.settings': { quizLevel: 1 }, 'pocketdungeon.tips': ['break-open', 'break-read'], ...data }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]);
  await page.evaluate(`(() => { for (const [k, v] of ${JSON.stringify(items)}) localStorage.setItem(k, v); return 1; })()`);
  await page.send('Page.navigate', { url: `${site.url}/pocketdungeon/` });
  await page.until(`!!window.__pd && !!document.querySelector('[data-create="warrior"]')`, '首頁', 30000);
  for (let k = 0; k < 60 && !(await page.evaluate(ENTER)); k++) await sleep(300);
  await page.evaluate(`(() => { if (__pd().tutorial) document.getElementById('tutorial-skip').click(); const w = __pd().world; w.player.maxHp = w.player.hp = 1e6; w.monsters = []; return 1; })()`);
  return page;
}

/**
 * 重新整理並接著玩同一趟。
 * @param {object} page 分頁。
 */
async function again(page) {
  await sleep(300);
  await page.reload();
  await page.until(`!!window.__pd && !!document.getElementById('continue-btn') && !document.getElementById('continue-btn').hidden && !!__pd().run`, '接著玩', 30000);
  await page.evaluate(`(document.getElementById('continue-btn').click(), 1)`);
  await page.until('!!__pd().quiz && __pd().quiz.phase !== "wait"', '題目還在');
  await page.evaluate(`(document.getElementById('resume-btn').click(), 1)`);
}

/**
 * 走到這一層的祭壇並翻開書，等到出題。
 * @param {object} page 分頁。
 * @returns {Promise<object>} 題目。
 */
async function openAltar(page) {
  await page.evaluate(`(() => { const w = __pd().world; w.monsters = []; Object.assign(w.player, { x: w.floor.altar.x, y: w.floor.altar.y }); return 1; })()`);
  await page.until(`!document.getElementById('altar-btn').hidden`, '走到祭壇');
  await page.evaluate(`(document.getElementById('altar-btn').click(), 1)`);
  await page.until(`!!__pd().world.altar.question && __pd().quiz.phase === 'ask'`, '祭壇出題');
  return page.evaluate('__pd().world.altar.question');
}

/**
 * 把 Boss 打到下一條血快見底，等破綻題出現。
 * @param {object} page 分頁。
 * @returns {Promise<object>} 題目。
 */
async function openBreak(page) {
  await page.evaluate(`(() => { const w = __pd().world; w.player.hp = w.player.maxHp = 1e6; Object.assign(w.boss(), { hp: Math.min(w.boss().hp, Math.floor(w.boss().maxHp * (2 - w.brk.count + 0.15) / 3)), intangible: 0, state: 'move', stun: 99 }); return 1; })()`);
  await page.until(`!!__pd().quiz && __pd().quiz.phase === 'ask' && !!__pd().world.brk.question`, '破綻出題');
  return page.evaluate('__pd().world.brk.question');
}

/** 題目卡目前顯示的內容。 */
const CARD = `(() => { const t = (id) => document.getElementById(id); return { title: t('quiz-title').textContent, note: t('quiz-note').textContent, prompt: t('quiz-prompt').innerHTML, options: [...document.querySelectorAll('#quiz-options button')].map((b) => b.innerHTML), explain: t('quiz-explain').textContent }; })()`;

describe('評量闖關的錯題接進口袋地城', { skip, concurrency: 3 }, () => {
  before(async () => {
    const run = promisify(execFile);
    await Promise.all(['exam', 'pocketdungeon'].map((dir) => run(process.execPath, ['scripts/build.mjs'], { cwd: fileURLToPath(new URL(`${dir}/`, ROOT)) })));
    chrome = await launch(CHROME);
  });

  after(async () => {
    if (chrome) await chrome.close();
  });

  test('祭壇兩題最多換一題、Boss 三題最多換一題；重新整理後同一題；重擊與祝福不變；評量闖關的資料逐位元組不變', async (t) => {
    const site = await serve(t);
    const ids = Object.values(READY).flatMap((list) => list.slice(0, 2).map((q) => q.id));
    const playing = READY.math[0].id;
    const page = await enter(site, {
      'exam.record': Object.fromEntries(ids.map((id) => [id, WRONG])),
      'exam.save': { v: 1, mode: 'mock', submitted: false, items: [{ id: playing }] },
      'exam.stats': { easy: { started: 1 } }, 'exam.history': '[ {"id": 1} ]',
    });
    const before = await page.evaluate(EXAM_DATA);
    await page.until('__pd().examBank.size > 900', '四科題庫');
    const rewards = await page.evaluate(`localStorage.getItem('games.rewards')`);

    const first = await openAltar(page);
    assert.equal(first.kind, 'exam');
    const card = await page.evaluate(CARD);
    assert.match(card.note, new RegExp(`^評量複習・${EXAM_SUBJECTS[first.subject].title}`));
    assert.equal(card.options.length, 4);
    await again(page);
    assert.deepEqual(await page.evaluate(CARD), card, '祭壇：題目與選項順序相同');
    await page.evaluate(pick((first.answer + 1) % 4));
    await page.until(`__pd().quiz.phase === 'fix'`, '看解說');
    assert.ok((await page.evaluate(CARD)).explain.length > 5);
    await again(page);
    assert.equal(await page.evaluate('__pd().quiz.phase'), 'fix', '看解說時重新整理，不能重新作答');
    await page.evaluate(pick(first.answer));
    await page.until(`__pd().quiz.phase === 'pick'`, '選祝福');
    assert.equal(await page.evaluate(`document.querySelectorAll('#quiz-options button').length`), 2, '答錯一樣是 2 選 1');
    await page.evaluate(pick(0));
    await page.until('!__pd().quiz', '收起');
    // 第 3 層的祭壇：已經換過一題，照原本方式出題。
    await page.evaluate('(__pd().world.loadFloor(2), 1)');
    const second = await openAltar(page);
    assert.notEqual(second.kind, 'exam');
    await page.evaluate(pick(second.answer));
    await page.until(`__pd().quiz.phase === 'pick'`, '選祝福');
    assert.equal(await page.evaluate(`document.querySelectorAll('#quiz-options button').length`), 3);
    await page.evaluate(pick(0));
    await page.until('!__pd().quiz', '收起');

    await page.evaluate('(__pd().world.loadFloor(3), 1)');
    const asked = [];
    for (let bar = 0; bar < 3; bar++) {
      const q = await openBreak(page);
      asked.push(q);
      if (q.kind === 'exam') {
        const shown = await page.evaluate(CARD);
        await again(page);
        assert.deepEqual(await page.evaluate(CARD), shown, '破綻：題目與選項順序相同');
        const hp = await page.evaluate('__pd().world.boss().hp');
        await page.evaluate(pick((q.answer + 1) % 4));
        const wrong = await page.evaluate(CARD);
        assert.equal(wrong.title, '差一點！看看解說');
        assert.ok(wrong.explain.length > 5);
        await page.evaluate(`(async () => { while (performance.now() < __pd().quiz.ready) await new Promise((r) => setTimeout(r, 30)); document.getElementById('quiz-next').click(); return 1; })()`);
        await sleep(200);
        assert.equal(await page.evaluate('__pd().world.boss().hp'), hp, '答錯沒有重擊');
        // 這條血的題目已經問過，直接打到下一條。
        await page.evaluate('(() => { const b = __pd().world.boss(); b.hp = Math.floor(b.maxHp * (2 - __pd().world.brk.bar) / 3); return 1; })()');
      } else {
        const hp = await page.evaluate('__pd().world.boss().hp');
        const max = await page.evaluate('__pd().world.boss().maxHp');
        await page.evaluate(pick(q.answer));
        await page.until(`!__pd().quiz && !(__pd().world.boss() && __pd().world.boss().hp >= ${hp})`, '重擊');
        if (bar < 2) assert.equal(await page.evaluate('__pd().world.boss().hp'), hp - Math.ceil(max * 0.05), '重擊傷害不變');
      }
    }
    assert.equal(asked.filter((q) => q.kind === 'exam').length, 1, '三題剛好換一題');
    const keys = [first, ...asked].filter((q) => q.kind === 'exam').map((q) => q.key);
    assert.equal(new Set(keys).size, 2, '同一趟不重複');
    assert.ok(!keys.includes(`exam:${playing}`), '還沒交卷的題目不出');
    assert.equal(await page.evaluate(EXAM_DATA), before);
    assert.equal(await page.evaluate(`localStorage.getItem('games.rewards')`), rewards);
  });

  /** 照原本方式出題的情況：評量闖關的資料、題庫狀態與是否需要讀題庫。 */
  const PLAIN = {
    沒有評量闖關的資料: { data: {}, load: false },
    只有自然探險的紀錄: { data: { 'science.record': Object.fromEntries(STUDY.science.slice(0, 9).map(([id]) => [id, { review: true }])) }, load: false },
    沒有錯題: { data: { 'exam.record': { [READY.math[0].id]: { seen: 2, last: 1, review: false, box: 0, due: null } } }, load: false },
    資料損毀: { data: { 'exam.record': '{"math:', 'exam.save': '{' }, load: false },
    題目已不存在: { data: { 'exam.record': { 'math:m4-99999': WRONG } }, load: true },
    題庫載入失敗: { data: { 'exam.record': { [READY.math[0].id]: WRONG } }, load: true, bank: 'missing' },
    題庫損毀: { data: { 'exam.record': { [READY.math[0].id]: WRONG } }, load: true, bank: 'broken' },
  };
  for (const [name, { data, load, bank }] of Object.entries(PLAIN)) {
    test(`${name}：祭壇與破綻的題目、選項順序和原本的出題相同`, async (t) => {
      const site = await serve(t, { bank });
      const page = await enter(site, data);
      await sleep(500);
      assert.equal(site.asked.length > 0, load, '只在有錯題時讀題庫');
      const seed = await page.evaluate('__pd().world.seed');
      const altar = await openAltar(page);
      const world = { seed, floorIndex: 0 };
      const study = pickStudy(STUDY, studyHistory({ science: data['science.record'] }), { used: [], recent: [] }, altarRng(world, 1));
      assert.deepEqual(altar, study || makeQuestion({ level: 1, used: [] }, altarRng(world, 1)));
      await page.evaluate(pick(altar.answer));
      await page.until(`__pd().quiz.phase === 'pick'`, '選祝福');
      await page.evaluate(pick(0));
      await page.until('!__pd().quiz', '收起');
      await page.evaluate('(__pd().world.loadFloor(3), 1)');
      const used = [];
      const rng = seededRng(SEED);
      // 停住世界與畫面，只有出題會用到亂數；每次直接觸發一次破綻。
      const got = await page.evaluate(`(async () => {
        const app = __pd(), w = app.world, out = [];
        w.update = () => {};
        app.renderer.draw = () => {};
        const { seededRng } = await import('${site.url}/pocketdungeon/js/pd/rules.js');
        Math.random = seededRng(${SEED});
        for (let k = 1; k <= 3; k++) {
          Object.assign(w.brk, { asking: true, question: null, count: k, total: k });
          w.events.push({ type: 'break', name: '' });
          while (!app.quiz) await new Promise((r) => setTimeout(r, 20));
          out.push(w.brk.question);
          app.quiz.ready = 0;
          document.getElementById('quiz-next').click();
          app.quiz.ready = 0;
          document.getElementById('quiz-next').click();
        }
        return out;
      })()`);
      const want = [0, 1, 2].map(() => {
        const q = makeQuestion({ level: 1, words: [], used }, rng);
        used.push(q.key);
        return q;
      });
      assert.deepEqual(got, want);
      assert.equal(await page.evaluate(`localStorage.getItem('pocketdungeon.exam')`), null, '沒有可出的錯題時不寫入紀錄');
    });
  }

  test('離線時四科都能出題', async (t) => {
    const site = await serve(t);
    for (const dir of ['exam', 'pocketdungeon']) {
      const page = await chrome.open(`${site.url}/${dir}/`);
      await page.until('!!navigator.serviceWorker.controller', `${dir} 安裝完成`, 40000);
      await page.send('Page.close');
    }
    await site.stop();
    for (const [subject, list] of Object.entries(READY)) {
      const page = await enter(site, { 'exam.record': { [list[0].id]: WRONG }, 'pocketdungeon.exam': '[]' });
      await page.until('__pd().examBank.size > 100', `${subject} 題庫`);
      const q = await openAltar(page);
      assert.deepEqual([q.kind, q.key], ['exam', `exam:${list[0].id}`]);
      // 換下一科前清掉這一趟，重新建立角色。
      await page.send('Page.navigate', { url: `${site.url}/pocketdungeon/icons/icon.svg` });
      await page.until('!window.__pd', '離開遊戲');
      await page.evaluate(`(localStorage.clear(), new Promise((r) => { const q = indexedDB.deleteDatabase('pocketdungeon'); q.onsuccess = q.onerror = () => r(1); }))`);
      await page.send('Page.close');
    }
  });
});
