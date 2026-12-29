// 評量的規則（純邏輯）：建立一份評量、四種題型的作答與檢查、解題重點、分關與星星、模擬考交卷、訂正關、結果摘要與存檔驗證。

import { TRY, isPass } from './learnReward.js';
import { HINTS_PER_8, MOCK_TIME, REVEAL_AFTER } from './exam/config.js';
import { entryText, judgeNumber, pressKey, pressSlash, sameValue } from './exam/number.js';
import { shuffle } from './exam/pick.js';

/** 存檔格式版本。 */
export const SAVE_VERSION = 1;

/** 每題的解題重點段數。 */
export const KEY_COUNT = 2;

/** 難度代碼（共用代碼）與顯示名稱。 */
export const DIFFICULTIES = { easy: '簡單', medium: '中等', hard: '困難', expert: '專家' };

/** 難度代碼（依難度由低到高）。 */
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES);

/** 模式代碼：闖關、模擬考、錯題複習。 */
export const MODES = ['quest', 'mock', 'review'];

/**
 * 題目中需要打亂順序的元素個數（填數字題為 0）。
 * @param {object} q 題目。
 * @returns {number} 個數。
 */
export function partCount(q) {
  return (q.type === 'choice' ? q.options : q.type === 'order' ? q.items : q.type === 'sort' ? q.cards : []).length;
}

/**
 * 打亂後的顯示順序；排序題不會剛好排成正確順序，否則照著點就對了。
 * @param {object} q 題目。
 * @param {number} n 元素個數。
 * @param {() => number} rng 亂數產生器。
 * @returns {number[]} order[顯示位置] ＝ 資料中的索引。
 */
function shownOrder(q, n, rng) {
  const order = shuffle([...Array(n).keys()], rng);
  return q.type === 'order' && order.every((v, i) => v === i) ? [...order.slice(1), order[0]] : order;
}

/**
 * 建立一題的作答紀錄。
 * @param {object} q 題目。
 * @param {() => number} rng 亂數產生器。
 * @returns {object} 作答紀錄。
 */
function newItem(q, rng) {
  const n = partCount(q);
  const placed = q.type === 'order' || q.type === 'sort';
  return {
    id: q.id,
    type: q.type,
    // 顯示順序：order[顯示位置] ＝ 資料中的索引。
    order: shownOrder(q, n, rng),
    done: false,
    /** 第一次作答的結果：null 為還沒作答。 */
    first: null,
    mistakes: 0,
    keysShown: 0,
    hintUsed: false,
    // 選擇題：選過的顯示位置；填數字題：答錯過的答案字串。
    picked: [],
    // 排序題：place[格子] ＝ 項目的顯示位置；分類題：place[卡片] ＝ 類別；-1 為空。
    place: placed ? new Array(n).fill(-1) : [],
    locked: placed ? new Array(n).fill(false) : [],
    lastWrong: [],
    // 填數字題的輸入格 [整數或小數, 分子, 分母] 與目前的格子。
    entry: q.type === 'number' ? ['', '', ''] : [],
    field: 0,
  };
}

/**
 * 建立一份評量。
 * @param {object} options 選項。
 * @param {string} options.difficulty 難度代碼（錯題複習為最多題的難度）。
 * @param {string} options.mode 模式代碼。
 * @param {string | null} options.subject 科目代碼；錯題複習為 null。
 * @param {string | null} options.level 學習階段或年級；錯題複習為 null。
 * @param {string[]} options.scopes 勾選的範圍。
 * @param {number} options.size 選的題數。
 * @param {boolean} [options.timed] 模擬考是否計時。
 * @param {string[]} options.ids 題目 id（依出題順序）。
 * @param {number[]} options.stages 各關題數。
 * @param {(id: string) => object | null} options.lookup 由 id 取得題目。
 * @param {number} options.now 開始時間（毫秒），也是這份評量的代碼。
 * @param {() => number} [options.rng] 亂數產生器。
 * @returns {object} 遊戲狀態（即存檔內容）。
 */
