// 平衡檢查用的自動玩家：以真正的戰鬥邏輯（World）玩完一趟探險，可設定看到預警時會閃避的機率。只用在檢查與測試，不進遊戲。

import { CLASSES, FLOORS, WEAPON_HANDS } from '../src/js/pd/data.js';
import { makeItem } from '../src/js/pd/rules.js';
import { SKILLS, classSkills, classPassives, skillLevel, skillSlotCount, equipSkill, upgradeSkill, upgradePassive } from '../src/js/pd/skills.js';
import { newCharacter } from '../src/js/storage.js';
import { World } from '../src/js/pd/world.js';
import { answerBreak } from '../src/js/pd/break.js';
import { answerElement, conducts, elementRoom, inWater, readyDevices } from '../src/js/pd/elements.js';
import * as village from '../src/js/pd/village.js';

/** 每次推進的時間（秒）；比遊戲的時間步長，讓檢查跑得快。 */
const DT = 1 / 30;
/** 一趟探險的時間上限（秒），超過視為失敗。 */
const MAX_TIME = 1500;

/**
 * 兩點距離。
 * @param {{x: number, y: number}} a 起點。
 * @param {{x: number, y: number}} b 終點。
 * @returns {number} 距離（格）。
 */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * 找出玩家正站在裡面、而且這個自動玩家有注意到的預警範圍。
 * @param {World} w 探險。
 * @param {WeakMap<object, boolean>} noticed 每個預警是否有注意到（第一次看到時決定）。
 * @param {number} skill 注意到的機率。
 * @param {() => number} rng 亂數。
 * @returns {object | null} 最快命中的預警；沒有危險時為 null。
 */
function dangerAt(w, noticed, skill, rng) {
  const p = w.player;
  let danger = null;
  for (const t of w.telegraphs) {
    // Boss 普攻沒有預警圖示，玩家看不到；延遲還很久的也先不理會。
    if (t.hidden || t.delay > 0.3 || !t.dmg) continue;
    if (!noticed.has(t)) noticed.set(t, rng() < skill);
    if (noticed.get(t) && w.inShape(t, p.x, p.y, p.r + 0.15) && (!danger || t.t < danger.t)) danger = t;
  }
  return danger;
}

/**
 * 離開預警範圍的方向：直線往旁邊、圓形與扇形往外；撞牆時改走側面。
 * @param {World} w 探險。
 * @param {object} t 預警。
 * @returns {{x: number, y: number}} 方向（單位向量）。
 */
function escapeDir(w, t) {
  const p = w.player;
  let x;
  let y;
  if (t.shape === 'line') {
    x = -Math.sin(t.angle);
    y = Math.cos(t.angle);
    if ((p.x - t.x) * x + (p.y - t.y) * y < 0) [x, y] = [-x, -y];
  } else {
    const d = dist(p, t);
    [x, y] = d < 0.1 ? [1, 0] : [(p.x - t.x) / d, (p.y - t.y) / d];
  }
  return w.hitsWall(p.x + x * 0.6, p.y + y * 0.6, p.r) ? { x: -y, y: x } : { x, y };
}

/**
 * 找出最近、看得到的怪物。
 * @param {World} w 探險。
 * @returns {{m: object | null, d: number}} 怪物與距離（扣掉怪物半徑）。
 */
function nearest(w) {
  let m = null;
  let d = 8;
  for (const o of w.monsters) {
    const n = dist(w.player, o) - o.r;
    if (!o.intangible && n < d && w.lineOfSight(w.player.x, w.player.y, o.x, o.y)) [m, d] = [o, n];
  }
  return { m, d };
}

/**
 * 沒有敵人時前往的目標：最近的掉落物、寶箱或怪物，都沒有時去樓梯（Boss 層為傳送點）。
 * @param {World} w 探險。
 */
