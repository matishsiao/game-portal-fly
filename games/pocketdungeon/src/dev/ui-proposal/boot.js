// 原型頁的啟動程式：隔離存檔、放入測試角色、載入正式的畫面與 app.js，再打開網址指定的畫面。
// 網址參數：style=now|a|b、screen=home|bag|compare|result|defeat|pause|battle、theme=light|dark。

/** 測試存檔的前綴；與正式存檔分開。 */
const PREFIX = 'ui-proposal:';
const params = new URLSearchParams(location.search);
const style = params.get('style') || 'a';
const screen = params.get('screen') || 'home';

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
  isolateStorage();
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(`${PREFIX}pocketdungeon`);
    req.onsuccess = req.onerror = req.onblocked = resolve;
  });
  const { seed, winRun, loseRun } = await import('./fixture.js');
  await seed({ screen, theme: params.get('theme') || 'light' });
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  document.body.append(...doc.body.children);
  if (style !== 'now') {
    document.documentElement.dataset.skin = style;
    for (const name of ['common', style]) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `dev/ui-proposal/${name}.css`;
      document.head.append(link);
      await new Promise((resolve) => { link.onload = resolve; });
    }
    (await import('./skin.js')).applySkin(style);
  }
  await import('../../js/app.js');
  const app = await until(() => window.__pd && window.__pd().chars.size && document.querySelector('.char-card') && window.__pd());
  if (screen === 'bag' || screen === 'compare') {
    document.querySelector('[data-char="warrior"]').click();
    (await until(() => app.screen === 'village' && document.querySelector('[data-tab="bag"]'))).click();
    if (screen === 'compare') (await until(() => document.querySelector('.inv-cell.r3.upgrade[data-cell^="item:"]'))).click();
  }
  if (screen === 'pause' || screen === 'battle') document.querySelector('#continue-btn').click();
  // 戰鬥畫面：停在同一格並收起暫停選單，用來逐像素比對外觀有沒有動到戰鬥。
  if (screen === 'battle') document.querySelector('#pause-cover').hidden = true;
  if (screen === 'result' || screen === 'defeat') {
    document.querySelector('#continue-btn').click();
    await until(() => app.world);
    document.querySelector('#resume-btn').click();
    (screen === 'result' ? winRun : loseRun)(app.world);
    await until(() => !document.querySelector('#modal').hidden);
    document.activeElement?.blur();
  }
  // 開發伺服器沒有 Service Worker，三種外觀都改顯示正式版的文字與長度。
  const status = document.querySelector('#offline-status');
  status.textContent = '✓ 已可離線使用・版本 2026.12.27・示意';
  status.classList.add('ready');
  document.documentElement.dataset.ready = '1';
}

boot();
