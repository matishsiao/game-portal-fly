// 平衡檢查的模擬工作：在 Worker 執行一批探險，回報勝場、最重的一擊與掉落，讓 check-balance.mjs 可以平行計算。

import { parentPort } from 'node:worker_threads';
import { AREAS, FLOORS } from '../src/js/pd/data.js';
import { dungeonLevel, seededRng } from '../src/js/pd/rules.js';
import { CODEX_TYPES, newCodex } from '../src/js/pd/codex.js';
import { newCharacter } from '../src/js/storage.js';
import { playRun, gearedCharacter } from './bot.mjs';

/**
 * 執行一批模擬。
 * @param {{kind: 'start' | 'naked' | 'boss' | 'loot' | 'room', cls: string, area: string, depth: number, skill: number, runs: number, brk?: boolean, quiz?: number, from?: number, blessings?: string[], studied?: boolean, elem?: false | 'skip' | 'use' | 'misuse', learn?: 'full' | 'good' | 'equip' | 'none', shield?: boolean, unstick?: boolean, evo?: boolean, power?: {bossPower: object, bossBasic?: object}}} job
 *   start 為新角色的第一趟、naked 為沒有武器的第一趟、boss 為同等級整套精良 +2 裝備直接打 Boss，
 *   room 為同樣的裝備只打一間元素機關房，loot 為同樣的裝備從第一層打完整趟。brk 為 false 時關閉看破與破綻；quiz 為破綻題目的答對率；from 為第一場的編號；blessings 為求知祭壇的祝福；studied 為 true 時研究冊的 15 種怪物都已理解；elem 為元素機關房的用法、learn 為技能的學習程度、shield 為 false 時不拿盾牌、unstick 為 true 時走位卡住會換位置、evo 為 true 時挑戰進化 Boss（見 bot.mjs）；power 暫時換掉這一區的 Boss 強度，用來和調整前的數值比較。
 * @returns {{won: number, stuck: number, hit: number, stones: number, gold: number, time: number, breaks: number, floorTime: number, xp: number, reach: number, taken: number, shocks: number, self: number, rooms: number, items: number, n: number}} 勝場、時間用完的場數、每趟最重一擊的平均（最大 HP 的比例），以及破關的探險平均得到的強化石、金幣、裝備與寶石，以及每趟平均耗時（秒）、破綻次數、到達 Boss 層的時間（秒）與經驗值（破關的平均）；到達 Boss 層的次數、每趟受到的傷害（最大 HP 的倍數）、電到的怪物數、自己被電的次數、機關房數與實際打的場數。
 */
function simulate({ kind, cls, area, depth, skill, runs, brk, quiz, from = 0, blessings, studied, elem, learn, shield, unstick, evo, power }) {
  const saved = { bossPower: AREAS[area].bossPower, bossBasic: AREAS[area].bossBasic };
  if (power) Object.assign(AREAS[area], { bossBasic: undefined, ...power });
  const rng = seededRng(5 + from);
  const level = Math.round(dungeonLevel(area, depth, FLOORS));
  let won = 0;
  let stuck = 0;
  let hit = 0;
  let stones = 0;
  let gold = 0;
  let time = 0;
  let breaks = 0;
  let floorTime = 0;
  let xp = 0;
  let items = 0;
  let reach = 0;
  let n = 0;
  const extra = { taken: 0, shocks: 0, self: 0, rooms: 0 };
  for (let k = 0; k < runs; k++) {
    const ch = kind !== 'start' && kind !== 'naked' ? gearedCharacter(cls, Math.max(AREAS[area].recommend[0], level), 1, 2, { learn, shield }) : newCharacter(cls, '');
    if (kind === 'naked') ch.equipped.weapon = null;
    const before = { stones: (ch.stones && ch.stones.enhance) || 0, gold: ch.gold };
    const r = playRun(ch, { area, depth, skill, seed: from + k + 1, rng, brk, quiz, blessings, elem, unstick, evo, roomOnly: kind === 'room', codex: studied ? { ...newCodex(), done: [...CODEX_TYPES] } : undefined, floor: kind === 'boss' ? FLOORS : 0 });
    if (r.result === 'timeout' && r.time === undefined) continue;
    n++;
    if (r.result === 'cleared') won++;
    if (r.result === 'victory') {
      won++;
      stones += ((ch.stones && ch.stones.enhance) || 0) - before.stones;
      gold += ch.gold - before.gold;
      floorTime += r.floorTime;
      xp += r.xp;
      items += r.items;
    }
    if (r.result === 'timeout') stuck++;
    if (r.floor >= FLOORS) reach++;
    for (const key of Object.keys(extra)) extra[key] += r[key];
    hit += r.maxHit;
    time += r.time;
    breaks += r.breaks;
  }
  Object.assign(AREAS[area], saved);
  // 以實際打的場數平均（沒有機關房的地圖不計）。
  for (const key of Object.keys(extra)) extra[key] /= Math.max(1, n);
  [hit, time, breaks] = [hit, time, breaks].map((v) => v / Math.max(1, n));
  return { ...extra, n, reach, won, stuck, hit, time, breaks, stones: stones / Math.max(1, won), gold: gold / Math.max(1, won), floorTime: floorTime / Math.max(1, won), xp: xp / Math.max(1, won), items: items / Math.max(1, won) };
}

// 收到工作就計算並回傳結果。
parentPort.on('message', (job) => parentPort.postMessage({ ...job, ...simulate(job) }));
