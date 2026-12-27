// 介面共用元件：介面圖示，以及全遊戲共用的裝備格子（背包、裝備欄、商店、鐵匠、寶石、結算、共用倉庫都用同一種）。

import { GEMS, RARITIES, EQUIP_SLOTS, ITEM_SLOTS } from './pd/data.js';
import { parseGem, weaponHands } from './pd/rules.js';
import { itemDataUrl, itemIconName } from './pd/sprites.js';

/** 圖片網址的快取：同一個圖示只畫一次，長清單才不會每次重新繪製。 */
const urls = new Map();

/**
 * 道具圖示的網址（同一個名稱只產生一次）。
 * @param {string} name 圖示名稱。
 * @returns {string} data URL。
 */
export function iconUrl(name) {
  if (!urls.has(name)) urls.set(name, itemDataUrl(name));
  return urls.get(name);
}

/**
 * 介面圖示（`img/guild/i-名稱.webp`）；旁邊一定有文字或 `aria-label`，圖片本身不朗讀。
 * @param {string} name 圖示名稱。
 * @param {string} [cls=''] 額外的 class。
 * @returns {string} HTML。
 */
export function gi(name, cls = '') {
  return `<img class="gi ${cls}" src="img/guild/i-${name}.webp" alt="" width="32" height="32">`;
}

/**
 * 跳脫 HTML 特殊字元。
 * @param {string} s 文字。
 * @returns {string} 跳脫後的文字。
 */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * 裝備給螢幕閱讀器的說明：部位、稀有度、名稱、強化與等級。
 * @param {object} it 裝備。
 * @returns {string} 文字（已跳脫）。
 */
export function gearLabel(it) {
  return `${ITEM_SLOTS[it.slot]}・${RARITIES[it.rarity].name}・${esc(it.name)}${it.enhance ? ` +${it.enhance}` : ''}・等級 ${it.level}`;
}

/**
 * 裝備格子的內容。固定位置：左上「可更換」箭頭、右上強化值、左下雙手標記、右下鑲著的寶石；稀有度的小方塊（精良 1、稀有 2、傳說 3）由樣式畫在左緣中央。
 * @param {object} it 裝備。
 * @param {boolean} [up=false] 是否比目前穿的更好（裝備欄為「背包裡有更好的」）。
 * @returns {string} HTML。
 */
export function gearFace(it, up = false) {
  const gems = (it.gems || []).filter(Boolean).map((g) => `<i style="--gem:${GEMS[parseGem(g).kind].color}"></i>`).join('');
  return `<img src="${iconUrl(itemIconName(it))}" alt="">${up ? '<b class="cell-up">▲</b>' : ''}${it.enhance ? `<b class="cell-plus">+${it.enhance}</b>` : ''}${weaponHands(it) === 2 ? '<b class="cell-tag">雙</b>' : ''}${gems ? `<span class="cell-gems">${gems}</span>` : ''}`;
}

/**
 * 不能點的裝備格子（清單與說明旁的圖）。
 * @param {object} it 裝備。
 * @param {string} [cls=''] 額外的 class。
 * @returns {string} HTML。
 */
export function gearCell(it, cls = '') {
  return `<span class="inv-cell r${it.rarity} static ${cls}">${gearFace(it)}</span>`;
}

/**
 * 可以點的裝備格子。
 * @param {object} it 裝備。
 * @param {string} attrs 點擊用的 data 屬性。
 * @param {boolean} [up=false] 是否比目前穿的更好。
 * @returns {string} HTML。
 */
export function gearButton(it, attrs, up = false) {
  return `<button type="button" class="inv-cell r${it.rarity}${up ? ' upgrade' : ''}" ${attrs} aria-label="${gearLabel(it)}${up ? '（比目前的好）' : ''}">${gearFace(it, up)}</button>`;
}

/**
 * 裝備欄的一格；空格顯示部位剪影與名稱。
 * @param {string} key 欄位代碼。
 * @param {object | null} it 裝備。
 * @param {{up?: boolean, blocked?: boolean, fresh?: boolean}} [opt] 背包裡有更好的、被雙手武器佔用、剛剛穿上（播放很短的回饋）。
 * @param {Record<string, string>} silhouettes 各部位的剪影圖示名稱。
 * @returns {string} HTML。
 */
export function dollSlot(key, it, { up = false, blocked = false, fresh = false } = {}, silhouettes) {
  const def = EQUIP_SLOTS.find((e) => e.key === key);
  const tail = up ? '（背包裡有更好的）' : '';
  if (it) return `<button type="button" class="inv-cell doll-slot r${it.rarity}${fresh ? ' fresh' : ''}" style="grid-area:${key}" data-doll="${key}" aria-label="${def.name}：${gearLabel(it)}${tail}">${gearFace(it, up)}</button>`;
  const note = blocked ? '雙手武器佔用' : '空';
  return `<button type="button" class="inv-cell doll-slot empty${blocked ? ' blocked' : ''}" style="grid-area:${key}" data-doll="${key}" aria-label="${def.name}：${note}${tail}"><img src="${iconUrl(silhouettes[def.slot])}" alt="">${up ? '<b class="cell-up">▲</b>' : ''}<small>${blocked ? '雙手' : def.name}</small></button>`;
}
