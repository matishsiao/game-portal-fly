// 樓層的書（純邏輯）：每個一般樓層一本，翻開後讀一篇短文、答 1 題，可以再挑戰第 2 題；答對只回復少量 HP。
// 內容在 booksData.js；這裡只管挑書、作答進度與中途存檔，畫面在 app.js。

import { BOOK } from './data.js';
import { BOOKS } from './booksData.js';
import { seededRng } from './rules.js';

/** 以 id 查書。 */
const BY_ID = new Map(BOOKS.map((b) => [b.id, b]));

/**
 * 建立一趟探險的書本進度。
 * @returns {{open: boolean, floors: Record<string, {id: string, phase: 'read' | 'ask' | 'result' | 'done', n: number, picks: number[], order: number[]}>, right: number, asked: number, review: string[]}}
 *   書是否翻開、各樓層的書（階段、第幾題、每題選了哪個選項、目前這題的選項順序）、這趟答對與作答的題數、答錯的書（結算時顯示）。
 */
export function newBooks() {
  return { open: false, floors: {}, right: 0, asked: 0, review: [] };
}

/**
 * 這一層的書目前的進度；還沒翻開過時為 null。
 * @param {object} w 探險。
 * @returns {object | null} 進度。
 */
export function floorBook(w) {
  return w.books.floors[w.floorIndex] || null;
}

/**
 * 這一層還沒讀完的書的位置。
 * @param {object} w 探險。
 * @returns {{x: number, y: number} | null} 位置；沒有書或已經讀完時為 null。
 */
export function readyBook(w) {
  const s = floorBook(w);
  return w.floor.book && !(s && s.phase === 'done') ? w.floor.book : null;
}

/**
 * 玩家是否站在書旁邊，可以翻開。
 * @param {object} w 探險。
 * @returns {boolean} 可以時為 true。
 */
export function nearBook(w) {
  const b = readyBook(w);
  return !!b && !w.books.open && w.altar.open < 0 && w.player.hp > 0 && !w.leaving && Math.hypot(b.x - w.player.x, b.y - w.player.y) <= BOOK.reach;
}

/**
 * 挑一本書：沒讀過的優先，其中先挑這一區的主題；都讀過時改挑最久以前讀的。這一趟出現過的不再出。
 * @param {string} area 區域代碼。
 * @param {string[]} read 讀過的書，最舊的在前。
 * @param {string[]} used 這一趟已出現的書。
 * @param {() => number} rng 亂數。
 * @returns {string} 書的 id。
 */
export function pickBook(area, read, used, rng) {
  const left = BOOKS.filter((b) => !used.includes(b.id));
  const fresh = left.filter((b) => !read.includes(b.id));
  if (!fresh.length) return left.map((b) => b.id).sort((a, b) => read.indexOf(a) - read.indexOf(b))[0];
  const local = fresh.filter((b) => b.area === area);
  const from = local.length ? local : fresh;
  return from[Math.floor(rng() * from.length)].id;
}

/**
 * 這一題的選項順序：同一趟、同一層、同一題固定，重新整理也一樣。
 * @param {object} w 探險。
 * @param {number} n 第幾題。
 * @returns {number[]} 選項編號（0 為正解）的排列。
 */
