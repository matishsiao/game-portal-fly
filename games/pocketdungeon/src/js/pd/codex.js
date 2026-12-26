// 怪物研究冊的規則：打倒數、三枚印章、回村提問與傷害加成。紀錄由所有角色共用，和探險在同一個交易存檔（見 storage.js）。

import { AREAS, AREA_KEYS, CODEX, FLOORS } from './data.js';
import { CODEX_PAGES } from './codexData.js';

/** 研究冊收錄的怪物（前三區，依第一次出現的順序）。 */
export const CODEX_TYPES = [...new Set(AREA_KEYS.slice(0, CODEX.areas).flatMap((a) => AREAS[a].monsters))];

/**
 * 每種怪物出現的區域名稱（只列前三區）。
 * @param {string} type 怪物種類。
 * @returns {string[]} 區域名稱。
 */
export const codexAreas = (type) => AREA_KEYS.slice(0, CODEX.areas).filter((a) => AREAS[a].monsters.includes(type)).map((a) => AREAS[a].name);

/**
 * 空白的研究冊。
 * @returns {{kills: Record<string, number>, read: string[], done: string[], tries: Record<string, number>, asked: Record<string, number>, trip: number, quiz: object | null}}
 *   kills 各種怪物的打倒數、read 讀過的頁、done 已理解的怪物、tries 已作答次數（決定下一題）、asked 上次問到是第幾次回村、
 *   trip 回村次數、quiz 這次回村的題目 {type, q 第幾題, order 選項順序, later 是否按過稍後}。
 */
export const newCodex = () => ({ kills: {}, read: [], done: [], tries: {}, asked: {}, trip: 0, quiz: null });

/**
 * 檢查並補齊讀取到的研究冊：沒有紀錄（舊存檔）時從 0 開始，不合法的欄位捨棄，不影響其他存檔。
 * @param {any} raw 存檔內容。
 * @returns {ReturnType<typeof newCodex>} 研究冊。
 */
export function normalizeCodex(raw) {
  const out = newCodex();
  if (!raw || typeof raw !== 'object') return out;
  const count = (v) => Number.isInteger(v) && v > 0;
  for (const type of CODEX_TYPES) {
    for (const key of ['kills', 'tries', 'asked']) if (raw[key] && count(raw[key][type])) out[key][type] = raw[key][type];
    // 沒打滿就不算讀過，沒讀過就不算理解。
    if (!canRead(out, type)) continue;
    if (Array.isArray(raw.read) && raw.read.includes(type)) out.read.push(type);
    if (out.read.includes(type) && Array.isArray(raw.done) && raw.done.includes(type)) out.done.push(type);
  }
  if (count(raw.trip)) out.trip = raw.trip;
  const z = raw.quiz;
  const ask = z && out.read.includes(z.type) && !out.done.includes(z.type) && CODEX_PAGES[z.type].asks[z.q];
  if (ask && Array.isArray(z.order) && z.order.length === ask.options.length && ask.options.every((_, k) => z.order.includes(k))) out.quiz = { type: z.type, q: z.q, order: [...z.order], later: z.later === true };
  return out;
}

/**
 * 這種怪物的頁面是否已開放閱讀（第二枚印章「觀察」）。
 * @param {object} codex 研究冊。
 * @param {string} type 怪物種類。
 * @returns {boolean} 已開放時為 true。
 */
export function canRead(codex, type) {
  return (codex.kills[type] || 0) >= CODEX.study;
}

/**
 * 已蓋的印章數：1 遇見、2 觀察、3 理解。
 * @param {object} codex 研究冊。
 * @param {string} type 怪物種類。
 * @returns {number} 0～3。
 */
export function stampCount(codex, type) {
  return codex.done.includes(type) ? 3 : canRead(codex, type) ? 2 : codex.kills[type] ? 1 : 0;
}

/**
 * 打倒怪物時計數：Boss、Boss 召喚的與分裂出來的小史萊姆不算。第一次遇見與開放頁面時記在這趟的新發現，結算時顯示。
 * @param {import('./world.js').World} w 探險。
 * @param {object} m 怪物。
 */
