// 本機儲存：存檔、統計、獎勵累計、題目紀錄（錯題複習與挑題用）、家長頁的評量紀錄與設定。所有讀寫都容錯。

import { DIFFICULTY_KEYS, MODES, isPerfect, isValidSave } from './game.js';
import { TRY, countPass, grantRewards, isPass, loadTries, noteTries } from './learnReward.js';
import { HISTORY_LIMIT, JUDGE_SIZE, SIZES } from './exam/config.js';
import { MAX_BOX, dateKey, nextReview } from './exam/srs.js';

const KEYS = {
  save: 'exam.save',
  stats: 'exam.stats',
  set: 'exam.set',
  record: 'exam.record',
  history: 'exam.history',
  settings: 'exam.settings',
};

/** 遊戲目錄名稱（獲得紀錄的來源；獎勵規則見 learnReward.js）。 */
const GAME_DIR = 'exam';

/** 共用獎勵模組讀寫本機資料用的函式。 */
const IO = { read: readJson, write: writeJson };

/** localStorage 無法使用時的記憶體備援。 */
const memory = new Map();

/**
 * 讀取並解析 JSON；不存在時回傳 undefined，解析失敗時回傳 null。
 * @param {string} key 儲存鍵。
 * @returns {any} 解析結果。
 */
