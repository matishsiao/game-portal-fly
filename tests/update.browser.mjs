// 以真正的 Chrome 驗證更新流程：同一個網址先後提供舊版與新版，檢查橫幅、換版、進度、離線與多個分頁。
// 用法：npm run test:update（需要本機有 Chrome，或以 CHROME_PATH 指定）。
// UPDATE_TEST_ROOT 可指定另一份專案目錄，用來對照修改前的程式。

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome, launch, sleep } from './cdp.mjs';

const ROOT = resolve(process.env.UPDATE_TEST_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'));
const GAMES = [...readFileSync(join(ROOT, 'scripts/assemble.mjs'), 'utf8').matchAll(/^\s+(\w+): 'games\/\1',$/gm)].map((m) => m[1]);
const CHROME = findChrome();
/** 沒有 Chrome 時略過；CI 上一定要執行。 */
const skip = !CHROME && !process.env.CI ? '找不到 Chrome' : false;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
/** 瀏覽器在載入後自己檢查新版的時間（毫秒）；等它過了才部署，才能確定是頁面自己發現新版。 */
const BROWSER_CHECK_MS = 5000;
/** 記錄頁面自己呼叫幾次更新檢查。瀏覽器自己的檢查會延後約 2～3 秒，而且不經過這個函式。 */
const COUNT_CHECKS = `(() => {
  const update = ServiceWorkerRegistration.prototype.update;
  window.updateChecks = 0;
  ServiceWorkerRegistration.prototype.update = function () { window.updateChecks += 1; return update.call(this); };
})()`;
/** 把一分鐘以上的定時器加速成 1 秒，並讓時鐘跟著前進，模擬頁面開了很久。 */
const FAST_CLOCK = `(() => {
  const now = Date.now, every = window.setInterval;
  let skew = 0;
  Date.now = () => now.call(Date) + skew;
  window.setInterval = (fn, ms, ...args) => ms >= 60000 ? every(() => { skew += ms; fn(...args); }, 1000) : every(fn, ms, ...args);
})()`;
const BANNER = `!document.getElementById('update-banner').hidden`;
const IS_NEW = `!!document.querySelector('meta[name="update-test"]')`;
const CONTROLLED = `(async () => { const r = await navigator.serviceWorker.getRegistration(); const c = navigator.serviceWorker.controller; return !!(r && r.active && c && c.scriptURL === r.active.scriptURL && c.scriptURL === new URL('sw.js', location.href).href); })()`;

let temp;
let chrome;

/**
 * 啟動網站（每個測試用不同的埠號，快取與存檔互不影響）；標頭與 GitHub Pages 一樣可快取 10 分鐘。
 * @param {import('node:test').TestContext} t 測試環境。
 * @returns {Promise<object>} url、deploy()、stop()、stale（仍回傳舊版的路徑）。
 */
async function serve(t) {
  const site = { version: 'old', stale: null };
  const server = http.createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = join(temp, path === site.stale ? 'old' : site.version, path);
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, 'localhost', done));
  site.url = `http://localhost:${server.address().port}`;
  /** 部署新版。 */
  site.deploy = () => {
    site.version = 'new';
  };
  /** 關閉網站，模擬離線。 */
  site.stop = () =>
    new Promise((done) => {
      server.close(done);
      server.closeAllConnections();
    });
  t.after(() => server.listening && site.stop());
  return site;
}

/**
 * 開啟舊版並等到由自己的 Service Worker 控制。
 * @param {object} site 網站。
 * @param {string} game 遊戲目錄。
 * @param {string} [script] 載入前執行的程式。
 * @returns {Promise<object>} 分頁。
 */
async function openOld(site, game, script) {
  const page = await chrome.open(`${site.url}/${game}/`, script);
  await page.until(CONTROLLED, `${game} 安裝舊版`, 30000);
  assert.equal(await page.evaluate(IS_NEW), false);
  return page;
}

