// 共用模組 updater.js 的單元測試：何時檢查新版、何時顯示橫幅、按下後如何換版，以及各遊戲的複本與正本一致。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { watchUpdates, CHECK_INTERVAL_MS, RETURN_GAP_MS, BUSY_POLL_MS, ACTIVATE_TIMEOUT_MS } from '../src/updater.js';

/**
 * 讀取專案內的檔案。
 * @param {string} path 相對於專案根目錄的路徑。
 * @returns {string} 內容。
 */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** 可以自行觸發事件的假物件。 */
class Fake extends EventTarget {
  /**
   * 觸發事件。
   * @param {string} type 事件名稱。
   * @param {object} [props] 加到事件上的屬性。
   */
  fire(type, props = {}) {
    this.dispatchEvent(Object.assign(new Event(type), props));
  }
}

/** 假的 Service Worker。 */
class Worker extends Fake {
  state = 'installing';
  messages = [];

  /**
   * 記下收到的訊息。
   * @param {object} message 訊息。
   */
  postMessage(message) {
    this.messages.push(message.type);
  }

  /**
   * 切換狀態並觸發事件。
   * @param {string} state 新狀態。
   */
  to(state) {
    this.state = state;
    this.fire('statechange');
  }
}

/**
 * 建立假的瀏覽器環境並啟用更新監看；計時器與時間都由測試控制。
 * @param {import('node:test').TestContext} t 測試環境。
 * @param {object} [options] 傳給 watchUpdates 的選項；active 為 false 時模擬第一次安裝。
 * @returns {object} 控制用的物件。
 */
function setup(t, { active = true, ...options } = {}) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000 });
  const reg = new Fake();
  Object.assign(reg, { active: active ? new Worker() : null, waiting: null, installing: null, checks: 0 });
  /** 計算檢查次數。 */
  reg.update = async () => {
    reg.checks += 1;
  };
  const env = { reg, reloads: 0, document: new Fake(), window: new Fake(), container: new Fake(), banner: { hidden: true }, button: new Fake(), online: true };
  env.document.visibilityState = 'visible';
  const globals = {
    document: env.document,
    window: env.window,
    navigator: { serviceWorker: env.container, get onLine() { return env.online; } },
    location: { reload: () => (env.reloads += 1) },
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => (before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]));
  }
  /** 新版開始下載。 */
  env.download = () => {
    reg.installing = new Worker();
    reg.fire('updatefound');
    return reg.installing;
  };
  /** 新版下載完成，等待啟用。 */
  env.ready = () => {
    const worker = reg.installing || env.download();
    Object.assign(reg, { installing: null, waiting: worker });
    worker.to('installed');
    return worker;
  };
  /** 等待中的新版啟用並接管頁面。 */
  env.activate = () => {
    const worker = reg.waiting;
    Object.assign(reg, { waiting: null, active: worker });
    worker.to('activated');
    env.container.fire('controllerchange');
  };
  watchUpdates(reg, { banner: env.banner, button: env.button, ...options });
  return env;
}

/** 等待非同步的按鈕處理完成。 */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('開啟頁面時立刻檢查新版，不等瀏覽器延後的檢查', (t) => {
  assert.equal(setup(t).reg.checks, 1);
});

test('頁面一直開著時定期檢查；在背景或離線時不檢查', (t) => {
  const env = setup(t);
  t.mock.timers.tick(CHECK_INTERVAL_MS);
  assert.equal(env.reg.checks, 2);
  env.document.visibilityState = 'hidden';
  t.mock.timers.tick(CHECK_INTERVAL_MS);
  assert.equal(env.reg.checks, 2);
  env.document.visibilityState = 'visible';
  env.online = false;
  t.mock.timers.tick(CHECK_INTERVAL_MS);
  assert.equal(env.reg.checks, 2);
});

test('回到前景與恢復連線時檢查，最多每分鐘一次', (t) => {
  const env = setup(t);
  env.document.fire('visibilitychange');
  assert.equal(env.reg.checks, 1, '剛檢查過，不重複');
  t.mock.timers.tick(RETURN_GAP_MS);
  env.document.fire('visibilitychange');
  assert.equal(env.reg.checks, 2);
  t.mock.timers.tick(RETURN_GAP_MS);
  env.window.fire('online');
  assert.equal(env.reg.checks, 3);
  t.mock.timers.tick(RETURN_GAP_MS);
  env.window.fire('pageshow', { persisted: true });
  assert.equal(env.reg.checks, 4);
});

