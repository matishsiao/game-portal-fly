// 求知祭壇（純邏輯）：每趟兩座祭壇，答一題換一個只在這趟有效的祝福。
// 題目由 app.js 以 examReview.js、study.js 或 quiz.js 產生；這裡只管祭壇的進度、抽出的祝福、祝福效果與中途存檔。

import { ALTAR, BLESSINGS, FLOORS } from './data.js';
import { seededRng } from './rules.js';
import { isValidQuestion } from './quiz.js';
import { isValidStudy } from './study.js';
import { isValidExam } from './examReview.js';

/**
 * 建立一趟探險的祭壇進度。
 * @returns {{done: number[], open: number, phase: 'ask' | 'fix' | 'pick', question: object | null, right: boolean, offers: string[], blessings: string[], used: string[], review: {game: string, prompt: string, subject?: string}[], shield: number}}
 *   用過的樓層、開啟中的樓層（-1 為沒有）、階段（作答、看解說點正解、選祝福）、題目、是否答對、可選的祝福、
 *   已得到的祝福、這趟出過的題目、結算時提示複習的題目、守護剩下的護盾。
 */
export function newAltar() {
  return { done: [], open: -1, phase: 'ask', question: null, right: false, offers: [], blessings: [], used: [], review: [], shield: 0 };
}

/**
 * 這一層祭壇專用的亂數：同一趟同一層固定，重新整理也抽到相同的結果。
 * @param {object} w 探險。
 * @param {number} salt 用途（題目、祝福各用一個）。
 * @returns {() => number} 亂數函式。
 */
export function altarRng(w, salt) {
  return seededRng((w.seed + w.floorIndex * 7919 + salt * 104729 + 13) >>> 0);
}

/**
 * 是否已有某個祝福。
 * @param {object} w 探險。
 * @param {string} id 祝福代碼。
 * @returns {boolean} 有時為 true。
 */
export function hasBlessing(w, id) {
  return w.altar.blessings.includes(id);
}

/**
 * 這一層還沒用過的祭壇。
 * @param {object} w 探險。
 * @returns {{x: number, y: number} | null} 位置；沒有或已用過時為 null。
 */
export function readyAltar(w) {
  return w.floor.altar && !w.altar.done.includes(w.floorIndex) ? w.floor.altar : null;
}

/**
 * 玩家是否站在還沒用過的祭壇旁邊（可以翻開書）。
 * @param {object} w 探險。
 * @returns {boolean} 可以時為 true。
 */
export function nearAltar(w) {
  const a = readyAltar(w);
  return !!a && w.altar.open < 0 && w.player.hp > 0 && !w.leaving && Math.hypot(a.x - w.player.x, a.y - w.player.y) <= ALTAR.reach;
}

/**
 * 翻開祭壇的書：世界停住，直到選完祝福。
 * @param {object} w 探險（會被修改）。
 * @returns {boolean} 有翻開時為 true。
 */
export function openAltar(w) {
  if (!nearAltar(w)) return false;
  Object.assign(w.altar, { open: w.floorIndex, phase: 'ask', question: null, right: false, offers: [] });
  return true;
}

/**
 * 抽出這座祭壇可選的祝福：答對 3 張、答錯 2 張，不出已有的祝福；同一座祭壇固定抽到相同的牌。
 * @param {object} w 探險。
 * @param {boolean} right 是否答對。
 * @returns {string[]} 祝福代碼。
 */
