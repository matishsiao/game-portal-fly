// 平衡檢查的模擬工作：在 Worker 執行一批探險，回報勝場與最重的一擊，讓 check-balance.mjs 可以平行計算。

import { parentPort } from 'node:worker_threads';
import { AREAS, FLOORS } from '../src/js/pd/data.js';
import { dungeonLevel, seededRng } from '../src/js/pd/rules.js';
import { newCharacter } from '../src/js/storage.js';
import { playRun, gearedCharacter } from './bot.mjs';

/**
 * 執行一批模擬。
 * @param {{kind: 'start' | 'naked' | 'boss', cls: string, area: string, depth: number, skill: number, runs: number}} job
 *   start 為新角色的第一趟、naked 為沒有武器的第一趟、boss 為同等級整套精良 +2 裝備直接打 Boss。
 * @returns {{won: number, hit: number}} 勝場與每趟最重一擊的平均（最大 HP 的比例）。
 */
function simulate({ kind, cls, area, depth, skill, runs }) {
  const rng = seededRng(5);
  const level = Math.round(dungeonLevel(area, depth, FLOORS));
  let won = 0;
  let hit = 0;
  for (let k = 0; k < runs; k++) {
    const ch = kind === 'boss' ? gearedCharacter(cls, Math.max(AREAS[area].recommend[0], level), 1, 2) : newCharacter(cls, '');
    if (kind === 'naked') ch.equipped.weapon = null;
    const r = playRun(ch, { area, depth, skill, seed: k + 1, rng, floor: kind === 'boss' ? FLOORS : 0 });
    if (r.result === 'victory') won++;
    hit += r.maxHit / runs;
  }
  return { won, hit };
}

// 收到工作就計算並回傳結果。
parentPort.on('message', (job) => parentPort.postMessage({ ...job, ...simulate(job) }));