export function createGame({ difficulty, mode, subject, level, scopes, size, timed = false, ids, stages, lookup, now, rng = Math.random }) {
  return {
    v: SAVE_VERSION,
    id: now,
    difficulty,
    mode,
    subject,
    level,
    scopes: scopes.slice(),
    size,
    limitMs: mode === 'mock' && timed ? ids.length * MOCK_TIME.perQuestion : null,
    stages: mode === 'mock' ? [ids.length] : stages.slice(),
    items: ids.map((id) => newItem(lookup(id), rng)),
    index: 0,
    phase: 'play',
    submitted: false,
    fix: null,
    fixIndex: 0,
    hintLimit: mode === 'mock' ? 0 : Math.ceil(ids.length / 8) * HINTS_PER_8,
    hintsUsed: 0,
    mistakes: 0,
    elapsedMs: 0,
    touched: false,
    completed: false,
  };
}

/**
 * 是否整份完成（含訂正）。
 * @param {object} state 遊戲狀態。
 * @returns {boolean} 完成時為 true。
 */
export function isOver(state) {
  return state.phase === 'done';
}

/**
 * 是否正在作答模擬考（還沒交卷）。
 * @param {object} state 遊戲狀態。
 * @returns {boolean} 作答中為 true。
 */
export function inMock(state) {
  return state.mode === 'mock' && !state.submitted;
}

/**
 * 目前這一題的作答紀錄。
 * @param {object} state 遊戲狀態。
 * @returns {object | null} 作答紀錄；關卡都做完但還沒進訂正關，或已完成時為 null。
 */
export function currentItem(state) {
  return (state.phase === 'fix' ? state.fix[state.fixIndex] : state.phase === 'play' ? state.items[state.index] : null) || null;
}

/**
 * 剩餘的解題重點次數；訂正關不限次數。
 * @param {object} state 遊戲狀態。
 * @returns {number} 剩餘次數（訂正關為 Infinity）。
 */
export function hintsLeft(state) {
  return state.phase === 'fix' ? Infinity : Math.max(0, state.hintLimit - state.hintsUsed);
}

/**
 * 記一次答錯，並依題型自動顯示下一段解題重點（不扣次數）。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {object} item 作答紀錄（會被修改）。
 * @param {boolean} auto 是否顯示下一段解題重點。
 */
function addMistake(state, item, auto) {
  if (state.phase === 'play') state.mistakes++;
  item.mistakes++;
  item.first ??= 'wrong';
  if (auto && item.keysShown < KEY_COUNT) item.keysShown++;
}

/**
 * 記一題答對。
 * @param {object} item 作答紀錄（會被修改）。
 * @returns {{result: 'correct'}} 結果。
 */
function solve(item) {
  item.done = true;
  item.first ??= 'ok';
  item.lastWrong = [];
  return { result: 'correct' };
}

/**
 * 選擇題：點選一個選項。模擬考只記下選擇，可以更換。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} slot 顯示位置。
 * @param {object} q 題目。
 * @returns {{result: 'correct' | 'wrong' | 'saved' | 'ignored'}} 結果。
 */
export function choose(state, slot, q) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'choice' || !(slot in item.order)) return { result: 'ignored' };
  if (inMock(state)) {
    item.picked = [slot];
    state.touched = true;
    return { result: 'saved' };
  }
  if (item.picked.includes(slot)) return { result: 'ignored' };
  state.touched = true;
  item.picked.push(slot);
  if (item.order[slot] === q.answer) return solve(item);
  // 第 1 次答錯先看選項的「想一想」，第 2 次起加上解題重點。
  addMistake(state, item, item.mistakes >= 1);
  return { result: 'wrong' };
}

/**
 * 排序題：把一個項目放進第一個空格。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} display 項目的顯示位置。
 * @returns {boolean} 是否放入。
 */
export function placeOrder(state, display) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'order' || item.place.includes(display) || !(display in item.order)) return false;
  const slot = item.place.indexOf(-1);
  if (slot < 0) return false;
  item.place[slot] = display;
  item.lastWrong = [];
  state.touched = true;
  return true;
}

/**
 * 分類題：把一張卡片放進某個類別。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} card 卡片的顯示位置。
 * @param {number} bin 類別索引。
 * @param {object} q 題目。
 * @returns {boolean} 是否放入。
 */
