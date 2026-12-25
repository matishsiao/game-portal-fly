// 地城中的短題（純邏輯）：三選一的心算（三級）與英文單字。只出題，不管作答後的效果，其他機制也能使用。

import { QUIZ_WORDS } from './quizWords.js';

/** 心算的三個等級：代碼、名稱與說明。 */
export const QUIZ_LEVELS = [
  { id: 1, name: '簡單', desc: '20 以內加減', sample: '8 ＋ 5' },
  { id: 2, name: '普通', desc: '九九乘除', sample: '7 × 8' },
  { id: 3, name: '挑戰', desc: '兩位乘一位', sample: '24 × 3' },
];

/** 有學過的單字時，出英文單字題的機率。 */
const WORD_RATE = 0.5;
/** 選項數。 */
const OPTIONS = 3;

/**
 * 範圍內的隨機整數（含頭尾）。
 * @param {() => number} rng 亂數。
 * @param {number} lo 最小值。
 * @param {number} hi 最大值。
 * @returns {number} 整數。
 */
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

/**
 * 隨機排列（不改變原陣列）。
 * @template T
 * @param {T[]} list 清單。
 * @param {() => number} rng 亂數。
 * @returns {T[]} 新的陣列。
 */
function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(rng, 0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * 產生一題算式：錯誤選項取自常見的算錯方式（差 1、差 10、多乘或少乘一次、忘記進位）。
 * @param {number} level 等級（1～3）。
 * @param {() => number} rng 亂數。
 * @returns {{text: string, answer: number, near: number[], far: number[]}} 算式、答案、優先使用與備用的錯誤答案。
 */
function mathProblem(level, rng) {
  if (level === 1) {
    if (rng() < 0.5) {
      const a = int(rng, 2, 18);
      const b = int(rng, 2, 20 - a);
      const answer = a + b;
      return { text: `${a} ＋ ${b}`, answer, near: [answer - 1, answer + 1], far: [answer - 2, answer + 2] };
    }
    const a = int(rng, 5, 20);
    const b = int(rng, 2, a - 1);
    const answer = a - b;
    return { text: `${a} － ${b}`, answer, near: [answer - 1, answer + 1], far: [answer - 2, answer + 2] };
  }
  if (level === 2) {
    const a = int(rng, 2, 9);
    const b = int(rng, 2, 9);
    if (rng() < 0.5) return { text: `${a} × ${b}`, answer: a * b, near: [a * (b - 1), a * (b + 1), (a - 1) * b, (a + 1) * b], far: [a * b + 1, a * b - 1] };
    return { text: `${a * b} ÷ ${a}`, answer: b, near: [b - 1, b + 1], far: [b + 2, b - 2] };
  }
  const a = int(rng, 12, 49);
  const b = int(rng, 2, 9);
  const answer = a * b;
  // 忘記進位：十位與個位分開乘，個位只留最後一位。
  const noCarry = Math.floor(a / 10) * b * 10 + (((a % 10) * b) % 10);
  return { text: `${a} × ${b}`, answer, near: [answer - 10, answer + 10, noCarry], far: [answer + b, answer - b] };
}

/**
 * 出一題心算。
 * @param {number} level 等級（1～3）。
 * @param {() => number} rng 亂數。
 * @returns {object} 題目（見 makeQuestion）。
 */
export function mathQuestion(level, rng) {
  const q = mathProblem(level, rng);
  // 錯誤答案：大於 0、與正解不同、彼此不同；優先使用常見的算錯方式。
  const list = [...new Set([...shuffle(q.near, rng), ...shuffle(q.far, rng)])].filter((v) => v > 0 && v !== q.answer);
  // 先隨機決定有幾個比正解小，讓「選中間的數字」猜不中。
  const small = list.filter((v) => v < q.answer).slice(0, int(rng, 0, OPTIONS - 1));
  const large = list.filter((v) => v > q.answer).slice(0, OPTIONS - 1 - small.length);
  const wrong = [...small, ...large, ...list.filter((v) => !small.includes(v) && !large.includes(v))].slice(0, OPTIONS - 1);
  const options = shuffle([q.answer, ...wrong], rng).map(String);
  return { kind: 'math', level, key: q.text, prompt: `${q.text} ＝ ？`, options, answer: options.indexOf(String(q.answer)) };
}

/**
 * 兩個單字能否放在同一題：英文與中文都不同、中文沒有共同的意思、不屬於同一個同義群組。
 * @param {string[]} a 單字。
 * @param {string[]} b 單字。
 * @returns {boolean} 可以時為 true。
 */
function distinct(a, b) {
  if (a[1].toLowerCase() === b[1].toLowerCase()) return false;
  // 以標點分開的各個意思。
  const senses = (w) => w[2].split(/[、，；,;（）()\s]+/).filter(Boolean);
  const other = senses(b);
  if (senses(a).some((s) => other.some((o) => o.includes(s) || s.includes(o)))) return false;
  const groups = b[5].split(' ').filter(Boolean);
  return !a[5].split(' ').some((g) => groups.includes(g));
}

/**
 * 出一題英文單字（看英文選中文）：錯誤選項優先取同分類、同詞性的單字，讓詞性與主題看起來都合理。
 * @param {string[]} ids 學過的單字 id。
 * @param {() => number} rng 亂數。
 * @returns {object | null} 題目；詞庫中找不到這些單字時為 null。
 */
export function wordQuestion(ids, rng) {
  const known = new Set(ids);
  const pool = QUIZ_WORDS.filter((w) => known.has(w[0]));
  if (!pool.length) return null;
  const word = pool[int(rng, 0, pool.length - 1)];
  const cats = word[4].split(' ');
  // 相似程度：同分類 2 分、同詞性 1 分。
  const score = (w) => (w[4].split(' ').some((c) => cats.includes(c)) ? 2 : 0) + (w[3] === word[3] ? 1 : 0);
  const ranked = shuffle(QUIZ_WORDS, rng).filter((w) => w !== word).map((w) => [score(w), w]).sort((a, b) => b[0] - a[0]);
  const picked = [word];
  for (const [, w] of ranked) {
    if (picked.length >= OPTIONS) break;
    if (picked.every((o) => distinct(o, w))) picked.push(w);
  }
  const options = shuffle(picked.map((w) => w[2]), rng);
  return { kind: 'word', level: 0, key: word[0], prompt: word[1], options, answer: options.indexOf(word[2]) };
}

/**
 * 出一題短題：有學過的單字時一半出英文、一半出心算；沒有紀錄時只出心算。盡量避開最近出過的題目。
 * @param {{level: number, words?: string[], used?: string[]}} opts 心算等級、學過的單字 id、最近出過的題目（key）。
 * @param {() => number} [rng=Math.random] 亂數。
 * @returns {{kind: 'math' | 'word', level: number, key: string, prompt: string, options: string[], answer: number}}
 *   題型、心算等級（單字為 0）、識別碼、題目、三個選項、正解的位置。
 */
export function makeQuestion({ level, words = [], used = [] }, rng = Math.random) {
  let q = null;
  for (let k = 0; k < 20; k++) {
    q = (words.length && rng() < WORD_RATE && wordQuestion(words, rng)) || mathQuestion(level, rng);
    if (!used.includes(q.key)) break;
  }
  return q;
}

/**
 * 判斷存檔中的題目是否完整（三個不同的選項與有效的正解位置）。
 * @param {any} q 題目。
 * @returns {boolean} 完整時為 true。
 */
export function isValidQuestion(q) {
  return !!q && (q.kind === 'math' || q.kind === 'word') && typeof q.prompt === 'string' && typeof q.key === 'string'
    && Array.isArray(q.options) && q.options.length === OPTIONS && q.options.every((o) => typeof o === 'string') && new Set(q.options).size === OPTIONS
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < OPTIONS;
}
