// 共用介面套件的畫面片段（正本 shared/ui/ui.js；各遊戲的 src/js/ui.js 為逐字相同的複本，不得直接修改）。
// 只產生 HTML 字串，不碰遊戲狀態與儲存資料；用法見 games/ui-guide.md。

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