export function placeSort(state, card, bin, q) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'sort' || !(card in item.order) || item.locked[card] || !(bin in q.bins)) return false;
  item.place[card] = bin;
  item.lastWrong = item.lastWrong.filter((c) => c !== card);
  state.touched = true;
  return true;
}

/**
 * 把放好的項目或卡片取回（已鎖定的不能取回）。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} i 排序題的格子或分類題的卡片。
 * @returns {boolean} 是否取回。
 */
export function unplace(state, i) {
  const item = currentItem(state);
  if (!item || item.done || item.locked[i] || !(item.place[i] >= 0)) return false;
  item.place[i] = -1;
  return true;
}

/**
 * 填數字題：在目前的格子按一個鍵。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {string} key `0`～`9`、`.`、`back`、`clear`。
 * @param {object} q 題目。
 * @returns {boolean} 是否有變化。
 */
export function typeKey(state, key, q) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'number') return false;
  const next = pressKey(item.entry, item.field, key, q.input);
  if (!next) return false;
  item.entry = next;
  if (key === 'clear') item.field = 0;
  state.touched = true;
  return true;
}

/**
 * 填數字題：切換輸入格（0 整數、1 分子、2 分母）。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} field 格子。
 * @param {object} q 題目。
 * @returns {boolean} 是否切換。
 */
export function setField(state, field, q) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'number' || q.input !== 'fraction' || ![0, 1, 2].includes(field)) return false;
  item.field = field;
  return true;
}

/**
 * 分數題：實體鍵盤的「/」，換到分母（只填了整數格時，把它當成分子）。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {object} q 題目。
 * @returns {boolean} 是否有變化。
 */
export function typeSlash(state, q) {
  const item = currentItem(state);
  if (!item || item.done || item.type !== 'number' || q.input !== 'fraction') return false;
  Object.assign(item, pressSlash(item.entry, item.field));
  return true;
}

/**
 * 是否已經填好，可以檢查（模擬考用來判斷是否作答）。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {boolean} 填好時為 true。
 */
export function isAnswered(item, q) {
  if (item.type === 'choice') return item.picked.length > 0;
  if (item.type === 'number') return entryText(item.entry, q.input) !== null;
  return item.place.every((p) => p >= 0);
}

/**
 * 排序題或分類題中放錯的位置。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {number[]} 排序題的格子或分類題的卡片。
 */
function wrongPlaces(item, q) {
  // 排序題：第 i 格的項目在資料中的索引必須是 i；分類題：第 i 張卡放的類別必須是它的 bin。
  return item.place.flatMap((p, i) => ((item.type === 'order' ? item.order[p] === i : q.cards[item.order[i]].bin === p) ? [] : [i]));
}

/**
 * 檢查排序題、分類題或填數字題。排序與分類答對的鎖定、答錯的退回；每次有錯只算 1 次答錯。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {object} q 題目。
 * @returns {{result: 'correct' | 'wrong' | 'form' | 'same' | 'ignored', wrong?: number[]}} 結果；form 為還沒約分，same 為剛剛已經試過的答案。
 */
export function check(state, q) {
  const item = currentItem(state);
  if (!item || item.done || inMock(state) || item.type === 'choice' || !isAnswered(item, q)) return { result: 'ignored' };
  state.touched = true;
  if (item.type === 'number') {
    const answer = entryText(item.entry, q.input);
    const r = judgeNumber(q, answer);
    if (r === 'form') return { result: 'form' };
    if (r === 'correct') return solve(item);
    if (item.picked.some((p) => sameValue(p, answer))) return { result: 'same' };
    item.picked.push(answer);
    addMistake(state, item, !(q.wrong || []).some((w) => sameValue(w.value, answer)));
    return { result: 'wrong' };
  }
  const wrong = wrongPlaces(item, q);
  item.place.forEach((_, i) => {
    if (!wrong.includes(i)) item.locked[i] = true;
  });
  if (!wrong.length) return solve(item);
  for (const i of wrong) item.place[i] = -1;
  item.lastWrong = wrong;
  // 分類題只看各卡片的提示；排序題每次答錯都加上解題重點。
  addMistake(state, item, item.type === 'order');
  return { result: 'wrong', wrong };
}

