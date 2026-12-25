// 看破與破綻（純邏輯）：看準 Boss 的預警再閃開算一次看破，累積後 Boss 露出破綻並出一題，答對使出重擊。
// 題目由 app.js 以 quiz.js 產生；這裡只管判定、暫停等待作答、重擊與中途存檔。

import { AREA_KEYS, BREAK } from './data.js';
import { isValidQuestion } from './quiz.js';

/** 翻滾的無敵時間（秒）：這段時間內命中的招式算是用翻滾閃開。 */
const ROLL_SAFE = 0.3;

/**
 * 這一區需要幾次看破才會打出破綻。
 * @param {string} area 區域代碼。
 * @returns {number} 次數。
 */
export function breakNeed(area) {
  return BREAK.need[Math.min(BREAK.need.length - 1, AREA_KEYS.indexOf(area))];
}

/**
 * 這一區 Boss 的血量加成（天空之城以後，抵銷破綻新增的傷害）。
 * @param {string} area 區域代碼。
 * @returns {number} 倍率。
 */
export function breakHp(area) {
  return AREA_KEYS.indexOf(area) >= BREAK.late ? BREAK.hp : 1;
}

/**
 * 建立一趟探險的看破進度。
 * @returns {{gauge: number, count: number, at: number, down: number, asking: boolean, strike: boolean, question: object | null, used: string[], dash: object | null}}
 *   目前的看破次數、已打出的破綻次數、上次看破的時間、破綻剩餘秒數、是否等待作答、是否要使出重擊、目前的題目、這趟出過的題目、正在判定的衝撞。
 */
export function newBreak() {
  return { gauge: 0, count: 0, at: -9, down: 0, asking: false, strike: false, question: null, used: [], dash: null };
}

/**
 * 是否還能累積看破（這一場的破綻還沒用完）。
 * @param {object} w 探險。
 * @returns {boolean} 可以時為 true。
 */
export function canRead(w) {
  return !!w.brk && w.brk.count < BREAK.max;
}

/**
 * 玩家是否正靠翻滾（或衝鋒、後跳）閃避。
 * @param {object} w 探險。
 * @returns {boolean} 閃避中為 true。
 */
function rolling(w) {
  return w.player.dodgeT > 0 || w.elapsed - w.player.rolledAt <= ROLL_SAFE;
}

/**
 * 倒數中的預警：命中前 0.5 秒內玩家還站在範圍裡時記下時間（會修改預警）。
 * @param {object} w 探險。
 * @param {object} tg 預警。
 */
export function readWarning(w, tg) {
  if (!tg.boss || tg.hidden || !(tg.dmg || tg.dash) || tg.t > BREAK.window || tg.seenAt !== undefined) return;
  if (w.inShape(tg, w.player.x, w.player.y, w.player.r)) tg.seenAt = w.elapsed;
}

/**
 * 預警時間到：剛才還站在範圍裡、現在沒被打到（已離開範圍，或正在翻滾）就算看破。衝撞要等 Boss 衝完才判定。
 * @param {object} w 探險。
 * @param {object} tg 預警。
 */
export function judgeWarning(w, tg) {
  if (!tg.boss || tg.hidden) return;
  if (tg.dash) w.brk.dash = { tg, moved: false, rolled: false };
  else if (tg.dmg) judge(w, tg, rolling(w));
}

/**
 * 判定是否看破，成立時累積一次（每秒最多一次）。
 * @param {object} w 探險。
 * @param {object} tg 預警。
 * @param {boolean} rolled 是否靠翻滾閃過。
 */
function judge(w, tg, rolled) {
  const b = w.brk;
  const p = w.player;
  if (tg.seenAt === undefined || p.hp <= 0 || p.hitAt >= tg.seenAt || !canRead(w) || b.gauge >= breakNeed(w.area)) return;
  if ((!rolled && w.inShape(tg, p.x, p.y, p.r)) || w.elapsed - b.at < BREAK.every) return;
  b.at = w.elapsed;
  b.gauge++;
  w.effect('text', p.x, p.y - 2, { text: '看破！', color: '#ffe14d', big: true });
  w.events.push({ type: 'read', gauge: b.gauge });
}

/**
 * 判定進行中的衝撞：衝撞期間玩家站在路線上或翻滾都記下來，Boss 衝完時判定是否看破。
 * @param {object} w 探險。
 * @param {object} m Boss。
 */
function stepDash(w, m) {
  const d = w.brk.dash;
  if (m.state === 'dash') {
    d.moved = true;
    // Boss 衝到身邊時正在翻滾，算是翻滾閃過。
    if (Math.hypot(m.x - w.player.x, m.y - w.player.y) < m.r + w.player.r + 0.3 && rolling(w)) d.rolled = true;
  }
  if (m.state === 'dash' || (m.state === 'charge' && !d.moved)) {
    if (d.tg.seenAt === undefined && w.inShape(d.tg, w.player.x, w.player.y, w.player.r)) d.tg.seenAt = w.elapsed;
    return;
  }
  w.brk.dash = null;
  if (d.moved) judge(w, d.tg, d.rolled);
}