function explore(w) {
  const p = w.player;
  let goal = null;
  let best = Infinity;
  for (const o of [...w.pickups.filter((x) => x.t > 0.3), ...w.chests.filter((x) => !x.opened), ...w.monsters.filter((m) => !m.intangible)]) {
    if (dist(p, o) < best && w.setMoveTarget(o.x, o.y) && p.path.length < best) [goal, best] = [o, p.path.length];
  }
  if (!goal) goal = w.floorIndex < FLOORS ? w.floor.stairs : w.portalOpen ? w.floor.portal : w.monsters[0];
  if (goal && !w.setMoveTarget(goal.x, goal.y)) w.setMoveTarget(Math.floor(goal.x) + 0.5, Math.floor(goal.y) + 0.5);
}

/** 開啟 unstick 時，站在原地又沒打到怪物多久（秒）就換個位置，以及每次走多久（秒）。 */
const [STUCK_TIME, NUDGE_TIME] = [4, 0.8];

/** 自動玩家在一間機關房最多花多少秒，超過就照一般方式打。 */
const ROOM_TIME = 14;

/**
 * 使用元素機關房的走位：先打翻火盆，再站到雷水晶外側的乾地，等怪物踩進水裡時敲水晶。
 * 亂用機關的玩家則站在水裡，一有怪物踩水就敲。
 * @param {World} w 探險。
 * @param {'use' | 'misuse'} mode 會用或亂用。
 * @param {{t: number}} st 這一層花掉的時間（會被修改）。
 * @param {boolean} ranged 是否為遠程職業。
 * @param {number} range 普通攻擊射程。
 * @returns {{mx: number, my: number, attack: boolean, dodge?: boolean, path?: object} | null} 這一步的操作；不用機關時為 null。
 */
function playElements(w, mode, st, ranged, range) {
  const e = elementRoom(w);
  const p = w.player;
  if (!e) return null;
  if (mode === 'use' && w.elem.warn > 0 && inWater(w, p)) {
    // 要導電了：直接往最近的岸邊走出水窪，來不及就翻滾。
    const l = dist(p, e.ice) || 1;
    return { mx: (p.x - e.ice.x) / l || 1, my: (p.y - e.ice.y) / l, attack: false, dodge: w.elem.warn < 0.3 };
  }
  if (st.t > ROOM_TIME || dist(p, e.ice) > 7) return null;
  const foes = w.monsters.filter((m) => m.aggro && !m.intangible && dist(m, e.ice) < 6);
  if (!foes.length || (w.elem.fire && w.elem.charges <= 0)) return null;
  st.t += DT;
  const wet = foes.filter((m) => conducts(w, m));
  const out = Math.sign(e.bolt.x - e.ice.x);
  // 走到定點後朝著目標按攻擊；還沒到就先走過去。
  const go = (spot, target, hit) => {
    const d = dist(p, spot);
    if (d > 0.35 && !hit) return { mx: 0, my: 0, attack: true, path: spot };
    const l = dist(p, target) || 1;
    return { mx: ((target.x - p.x) / l) * 0.2, my: ((target.y - p.y) / l) * 0.2, attack: true };
  };
  const reach = (o) => dist(p, o) < (ranged ? range - 0.4 : range + 0.2) && w.lineOfSight(p.x, p.y, o.x, o.y);
  if (!w.elem.fire) return go({ x: e.fire.x - Math.sign(e.ice.x - e.fire.x) * 0.6, y: e.fire.y + 0.7 }, e.fire, reach(e.fire));
  const stand = mode === 'misuse' ? { x: e.bolt.x - out * 0.9, y: e.bolt.y } : { x: e.bolt.x + out * 1.1, y: e.bolt.y };
  const ready = readyDevices(w).some((o) => o.kind === 'bolt');
  const enough = mode === 'misuse' ? inWater(w, p) : !inWater(w, p) && wet.length >= Math.min(2, foes.length);
  if (ready && enough && reach(e.bolt)) return go(stand, e.bolt, true);
  // 導電預警中，或怪物都停住時，回到一般打法。
  if (w.elem.warn > 0) return null;
  return dist(p, stand) > 0.5 && !foes.some((m) => m.stun > 0) ? go(stand, e.bolt, false) : null;
}