test('新版下載完成才顯示橫幅；頁面載入時已在下載的也要接上', (t) => {
  const env = setup(t);
  env.download();
  assert.equal(env.banner.hidden, true);
  env.ready();
  assert.equal(env.banner.hidden, false);
  assert.equal(env.reloads, 0, '不自動重新載入');
});

test('下載失敗時不顯示橫幅，之後仍會再檢查', (t) => {
  const env = setup(t);
  const worker = env.download();
  env.reg.installing = null;
  worker.to('redundant');
  assert.equal(env.banner.hidden, true);
  t.mock.timers.tick(CHECK_INTERVAL_MS);
  assert.equal(env.reg.checks, 2);
});

test('第一次安裝不是更新，不顯示橫幅', (t) => {
  let changes = 0;
  const env = setup(t, { active: false, onChange: () => (changes += 1) });
  env.ready();
  assert.equal(env.banner.hidden, true);
  env.activate();
  assert.equal(env.banner.hidden, true);
  assert.equal(env.reloads, 0);
  assert.ok(changes > 0, '更新離線狀態文字');
});

test('作答或戰鬥中先不顯示橫幅，結束後顯示；再開始作答時收起', (t) => {
  let playing = true;
  const env = setup(t, { busy: () => playing });
  env.ready();
  assert.equal(env.banner.hidden, true);
  playing = false;
  t.mock.timers.tick(BUSY_POLL_MS);
  assert.equal(env.banner.hidden, false);
  playing = true;
  t.mock.timers.tick(BUSY_POLL_MS);
  assert.equal(env.banner.hidden, true);
});

test('按下後先存檔再啟用新版，接管後只重新載入一次', async (t) => {
  const order = [];
  const env = setup(t, { beforeReload: async () => void order.push('存檔') });
  const worker = env.ready();
  env.button.fire('click');
  env.button.fire('click');
  assert.equal(worker.messages.length, 0, '存檔完成前不換版');
  await settle();
  assert.deepEqual(order, ['存檔']);
  assert.deepEqual(worker.messages, ['SKIP_WAITING']);
  assert.equal(env.reloads, 0);
  env.activate();
  t.mock.timers.tick(ACTIVATE_TIMEOUT_MS);
  assert.equal(env.reloads, 1);
});

test('不能更新（錄音中）或存檔失敗時不換版，之後可以再按', async (t) => {
  let result = () => false;
  const env = setup(t, { beforeReload: () => result() });
  const worker = env.ready();
  env.button.fire('click');
  await settle();
  result = () => Promise.reject(new Error('存檔失敗'));
  env.button.fire('click');
  await settle();
  assert.deepEqual(worker.messages, []);
  assert.equal(env.banner.hidden, false);
  result = () => {};
  env.button.fire('click');
  await settle();
  assert.deepEqual(worker.messages, ['SKIP_WAITING']);
});

test('其他分頁換成新版時，這一頁不重新載入，但顯示橫幅；按下後直接重新載入', async (t) => {
  const env = setup(t);
  env.ready();
  env.activate();
  assert.equal(env.reloads, 0);
  assert.equal(env.banner.hidden, false);
  env.button.fire('click');
  await settle();
  assert.equal(env.reloads, 1);
});

test('所有遊戲與工具都使用同一份 updater.js，並核對下載檔案的雜湊', () => {
  const games = [...read('scripts/assemble.mjs').matchAll(/^\s+(\w+): 'games\/\1',$/gm)].map((m) => m[1]);
  assert.ok(games.length >= 15);
  for (const g of games) {
    assert.equal(read(`games/${g}/src/js/updater.js`), read('src/updater.js'), `${g} 的 updater.js 與正本不同，請重新複製`);
    const page = ['calc', 'recorder'].includes(g) ? 'shell' : 'app';
    assert.match(read(`games/${g}/src/js/${page}.js`), /watchUpdates\(reg, \{/, `${g} 未使用 watchUpdates()`);
  }
  for (const dir of ['', ...games.map((g) => `games/${g}/`)]) {
    assert.match(read(`${dir}src/sw.js`), /integrity: INTEGRITY\[url\]/, `${dir || '大廳'} 的 sw.js 未核對雜湊`);
    assert.match(read(`${dir}scripts/build.mjs`), /__INTEGRITY__/, `${dir || '大廳'} 的 build.mjs 未寫入雜湊`);
  }
});
