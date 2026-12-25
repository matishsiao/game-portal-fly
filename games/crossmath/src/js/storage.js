// 本機儲存：存檔、統計、設定、預先產生的題目與最近題目雜湊。所有讀寫都容錯。

import { isValidSave } from './game.js';
import { DIFFICULTY_KEYS } from './crossmath/generator.js';
import { isValidPuzzle } from './crossmath/core.js';
import { addToSet, countPass, grantRewards, isPass, setKey } from './learnReward.js';

const KEYS = {
  save: 'crossmath.save',
  stats: 'crossmath.stats',
  settings: 'crossmath.settings',
  pregen: 'crossmath.pregen',
  recent: 'crossmath.recent',
};

/** 遊戲目錄名稱（獲得紀錄的來源；獎勵規則見 learnReward.js）。 */
const GAME_DIR = 'crossmath';

const RECENT_LIMIT = 50;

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
    text = memory.has(key) ? memory.get(key) : null;
  }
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
  } catch {
    memory.set(key, text);
  }
}

/**
 * 刪除儲存項目。
 * @param {string} key 儲存鍵。
 */
function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 忽略：儲存空間不可用時改用記憶體。
  }
  memory.delete(key);
}

/**
 * 判斷 localStorage 是否可用。
 * @returns {boolean} 可用時為 true。
 */
export function storageAvailable() {
  try {
    localStorage.setItem('crossmath.probe', '1');
    localStorage.removeItem('crossmath.probe');
    return true;
  } catch {
    return false;
  }
}

/**
 * 讀取存檔。
 * @returns {{status: 'none' | 'ok' | 'corrupt', state?: object}} 讀取結果。
 */
export function loadSave() {
  const data = readJson(KEYS.save);
  if (data === undefined) return { status: 'none' };
  if (!isValidSave(data)) return { status: 'corrupt' };
  return { status: 'ok', state: data };
}

/**
 * 寫入存檔。
 * @param {object} state 遊戲狀態。
 */
export function writeSave(state) {
  writeJson(KEYS.save, state);
}

/** 刪除存檔。 */
export function clearSave() {
  remove(KEYS.save);
}

/**
 * 建立空白統計。
 * @returns {Record<string, object>} 每個難度的統計。
 */
function emptyStats() {
  const stats = {};
  for (const key of DIFFICULTY_KEYS) {
    stats[key] = { started: 0, completed: 0, bestMs: null, totalMs: 0, noHint: 0 };
  }
  return stats;
}

/**
 * 讀取統計；資料損毀時重設為空白。
 * @returns {Record<string, {started: number, completed: number, bestMs: number | null, totalMs: number, noHint: number}>} 統計。
 */
export function loadStats() {
  const data = readJson(KEYS.stats);
  const stats = emptyStats();
  if (!data || typeof data !== 'object') return stats;
  for (const key of DIFFICULTY_KEYS) {
    const d = data[key];
    const num = (v) => Number.isFinite(v) && v >= 0;
    if (d && num(d.started) && num(d.completed) && num(d.totalMs) && num(d.noHint) && (d.bestMs === null || num(d.bestMs))) {
      stats[key] = d;
    }
  }
  return stats;
}

/**
 * 記錄開始一局。
 * @param {string} difficulty 難度代碼。
 */
export function recordStart(difficulty) {
  const stats = loadStats();
  stats[difficulty].started++;
  writeJson(KEYS.stats, stats);
}

/**
 * 記錄完成一局，並依第一次作答答對率發放學習獎勵（第一次過關、第一次全對與每日入場卷；沒達標時都不給，見 learnReward.js）。
 * @param {string} difficulty 難度代碼。
 * @param {number} ms 耗時毫秒。
 * @param {number} hintsUsed 已用提示次數。
 * @param {{correct: number, total: number}} score 第一次作答就答對的數量與總數（game.js 的 firstTryScore）。
 * @returns {{newRecord: boolean, reward: object}} 是否刷新最佳時間，以及獎勵發放結果（給 rewardHtml 顯示）。
 */