/**
 * 玩完一趟探險並結算（角色會像真正玩過一樣得到經驗與所得）。
 * @param {object} ch 角色（會被修改）。
 * @param {{area: string, depth: number, evo?: boolean, skill: number, seed: number, rng: () => number, potions?: boolean, floor?: number, quiz?: number, brk?: boolean, blessings?: string[], codex?: object, elem?: false | 'skip' | 'use' | 'misuse', roomOnly?: boolean, unstick?: boolean}} opts
 *   區域、深度、是否進化 Boss、注意到預警的機率（0 為完全不閃避）、地圖種子、亂數、是否喝藥水、從第幾層開始（3 為直接打 Boss）、破綻題目的答對率、是否開啟看破與破綻（false 為加入之前的規則）、一開始就有的祝福（自動玩家不去祭壇）、怪物研究冊（省略時沒有加成）、元素機關房（false 為加入之前的規則；skip 不理它，只會不小心打到；use 會用而且預測正確；misuse 站在水裡亂敲、預測都錯）、是否只打一間機關房（從房間門口開始，只留房裡的怪物，全部打倒就結束）、是否在走位卡住時隨機換個位置（預設否，讓原有檢查的模擬維持不變；否則有些趟會站著不動到時間用完，不是真的打不過）。
 * @returns {{result: 'victory' | 'dead' | 'timeout' | 'cleared', floor: number, time: number, floorTime: number, xp: number, taken: number, maxHit: number, potions: number, breaks: number, shocks: number, self: number, rooms: number, items: number}}
 *   結果、結束時的樓層、耗時（秒）、到達 Boss 層的時間（秒，沒到達時等於耗時）、得到的經驗值、受到的傷害與最大單次傷害（最大 HP 的比例）、喝掉的藥水、打出的破綻次數、導電電到的怪物數、自己被電的次數、遇到的機關房數、撿到的裝備與寶石數。
 */
