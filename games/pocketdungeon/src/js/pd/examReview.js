// 評量闖關的錯題（純邏輯）：由評量闖關的紀錄挑一題短的選擇題，換掉破綻或祭壇原本的題目。只讀紀錄，不修改；挑不到時由呼叫端照原本方式出題。

import { MAX_BOX, isDue } from '../exam/srs.js';
import { plainText } from '../exam/text.js';

/** 科目：名稱與文字排版方式（math 排直式分數、zhuyin 排注音，見 ../exam/text.js）；與評量闖關的題庫一致，測試會檢查。 */
export const EXAM_SUBJECTS = {
  math: { title: '數學', format: 'math' },
  chinese: { title: '國語', format: 'zhuyin' },
  science: { title: '自然' },
  social: { title: '社會' },
};
/** 題幹的字數上限（不含注音）；320 × 568 的畫面不用捲動就看得到四個選項。 */
export const EXAM_PROMPT = 48;
/** 每個選項的字數上限（不含注音）。 */
export const EXAM_OPTION = 12;
/** 四個選項都在這個字數以內時排成兩欄。 */
export const EXAM_SHORT = 5;
/** 選項數。 */
const OPTIONS = 4;
/** 出過的題目隔幾趟才能再出：這一趟與前兩趟出過的都不出。 */
export const EXAM_TRIPS = 3;

/**
 * 題目 id 的科目代碼。
 * @param {string} id 題目 id，例如 `math:m4-001`。
 * @returns {string} 科目代碼。
 */
export const examSubject = (id) => id.slice(0, id.indexOf(':'));

/**
 * 文字的字數（不含注音標記）。
 * @param {string} text 原文。
 * @param {string} [format] 排版方式。
 * @returns {number} 字數。
 */
const size = (text, format) => [...plainText(text, format)].length;

/**
 * 四個選項是否短到可以排成兩欄。
 * @param {string[]} options 選項。
 * @param {string} [format] 排版方式。
 * @returns {boolean} 可以時為 true。
 */
export function isShortOptions(options, format) {
  return options.every((o) => size(o, format) <= EXAM_SHORT);
}

/**
 * 是否適合在戰鬥中讀：四選一、題幹與選項都短，沒有短文、資料表、附圖，也沒有標示資料年份；格式不對的題目視為不適合。
 * @param {any} q 評量闖關的題目。
 * @returns {boolean} 適合時為 true。
 */
export function isBattleReady(q) {
  if (!q || q.type !== 'choice' || q.figure || q.passage || q.material || q.asOf) return false;
  const subject = typeof q.id === 'string' && Object.hasOwn(EXAM_SUBJECTS, examSubject(q.id)) && EXAM_SUBJECTS[examSubject(q.id)];
  if (!subject || typeof q.question !== 'string' || typeof q.explain !== 'string' || q.question.includes('\n')) return false;
  if (!Array.isArray(q.options) || q.options.length !== OPTIONS || !q.options.every((o) => o && typeof o.text === 'string')) return false;
  if (new Set(q.options.map((o) => o.text)).size !== OPTIONS || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= OPTIONS) return false;
  return size(q.question, subject.format) <= EXAM_PROMPT && q.options.every((o) => size(o.text, subject.format) <= EXAM_OPTION);
}

/**
 * 由評量闖關的紀錄整理出還沒學會的錯題。進行中的評量（含還沒交卷的模擬考）用到的題目都不列入；
 * 有存檔但讀不出內容時，無法確定哪些題目正在作答，因此一題都不列。
 * @param {{record: any, save: any}} data 評量闖關的原始紀錄：`exam.record` 與 `exam.save`（沒有存檔時為 undefined，損毀時為 null）。
 * @param {string} today 今天 `YYYY-MM-DD`。
 * @returns {{due: string[], rest: string[]}} 已到複習時間與還沒到時間的題目 id。
 */
export function examWrongs({ record, save }, today) {
  const out = { due: [], rest: [] };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return out;
  if (save !== undefined && !(save && Array.isArray(save.items) && save.items.every((it) => it && typeof it.id === 'string'))) return out;
  const playing = new Set((save ? save.items : []).map((it) => it.id));
  for (const [id, r] of Object.entries(record)) {
    if (!r || r.review !== true || !Number.isInteger(r.box) || r.box < 1 || r.box > MAX_BOX || !/^\d{4}-\d{2}-\d{2}$/.test(r.due)) continue;
    if (playing.has(id) || !Object.hasOwn(EXAM_SUBJECTS, examSubject(id))) continue;
    out[isDue(r, today) ? 'due' : 'rest'].push(id);
  }
  return out;
}

