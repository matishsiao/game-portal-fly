// 工具共用外殼：主題、返回大廳、Service Worker 離線狀態與更新橫幅。計算機與錄音程式各有一份逐字相同的複本。

/** 主題的顯示名稱。 */
const THEME_LABEL = { system: '跟隨系統', light: '淺色', dark: '深色' };

/**
 * 設定主題按鈕：跟隨系統 → 淺色 → 深色，並記住選擇。
 * @param {string} dir 工具目錄名稱（localStorage 前綴）。
 */
function setupTheme(dir) {
  const key = `${dir}.settings`;
  const btn = document.getElementById('theme-btn');
  let theme = 'system';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Object.hasOwn(THEME_LABEL, saved.theme)) theme = saved.theme;
  } catch {
    // 忽略：使用預設主題。
  }
  /** 套用主題並更新按鈕文字。 */
  const apply = () => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = theme;
    btn.textContent = THEME_LABEL[theme];
    btn.setAttribute('aria-label', `主題：${THEME_LABEL[theme]}，點按切換`);
  };
  btn.addEventListener('click', () => {
    const order = Object.keys(THEME_LABEL);
    theme = order[(order.indexOf(theme) + 1) % order.length];
    try {
      localStorage.setItem(key, JSON.stringify({ theme }));
    } catch {
      // 忽略：下次開啟恢復預設主題。
    }
    apply();
  });
  apply();
}

/** 大廳記錄過自己的路徑時，顯示返回大廳的連結。 */
function setupPortalLink() {
  let path = null;
  try {
    path = localStorage.getItem('games.portal');
  } catch {
    // 忽略：不顯示連結。
  }
  if (!path || !path.startsWith('/') || path.startsWith('//')) return;
  const link = document.getElementById('portal-link');
  link.href = path;
  link.hidden = false;
}

/**
 * 詢問 Service Worker 快取是否完整。
 * @param {ServiceWorker} sw Service Worker。
 * @returns {Promise<{ok: boolean, label?: string}>} 回覆；逾時視為不完整。
 */
function checkCache(sw) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve({ ok: false }), 5000);
    /**
     * 接收回覆。
     * @param {MessageEvent} e 回覆事件。
     */
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    sw.postMessage({ type: 'CHECK_CACHE' }, [channel.port2]);
  });
}

/**
 * 註冊 Service Worker，顯示離線狀態，並在有新版本時顯示更新橫幅。
 * @param {() => boolean} canReload 目前是否可以重新載入（例如錄音中不可以）。
 */
async function setupWorker(canReload) {
  const status = document.getElementById('offline-status');
  const banner = document.getElementById('update-banner');
  if (!('serviceWorker' in navigator)) {
    status.textContent = '此瀏覽器不支援離線使用';
    return;
  }
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js');
  } catch {
    status.textContent = '開發模式：未啟用離線快取';
    return;
  }
  /** 更新離線狀態與更新橫幅；一律詢問自己註冊的 Service Worker。 */
  const refresh = async () => {
    banner.hidden = !(reg.waiting && reg.active);
    if (!reg.active) {
      status.textContent = '離線資源下載中…';
      return;
    }
    const r = await checkCache(reg.active);
    status.textContent = r.ok ? `✓ 已可離線使用・版本 ${r.label}` : '離線資源不完整，請連網後重新開啟';
  };
  let updating = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) location.reload();
    else refresh();
  });
  /** 監看安裝中的版本。 */
  const watch = () => {
    if (reg.installing) reg.installing.addEventListener('statechange', refresh);
  };
  reg.addEventListener('updatefound', watch);
  watch();
  document.getElementById('update-btn').addEventListener('click', () => {
    if (!canReload()) return;
    updating = true;
    if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    else location.reload();
  });
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - lastCheck < 3600000) return;
    lastCheck = Date.now();
    reg.update().catch(() => {});
  });
  refresh();
}

/**
 * 啟用工具外殼。
 * @param {string} dir 工具目錄名稱。
 * @param {() => boolean} [canReload] 目前是否可以重新載入。
 */
export function setupShell(dir, canReload = () => true) {
  setupTheme(dir);
  setupPortalLink();
  setupWorker(canReload);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