export function playRun(ch, { area, depth, evo = false, skill, seed, rng, potions = true, floor = 0, quiz = 0.8, brk = true, blessings, codex, elem = 'skip', roomOnly = false, unstick = false }) {
  const carry = village.packForRun(ch);
  const w = new World(ch, { area, depth, seed, potions: potions ? carry.potions : 0, scroll: 0, cures: potions ? carry.cures : 0, evo, floor, brk, blessings, codex, elem: elem !== false }, rng);
  w.aimAssist = true;
  w.autoGem = true;
  const { kind, range } = CLASSES[ch.cls].attack;
  const ranged = kind === 'arrow' || kind === 'orb';
  const noticed = new WeakMap();
  let think = 0;
  let side = 1;
  let result = null;
  let maxHit = 0;
  let floorTime = 0;
  let shocks = 0;
  let self = 0;
  let rooms = elementRoom(w) ? 1 : 0;
  let room = { t: 0 };
  /** 上次有進展的時間、位置與怪物總血量，以及正在換位置的方向與結束時間。 */
  const still = { t: 0, x: w.player.x, y: w.player.y, hp: 0, until: 0, mx: 0, my: 0 };
  if (roomOnly) {
    while (!elementRoom(w) && w.floorIndex < FLOORS - 1) w.nextFloor();
    const e = elementRoom(w);
    if (!e) return { result: 'timeout' };
    const { room: r } = e;
    w.monsters = w.monsters.filter((o) => o.x > r.x && o.x < r.x + r.w && o.y > r.y && o.y < r.y + r.h);
    // 從火盆那一側進來。
    Object.assign(w.player, { x: e.fire.x < e.ice.x ? r.x + 0.5 : r.x + r.w - 0.5, y: e.ice.y });
    for (const o of w.monsters) o.aggro = true;
  }
  while (!result && w.elapsed < MAX_TIME) {
    const p = w.player;
    const input = { mx: 0, my: 0, attack: false, dodge: false, potion: p.hp < p.maxHp * 0.45, cure: p.status.stun > 0 || p.status.sleep > 0 };
    think -= DT;
    const danger = dangerAt(w, noticed, skill, rng);
    const { m, d } = nearest(w);
    const act = !danger && (elem === 'use' || elem === 'misuse') ? playElements(w, elem, room, ranged, range) : null;
    if (danger) {
      const dir = escapeDir(w, danger);
      input.mx = dir.x;
      input.my = dir.y;
      input.dodge = danger.t + Math.max(0, danger.delay) < 0.28;
      input.attack = !!m;
      p.path = [];
    } else if (act) {
      input.mx = act.mx;
      input.my = act.my;
      input.attack = act.attack;
      input.dodge = !!act.dodge;
      if (!act.path) p.path = [];
      else if (think <= 0 || !p.path.length) {
        w.setMoveTarget(act.path.x, act.path.y);
        think = 0.3;
      }
      if (m && d < (ranged ? 5 : 2)) for (let k = 0; k < w.skills.length; k++) if (w.skills[k] && p.skillCd[k] <= 0 && rng() < 0.2) input[`skill${k + 1}`] = true;
    } else if (m && (m.aggro || d < 6)) {
      const l = dist(p, m) || 1;
      const dx = (m.x - p.x) / l;
      const dy = (m.y - p.y) / l;
      if (ranged && d < 2.2 && !w.hitsWall(p.x - dx * 0.6, p.y - dy * 0.6, p.r)) {
        // 遠程職業被貼近時後退。
        input.mx = -dx;
        input.my = -dy;
      } else if (d > (ranged ? Math.min(4, range - 0.6) : 0.25)) {
        if (d > 2.5 || ranged) {
          if (think <= 0 || !p.path.length) {
            w.setMoveTarget(m.x, m.y);
            think = 0.3;
          }
        } else {
          input.mx = dx;
          input.my = dy;
        }
      } else {
        p.path = [];
        if (m.boss && ranged) {
          // 遠程職業在 Boss 面前左右移動。
          input.mx = -dy * side * 0.6;
          input.my = dx * side * 0.6;
          if (rng() < 0.01) side *= -1;
        }
      }
      input.attack = d < (ranged ? range - 0.2 : range);
      if (d < (ranged ? 5 : 2)) for (let k = 0; k < w.skills.length; k++) if (w.skills[k] && p.skillCd[k] <= 0 && rng() < 0.2) input[`skill${k + 1}`] = true;
    } else if (think <= 0 || !p.path.length) {
      think = 0.5;
      explore(w);
    }
    if (!m && !danger && !p.path.length) {
      // 路徑走完但還差一點時，直接走向旁邊的掉落物。
      const near = [...w.pickups, ...w.chests.filter((x) => !x.opened)].find((o) => dist(p, o) < 1.5);
      if (near) [input.mx, input.my] = [near.x - p.x, near.y - p.y];
    }
    if (unstick) {
      const hp = w.monsters.reduce((a, o) => a + o.hp, 0);
      if (Math.hypot(p.x - still.x, p.y - still.y) > 1 || hp < still.hp - 0.5) Object.assign(still, { t: w.elapsed, x: p.x, y: p.y, hp });
      still.hp = Math.max(still.hp, hp);
      if (w.elapsed - still.t > STUCK_TIME) {
        const angle = rng() * Math.PI * 2;
        Object.assign(still, { t: w.elapsed, until: w.elapsed + NUDGE_TIME, mx: Math.cos(angle), my: Math.sin(angle) });
      }
      if (w.elapsed < still.until && !danger) {
        [input.mx, input.my] = [still.mx, still.my];
        p.path = [];
        think = 0;
      }
    }
    w.update(DT, input);
    if (roomOnly && !w.monsters.length) result = 'cleared';
    for (const e of w.events.splice(0)) {
      if (e.type === 'dead' || e.type === 'victory') result = e.type;
      else if (e.type === 'stairs') {
        w.nextFloor();
        room = { t: 0 };
        if (elementRoom(w)) rooms++;
        if (w.floorIndex >= FLOORS) floorTime = w.elapsed;
      }
      else if (e.type === 'elem-ask') {
        const right = w.elem.ask.map((id, k) => (conducts(w, w.monsters.find((o) => o.id === id)) ? k : -1)).filter((k) => k >= 0);
        answerElement(w, elem === 'use' ? right : elem === 'misuse' ? [] : null);
      } else if (e.type === 'elem-shock') {
        shocks += e.hit;
        self += e.self ? 1 : 0;
      }
      else if (e.type === 'break') answerBreak(w, rng() < quiz);
      else if (e.type === 'hurt') maxHit = Math.max(maxHit, e.dmg / p.maxHp);
    }
  }
  const out = { result: result || 'timeout', floor: w.floorIndex, time: w.elapsed, floorTime: floorTime || w.elapsed, xp: w.loot.xp, taken: w.loot.damageTaken / w.player.maxHp, maxHit, potions: w.loot.potionsUsed, breaks: w.brk ? w.brk.count : 0, shocks, self, rooms, items: w.loot.items.length + w.loot.gems.length };
  village.settleRun(ch, w, result || 'recall');
  return out;
}