// 各測試使用不同的埠號，互不影響，可以同時執行。
describe('舊版換新版', { skip, concurrency: 3 }, () => {
  /** 建置兩個版本：舊版為目前的程式，新版只在每一頁多一個標記。 */
  before(async () => {
    temp = mkdtempSync(join(tmpdir(), 'update-site-'));
    const project = join(temp, 'project');
    for (const dir of ['src', 'scripts', 'games', 'package.json']) {
      cpSync(join(ROOT, dir), join(project, dir), { recursive: true, filter: (src) => !['node_modules', 'dist', '.certs'].includes(basename(src)) });
    }
    for (const name of ['old', 'new']) {
      if (name === 'new') {
        for (const dir of ['', ...GAMES.map((g) => `games/${g}`)]) {
          const file = join(project, dir, 'src/index.html');
          writeFileSync(file, readFileSync(file, 'utf8').replace('</head>', '<meta name="update-test" content="new"></head>'));
        }
      }
      execFileSync(process.execPath, ['scripts/assemble.mjs'], { cwd: project, stdio: 'ignore' });
      cpSync(join(project, 'site'), join(temp, name), { recursive: true });
    }
    chrome = await launch(CHROME);
  });

  after(async () => {
    if (chrome) await chrome.close();
    if (temp) rmSync(temp, { recursive: true, force: true });
  });

  test('一直開著的頁面會發現新版；按下後換成新版，儲存資料不變，離線仍能開啟', async (t) => {
    const site = await serve(t);
    /** 逐一驗證的遊戲；分批開啟，避免電腦過載。 */
    const queue = [...GAMES];
    const failures = [];
    const pages = [];
    /** 取出下一個遊戲並開啟舊版。 */
    const openNext = async () => {
      for (let game = queue.shift(); game; game = queue.shift()) pages.push([game, await openOld(site, game, FAST_CLOCK)]);
    };
    await Promise.all([openNext(), openNext(), openNext(), openNext()]);
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await Promise.all(
      pages.map(async ([game, page]) => {
        try {
          await page.until(BANNER, `${game} 顯示橫幅`, 20000);
          assert.equal(await page.evaluate(IS_NEW), false, `${game} 不可自動重新載入`);
          await page.evaluate(`localStorage.setItem('update-test.${game}', '進度')`);
          const read = `JSON.stringify(Object.entries(localStorage).filter(([k]) => /^(${game}|update-test)\\./.test(k) && /${game}/.test(k)).sort())`;
          const saved = await page.evaluate(read);
          await page.evaluate(`document.getElementById('update-btn').click()`);
          await page.until(`${IS_NEW} && document.readyState === 'complete'`, `${game} 換成新版`);
          assert.equal(await page.evaluate(read), saved, `${game} 儲存資料不變`);
          await page.until(`/版本/.test(document.getElementById('offline-status').textContent)`, `${game} 離線就緒`);
          assert.equal(await page.evaluate(BANNER), false, `${game} 換版後不再顯示橫幅`);
          assert.equal(await page.evaluate(`caches.keys().then((keys) => keys.filter((k) => k.startsWith('${game}-')).length)`), 1, `${game} 只留新版快取`);
        } catch (error) {
          failures.push(error.message);
        }
      }),
    );
    assert.deepEqual(failures, []);
    await site.stop();
    for (const [game, page] of pages) {
      await page.reload();
      await page.until(`${IS_NEW} && document.readyState === 'complete' && !!document.getElementById('offline-status').textContent`, `${game} 離線開啟`);
    }
  });

  test('重新整理後頁面立刻檢查新版並顯示橫幅', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'pocketdungeon', COUNT_CHECKS);
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await page.reload();
    const ms = await page.until(BANNER, '顯示橫幅');
    t.diagnostic(`重新整理後 ${ms} 毫秒顯示橫幅`);
    assert.equal(await page.evaluate('window.updateChecks'), 1, '頁面要自己檢查，不等瀏覽器延後的檢查');
  });

  test('多個分頁：一個分頁換版時，另一個不會被重新載入，但會提示並能換版', async (t) => {
    const site = await serve(t);
    for (const game of ['pocketdungeon', 'calc']) {
      site.version = 'old';
      const [a, b] = [await openOld(site, game, FAST_CLOCK), await openOld(site, game, FAST_CLOCK)];
      await b.evaluate('window.stillHere = true');
      await sleep(BROWSER_CHECK_MS);
      site.deploy();
      await a.until(BANNER, `${game} 分頁一顯示橫幅`);
      await a.evaluate(`document.getElementById('update-btn').click()`);
      await a.until(IS_NEW, `${game} 分頁一換成新版`);
      await sleep(1500);
      assert.equal(await b.evaluate('window.stillHere'), true, `${game} 分頁二不可被重新載入`);
      assert.equal(await b.evaluate(BANNER), true, `${game} 分頁二要顯示橫幅`);
      await b.evaluate(`document.getElementById('update-btn').click()`);
      await b.until(IS_NEW, `${game} 分頁二換成新版`);
    }
  });

  test('伺服器還有舊檔時不安裝成新舊混用的版本，檔案齊全後才提示', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'calc', FAST_CLOCK);
    await sleep(BROWSER_CHECK_MS);
    site.stale = '/calc/index.html';
    site.deploy();
    await page.evaluate('navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 1, () => 1)');
    await sleep(3000);
    assert.equal(await page.evaluate(BANNER), false, '混用的版本不可提示');
    assert.equal(await page.evaluate('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)'), false, '混用的版本不可安裝');
    site.stale = null;
    await page.until(BANNER, '檔案齊全後顯示橫幅');
  });

  test('作答途中不顯示橫幅也不重新載入；暫停後顯示，換版後同一局還在', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'sudoku', FAST_CLOCK);
    await page.evaluate(`document.querySelector('.difficulty-btn').click()`);
    await page.until(`!document.getElementById('game').hidden && !document.getElementById('pause-btn').disabled`, '開始數獨', 30000);
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await page.until('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)', '下載新版');
    await sleep(1500);
    assert.equal(await page.evaluate(BANNER), false, '作答中不顯示橫幅');
    await page.evaluate(`document.getElementById('pause-btn').click()`);
    await page.until(BANNER, '暫停後顯示橫幅', 3000);
    await page.evaluate(`dispatchEvent(new Event('pagehide'))`);
    const read = `(() => { const s = JSON.parse(localStorage.getItem('sudoku.save')); delete s.updatedAt; delete s.savedAt; return JSON.stringify(s); })()`;
    const saved = await page.evaluate(read);
    await page.evaluate(`document.getElementById('update-btn').click()`);
    await page.until(IS_NEW, '換成新版');
    assert.equal(await page.evaluate(read), saved, '同一局的進度不變');
  });

  test('口袋地城的求知祭壇：作答與選祝福時不顯示橫幅；暫停後換版，同一題與同一組祝福還在', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'pocketdungeon', FAST_CLOCK);
    /** 依序點按開新探險會遇到的按鈕，直到進入地城。 */
    const enter = `(() => {
      const modal = document.getElementById('modal');
      const pick = (sel) => document.querySelector(sel);
      const b = !modal.hidden ? modal.querySelector('button.primary') : !document.getElementById('home').hidden ? pick('[data-create="warrior"]') : pick('[data-map-node$=":1"]') || pick('[data-gate-area]');
      if (b) b.click();
      return !document.getElementById('game').hidden;
    })()`;
    await page.until(`!!window.__pd && !!document.querySelector('[data-create="warrior"]')`, '首頁', 30000);
    for (let k = 0; k < 40 && !(await page.evaluate(enter)); k++) await sleep(300);
    await page.evaluate(`(() => {
      const app = __pd();
      if (app.tutorial) document.getElementById('tutorial-skip').click();
      const w = app.world;
      Object.assign(w.player, { x: w.floor.altar.x, y: w.floor.altar.y });
      app.settings.quizLevel = 'easy';
    })()`);
    await page.until(`!document.getElementById('altar-btn').hidden`, '走到祭壇');
    await page.evaluate(`document.getElementById('altar-btn').click()`);
    await page.until(`__pd().world.altar.question && document.querySelectorAll('#quiz-options button').length === 3`, '出題');
    /** 祭壇目前的進度與探險耗時。 */
    const read = `(() => { const w = __pd().world; return JSON.stringify([w.altar, w.elapsed, w.player.hp]); })()`;
    /** 模擬切到背景（自動暫停並存檔）。 */
    const hide = `(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); })()`;
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await page.until('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)', '下載新版');
    await sleep(1500);
    assert.equal(await page.evaluate(BANNER), false, '作答中不顯示橫幅');
    await page.evaluate(`document.querySelectorAll('#quiz-options button')[__pd().world.altar.question.answer].click()`);
    await page.until(`__pd().quiz.phase === 'pick'`, '選祝福');
    await sleep(1500);
    assert.equal(await page.evaluate(BANNER), false, '選祝福時不顯示橫幅');
    const saved = await page.evaluate(read);
    await page.evaluate(hide);
    await page.until(BANNER, '暫停後顯示橫幅', 3000);
    await page.evaluate(`document.getElementById('update-btn').click()`);
    await page.until(`${IS_NEW} && !!window.__pd && !document.getElementById('continue-btn').hidden`, '換成新版', 15000);
    await page.evaluate(`document.getElementById('continue-btn').click()`);
    await page.until(`!document.getElementById('pause-cover').hidden`, '繼續探險');
    await page.evaluate(`document.getElementById('resume-btn').click()`);
    await page.until(`document.querySelectorAll('#quiz-options button').length === 3 && __pd().quiz.phase === 'pick'`, '還在選祝福');
    assert.equal(await page.evaluate(read), saved, '題目、祝福與探險進度不變');
    await sleep(800);
    await page.evaluate(`document.querySelector('#quiz-options button').click()`);
    assert.equal(await page.evaluate(`__pd().world.altar.blessings.length`), 1, '只得到一個祝福');
  });

  test('口袋地城的怪物研究冊：回村提問時不顯示橫幅；按「稍後」換版後，紀錄與同一題還在', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'pocketdungeon', FAST_CLOCK);
    await page.until(`!!window.__pd && !!document.querySelector('[data-create="warrior"]')`, '首頁', 30000);
    await page.evaluate(`(() => {
      Object.assign(__pd().codex, { kills: { slime: 20, boar: 3 }, read: ['slime'], asked: { slime: 1 }, trip: 1, quiz: { type: 'slime', q: 0, order: [2, 0, 1], later: false } });
      document.querySelector('[data-create="warrior"]').click();
    })()`);
    await page.until(`!!document.querySelector('#modal button.primary')`, '建立角色');
    await page.evaluate(`document.querySelector('#modal button.primary').click()`);
    // 新角色可能先有新手提示，題目會留在研究冊；這裡從那一頁打開題目。
    await page.until(`!document.getElementById('village').hidden`, '村莊');
    await sleep(800);
    await page.evaluate(`(async () => {
      /** 等畫面更新。 */
      const wait = () => new Promise((r) => setTimeout(r, 100));
      const pick = (sel) => document.querySelector(sel);
      if (__pd().codexAsking) return;
      while (!document.getElementById('modal').hidden) { [...document.querySelectorAll('#modal-actions button')].pop().click(); await wait(); }
      pick('#codex-btn').click(); await wait();
      pick('.codex-cell:not(.unseen)').click(); await wait();
      pick('#modal-actions button.primary').click(); await wait();
    })()`);
    await page.until(`__pd().codexAsking && document.querySelectorAll('.codex-options button').length === 3`, '出題');
    const read = `JSON.stringify([__pd().codex.kills, __pd().codex.read, __pd().codex.done, __pd().codex.quiz.type, __pd().codex.quiz.q, __pd().codex.quiz.order])`;
    const saved = await page.evaluate(read);
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await page.until('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)', '下載新版');
    await sleep(1500);
    assert.equal(await page.evaluate(BANNER), false, '作答中不顯示橫幅');
    await page.evaluate(`document.querySelector('#modal-actions button').click()`);
    await page.until(BANNER, '按「稍後」後顯示橫幅', 3000);
    await page.evaluate(`document.getElementById('update-btn').click()`);
    await page.until(`${IS_NEW} && !!window.__pd && __pd().codex.quiz`, '換成新版', 15000);
    assert.equal(await page.evaluate(read), saved, '打倒數、讀過的頁與題目不變');
    assert.equal(await page.evaluate('__pd().codex.quiz.later'), true, '按過「稍後」，不再主動跳出');
  });

  test('口袋地城的元素機關房：預測時不顯示橫幅；暫停後換版，同一題與機關狀態還在', async (t) => {
    const site = await serve(t);
    const page = await openOld(site, 'pocketdungeon', FAST_CLOCK);
    await page.until(`!!window.__pd && !!document.querySelector('[data-create="warrior"]')`, '首頁', 30000);
    /** 依序點按開新探險會遇到的按鈕，直到進入冰晶要塞。 */
    const enter = `(() => {
      const modal = document.getElementById('modal');
      const pick = (sel) => document.querySelector(sel);
      for (const ch of __pd().chars.values()) Object.assign(ch, { level: 17, unlocked: { easy: 5, medium: 5, hard: 5 }, tickets: { 1: 9, 2: 9, 3: 9, 4: 9, 5: 9 } });
      const b = !modal.hidden ? modal.querySelector('button.primary') : !document.getElementById('home').hidden ? pick('[data-create="warrior"]') : pick('[data-map-node="hard:1"]') || pick('[data-gate-area="hard"]') || pick('[data-tab="gate"]');
      if (b) b.click();
      return !document.getElementById('game').hidden;
    })()`;
    for (let k = 0; k < 40 && !(await page.evaluate(enter)); k++) await sleep(300);
    // 換到有機關房的樓層，放一隻怪物在水裡、一隻在外面，敲響雷水晶。
    await page.evaluate(`(async () => {
      const { useDevice } = await import('./js/pd/elements.js');
      const { saveTips } = await import('./js/storage.js');
      const app = __pd();
      if (app.tutorial) document.getElementById('tutorial-skip').click();
      app.tipsSeen.push('element-room');
      saveTips(app.tipsSeen);
      const w = app.world;
      for (let k = 0; k < 30 && !w.floor.elem; k++) { w.seed += 17; w.loadFloor(0); }
      const e = w.floor.elem;
      w.monsters = w.monsters.filter((m) => m.type !== 'wraith').slice(0, 2);
      w.monsters.forEach((m, k) => Object.assign(m, { x: e.ice.x, y: e.ice.y + k * (e.r + 0.5), stun: 9, intangible: false }));
      Object.assign(w.player, { x: e.bolt.x, y: e.bolt.y });
      Object.assign(w.elem, { fire: true, water: true });
      useDevice(w, 'bolt');
    })()`);
    await page.until(`!!__pd().world.elem.ask && document.querySelectorAll('.quiz-options.elem button').length === 3`, '出題');
    /** 機關與怪物目前的狀態。 */
    const read = `(() => { const w = __pd().world, { ask, noteAt, struck, ...s } = w.elem; return JSON.stringify([s, ask.map((id) => w.monsters.findIndex((m) => m.id === id)), w.monsters.map((m) => [m.type, m.hp, m.stun]), w.elapsed, w.player.hp]); })()`;
    const saved = await page.evaluate(read);
    await sleep(BROWSER_CHECK_MS);
    site.deploy();
    await page.until('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)', '下載新版');
    await sleep(1500);
    assert.equal(await page.evaluate(BANNER), false, '預測時不顯示橫幅');
    await page.evaluate(`(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); })()`);
    await page.until(BANNER, '暫停後顯示橫幅', 3000);
    await page.evaluate(`document.getElementById('update-btn').click()`);
    await page.until(`${IS_NEW} && !!window.__pd && !document.getElementById('continue-btn').hidden`, '換成新版', 15000);
    await page.evaluate(`document.getElementById('continue-btn').click()`);
    await page.until(`!document.getElementById('pause-cover').hidden`, '繼續探險');
    await page.evaluate(`document.getElementById('resume-btn').click()`);
    await page.until(`document.querySelectorAll('.quiz-options.elem button').length === 3`, '還在預測');
    assert.equal(await page.evaluate(read), saved, '題目、機關與怪物狀態不變');
    await sleep(800);
    await page.evaluate(`document.getElementById('quiz-next').click()`);
    await page.until(`!__pd().quiz && __pd().world.elem.warn === 0`, '跳過後照常放電', 5000);
    assert.equal(await page.evaluate(`JSON.stringify([__pd().world.elem.asked, __pd().world.elem.charges])`), '[true,1]', '只用掉一次，不會再問');
  });
});