function readJson(key) {
  let text;
  try {
    text = localStorage.getItem(key);
  } catch {
    text = null;
  }
  if (memory.has(key)) text = memory.get(key);
  if (text === null || text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * 寫入 JSON；localStorage 失敗時改存記憶體。
 * @param {string} key 儲存鍵。
 * @param {any} value 要寫入的值。
 */
function writeJson(key, value) {
  const text = JSON.stringify(value);
  try {
    localStorage.setItem(key, text);
    memory.delete(key);
  } catch {
    memory.set(key, text);
  }
}

/**
 * 判斷是否為一般物件。
 * @param {any} v 值。
 * @returns {boolean} 是時為 true。
 */
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * 判斷 localStorage 是否可用。
 * @returns {boolean} 可用時為 true。
 */
export function storageAvailable() {
  try {
    localStorage.setItem('exam.probe', '1');
    localStorage.removeItem('exam.probe');
    return true;
  } catch {
    return false;
  }
}

// ---------- 存檔 ----------

/**
 * 讀取存檔。
 * @param {(id: string) => object | null} lookup 由題目 id 取得題目。
 * @returns {{status: 'none' | 'ok' | 'corrupt', state?: object}} 讀取結果。
 */
export function loadSave(lookup) {
  const data = readJson(KEYS.save);
  if (data === undefined) return { status: 'none' };
  return isValidSave(data, lookup) ? { status: 'ok', state: data } : { status: 'corrupt' };
}

/**
 * 存檔裡的題目 id，啟動時用來決定先載入哪些科目；沒有存檔或格式不合時為空陣列。
 * @returns {string[]} 題目 id。
 */
export function savedIds() {
  const items = readJson(KEYS.save)?.items;
  return Array.isArray(items) ? items.map((it) => it?.id).filter((id) => typeof id === 'string') : [];
}

/**
 * 寫入存檔；同時把新有結果的題目加入獎勵累計並更新複習狀態（每題只做一次，以 item.counted 記住）。
 * @param {object} state 遊戲狀態（題目的 counted 會被修改）。
 * @param {(id: string) => object | null} lookup 由題目 id 取得題目。
 */
export function writeSave(state, lookup) {
  countItems(state, lookup);
  writeJson(KEYS.save, state);
}

/** 刪除存檔。 */
export function clearSave() {
  try {
    localStorage.removeItem(KEYS.save);
  } catch {
    // 忽略：儲存空間不可用時只有記憶體中的資料。
  }
  memory.delete(KEYS.save);
}

// ---------- 獎勵累計 ----------

/**
 * 讀取獎勵累計；個別不合格的項目略過。
 * @returns {Record<string, {ok: boolean, clean: boolean}[]>} 難度代碼 → 依作答順序的結果。
 */
export function loadSet() {
  const data = readJson(KEYS.set);
  return Object.fromEntries(DIFFICULTY_KEYS.map((d) => [d, isObject(data) && Array.isArray(data[d]) ? data[d].filter((r) => r && typeof r.ok === 'boolean' && typeof r.clean === 'boolean') : []]));
}

/**
 * 今天作答過的題目（含自然探險與社會科學），組卷時排在最後。
 * @returns {string[]} 題目 id。
 */
export function triedToday() {
  return Object.keys(loadTries(IO, GAME_DIR));
}

/**
 * 把第一次作答有結果、還沒處理過的題目加入獎勵累計，並更新複習狀態。
 * 今天在任何一款遊戲作答過的題目不加入累計（counted 為 `repeat`）；加入後立刻記為今天已使用。
 * @param {object} state 遊戲狀態。
 * @param {(id: string) => object | null} lookup 由題目 id 取得題目。
 */
export function countItems(state, lookup) {
  const fresh = state.items.filter((it) => it.first && !it.counted);
  if (!fresh.length) return;
  const set = loadSet();
  const tried = loadTries(IO, GAME_DIR);
  const record = loadRecord();
  const used = [];
  for (const it of fresh) {
    const ok = it.first === 'ok';
    const clean = ok && !it.hintUsed;
    it.counted = it.id in tried ? 'repeat' : 'yes';
    if (it.counted === 'yes') {
      set[lookup(it.id).difficulty].push({ ok, clean });
      used.push({ id: it.id, level: TRY.MISS });
    }
    const r = record[it.id] || emptyRecord();
    record[it.id] = { ...r, ...nextReview(r, clean, dateKey()) };
  }
  noteTries(IO, GAME_DIR, used);
  writeJson(KEYS.set, set);
  writeJson(KEYS.record, record);
}

/**
 * 判定獎勵：每累計 JUDGE_SIZE 題判定一次達標，發放第一次過關、第一次全對與每日入場卷；不足的留到下次。
 * 只看題目的難度，與科目、範圍、題數和模式無關。
 * @returns {{results: object[], waiting: Record<string, number>}} 每次判定的結果（給 rewardHtml 顯示）與各難度還在累計的題數。
 */
export function judgeRewards() {
  const set = loadSet();
  const stats = loadStats();
  const results = [];
  for (const difficulty of DIFFICULTY_KEYS) {
    while (set[difficulty].length >= JUDGE_SIZE) {
      const batch = set[difficulty].splice(0, JUDGE_SIZE);
      // 先扣掉累計再發放，重新整理也不會用同一批再判定一次。
      writeJson(KEYS.set, set);
      const score = { correct: batch.filter((r) => r.ok).length, total: batch.length };
      const first = countPass(stats[difficulty], isPass(score), batch.every((r) => r.clean));
      writeJson(KEYS.stats, stats);
      results.push(grantRewards(IO, { game: GAME_DIR, difficulty, score, ...first, perfectNote: `連續 ${JUDGE_SIZE} 題沒答錯、沒看解題重點` }));
    }
  }
  return { results, waiting: Object.fromEntries(DIFFICULTY_KEYS.map((d) => [d, set[d].length])) };
}

// ---------- 統計 ----------

/**
 * 讀取統計；資料損毀的難度重設為空白。passed、passedNoHint 固定寫出，口袋地城才不會把沒達標的評量當成已達標補發。
 * @returns {Record<string, {started: number, completed: number, bestMs: null, totalMs: number, noHint: number, passed: number, passedNoHint: number}>} 統計。
 */
export function loadStats() {
  const data = readJson(KEYS.stats);
  const num = (v) => Number.isFinite(v) && v >= 0;
  return Object.fromEntries(
    DIFFICULTY_KEYS.map((key) => {
      const d = isObject(data) ? data[key] : null;
      const ok = d && ['started', 'completed', 'totalMs', 'noHint', 'passed', 'passedNoHint'].every((k) => num(d[k]));
      return [key, ok ? { ...d, bestMs: null } : { started: 0, completed: 0, bestMs: null, totalMs: 0, noHint: 0, passed: 0, passedNoHint: 0 }];
    }),
  );
}

/**
 * 記錄開始一份評量。
 * @param {string} difficulty 難度代碼。
 */
export function recordStart(difficulty) {
  const stats = loadStats();
  stats[difficulty].started++;
  writeJson(KEYS.stats, stats);
}

/**
 * 記錄完成一份評量（含訂正）。獎勵在 judgeRewards() 另外判定。
 * @param {object} state 已完成的遊戲狀態。
 */
export function recordComplete(state) {
  const stats = loadStats();
  const s = stats[state.difficulty];
  s.completed++;
  s.totalMs += state.elapsedMs;
  if (isPerfect(state)) s.noHint++;
  writeJson(KEYS.stats, stats);
}

/** 重設統計的局數與時間；達標次數保留，不影響已得到的獎勵。 */
export function resetStats() {
  const stats = loadStats();
  for (const s of Object.values(stats)) Object.assign(s, { started: 0, completed: 0, totalMs: 0, noHint: 0 });
  writeJson(KEYS.stats, stats);
}

// ---------- 題目紀錄 ----------

/**
 * 空白的題目紀錄。
 * @returns {{seen: number, last: number, review: boolean, box: number, due: string | null}} 紀錄。
 */
const emptyRecord = () => ({ seen: 0, last: 0, review: false, box: 0, due: null });

/**
 * 讀取題目紀錄；個別不合格的項目略過。
 * @returns {Record<string, {seen: number, last: number, review: boolean, box: number, due: string | null}>} 以題目 id 為鍵。
 */
export function loadRecord() {
  const data = readJson(KEYS.record);
  const out = {};
  for (const [id, r] of Object.entries(isObject(data) ? data : {})) {
    if (!r || !Number.isInteger(r.seen) || !Number.isFinite(r.last) || typeof r.review !== 'boolean') continue;
    const valid = r.review && Number.isInteger(r.box) && r.box >= 1 && r.box <= MAX_BOX && /^\d{4}-\d{2}-\d{2}$/.test(r.due);
    out[id] = { seen: r.seen, last: r.last, review: valid, box: valid ? r.box : 0, due: valid ? r.due : null };
  }
  return out;
}

/**
 * 開始評量時記錄題目出現。
 * @param {string[]} ids 題目 id。
 * @param {number} now 目前時間（毫秒）。
 */
export function markSeen(ids, now) {
  const record = loadRecord();
  for (const id of ids) {
    const r = record[id] || emptyRecord();
    record[id] = { ...r, seen: r.seen + 1, last: now };
  }
  writeJson(KEYS.record, record);
}

// ---------- 家長頁的評量紀錄 ----------

/**
 * 讀取評量紀錄，新的在前；不合格的項目略過。
 * @returns {{id: number, at: number, mode: string, subject: string | null, level: string | null, correct: number, total: number, ms: number, scopes: {subject: string, scope: string, correct: number, total: number}[], wrong: string[], fixed: boolean}[]} 紀錄。
 */
export function loadHistory() {
  const data = readJson(KEYS.history);
  const count = (v) => Number.isInteger(v) && v >= 0;
  const scope = (s) => s && typeof s.subject === 'string' && typeof s.scope === 'string' && count(s.correct) && count(s.total);
  return (Array.isArray(data) ? data : []).filter((h) => h && Number.isFinite(h.id) && Number.isFinite(h.at) && MODES.includes(h.mode) && count(h.correct) && count(h.total) && h.total > 0
    && Number.isFinite(h.ms) && Array.isArray(h.scopes) && h.scopes.every(scope) && Array.isArray(h.wrong) && h.wrong.every((id) => typeof id === 'string') && typeof h.fixed === 'boolean');
}

/**
 * 新增或更新一份評量的紀錄（相同 id 取代）。
 * @param {object} entry 紀錄，格式見 loadHistory。
 */
export function saveHistory(entry) {
  const list = [entry, ...loadHistory().filter((h) => h.id !== entry.id)].sort((a, b) => b.at - a.at);
  writeJson(KEYS.history, list.slice(0, HISTORY_LIMIT));
}

/**
 * 刪除一份評量的紀錄；不影響題目紀錄、統計與獎勵。
 * @param {number} id 紀錄代碼。
 */
export function deleteHistory(id) {
  writeJson(KEYS.history, loadHistory().filter((h) => h.id !== id));
}

// ---------- 設定 ----------

/**
 * 讀取設定。
 * @returns {{theme: 'system' | 'light' | 'dark', rest: boolean, subject: string | null, levels: Record<string, string>, scopes: Record<string, string[]>, size: number, mode: 'quest' | 'mock', timed: boolean}}
 *   主題、休息提醒、上次選的科目、各科目的年級、各年級勾選的範圍（鍵為 `科目/年級`；沒有時為全部）、題數、模式與是否計時。
 */
export function loadSettings() {
  const data = readJson(KEYS.settings);
  const d = isObject(data) ? data : {};
  const strings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');
  return {
    theme: ['system', 'light', 'dark'].includes(d.theme) ? d.theme : 'system',
    rest: d.rest !== false,
    subject: typeof d.subject === 'string' ? d.subject : null,
    levels: Object.fromEntries(Object.entries(isObject(d.levels) ? d.levels : {}).filter(([, v]) => typeof v === 'string')),
    scopes: Object.fromEntries(Object.entries(isObject(d.scopes) ? d.scopes : {}).filter(([, v]) => strings(v))),
    size: SIZES.includes(d.size) ? d.size : 24,
    mode: d.mode === 'mock' ? 'mock' : 'quest',
    timed: d.timed === true,
  };
}

/**
 * 寫入設定。
 * @param {object} settings 設定，格式見 loadSettings。
 */
export function saveSettings(settings) {
  writeJson(KEYS.settings, settings);
}
