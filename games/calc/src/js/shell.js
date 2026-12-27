// 工具共用外殼：主題、返回大廳、Service Worker 離線狀態與更新橫幅。計算機與錄音程式各有一份逐字相同的複本。

import { watchUpdates } from './updater.js';

/** 主題的顯示名稱。 */
const THEME_LABEL = { system: '跟隨系統', light: '淺色', dark: '深色' };
/** 主題按鈕的圖示。 */
const THEME_ICON = { system: 'img/theme.webp', light: 'img/sun.webp', dark: 'img/moon.webp' };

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
  /** 套用主題並更新按鈕圖示；名稱與狀態給螢幕閱讀器與滑鼠提示使用。 */
  const apply = () => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = theme;
    btn.innerHTML = `<img src="${THEME_ICON[theme]}" alt="" width="96" height="96" draggable="false">`;
    btn.setAttribute('aria-label', `主題：${THEME_LABEL[theme]}，點按切換`);
    btn.title = `主題：${THEME_LABEL[theme]}`;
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

/** 大廳記錄過自己的路徑時，在左上角顯示回到大廳的小房子。 */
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
  /** 更新離線狀態；一律詢問自己註冊的 Service Worker。 */
  const refresh = async () => {
    if (!reg.active) {
      status.textContent = '離線資源下載中…';
      return;
    }
    const r = await checkCache(reg.active);
    status.classList.toggle('ready', r.ok);
    status.textContent = r.ok ? `✓ 已可離線使用・版本 ${r.label}` : '離線資源不完整，請連網後重新開啟';
  };
  watchUpdates(reg, {
    banner: document.getElementById('update-banner'),
    button: document.getElementById('update-btn'),
    beforeReload: canReload,
    onChange: refresh,
  });
  refresh();
}

/**
 * 顯示確認或輸入對話框，取代瀏覽器內建的樣式；預設焦點在「取消」或輸入欄，避免誤按 Enter 就清除資料。
 * @param {object} options 內容。
 * @param {string} options.title 標題。
 * @param {string} [options.text] 說明。
 * @param {string} options.ok 確定按鈕的文字。
 * @param {boolean} [options.danger] 是否為會清除資料的操作（紅色按鈕）。
 * @param {{label: string, value: string, max: number}} [options.input] 需要輸入文字時的欄位名稱、預設內容與字數上限。
 * @returns {Promise<string | null>} 確定時為輸入的文字（沒有欄位時為空字串）；取消、關閉或被凍結時為 null。
 */
export function ask({ title, text = '', ok, danger = false, input }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ask';
    dialog.setAttribute('aria-labelledby', 'ask-title');
    dialog.innerHTML = `<form method="dialog"><h2 id="ask-title"></h2><div class="dialog-body"><p></p>${input ? '<input type="text" autocomplete="off">' : ''}</div>
      <div class="dialog-actions"><button type="button">取消</button><button type="submit" value="ok" class="${danger ? 'danger' : 'go'}"></button></div></form>`;
    const [cancel, submit] = dialog.querySelectorAll('button');
    const field = dialog.querySelector('input');
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = text;
    dialog.querySelector('p').hidden = !text;
    submit.textContent = ok;
    if (field) {
      field.value = input.value;
      field.maxLength = input.max;
      field.setAttribute('aria-label', input.label);
    }
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok' ? (field ? field.value : '') : null);
    });
    document.body.append(dialog);
    dialog.showModal();
    (field || cancel).focus();
    if (field) field.select();
  });
}

/** 關閉所有對話框（等同取消）；帳號被凍結時使用，避免對話框蓋在凍結畫面上。 */
export function closeDialogs() {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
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
