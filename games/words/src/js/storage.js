// 本機儲存：進行中的一局、統計、單字本、最近出現的單字與設定。所有讀寫都容錯。

import { isValidSave, triesOf } from './game.js';
import { DIFFICULTY_KEYS } from './deck.js';
import { countPass, grantRewards, isPass, loadTries, noteTries, scoreTries } from './learnReward.js';

const KEYS = {
  save: 'words.save',
  stats: 'words.stats',
  book: 'words.book',
  recent: 'words.recent',
  settings: 'words.settings',
};

/** 遊戲目錄名稱（獲得紀錄的來源；獎勵規則見 learnReward.js）。 */
const GAME_DIR = 'words';

/** 最近出現單字的保存數量。 */
const RECENT_LIMIT = 200;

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
 * @param {any} value 值。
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
    localStorage.setItem('words.probe', '1');
    localStorage.removeItem('words.probe');
    return true;
  } catch {
    return false;
  }
}

/**
 * 讀取進行中的一局。
 * @param {(id: string) => boolean} wordExists 判斷單字是否存在。
 * @returns {{status: 'none' | 'ok' | 'corrupt', state?: object}} 讀取結果。
 */
export function loadSave(wordExists) {
  const data = readJson(KEYS.save);
  if (data === undefined) return { status: 'none' };
  if (!isValidSave(data, wordExists)) return { status: 'corrupt' };
  // 加入「同一題只算第一次」之前的存檔沒有 noted：讀到時就把已作答的題目記下來。
  if (!data.noted || typeof data.noted !== 'object') {
    data.noted = {};
    writeSave(data);
  }
  return { status: 'ok', state: data };
}

/**
 * 寫入進行中的一局，並把新有結果的題目記入今天作答過的題目（state.noted 避免隔天繼續時重複記錄）。
 * @param {object} state 遊戲狀態。
 */
export function writeSave(state) {
  if (state.noted) {
    const fresh = triesOf(state).filter((t) => state.noted[t.id] !== t.level);
    noteTries(IO, GAME_DIR, fresh);
    for (const t of fresh) state.noted[t.id] = t.level;
  }
  writeJson(KEYS.save, state);
}

/** 刪除進行中的一局。 */
export function clearSave() {
  remove(KEYS.save);
}

/**
 * 一局的成績：同一題今天作答過時以第一次的結果計算（見 learnReward.js 的 scoreTries）。
 * @param {object} state 已完成的遊戲狀態。
 * @returns {{correct: number, total: number, repeat: number, ids: string[]}} 成績。
 */
export function scoreRound(state) {
  return scoreTries(IO, GAME_DIR, triesOf(state));
}

/**
 * 今天作答過的題目，出題時排在最後。
 * @returns {string[]} 題目 id。
 */
export function triedToday() {
  return Object.keys(loadTries(IO, GAME_DIR));
}

/**
 * 建立空白統計。
 * @returns {Record<string, object>} 每個難度的統計。
 */
function emptyStats() {
  const stats = {};
  for (const key of DIFFICULTY_KEYS) stats[key] = { started: 0, completed: 0, bestMs: null, totalMs: 0, noHint: 0 };
  return stats;
}

/**
 * 讀取統計；損毀時重設為空白。
 * @returns {Record<string, {started: number, completed: number, bestMs: number | null, totalMs: number, noHint: number}>} 統計。
 */
export function loadStats() {
  const data = readJson(KEYS.stats);
  const stats = emptyStats();
  if (!data || typeof data !== 'object') return stats;
  const num = (v) => Number.isFinite(v) && v >= 0;
  for (const key of DIFFICULTY_KEYS) {
    const d = data[key];
    if (d && num(d.started) && num(d.completed) && num(d.totalMs) && num(d.noHint) && (d.bestMs === null || num(d.bestMs))) stats[key] = d;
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
 * @param {{correct: number, total: number}} score 第一次作答就答對的數量與總數（scoreRound）。
 * @returns {{newRecord: boolean, reward: object}} 是否刷新最佳時間，以及獎勵發放結果（給 rewardHtml 顯示）。
 */
export function recordComplete(difficulty, ms, hintsUsed, score) {
  const stats = loadStats();
  const s = stats[difficulty];
  // 達標統計要在完成局數累加之前更新（改版前的完成局數視為達標）；有重複作答的題目時不算全對。
  const first = countPass(s, isPass(score), hintsUsed === 0 && !score.repeat);
  const newRecord = s.bestMs === null || ms < s.bestMs;
  s.completed++;
  s.totalMs += ms;
  if (newRecord) s.bestMs = ms;
  if (hintsUsed === 0) s.noHint++;
  writeJson(KEYS.stats, stats);
  const reward = grantRewards(IO, { game: GAME_DIR, difficulty, score, ...first, perfectNote: '沒用提示' });
  return { newRecord, reward };
}

/** 重設統計。 */
export function resetStats() {
  writeJson(KEYS.stats, emptyStats());
}

/**
 * 讀取單字本；格式不符的紀錄略過。
 * @returns {Record<string, {seen: number, correct: number, learned: boolean, review: boolean, lastSeen: number}>} 單字本。
 */
export function loadBook() {
  const data = readJson(KEYS.book);
  const out = {};
  if (data && typeof data === 'object') {
    for (const [id, b] of Object.entries(data)) {
      if (b && Number.isInteger(b.seen) && Number.isInteger(b.correct) && typeof b.learned === 'boolean' && typeof b.review === 'boolean') out[id] = b;
    }
  }
  return out;
}

/**
 * 寫入單字本。
 * @param {Record<string, object>} book 單字本。
 */
export function saveBook(book) {
  writeJson(KEYS.book, book);
}

/**
 * 讀取最近出現的單字。
 * @returns {string[]} 單字 id。
 */
export function loadRecent() {
  const data = readJson(KEYS.recent);
  return Array.isArray(data) ? data.filter((x) => typeof x === 'string').slice(-RECENT_LIMIT) : [];
}

/**
 * 加入最近出現的單字。
 * @param {string[]} ids 單字 id。
 */
export function addRecent(ids) {
  const list = loadRecent().filter((x) => !ids.includes(x)).concat(ids);
  writeJson(KEYS.recent, list.slice(-RECENT_LIMIT));
}

/**
 * 讀取設定。
 * @returns {{theme: 'system' | 'light' | 'dark', speech: boolean, voice: string, rate: 'normal' | 'slow'}} 設定（發音預設開啟、自動選語音、正常語速）。
 */
export function loadSettings() {
  const data = readJson(KEYS.settings);
  return {
    theme: data && ['system', 'light', 'dark'].includes(data.theme) ? data.theme : 'system',
    speech: data && typeof data.speech === 'boolean' ? data.speech : true,
    voice: data && typeof data.voice === 'string' ? data.voice : '',
    rate: data && data.rate === 'slow' ? 'slow' : 'normal',
  };
}

/**
 * 寫入設定。
 * @param {{theme: string, speech: boolean, voice: string, rate: string}} settings 設定。
 */
export function saveSettings(settings) {
  writeJson(KEYS.settings, settings);
}