export function recordComplete(difficulty, ms, hintsUsed, score) {
  const stats = loadStats();
  const s = stats[difficulty];
  // 達標統計要在完成局數累加之前更新（改版前的完成局數視為達標）。
  // 簡單、中等盤空格少，累計幾盤才判定一次達標（set 為 null 表示這個難度每盤判定）。
  const set = addToSet(IO, GAME_DIR, difficulty, score, hintsUsed === 0);
  const judged = set ? set.score : score;
  const first = countPass(s, isPass(judged) && (!set || set.done), set ? set.clean : hintsUsed === 0);
  const newRecord = s.bestMs === null || ms < s.bestMs;
  s.completed++;
  s.totalMs += ms;
  if (newRecord) s.bestMs = ms;
  if (hintsUsed === 0) s.noHint++;
  writeJson(KEYS.stats, stats);
  const reward = grantRewards(IO, { game: GAME_DIR, difficulty, score: judged, set, ...first, perfectNote: '沒用提示' });
  return { newRecord, reward };
}

/**
 * 累計中、還沒結算的盤（簡單、中等盤）。
 * @param {string} difficulty 難度代碼。
 * @returns {object[]} 每一盤的成績；沒有時為空陣列。
 */
export function pendingSet(difficulty) {
  const data = readJson(setKey(GAME_DIR));
  return data && Array.isArray(data[difficulty]) ? data[difficulty] : [];
}

/**
 * 換掉還沒完成的一盤：已經填錯過或用過提示時，把填錯與提示的格數計入累計，避免一填錯就換盤、只留下順利的盤面。
 * 沒有錯誤的盤面、每盤判定的難度不記錄。
 * @param {object | null | undefined} state 被換掉的遊戲狀態。
 */
export function recordAbandon(state) {
  if (!state || state.completed || (!state.mistakes && !state.hintsUsed)) return;
  const total = state.missed ? state.missed.filter((m, i) => m || state.hinted[i]).length : state.mistakes + state.hintsUsed;
  addToSet(IO, GAME_DIR, state.difficulty, { correct: 0, total }, state.hintsUsed === 0, true);
}

/** 重設統計。 */
export function resetStats() {
  writeJson(KEYS.stats, emptyStats());
}

/**
 * 讀取設定。
 * @returns {{theme: 'system' | 'light' | 'dark'}} 設定。
 */
export function loadSettings() {
  const data = readJson(KEYS.settings);
  const theme = data && ['system', 'light', 'dark'].includes(data.theme) ? data.theme : 'system';
  return { theme };
}

/**
 * 寫入設定。
 * @param {{theme: string}} settings 設定。
 */
export function saveSettings(settings) {
  writeJson(KEYS.settings, settings);
}

/**
 * 取出並刪除預先產生的題目。
 * @param {string} difficulty 難度代碼。
 * @returns {{difficulty: string, size: number, layout: string, givens: number[], solution: number[], hash: string} | null}
 *   題目，沒有或損毀時為 null。
 */
export function takePregen(difficulty) {
  const data = readJson(KEYS.pregen);
  if (!data || typeof data !== 'object') return null;
  const item = data[difficulty];
  delete data[difficulty];
  writeJson(KEYS.pregen, data);
  const ok = item && typeof item.hash === 'string' && isValidPuzzle(item);
  return ok ? { ...item, difficulty } : null;
}

/**
 * 判斷是否已有某難度的預先產生題目。
 * @param {string} difficulty 難度代碼。
 * @returns {boolean} 已有時為 true。
 */
export function hasPregen(difficulty) {
  const data = readJson(KEYS.pregen);
  return !!(data && data[difficulty]);
}

/**
 * 儲存預先產生的題目。
 * @param {{difficulty: string, size: number, layout: string, givens: number[], solution: number[], hash: string}} item 題目。
 */
export function storePregen(item) {
  const data = readJson(KEYS.pregen);
  const next = data && typeof data === 'object' ? data : {};
  const { size, layout, givens, solution, hash } = item;
  next[item.difficulty] = { size, layout, givens, solution, hash };
  writeJson(KEYS.pregen, next);
}

/**
 * 讀取最近題目雜湊。
 * @returns {string[]} 最多 50 筆。
 */
export function loadRecent() {
  const data = readJson(KEYS.recent);
  return Array.isArray(data) ? data.filter((h) => typeof h === 'string').slice(-RECENT_LIMIT) : [];
}

/**
 * 加入最近題目雜湊。
 * @param {string} hash 題目雜湊。
 */
export function addRecent(hash) {
  const list = loadRecent().filter((h) => h !== hash);
  list.push(hash);
  writeJson(KEYS.recent, list.slice(-RECENT_LIMIT));
}