/**
 * 填數字題是否可以看答案（答錯夠多次）。
 * @param {object} item 作答紀錄。
 * @returns {boolean} 可以時為 true。
 */
export function canReveal(item) {
  return item.type === 'number' && !item.done && item.mistakes >= REVEAL_AFTER;
}

/**
 * 填數字題：看答案並結束這一題（第一次作答已記為答錯）。
 * @param {object} state 遊戲狀態（會被修改）。
 * @returns {boolean} 是否顯示答案。
 */
export function reveal(state) {
  const item = currentItem(state);
  if (!item || !canReveal(item)) return false;
  item.done = true;
  return true;
}

/**
 * 主動查看下一段解題重點。
 * @param {object} state 遊戲狀態（會被修改）。
 * @returns {'shown' | 'no-quota' | 'all-shown' | 'ignored'} 結果。
 */
export function showKey(state) {
  const item = currentItem(state);
  if (!item || item.done || inMock(state)) return 'ignored';
  if (item.keysShown >= KEY_COUNT) return 'all-shown';
  if (hintsLeft(state) === 0) return 'no-quota';
  state.touched = true;
  item.keysShown++;
  item.hintUsed = true;
  if (state.phase === 'play') state.hintsUsed++;
  return 'shown';
}

/**
 * 進入下一題（目前這題答對後才有效）。
 * 訂正關又答錯的題目，重新打亂後排到最後再出現一次；全部弄懂即完成。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {(id: string) => object | null} lookup 由 id 取得題目。
 * @param {() => number} [rng] 亂數產生器。
 * @returns {null | 'next' | 'stage' | 'play' | 'done'} next 為下一題；stage 為完成一關；play 為全部關卡完成（接著訂正）；done 為整份完成。
 */
export function nextQuestion(state, lookup, rng = Math.random) {
  const item = currentItem(state);
  if (!item || !item.done) return null;
  if (state.phase === 'fix') {
    if (item.first === 'wrong') state.fix.push(newItem(lookup(item.id), rng));
    state.fixIndex++;
    return state.fixIndex < state.fix.length ? 'next' : finish(state);
  }
  const before = stageAt(state);
  state.index++;
  if (state.index >= state.items.length) return wrongItems(state).length ? 'play' : finish(state);
  return stageAt(state) !== before ? 'stage' : 'next';
}

/**
 * 標記整份完成。
 * @param {object} state 遊戲狀態（會被修改）。
 * @returns {'done'} 完成。
 */
function finish(state) {
  state.phase = 'done';
  state.completed = true;
  return 'done';
}

/**
 * 某個題號在第幾關（從 0 起算）；關卡都做完時為關卡數。
 * @param {object} state 遊戲狀態。
 * @param {number} [index] 題號；預設為目前題號。
 * @returns {number} 關卡索引。
 */
export function stageAt(state, index = state.index) {
  let end = 0;
  for (let i = 0; i < state.stages.length; i++) {
    end += state.stages[i];
    if (index < end) return i;
  }
  return state.stages.length;
}

/**
 * 某一關的題目。
 * @param {object} state 遊戲狀態。
 * @param {number} stage 關卡索引。
 * @returns {object[]} 作答紀錄。
 */
export function stageItems(state, stage) {
  const start = state.stages.slice(0, stage).reduce((a, b) => a + b, 0);
  return state.items.slice(start, start + state.stages[stage]);
}

/**
 * 星星數：沒有答錯 3 顆、第一次答對達標 2 顆、其餘 1 顆。
 * @param {object[]} items 作答紀錄。
 * @returns {number} 1～3。
 */
export function starsOf(items) {
  const correct = items.filter((it) => it.first === 'ok').length;
  if (correct === items.length) return 3;
  return isPass({ correct, total: items.length }) ? 2 : 1;
}

/**
 * 模擬考換到某一題。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {number} index 題號。
 * @returns {boolean} 是否換題。
 */
export function goTo(state, index) {
  if (!inMock(state) || !(index in state.items) || index === state.index) return false;
  state.index = index;
  return true;
}

/**
 * 模擬考交卷：每題判定一次，沒作答的算答錯。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {(id: string) => object | null} lookup 由 id 取得題目。
 * @returns {boolean} 是否交卷。
 */
