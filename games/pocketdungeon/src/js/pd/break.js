// Boss 的三條血與破綻（純邏輯）：每一條血有一次破綻題。看準預警再閃開可以提早打出破綻，沒有閃也會在這條血快見底時自動露出；答對使出重擊。
// 題目由 app.js 以 quiz.js 或 examReview.js 產生；這裡只管判定、暫停等待作答、重擊與中途存檔。

import { AREA_KEYS, BREAK } from './data.js';
import { isValidQuestion } from './quiz.js';
import { isValidExam } from './examReview.js';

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
 * Boss 目前打到第幾條血（總血量平均分成 BREAK.bars 條）。
 * @param {{hp: number, maxHp: number}} m Boss。
 * @returns {number} 0 起算；0 為第一條（綠）、1 為第二條（橙）、2 為第三條（紅）。
 */
export function barIndex(m) {
  const left = Math.ceil((Math.max(0, m.hp) / m.maxHp) * BREAK.bars - 1e-9);
  return Math.min(BREAK.bars - 1, BREAK.bars - Math.max(1, left));
}

/**
 * 下一次破綻觸發前，Boss 的血量最低只能降到這裡：這條血剩 BREAK.near 的位置。
 * @param {object} w 探險。
 * @param {{maxHp: number}} m Boss。
 * @returns {number} HP；三次破綻都用完（或關閉破綻）時為 0。
 */
function barGate(w, m) {
  if (!w.brk || w.brk.count >= BREAK.bars) return 0;
  return Math.max(1, Math.floor((m.maxHp * (BREAK.bars - 1 - w.brk.count + BREAK.near)) / BREAK.bars));
}

/**
 * 扣怪物的 HP。Boss 的血量不會越過這條血的底部，直到這條的破綻題出過，傷害再高也不會少掉題目；
 * 擋下的傷害仍算進「打斷回復」需要的傷害。
 * @param {object} w 探險。
 * @param {object} m 怪物（會被修改）。
 * @param {number} dmg 傷害。
 */
export function drainHp(w, m, dmg) {
  const floor = m.boss ? Math.min(m.hp, barGate(w, m)) : -Infinity;
  const hp = Math.max(floor, m.hp - dmg);
  if (m.boss && m.state === 'healing') m.healFrom += hp - (m.hp - dmg);
  m.hp = hp;
}

/**
 * 換了一個新的 Boss（復活成進化 Boss）：新的三條血各有一次破綻，出過的題目照樣不重複。
 * @param {object} w 探險（會被修改）。
 */
export function resetBreak(w) {
  if (w.brk) Object.assign(w.brk, newBreak(), { used: w.brk.used, total: w.brk.total, exam: false });
}

/**
 * 建立一趟探險的看破進度。
 * @returns {{gauge: number, count: number, bar: number, total: number, at: number, down: number, asking: boolean, strike: boolean, question: object | null, used: string[], dash: object | null}}
 *   目前的看破次數、目前的 Boss 已打出的破綻次數、最近顯示的是第幾條血、這一趟的破綻總次數、上次看破的時間、破綻剩餘秒數、是否等待作答、是否要使出重擊、目前的題目、這趟出過的題目、正在判定的衝撞。
 *   另有 exam：這個 Boss 的三題已經有一題換成評量錯題（有換過才有這個欄位）。
 */
export function newBreak() {
  return { gauge: 0, count: 0, bar: 0, total: 0, at: -9, down: 0, asking: false, strike: false, question: null, used: [], dash: null };
}

/**
 * 是否還能累積看破（目前這條血的破綻還沒打出來）。
 * @param {object} w 探險。
 * @returns {boolean} 可以時為 true。
 */
