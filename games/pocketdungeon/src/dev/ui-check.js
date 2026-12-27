// 介面檢查頁的啟動程式：隔離存檔、放入測試角色，再載入正式的畫面與 app.js。
// 網址參數：run=1 有進行中的探險、tips=1 還沒看過新手提示、freeze=1 固定時間與亂數、state=main|empty|full|new|shared|rebirth|home 角色狀態、card=break-ask 等題目卡、theme=light|dark、timer=1 以計時器推進畫面（沒有顯示在螢幕上的 WebKit 不會呼叫 requestAnimationFrame）。

const params = new URLSearchParams(location.search);
/** 測試存檔的前綴；與正式存檔分開，每個工作（slot）也各自一份，才能同時截多張。 */
const PREFIX = `ui-check${params.get('slot') || ''}:`;

/** 讓這一頁的 localStorage 與 IndexedDB 都使用測試前綴，不碰同網址的正式存檔。 */
function isolateStorage() {
  const proto = Storage.prototype;
  for (const name of ['getItem', 'setItem', 'removeItem']) {
    const original = proto[name];
    /** 加上前綴後呼叫原本的方法。 */
    proto[name] = function prefixed(key, ...rest) {
      return original.call(this, PREFIX + key, ...rest);
    };
  }
  const open = IDBFactory.prototype.open;
  /** 開啟測試用的資料庫。 */
  IDBFactory.prototype.open = function openPrefixed(name, version) {
    return open.call(this, PREFIX + name, version);
  };
}

/**
 * 等待條件成立。
 * @param {() => any} check 條件。
 * @returns {Promise<any>} 條件的值。
 */
async function until(check) {
  for (;;) {
    const v = check();
    if (v) return v;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

/** 啟動。 */
async function boot() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  isolateStorage();
  if (params.has('timer')) window.requestAnimationFrame = (step) => setTimeout(() => step(performance.now()), 16);
  // 比對影格用：時間與亂數固定，同一格才會畫得完全相同。
  if (params.has('freeze')) {
    performance.now = () => 1000;
    Date.now = () => 1798300000000;
    Math.random = () => 0.5;
  }
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(`${PREFIX}pocketdungeon`);
    req.onsuccess = req.onerror = req.onblocked = resolve;
  });
  const { seed, winRun, loseRun, placeFor } = await import('./ui-fixture.js');
  await seed({ run: params.has('run'), state: params.get('state') || 'main', tips: params.has('tips'), theme: params.get('theme') || 'light', card: params.get('card') || '' });
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) {
    const copy = document.createElement('link');
    copy.rel = 'stylesheet';
    copy.href = link.getAttribute('href');
    document.head.append(copy);
    await new Promise((resolve) => { copy.onload = resolve; });
  }
  document.body.append(...doc.body.children);
  await import('../js/app.js');
  const app = await until(() => window.__pd && document.querySelector('.char-card') && window.__pd());
  Object.assign(window, { __app: app, __until: until, __win: () => winRun(app.world), __lose: () => loseRun(app.world), __place: (func) => app.house.hooks.interact({ kind: 'item', index: placeFor(app.chars.get('warrior'), func) }) });
  // 開發伺服器沒有 Service Worker，改顯示正式版的文字與長度。
  const status = document.querySelector('#offline-status');
  status.textContent = '✓ 已可離線使用・版本 2026.12.27・示意';
  status.classList.add('ready');
  document.documentElement.dataset.ready = '1';
}

boot();