export function submitMock(state, lookup) {
  if (!inMock(state)) return false;
  for (const item of state.items) {
    const q = lookup(item.id);
    let ok = isAnswered(item, q);
    if (ok) {
      if (item.type === 'choice') ok = item.order[item.picked[0]] === q.answer;
      else if (item.type === 'number') ok = judgeNumber(q, entryText(item.entry, q.input)) === 'correct';
      else ok = !wrongPlaces(item, q).length;
    }
    item.done = true;
    item.first = ok ? 'ok' : 'wrong';
    if (!ok) {
      item.mistakes = 1;
      state.mistakes++;
    }
  }
  state.submitted = true;
  state.touched = true;
  state.index = state.items.length;
  if (!wrongItems(state).length) finish(state);
  return true;
}

/**
 * 第一次答錯的題目。
 * @param {object} state 遊戲狀態。
 * @returns {object[]} 作答紀錄。
 */
export function wrongItems(state) {
  return state.items.filter((it) => it.first === 'wrong');
}

/**
 * 是否可以進訂正關（關卡都完成，而且有答錯的題目）。
 * @param {object} state 遊戲狀態。
 * @returns {boolean} 可以時為 true。
 */
export function canFix(state) {
  return state.phase === 'play' && state.index >= state.items.length && wrongItems(state).length > 0;
}

/**
 * 開始訂正關：第一次答錯的題目重新打亂選項。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {(id: string) => object | null} lookup 由 id 取得題目。
 * @param {() => number} [rng] 亂數產生器。
 * @returns {boolean} 是否開始。
 */
export function startFix(state, lookup, rng = Math.random) {
  if (!canFix(state)) return false;
  state.fix = wrongItems(state).map((it) => newItem(lookup(it.id), rng));
  state.fixIndex = 0;
  state.phase = 'fix';
  return true;
}

/**
 * 訂正關的進度。
 * @param {object} state 遊戲狀態。
 * @returns {{done: number, total: number}} 已弄懂的題數與要訂正的題數。
 */
export function fixProgress(state) {
  const total = wrongItems(state).length;
  return { done: state.phase === 'done' ? total : (state.fix || []).filter((it) => it.done && it.first === 'ok').length, total };
}

/**
 * 已有結果的題目（第一次作答），依題號順序。
 * @param {object} state 遊戲狀態。
 * @returns {{id: string, level: number}[]} 題目 id 與結果等級（見 learnReward.js 的 TRY）。
 */
export function triesOf(state) {
  return state.items.filter((it) => it.first).map((it) => ({ id: it.id, level: it.first === 'wrong' ? TRY.MISS : it.hintUsed ? TRY.HINT : TRY.CLEAN }));
}

/**
 * 第一次作答的成績。
 * @param {object} state 遊戲狀態。
 * @returns {{correct: number, total: number}} 第一次就答對的題數與總題數。
 */
export function firstTryScore(state) {
  return { correct: state.items.filter((it) => it.first === 'ok').length, total: state.items.length };
}

/**
 * 是否全對：沒有答錯，也沒有看解題重點。
 * @param {object} state 遊戲狀態。
 * @returns {boolean} 全對時為 true。
 */
export function isPerfect(state) {
  return state.items.every((it) => it.first === 'ok' && !it.hintUsed);
}

/**
 * 各範圍第一次作答的結果（結果頁與家長頁用）。
 * @param {object} state 遊戲狀態。
 * @param {(id: string) => object | null} lookup 由 id 取得題目。
 * @returns {{subject: string, scope: string, correct: number, total: number}[]} 依出現順序。
 */
export function scopeResults(state, lookup) {
  const out = new Map();
  for (const it of state.items) {
    const q = lookup(it.id);
    const key = `${q.subjectId}/${q.scope}`;
    if (!out.has(key)) out.set(key, { subject: q.subjectId, scope: q.scope, correct: 0, total: 0 });
    out.get(key).total++;
    if (it.first === 'ok') out.get(key).correct++;
  }
  return [...out.values()];
}

