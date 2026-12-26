// 離開 Boss 房時自動撿起掉落物的一行摘要（純邏輯）：把 World.swept 的紀錄合併成短句。

/** 摘要的種類與顯示順序：名稱與包含的掉落物種類。 */
const GROUPS = [
  ['裝備', ['item']], ['寶石', ['gem']], ['技能書', ['skillBook']], ['製作書', ['book', 'recipe']], ['擴充袋', ['bagExpand']],
  ['石頭', ['stone']], ['材料', ['mat', 'homeMat', 'meat', 'seed']], ['藥水', ['potion', 'cure']],
];

/**
 * 自動撿起的一行摘要，依種類合併，例如「自動撿起：裝備 2、寶石 1、材料 6、金幣 312G」；
 * 放不下、超過上限或已學過而換成金幣的，另外逐一寫出名稱與換得的金幣。
 * @param {Array<{it: {kind: string}, name: string, got: number, sold: number, gold: number}>} list World.swept。
 * @returns {string} 摘要；沒有撿起任何東西時為空字串。
 */
export function sweptText(list) {
  /**
   * 某些種類收下的總數。
   * @param {string[]} kinds 掉落物種類。
   * @returns {number} 數量。
   */
  const total = (kinds) => list.reduce((sum, r) => sum + (kinds.includes(r.it.kind) ? r.got : 0), 0);
  const got = GROUPS.map(([label, kinds]) => [label, total(kinds)]).filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`);
  const coins = total(['gold']);
  if (coins > 0) got.push(`金幣 ${coins}G`);
  const parts = got.length ? [`自動撿起：${got.join('、')}`] : [];
  const sold = list.filter((r) => r.sold > 0);
  if (sold.length) parts.push(`放不下或已學過，換成金幣：${sold.map((r) => (r.sold > 1 ? `${r.name} ×${r.sold}` : r.name)).join('、')}（+${sold.reduce((sum, r) => sum + r.gold, 0)}G）`);
  return parts.join('。');
}