function optionOrder(w, n) {
  const rng = seededRng((w.seed + w.floorIndex * 6997 + n * 15485863 + 29) >>> 0);
  const order = [0, 1, 2];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * 翻開書：世界停住。第一次翻開時決定是哪一本，之後都是同一本、從同一個階段繼續。
 * @param {object} w 探險（會被修改）。
 * @param {string[]} read 讀過的書，最舊的在前。
 * @returns {boolean} 有翻開時為 true。
 */
export function openBook(w, read) {
  if (!nearBook(w)) return false;
  const { floors } = w.books;
  floors[w.floorIndex] ||= {
    id: pickBook(w.area, read, Object.values(floors).map((s) => s.id), seededRng((w.seed + w.floorIndex * 6997 + 17) >>> 0)),
    phase: 'read', n: 0, picks: [], order: optionOrder(w, 0),
  };
  w.books.open = true;
  return true;
}

/**
 * 目前翻開的書要顯示的內容。
 * @param {object} w 探險。
 * @returns {{book: object, phase: string, n: number, ask: object, options: string[], answer: number, picked: number, more: boolean} | null}
 *   書、階段、第幾題、題目、排好順序的選項、正解的位置、選了哪個位置（還沒作答時為 -1）、是否還有下一題；沒有翻開時為 null。
 */
export function bookView(w) {
  const s = w.books.open && floorBook(w);
  if (!s) return null;
  const book = BY_ID.get(s.id);
  const ask = book.asks[s.n];
  return {
    book, phase: s.phase, n: s.n, ask, options: s.order.map((k) => ask.options[k]), answer: s.order.indexOf(0),
    picked: s.picks[s.n] === undefined ? -1 : s.order.indexOf(s.picks[s.n]), more: s.n + 1 < book.asks.length,
  };
}

/**
 * 讀完短文，開始作答。
 * @param {object} w 探險（會被修改）。
 * @returns {boolean} 有換到題目時為 true。
 */
export function startAsk(w) {
  const s = w.books.open && floorBook(w);
  if (!s || s.phase !== 'read') return false;
  s.phase = 'ask';
  return true;
}

/**
 * 作答：同一題只接受一次；答對回復少量 HP，不給其他獎勵。
 * @param {object} w 探險（會被修改）。
 * @param {number} k 選了第幾個位置。
 * @returns {{right: boolean, healed: number} | null} 是否答對與實際回復的 HP；沒有接受時為 null。
 */
export function answerBook(w, k) {
  const s = w.books.open && floorBook(w);
  if (!s || s.phase !== 'ask' || !Number.isInteger(k) || k < 0 || k >= s.order.length) return null;
  const right = s.order[k] === 0;
  s.picks[s.n] = s.order[k];
  s.phase = 'result';
  w.books.asked++;
  let healed = 0;
  if (right) {
    w.books.right++;
    const p = w.player;
    healed = Math.max(0, Math.min(p.maxHp - p.hp, Math.round(p.maxHp * BOOK.heal)));
    p.hp += healed;
  } else if (!w.books.review.includes(s.id)) w.books.review.push(s.id);
  return { right, healed };
}

/**
 * 看完結果後再挑戰下一題。
 * @param {object} w 探險（會被修改）。
 * @returns {boolean} 有下一題時為 true。
 */
export function nextAsk(w) {
  const v = bookView(w);
  if (!v || v.phase !== 'result' || !v.more) return false;
  const s = floorBook(w);
  s.n++;
  s.order = optionOrder(w, s.n);
  s.phase = 'ask';
  return true;
}

/**
 * 收起書本，世界恢復推進，玩家短暫不會受傷。至少答完一題後收起就算讀完；還沒作答時收起，之後可以再翻開同一本。
 * @param {object} w 探險（會被修改）。
 * @returns {boolean} 原本有翻開時為 true。
 */
export function closeBook(w) {
  const s = w.books.open && floorBook(w);
  if (!s) return false;
  w.books.open = false;
  if (s.picks.length) s.phase = 'done';
  w.player.invuln = Math.max(w.player.invuln, BOOK.grace);
  return true;
}

/**
 * 存檔用的書本進度。
 * @param {object} w 探險。
 * @returns {object} 可存成 JSON 的資料。
 */
export function packBooks(w) {
  return { ...w.books, safe: Math.min(BOOK.grace, Math.max(0, w.player.invuln)) };
}

/**
 * 由存檔恢復書本進度；沒有資料（舊存檔）時視為都還沒讀，格式不對的書略過。
 * @param {object} w 探險（會被修改，樓層與玩家須已恢復）。
 * @param {any} data packBooks() 的結果。
 */
export function restoreBooks(w, data) {
  w.books = newBooks();
  if (!data || typeof data !== 'object') return;
  const b = w.books;
  // 不小於 0 的整數，其他為 0。
  const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  b.right = count(data.right);
  b.asked = Math.max(b.right, count(data.asked));
  if (Array.isArray(data.review)) b.review = [...new Set(data.review.filter((id) => BY_ID.has(id)))];
  for (const [floor, s] of Object.entries(data.floors && typeof data.floors === 'object' ? data.floors : {})) {
    const book = s && BY_ID.get(s.id);
    if (!book || !['read', 'ask', 'result', 'done'].includes(s.phase)) continue;
    const n = Number.isInteger(s.n) && s.n >= 0 && s.n < book.asks.length ? s.n : 0;
    const order = Array.isArray(s.order) && [0, 1, 2].every((k) => s.order.includes(k)) && s.order.length === 3 ? [...s.order] : [0, 1, 2];
    const picks = Array.isArray(s.picks) ? s.picks.filter((k) => [0, 1, 2].includes(k)).slice(0, n + 1) : [];
    // 已作答卻沒有選項紀錄：當作讀完，不能重新作答。
    const phase = s.phase === 'result' && picks.length <= n ? 'done' : s.phase;
    b.floors[floor] = { id: book.id, phase, n, picks, order };
  }
  if (Number.isFinite(data.safe)) w.player.invuln = Math.max(w.player.invuln, Math.min(BOOK.grace, data.safe));
  const s = floorBook(w);
  b.open = data.open === true && !!w.floor.book && !!s && s.phase !== 'done';
}

/**
 * 答錯過的書名（結算時顯示）。
 * @param {object} w 探險。
 * @returns {string[]} 書名。
 */
export function reviewTitles(w) {
  return w.books.review.map((id) => BY_ID.get(id).title);
}