/**
 * 每個時間步結束時：倒數破綻時間、使出答對的重擊、判定衝撞，看破集滿時打出破綻。
 * Boss 消失或正在回復時先不打出破綻，等牠現身或回復結束。
 * @param {object} w 探險（會被修改）。
 * @param {number} dt 秒。
 */
export function stepBreak(w, dt) {
  const b = w.brk;
  if (b.down > 0) b.down = Math.max(0, b.down - dt);
  const m = w.boss();
  if (!m) {
    b.down = 0;
    b.strike = false;
    b.dash = null;
    return;
  }
  if (b.strike) {
    b.strike = false;
    heavyStrike(w, m);
    return;
  }
  if (b.dash) stepDash(w, m);
  if (!canRead(w) || b.gauge < breakNeed(w.area) || m.intangible || m.state === 'healing' || w.player.hp <= 0) return;
  // 打出破綻：Boss 停下目前的招式，牠放出的預警與投射物一起消失。
  b.gauge = 0;
  b.count++;
  b.down = BREAK.stun;
  b.asking = true;
  b.question = null;
  b.dash = null;
  m.state = 'move';
  m.cd = Math.max(m.cd, 0.8);
  m.spiral = 0;
  m.volleys = 0;
  m.windUntil = 0;
  m.stun = Math.max(m.stun || 0, BREAK.stun);
  w.telegraphs = w.telegraphs.filter((t) => !t.boss);
  w.projectiles = w.projectiles.filter((pr) => pr.team === 'p' || !pr.boss);
  w.effect('levelup', m.x, m.y - m.r, { text: '破綻！' });
  w.events.push({ type: 'break', name: m.name });
}

/**
 * 弱點重擊：固定扣 Boss 最大 HP 的 8%（不受防禦、爆擊與被動技能影響，也不觸發吸血）。
 * @param {object} w 探險。
 * @param {object} m Boss（會被修改）。
 */
function heavyStrike(w, m) {
  const dmg = Math.round(m.maxHp * BREAK.pct);
  m.hp -= dmg;
  m.hurt = 0.3;
  w.effect('blast', m.x, m.y, { shape: 'circle', r: m.r + 0.8, friendly: true });
  w.effect('text', m.x, m.y - m.r - 1.5, { text: `重擊 ${dmg}！`, color: '#ffb02e', big: true, life: 1.2 });
  w.events.push({ type: 'break-strike', name: m.name });
  if (m.hp <= 0) w.killMonster(m);
}

/**
 * 回答破綻的題目（跳過等同答錯）：世界恢復推進，答對時下一步使出重擊；玩家短暫不會受傷，有時間把手指放回按鈕。
 * 同一題只接受一次。
 * @param {object} w 探險（會被修改）。
 * @param {boolean} correct 是否答對。
 * @returns {boolean} 有等待中的題目並接受時為 true。
 */
export function answerBreak(w, correct) {
  const b = w.brk;
  if (!b || !b.asking) return false;
  b.asking = false;
  b.question = null;
  b.strike = !!correct;
  w.player.invuln = Math.max(w.player.invuln, BREAK.grace);
  return true;
}

/**
 * 存檔用的看破進度。
 * @param {object} w 探險。
 * @returns {object} 可存成 JSON 的資料。
 */
export function packBreak(w) {
  const b = w.brk;
  return { gauge: b.gauge, count: b.count, down: b.down, asking: b.asking, strike: b.strike, question: b.question, used: b.used, safe: b.down > 0 ? Math.max(0, w.player.invuln) : 0 };
}

/**
 * 由存檔恢復看破進度；沒有資料（舊存檔）或格式不對的欄位使用初始值。Boss 已不在時不恢復等待中的題目。
 * @param {object} w 探險（會被修改）。
 * @param {any} data packBreak() 的結果。
 */
export function restoreBreak(w, data) {
  if (!w.brk || !data || typeof data !== 'object') return;
  const b = w.brk;
  // 限制在合理範圍內的數字，不是數字時為 0。
  const num = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  b.gauge = Math.floor(num(data.gauge, breakNeed(w.area)));
  b.count = Math.floor(num(data.count, BREAK.max));
  if (Array.isArray(data.used)) b.used = data.used.filter((k) => typeof k === 'string');
  const m = w.boss();
  if (!m) return;
  b.down = num(data.down, BREAK.stun);
  b.asking = data.asking === true;
  b.strike = data.strike === true && !b.asking;
  b.question = b.asking && isValidQuestion(data.question) ? data.question : null;
  if (b.down > 0) m.stun = b.down;
  w.player.invuln = Math.max(w.player.invuln, num(data.safe, BREAK.grace));
}