function drawOffers(w, right) {
  const rng = altarRng(w, 2);
  const pool = Object.keys(BLESSINGS).filter((id) => !hasBlessing(w, id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, right ? ALTAR.right : ALTAR.wrong);
}

/**
 * 放入題目並記為這趟出過（同一座祭壇只放一次，不能換題）。
 * @param {object} w 探險（會被修改）。
 * @param {object} question 題目。
 * @returns {object} 這座祭壇的題目。
 */
export function setAltarQuestion(w, question) {
  const a = w.altar;
  if (!a.question) {
    a.question = question;
    a.used.push(question.key);
  }
  return a.question;
}

/**
 * 回答祭壇的題目：答對直接選祝福；答錯先看解說並點正解（這時再選別的都不算）。
 * @param {object} w 探險（會被修改）。
 * @param {number} k 選項位置。
 * @returns {boolean} 有接受這次點選時為 true。
 */
export function answerAltar(w, k) {
  const a = w.altar;
  const q = a.question;
  if (a.open < 0 || !q || a.phase === 'pick' || !Number.isInteger(k) || k < 0 || k >= q.options.length) return false;
  const right = k === q.answer;
  if (a.phase === 'ask') {
    a.right = right;
    if (!right) {
      a.phase = 'fix';
      if (q.kind === 'study') a.review.push({ game: q.game, prompt: q.prompt });
      else if (q.kind === 'exam') a.review.push({ game: 'exam', subject: q.subject, prompt: q.prompt });
      return true;
    }
  } else if (!right) return false;
  a.phase = 'pick';
  a.offers = drawOffers(w, a.right);
  return true;
}

/**
 * 選一個祝福：立即生效，祭壇用完，世界恢復推進；玩家短暫不會受傷，有時間把手指放回按鈕。
 * @param {object} w 探險（會被修改）。
 * @param {string} id 祝福代碼。
 * @returns {boolean} 有選到時為 true；不在可選的牌中或已選過時為 false。
 */
export function chooseBlessing(w, id) {
  const a = w.altar;
  if (a.open < 0 || a.phase !== 'pick' || !a.offers.includes(id) || hasBlessing(w, id) || a.blessings.length >= ALTAR.max) return false;
  a.blessings.push(id);
  a.done.push(a.open);
  Object.assign(a, { open: -1, phase: 'ask', question: null, right: false, offers: [] });
  w.player.invuln = Math.max(w.player.invuln, ALTAR.grace);
  return true;
}

/**
 * 進入新樓層：有「守護」時補滿祝福的護盾（不累加）。
 * @param {object} w 探險（會被修改）。
 */
export function enterFloor(w) {
  if (hasBlessing(w, 'guard')) w.altar.shield = Math.round(w.player.maxHp * BLESSINGS.guard.value);
}

/**
 * 守護的護盾吸收傷害。
 * @param {object} w 探險（會被修改）。
 * @param {number} dmg 傷害。
 * @returns {number} 剩下的傷害。
 */
export function absorbDamage(w, dmg) {
  const used = Math.min(w.altar.shield, dmg);
  w.altar.shield -= used;
  return dmg - used;
}

/**
 * 閃避的冷卻（秒）：疾風會縮短，但不低於下限。
 * @param {object} w 探險。
 * @param {number} base 計入被動技能後的冷卻。
 * @returns {number} 秒。
 */
export function dodgeCooldown(w, base) {
  return hasBlessing(w, 'gale') ? Math.min(base, Math.max(ALTAR.dodgeMin, base * (1 - BLESSINGS.gale.value))) : base;
}

/**
 * 甘露讓回復藥水多回復的比例；Boss 層較少，避免靠喝藥水硬撐。
 * @param {object} w 探險。
 * @returns {number} 最大 HP 的比例。
 */
export function nectarBonus(w) {
  if (!hasBlessing(w, 'nectar')) return 0;
  return w.floorIndex >= FLOORS ? BLESSINGS.nectar.boss : BLESSINGS.nectar.value;
}

/**
 * 存檔用的祭壇進度。
 * @param {object} w 探險。
 * @returns {object} 可存成 JSON 的資料（safe 為選完祝福後剩下的不受傷時間）。
 */
export function packAltar(w) {
  return { ...w.altar, safe: Math.min(ALTAR.grace, Math.max(0, w.player.invuln)) };
}

/**
 * 由存檔恢復祭壇進度；沒有資料（舊存檔）或格式不對的欄位使用初始值，開啟中的祭壇一定能繼續完成。
 * @param {object} w 探險（會被修改，樓層與玩家須已恢復）。
 * @param {any} data packAltar() 的結果。
 */
export function restoreAltar(w, data) {
  w.altar = newAltar();
  if (!data || typeof data !== 'object') return;
  const a = w.altar;
  // 陣列欄位：不是陣列時視為空白，只留下合格的項目。
  const list = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
  a.done = [...new Set(list(data.done, (f) => ALTAR.floors.includes(f)))];
  a.blessings = [...new Set(list(data.blessings, (id) => Object.hasOwn(BLESSINGS, id)))].slice(0, ALTAR.max);
  a.used = list(data.used, (k) => typeof k === 'string');
  a.review = list(data.review, (r) => !!r && typeof r.game === 'string' && typeof r.prompt === 'string');
  // 護盾不超過剛進樓層時的量。
  if (hasBlessing(w, 'guard') && Number.isFinite(data.shield)) a.shield = Math.max(0, Math.min(Math.round(w.player.maxHp * BLESSINGS.guard.value), data.shield));
  if (Number.isFinite(data.safe)) w.player.invuln = Math.max(w.player.invuln, Math.min(ALTAR.grace, data.safe));
  if (data.open !== w.floorIndex || !readyAltar(w) || a.blessings.length >= ALTAR.max) return;
  a.open = data.open;
  a.right = data.right === true;
  a.question = isValidStudy(data.question) || isValidQuestion(data.question) || isValidExam(data.question) ? data.question : null;
  // 題目損毀：還沒作答就重新出題，已作答就直接選祝福。
  a.phase = data.phase === 'pick' || (data.phase === 'fix' && !a.question) ? 'pick' : data.phase === 'fix' ? 'fix' : 'ask';
  if (a.phase === 'pick') a.offers = drawOffers(w, a.right);
}
