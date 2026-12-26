// 平衡檢查的模擬工作：在 Worker 執行一批探險，回報勝場、最重的一擊與掉落，讓 check-balance.mjs 可以平行計算。

import { parentPort } from 'node:worker_threads';
import { AREAS, FLOORS } from '../src/js/pd/data.js';
import { dungeonLevel, seededRng } from '../src/js/pd/rules.js';
import { CODEX_TYPES, newCodex } from '../src/js/pd/codex.js';
import { newCharacter } from '../src/js/storage.js';
import { playRun, gearedCharacter } from './bot.mjs';

/**
 * 執行一批模擬。
 * @param {{kind: 'start' | 'naked' | 'boss' | 'loot', cls: string, area: string, depth: number, skill: number, runs: number, brk?: boolean, quiz?: number, from?: number, blessings?: string[], studied?: boolean}} job
 *   start 為新角色的第一趟、naked 為沒有武器的第一趟、boss 為同等級整套精良 +2 裝備直接打 Boss，
 *   loot 為同樣的裝備從第一層打完整趟。brk 為 false 時關閉看破與破綻；quiz 為破綻題目的答對率；from 為第一場的編號；blessings 為求知祭壇的祝福；studied 為 true 時研究冊的 15 種怪物都已理解。
 * @returns {{won: number, hit: number, stones: number, gold: number, time: number, breaks: number, floorTime: number, xp: number}} 勝場、每趟最重一擊的平均（最大 HP 的比例），以及破關的探險平均得到的強化石與金幣，以及每趟平均耗時（秒）、破綻次數、到達 Boss 層的時間（秒）與經驗值（破關的平均）。
 */
function simulate({ kind, cls, area, depth, skill, runs, brk, quiz, from = 0, blessings, studied }) {
  const rng = seededRng(5 + from);
  const level = Math.round(dungeonLevel(area, depth, FLOORS));
  let won = 0;
  let hit = 0;
  let stones = 0;
  let gold = 0;
  let time = 0;
  let breaks = 0;
  let floorTime = 0;
  let xp = 0;
  for (let k = 0; k < runs; k++) {
    const ch = kind === 'boss' || kind === 'loot' ? gearedCharacter(cls, Math.max(AREAS[area].recommend[0], level), 1, 2) : newCharacter(cls, '');
    if (kind === 'naked') ch.equipped.weapon = null;
    const before = { stones: (ch.stones && ch.stones.enhance) || 0, gold: ch.gold };
    const r = playRun(ch, { area, depth, skill, seed: from + k + 1, rng, brk, quiz, blessings, codex: studied ? { ...newCodex(), done: [...CODEX_TYPES] } : undefined, floor: kind === 'boss' ? FLOORS : 0 });
    if (r.result === 'victory') {
      won++;
      stones += ((ch.stones && ch.stones.enhance) || 0) - before.stones;
      gold += ch.gold - before.gold;
      floorTime += r.floorTime;
      xp += r.xp;
    }
    hit += r.maxHit / runs;
    time += r.time / runs;
    breaks += r.breaks / runs;
  }
  return { won, hit, time, breaks, stones: stones / Math.max(1, won), gold: gold / Math.max(1, won), floorTime: floorTime / Math.max(1, won), xp: xp / Math.max(1, won) };
}

// 收到工作就計算並回傳結果。
parentPort.on('message', (job) => parentPort.postMessage({ ...job, ...simulate(job) }));