export function canRead(w) {
  const m = w.brk && w.boss();
  return !!m && w.brk.count <= barIndex(m);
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
 * 每個時間步結束時：倒數破綻時間、使出答對的重擊、判定衝撞、換下一條血；看破集滿，或這條血快見底時打出破綻。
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
    if (m.hp > 0) showBar(w, m);
    return;
  }
  showBar(w, m);
  if (b.dash) stepDash(w, m);
  // 這條血快見底還沒打出破綻時自動露出，不太會閃的玩家也練習得到。
  const read = canRead(w) && b.gauge >= breakNeed(w.area);
  const auto = b.count < BREAK.bars && m.hp <= barGate(w, m);
  if ((!read && !auto) || m.intangible || m.state === 'healing' || w.player.hp <= 0) return;
  // 打出破綻：Boss 停下目前的招式，牠放出的預警與投射物一起消失。
  b.gauge = 0;
  b.count++;
  b.total++;
  // 自己看破的停得比較久，鼓勵玩家學會閃避。
  b.down = read ? BREAK.stun : BREAK.autoStun;
  b.asking = true;
  b.question = null;
  b.dash = null;
  m.state = 'move';
  m.cd = Math.max(m.cd, 0.8);
  m.spiral = 0;
  m.volleys = 0;
  m.windUntil = 0;
  m.stun = Math.max(m.stun || 0, b.down);
  w.telegraphs = w.telegraphs.filter((t) => !t.boss);
  w.projectiles = w.projectiles.filter((pr) => pr.team === 'p' || !pr.boss);
  w.effect('levelup', m.x, m.y - m.r, { text: '破綻！' });
  w.events.push({ type: 'break', name: m.name });
}

/**
 * Boss 打到下一條血時提醒玩家（回血回到上一條時只更新，不提醒）。
 * @param {object} w 探險（會被修改）。
 * @param {object} m Boss。
 */
function showBar(w, m) {
  const bar = barIndex(m);
  if (bar === w.brk.bar) return;
  const next = bar > w.brk.bar;
  w.brk.bar = bar;
  if (!next) return;
  const left = BREAK.bars - bar;
  w.effect('text', m.x, m.y + 0.6, { text: `剩 ${left} 條！`, color: '#ffffff', big: true, life: 1.4 });
  w.events.push({ type: 'boss-bar', name: m.name, left });
}

/**
 * 弱點重擊：固定扣 Boss 最大 HP 的一定比例（不受防禦、爆擊與被動技能影響，也不觸發吸血）。
 * @param {object} w 探險。
 * @param {object} m Boss（會被修改）。
 */
function heavyStrike(w, m) {
  // 無條件進位：這條血快見底時答對，剛好打掉整條。
  const dmg = Math.ceil(m.maxHp * BREAK.pct);
  drainHp(w, m, dmg);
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
  return { ...(b.exam && { exam: true }), bars: BREAK.bars, gauge: b.gauge, count: b.count, total: b.total, down: b.down, asking: b.asking, strike: b.strike, question: b.question, used: b.used, safe: b.down > 0 ? Math.max(0, w.player.invuln) : 0 };
}

/**
 * 已經打完的血條不再補出題：破綻次數至少等於打完的條數（存檔中 Boss 打到一半時使用）。
 * @param {object} w 探險（會被修改）。
 */
function fitBar(w) {
  w.brk.count = Math.max(w.brk.count, w.brk.bar);
}

/**
 * 由存檔恢復看破進度；沒有資料（舊存檔）或格式不對的欄位使用初始值。Boss 已不在時不恢復等待中的題目。
 * @param {object} w 探險（會被修改）。
 * @param {any} data packBreak() 的結果。
 */
export function restoreBreak(w, data) {
  if (!w.brk) return;
  if (!data || typeof data !== 'object') {
    if (!w.boss()) return;
    w.brk.bar = barIndex(w.boss());
    fitBar(w);
    return;
  }
  const b = w.brk;
  // 限制在合理範圍內的數字，不是數字時為 0。
  const num = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  b.gauge = Math.floor(num(data.gauge, breakNeed(w.area)));
  b.count = Math.floor(num(data.count, BREAK.bars));
  b.total = Math.max(b.count, Math.floor(num(data.total, 99)));
  if (Array.isArray(data.used)) b.used = data.used.filter((k) => typeof k === 'string');
  if (data.exam === true) b.exam = true;
  const m = w.boss();
  if (!m) return;
  b.bar = barIndex(m);
  b.down = num(data.down, BREAK.stun);
  b.asking = data.asking === true;
  b.strike = data.strike === true && !b.asking;
  b.question = b.asking && (isValidQuestion(data.question) || isValidExam(data.question)) ? data.question : null;
  // 只有兩次破綻時的存檔（沒有 bars）：對應到目前這條血。題目開著或剛答完，就是這條的題目；
  // 用過的次數比打掉的血條多時，後面的血條照樣各有一題。
  if (data.bars !== BREAK.bars) b.count = Math.min(b.count, b.bar + 1);
  if (data.bars !== BREAK.bars && (b.asking || b.strike)) b.count = b.bar + 1;
  fitBar(w);
  if (b.down > 0) m.stun = b.down;
  w.player.invuln = Math.max(w.player.invuln, num(data.safe, BREAK.grace));
}
