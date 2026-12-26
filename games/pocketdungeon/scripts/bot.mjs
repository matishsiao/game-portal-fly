// 平衡檢查用的自動玩家：以真正的戰鬥邏輯（World）玩完一趟探險，可設定看到預警時會閃避的機率。只用在檢查與測試，不進遊戲。

import { CLASSES, FLOORS, WEAPON_HANDS } from '../src/js/pd/data.js';
import { makeItem } from '../src/js/pd/rules.js';
import { SKILLS, classSkills, classPassives, skillLevel, skillSlotCount, equipSkill, upgradeSkill, upgradePassive } from '../src/js/pd/skills.js';
import { newCharacter } from '../src/js/storage.js';
import { World } from '../src/js/pd/world.js';
import { answerBreak } from '../src/js/pd/break.js';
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

/**
 * 玩完一趟探險並結算（角色會像真正玩過一樣得到經驗與所得）。
 * @param {object} ch 角色（會被修改）。
 * @param {{area: string, depth: number, evo?: boolean, skill: number, seed: number, rng: () => number, potions?: boolean, floor?: number, quiz?: number, brk?: boolean, blessings?: string[], codex?: object}} opts
 *   區域、深度、是否進化 Boss、注意到預警的機率（0 為完全不閃避）、地圖種子、亂數、是否喝藥水、從第幾層開始（3 為直接打 Boss）、破綻題目的答對率、是否開啟看破與破綻（false 為加入之前的規則）、一開始就有的祝福（自動玩家不去祭壇）、怪物研究冊（省略時沒有加成）。
 * @returns {{result: 'victory' | 'dead' | 'timeout', floor: number, time: number, floorTime: number, xp: number, taken: number, maxHit: number, potions: number, breaks: number}}
 *   結果、結束時的樓層、耗時（秒）、到達 Boss 層的時間（秒，沒到達時等於耗時）、得到的經驗值、受到的傷害與最大單次傷害（最大 HP 的比例）、喝掉的藥水、打出的破綻次數。
 */
export function playRun(ch, { area, depth, evo = false, skill, seed, rng, potions = true, floor = 0, quiz = 0.8, brk = true, blessings, codex }) {
  const carry = village.packForRun(ch);
  const w = new World(ch, { area, depth, seed, potions: potions ? carry.potions : 0, scroll: 0, cures: potions ? carry.cures : 0, evo, floor, brk, blessings, codex }, rng);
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
  while (!result && w.elapsed < MAX_TIME) {
    const p = w.player;
    const input = { mx: 0, my: 0, attack: false, dodge: false, potion: p.hp < p.maxHp * 0.45, cure: p.status.stun > 0 || p.status.sleep > 0 };
    think -= DT;
    const danger = dangerAt(w, noticed, skill, rng);
    const { m, d } = nearest(w);
    if (danger) {
      const dir = escapeDir(w, danger);
      input.mx = dir.x;
      input.my = dir.y;
      input.dodge = danger.t + Math.max(0, danger.delay) < 0.28;
      input.attack = !!m;
      p.path = [];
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
    w.update(DT, input);
    for (const e of w.events.splice(0)) {
      if (e.type === 'dead' || e.type === 'victory') result = e.type;
      else if (e.type === 'stairs') {
        w.nextFloor();
        if (w.floorIndex >= FLOORS) floorTime = w.elapsed;
      }
      else if (e.type === 'break') answerBreak(w, rng() < quiz);
      else if (e.type === 'hurt') maxHit = Math.max(maxHit, e.dmg / p.maxHp);
    }
  }
  const out = { result: result || 'timeout', floor: w.floorIndex, time: w.elapsed, floorTime: floorTime || w.elapsed, xp: w.loot.xp, taken: w.loot.damageTaken / w.player.maxHp, maxHit, potions: w.loot.potionsUsed, breaks: w.brk ? w.brk.count : 0 };
  village.settleRun(ch, w, result || 'recall');
  return out;
}

/**
 * 到達某個等級時的轉職次數（未轉職最高 Lv.30，每次轉職 +10）。
 * @param {number} level 等級。
 * @returns {number} 轉職次數。
 */
export const rebirthOf = (level) => Math.min(3, Math.max(0, Math.ceil((level - 30) / 10)));

/**
 * 建立穿戴同等級整套裝備的角色：7 個裝備欄都有、技能點已分配、藥水帶滿。
 * @param {string} cls 職業。
 * @param {number} level 等級（超過 30 時依等級轉職）。
 * @param {number} rarity 裝備稀有度。
 * @param {number} enhance 裝備強化值。
 * @returns {object} 角色。
 */
export function gearedCharacter(cls, level, rarity, enhance) {
  const ch = newCharacter(cls, '');
  ch.level = level;
  ch.rebirth = rebirthOf(level);
  ch.potions = 10;
  ch.cures = 5;
  ch.stats.runs = 1;
  for (const slot of Object.keys(ch.equipped)) {
    // 雙手武器不能拿副手。
    if (slot === 'offhand' && WEAPON_HANDS[CLASSES[cls].weapon[0]] === 2) continue;
    const kind = slot.startsWith('acc') ? 'accessory' : slot;
    ch.equipped[slot] = { ...makeItem({ slot: kind, cls, level, rarity, type: kind === 'weapon' ? CLASSES[cls].weapon[0] : undefined, variant: null }, () => 0.5), id: `bot-${slot}`, enhance };
  }
  // 傷害效率最高的技能裝進技能欄，技能點先給前兩招，其餘給被動技能。
  const ids = classSkills(cls).filter((id) => skillLevel(ch, id) > 0 && SKILLS[id].mult).sort((a, b) => SKILLS[b].mult / SKILLS[b].cd - SKILLS[a].mult / SKILLS[a].cd);
  for (let k = 0; k < skillSlotCount(ch); k++) if (ids[k]) equipSkill(ch, ids[k], k);
  for (let k = 0; k < 5; k++) for (const id of ids.slice(0, 2)) upgradeSkill(ch, id);
  for (let k = 0; k < 5; k++) for (const id of classPassives(cls)) upgradePassive(ch, id);
  return ch;
}