/**
 * 驗證一題的作答紀錄。
 * @param {any} it 作答紀錄。
 * @param {(id: string) => object | null} lookup 由 id 取得題目。
 * @returns {boolean} 合法時為 true。
 */
function isValidItem(it, lookup) {
  const q = it && lookup(it.id);
  if (!q || it.type !== q.type) return false;
  const n = partCount(q);
  const count = (v) => Number.isInteger(v) && v >= 0;
  if (![it.order, it.picked, it.place, it.locked, it.lastWrong, it.entry].every(Array.isArray)) return false;
  if (it.order.length !== n || ![...Array(n).keys()].every((i) => it.order.includes(i))) return false;
  if (typeof it.done !== 'boolean' || typeof it.hintUsed !== 'boolean' || ![null, 'ok', 'wrong'].includes(it.first)) return false;
  if (!count(it.mistakes) || !count(it.keysShown) || it.keysShown > KEY_COUNT) return false;
  // 完成的題目一定有第一次作答的結果；第一次就答對的題目沒有答錯次數。
  if ((it.done && !it.first) || (it.first === 'wrong') !== it.mistakes > 0) return false;
  if (q.type === 'number') return it.entry.length === 3 && it.entry.every((e) => typeof e === 'string' && /^[\d.]*$/.test(e)) && [0, 1, 2].includes(it.field) && it.picked.every((p) => typeof p === 'string');
  if (q.type === 'choice') return new Set(it.picked).size === it.picked.length && it.picked.every((p) => count(p) && p < n);
  const max = q.type === 'order' ? n : q.bins.length;
  if (it.place.length !== n || it.locked.length !== n || it.place.some((p) => !Number.isInteger(p) || p < -1 || p >= max)) return false;
  const used = it.place.filter((p) => p >= 0);
  if (q.type === 'order' && new Set(used).size !== used.length) return false;
  return it.lastWrong.every((p) => count(p) && p < n) && it.locked.every((l, i) => typeof l === 'boolean' && (!l || it.place[i] >= 0));
}

/**
 * 驗證存檔；版本不符、題目不存在、資料不完整或彼此矛盾時視為損毀。
 * @param {any} data 存檔內容。
 * @param {(id: string) => object | null} lookup 由題目 id 取得題目。
 * @returns {boolean} 合法時為 true。
 */
export function isValidSave(data, lookup) {
  if (!data || typeof data !== 'object' || data.v !== SAVE_VERSION || !Number.isFinite(data.id) || !DIFFICULTIES[data.difficulty] || !MODES.includes(data.mode)) return false;
  const count = (v) => Number.isInteger(v) && v >= 0;
  const { items, stages, fix } = data;
  if (!Array.isArray(items) || !items.length || !items.every((it) => isValidItem(it, lookup))) return false;
  if (!Array.isArray(stages) || !stages.every((n) => count(n) && n > 0) || stages.reduce((a, b) => a + b, 0) !== items.length) return false;
  if (!Array.isArray(data.scopes) || !data.scopes.every((s) => typeof s === 'string') || !count(data.size)) return false;
  if (data.mode !== 'review' && (typeof data.subject !== 'string' || typeof data.level !== 'string')) return false;
  if (!count(data.index) || data.index > items.length || !count(data.mistakes) || !count(data.hintsUsed) || !count(data.hintLimit) || data.hintsUsed > data.hintLimit) return false;
  if (!Number.isFinite(data.elapsedMs) || data.elapsedMs < 0 || data.completed || typeof data.submitted !== 'boolean') return false;
  if (data.limitMs !== null && !(Number.isFinite(data.limitMs) && data.limitMs > 0)) return false;
  if (inMock(data)) return data.phase === 'play' && data.index < items.length && items.every((it) => !it.done && !it.first);
  if (!items.every((it, i) => (i < data.index ? it.done : i === data.index || !it.first))) return false;
  if (data.phase === 'play') return data.index < items.length || wrongItems(data).length > 0;
  if (data.phase !== 'fix' || data.index !== items.length || !Array.isArray(fix) || !fix.every((it) => isValidItem(it, lookup))) return false;
  return count(data.fixIndex) && data.fixIndex < fix.length && fix.every((it, i) => (i < data.fixIndex ? it.done : i === data.fixIndex || !it.first));
}
