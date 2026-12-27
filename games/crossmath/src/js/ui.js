// 共用介面套件的畫面片段（正本 shared/ui/ui.js；各遊戲的 src/js/ui.js 為逐字相同的複本，不得直接修改）。
// 只產生 HTML 字串、更新主題按鈕與設定回大廳的小房子，不碰遊戲狀態，也不寫入儲存資料；用法見 games/ui-guide.md。

/**
 * 介面圖示；純裝飾，旁邊須有文字或 aria-label。
 * @param {string} name 圖示名稱（shared/ui/img/ 的檔名），須直接寫成字串，同步工具才找得到。
 * @param {string} [className='ico'] CSS 類別。
 * @returns {string} HTML。
 */
export const uiIcon = (name, className = 'ico') => `<img class="${className}" src="img/ui/${name}.webp" alt="" width="96" height="96" draggable="false">`;

/**
 * 難度的星星（1～4 顆），讓難度不只靠顏色分辨。
 * @param {number} count 星星數。
 * @returns {string} HTML。
 */
export const pips = (count) => `<span class="pips" aria-hidden="true">${uiIcon('star', '').repeat(count)}</span>`;

/**
 * 結算畫面上方的主角與徽章；下方接 .result-list。
 * @param {string[]} badges 徽章的 HTML（圖示加文字），沒有時為空陣列。
 * @returns {string} HTML。
 */
export const winHead = (badges) =>
  `<div class="win-hero"><img src="img/win.webp" alt="" width="336" height="336"></div>${badges.length ? `<div class="badges">${badges.map((b) => `<span class="record-badge">${b}</span>`).join('')}</div>` : ''}`;

/**
 * 空白狀態：角色圖加一句話。
 * @param {string} text 說明文字（內建字串）。
 * @returns {string} HTML。
 */
export const emptyState = (text) => `<div class="empty"><img src="img/think.webp" alt="" width="336" height="336"><p>${text}</p></div>`;

/** 主題按鈕各狀態的圖示與名稱。 */
const THEMES = {
  system: [uiIcon('theme'), '跟隨系統'],
  light: [uiIcon('sun'), '淺色'],
  dark: [uiIcon('moon'), '深色'],
};

/**
 * 更新首頁右上角的主題按鈕（.icon-btn）：圖示隨目前主題改變，名稱與狀態給螢幕閱讀器與滑鼠提示使用。
 * @param {HTMLButtonElement} button 按鈕。
 * @param {string} theme 目前主題：system、light 或 dark。
 */
export function themeButton(button, theme) {
  const [icon, name] = THEMES[theme] || THEMES.system;
  button.innerHTML = icon;
  button.setAttribute('aria-label', `切換主題，目前為${name}`);
  button.title = `主題：${name}`;
}

/**
 * 設定每個畫面左上角的小房子（`a.lobby-home`，回到大廳）。大廳會在 localStorage 的 games.portal 記錄自己的路徑；
 * 沒有值或格式不符（單獨開啟遊戲網址）時保持隱藏。按下後先存檔再離開，離線時由大廳的 Service Worker 開啟。
 * @param {() => (boolean | void)} beforeLeave 離開前的存檔；只有會遺失內容、而使用者選擇留下時才回傳 false。
 */
export function setupLobbyHome(beforeLeave) {
  let path = null;
  try {
    path = localStorage.getItem('games.portal');
  } catch {
    // 忽略：無法讀取時不顯示。
  }
  if (!path || !path.startsWith('/') || path.startsWith('//')) return;
  for (const link of document.querySelectorAll('a.lobby-home')) {
    link.href = path;
    link.hidden = false;
    link.addEventListener('click', (e) => {
      if (beforeLeave() === false) e.preventDefault();
    });
  }
}