/**
 * 到達某個等級時的轉職次數（未轉職最高 Lv.30，每次轉職 +10）。
 * @param {number} level 等級。
 * @returns {number} 轉職次數。
 */
export const rebirthOf = (level) => Math.min(3, Math.max(0, Math.ceil((level - 30) / 10)));

/** 保命與增益技能的種類（愈前面愈優先），「學好技能」的角色在兩招攻擊之外會帶。 */
const SUPPORT = ['heal', 'barrier', 'guard', 'regen', 'leech', 'buff', 'imbue'];

/**
 * 建立穿戴同等級整套裝備的角色：7 個裝備欄都有、技能點已分配（可改成沒學技能或不拿盾牌）、藥水帶滿。
 * @param {string} cls 職業。
 * @param {number} level 等級（超過 30 時依等級轉職）。
 * @param {number} rarity 裝備稀有度。
 * @param {number} enhance 裝備強化值。
 * @param {{learn?: 'full' | 'good' | 'equip' | 'none', shield?: boolean}} [opt] learn 為技能的學習程度：full 只裝攻擊技能，技能點給前兩招與被動（預設）、good 裝兩招攻擊加上保命與增益技能，技能點全部用掉、equip 只把已解鎖的技能裝進技能欄、none 從沒打開過技能頁（只有一開始就裝好的第 1 招）；shield 為 false 時不拿副手（盾牌），其他裝備相同。
 * @returns {object} 角色。
 */
export function gearedCharacter(cls, level, rarity, enhance, { learn = 'full', shield = true } = {}) {
  const ch = newCharacter(cls, '');
  ch.level = level;
  ch.rebirth = rebirthOf(level);
  ch.potions = 10;
  ch.cures = 5;
  ch.stats.runs = 1;
  for (const slot of Object.keys(ch.equipped)) {
    // 雙手武器不能拿副手。
    if (slot === 'offhand' && !shield) continue;
    if (slot === 'offhand' && WEAPON_HANDS[CLASSES[cls].weapon[0]] === 2) continue;
    const kind = slot.startsWith('acc') ? 'accessory' : slot;
    ch.equipped[slot] = { ...makeItem({ slot: kind, cls, level, rarity, type: kind === 'weapon' ? CLASSES[cls].weapon[0] : undefined, variant: null }, () => 0.5), id: `bot-${slot}`, enhance };
  }
  if (learn === 'none') return ch;
  // 傷害效率最高的技能裝進技能欄，技能點先給前兩招，其餘給被動技能。
  const owned = classSkills(cls).filter((id) => skillLevel(ch, id) > 0);
  const ids = owned.filter((id) => SKILLS[id].mult).sort((a, b) => SKILLS[b].mult / SKILLS[b].cd - SKILLS[a].mult / SKILLS[a].cd);
  if (learn === 'good') {
    // 兩招攻擊之後先放保命與增益技能，還有空格再放其他攻擊技能。
    const help = owned.filter((id) => SUPPORT.includes(SKILLS[id].kind)).sort((a, b) => SUPPORT.indexOf(SKILLS[a].kind) - SUPPORT.indexOf(SKILLS[b].kind));
    ids.splice(2, 0, ...help);
  }
  for (let k = 0; k < skillSlotCount(ch); k++) if (ids[k]) equipSkill(ch, ids[k], k);
  if (learn === 'equip') return ch;
  for (let k = 0; k < 5; k++) for (const id of ids.slice(0, 2)) upgradeSkill(ch, id);
  for (let k = 0; k < 5; k++) for (const id of classPassives(cls)) upgradePassive(ch, id);
  if (learn === 'good') for (let k = 0; k < 5; k++) for (const id of ch.skills.slots) if (id) upgradeSkill(ch, id);
  return ch;
}