export function countKill(w, m) {
  const c = w.codex;
  if (!c || m.boss || m.summoned || m.small || !CODEX_TYPES.includes(m.type)) return;
  const n = (c.kills[m.type] || 0) + 1;
  c.kills[m.type] = Math.min(CODEX.maxKills, n);
  if (n === 1) w.found.met.push(m.type);
  if (n === CODEX.study) {
    w.found.open.push(m.type);
    w.events.push({ type: 'codex', monster: m.type });
  }
}

/**
 * 理解後的傷害加成：只對那一種怪物有效；Boss 與整個 Boss 層（含召喚的怪物）不適用。
 * 不足 1 的部分累積在怪物身上，讓低傷害時也剛好是 +5%。
 * @param {import('./world.js').World} w 探險。
 * @param {object} m 怪物。
 * @param {number} dmg 原本的傷害。
 * @returns {number} 加成後的傷害。
 */
export function studyDamage(w, m, dmg) {
  if (!w.codex || m.boss || w.floorIndex >= FLOORS || !w.codex.done.includes(m.type)) return dmg;
  m.studied = (m.studied || 0) + dmg * CODEX.bonus;
  const extra = Math.floor(m.studied + 1e-9);
  m.studied -= extra;
  return dmg + extra;
}

/**
 * 記下讀過這一頁；還沒開放時不算。
 * @param {object} codex 研究冊（會被修改）。
 * @param {string} type 怪物種類。
 * @returns {boolean} 是否第一次讀。
 */
export function markRead(codex, type) {
  if (!canRead(codex, type) || codex.read.includes(type)) return false;
  codex.read.push(type);
  return true;
}

/**
 * 結束一趟探險回到村莊：換掉上次的題目，從讀過、還沒理解的怪物中挑最久沒問的一種出一題；沒有就不問。
 * 同一種怪物每作答一次就換下一題，按「稍後」的下次還是同一題。
 * @param {object} codex 研究冊（會被修改）。
 * @param {() => number} rng 亂數（打亂選項）。
 */
export function returnHome(codex, rng) {
  codex.trip++;
  codex.quiz = null;
  const type = codex.read.filter((t) => !codex.done.includes(t)).sort((a, b) => (codex.asked[a] || 0) - (codex.asked[b] || 0))[0];
  if (!type) return;
  const { asks } = CODEX_PAGES[type];
  const q = (codex.tries[type] || 0) % asks.length;
  const order = asks[q].options.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(rng() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  codex.asked[type] = codex.trip;
  codex.quiz = { type, q, order, later: false };
}

/**
 * 目前的題目（選項已依順序排好）。
 * @param {object} codex 研究冊。
 * @returns {{type: string, q: string, options: string[], answer: number, why: string} | null} 題目；沒有時為 null。
 */
export function codexQuestion(codex) {
  const z = codex.quiz;
  if (!z) return null;
  const ask = CODEX_PAGES[z.type].asks[z.q];
  return { type: z.type, q: ask.q, options: z.order.map((k) => ask.options[k]), answer: z.order.indexOf(0), why: ask.why };
}

/**
 * 作答：題目立刻作廢（重新整理也不能重答），答對蓋上「理解」。
 * @param {object} codex 研究冊（會被修改）。
 * @param {number} k 選了第幾個選項。
 * @returns {boolean} 是否答對；沒有題目時為 false。
 */
export function answerCodex(codex, k) {
  const q = codexQuestion(codex);
  if (!q) return false;
  codex.quiz = null;
  codex.tries[q.type] = (codex.tries[q.type] || 0) + 1;
  const right = k === q.answer;
  if (right) codex.done.push(q.type);
  return right;
}

/**
 * 研究冊入口的提醒數：可以讀的新頁，加上按過「稍後」、還能回答的題目。
 * @param {object} codex 研究冊。
 * @returns {number} 數量。
 */
export function codexNews(codex) {
  return CODEX_TYPES.filter((t) => canRead(codex, t) && !codex.read.includes(t)).length + (codex.quiz ? 1 : 0);
}