/**
 * 挑一題錯題：已到複習時間的優先；這一趟出過的、前兩趟出過的都不出。
 * @param {Map<string, object>} bank 已載入、適合戰鬥的題目（id → 題目）；不在裡面的（還沒載入、已移除、太長）略過。
 * @param {{due: string[], rest: string[]}} wrongs 錯題（見 examWrongs）。
 * @param {{used: string[], recent: string[]}} skip 這一趟出過的題目代碼（含祭壇的自然與社會題），與前兩趟出過的評量錯題代碼。
 * @param {() => number} rng 亂數（固定種子，重新整理也挑到同一題）。
 * @returns {{question: object | null, found: boolean}} 題目（見 isValidExam），以及是否有可以出的錯題（包含這次避開的）。
 */
export function pickExamWrong(bank, wrongs, { used, recent }, rng) {
  let found = false;
  for (const list of [wrongs.due, wrongs.rest]) {
    const ready = list.filter((id) => bank.has(id));
    found ||= ready.length > 0;
    // 自然與社會的題目在求知祭壇的代碼就是評量闖關的 id，同一題不在同一趟出兩次。
    const pool = ready.filter((id) => !used.includes(`exam:${id}`) && !used.includes(id) && !recent.includes(`exam:${id}`));
    if (pool.length) return { question: examQuestion(bank.get(pool[Math.floor(rng() * pool.length)]), rng), found };
  }
  return { question: null, found };
}

/**
 * 轉成題目卡的題目（選項隨機排列）；內容整份存進探險存檔，題庫之後更新或移除也能答完。
 * @param {object} q 評量闖關的題目。
 * @param {() => number} rng 亂數。
 * @returns {object} 題目（見 isValidExam）。
 */
export function examQuestion(q, rng) {
  const order = q.options.map((_, k) => k);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { kind: 'exam', subject: examSubject(q.id), key: `exam:${q.id}`, prompt: q.question, options: order.map((k) => q.options[k].text), answer: order.indexOf(q.answer), explain: q.explain };
}

/**
 * 判斷存檔中的評量錯題是否完整。
 * @param {any} q 題目。
 * @returns {boolean} 完整時為 true。
 */
export function isValidExam(q) {
  return !!q && q.kind === 'exam' && Object.hasOwn(EXAM_SUBJECTS, q.subject) && ['key', 'prompt', 'explain'].every((k) => typeof q[k] === 'string')
    && Array.isArray(q.options) && q.options.length === OPTIONS && q.options.every((o) => typeof o === 'string') && new Set(q.options).size === OPTIONS
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < OPTIONS;
}

/**
 * 這一趟出過的題目代碼：破綻、祭壇合計。
 * @param {object} w 探險。
 * @returns {string[]} 題目代碼。
 */
export function runUsed(w) {
  return [...(w.brk ? w.brk.used : []), ...w.altar.used];
}

/**
 * 記下一趟出過的評量錯題（這一趟沒有出題也記一筆，才知道隔了幾趟），只留最近 EXAM_TRIPS 趟。
 * @param {{run: number, keys: string[]}[]} trips 原本的紀錄，最舊的在前。
 * @param {number} run 這一趟的種子。
 * @param {string} [key] 出的題目代碼；沒有出題時省略。
 * @returns {{run: number, keys: string[]}[]} 新的紀錄。
 */
export function noteTrip(trips, run, key) {
  const old = trips.find((t) => t.run === run);
  const keys = [...new Set([...(old ? old.keys : []), ...(key ? [key] : [])])];
  return [...trips.filter((t) => t.run !== run), { run, keys }].slice(-EXAM_TRIPS);
}

/**
 * 前兩趟出過的評量錯題。不含這一趟：這一趟的以探險存檔為準，存檔前重新整理才會挑到同一題。
 * @param {{run: number, keys: string[]}[]} trips 紀錄。
 * @param {number} run 這一趟的種子。
 * @returns {string[]} 題目代碼。
 */
export function recentExam(trips, run) {
  return trips.filter((t) => t.run !== run).slice(1 - EXAM_TRIPS).flatMap((t) => t.keys);
}
