// 測試數學填字的獎勵判定：亂猜達標率低於 5%、認真作答的孩子仍能達標，以及累計幾盤再判定的規則。
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/learnReward.js';
import { crossmathPassRate } from './guess.mjs';

/** 記憶體版的 localStorage 內容。 */
const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
const store = await import('../games/crossmath/src/js/storage.js');

/** 目前的獎勵紀錄代碼。 */
const rewardIds = () => JSON.parse(data.get(L.REWARD_KEY) || '[]').map((r) => r.id);

beforeEach(() => data.clear());

test('數學填字：每個難度亂猜達標率都低於 5%，一填錯就換盤也一樣', () => {
  // 專家盤出題慢（每題約半秒），局數較少；單盤 13 格以上，亂猜幾乎不可能達標。
  for (const [difficulty, n] of [['easy', 3000], ['medium', 1500], ['hard', 300], ['expert', 12]]) {
    data.clear();
    const rate = crossmathPassRate(difficulty, n, store);
    assert.ok(rate < 0.05, `${difficulty} 亂猜達標率 ${rate}`);
  }
  // 一填錯就換盤，只想留下順利的盤面（中等以上亂猜到整盤都對的機會極小，不必測）。
  data.clear();
  const rate = crossmathPassRate('easy', 1500, store, { swap: true });
  assert.ok(rate < 0.05, `簡單盤換盤亂猜達標率 ${rate}`);
});

test('數學填字：每格八成第一次就會的孩子，簡單與中等盤大多能達標', () => {
  for (const [difficulty, least] of [['easy', 0.85], ['medium', 0.95]]) {
    data.clear();
    const rate = crossmathPassRate(difficulty, 500, store, { accuracy: 0.8 });
    assert.ok(rate >= least, `${difficulty} 認真作答達標率 ${rate}`);
  }
});

test('數學填字簡單盤：5 盤內集滿 3 顆星就達標，提早集滿立即給獎勵並重新累計', () => {
  const s = store;
  const star = { correct: 3, total: 3 };
  const miss = { correct: 2, total: 3 };
  let r = s.recordComplete('easy', 1000, 0, star).reward;
  assert.deepEqual([r.pass, r.set.done, rewardIds()], [false, false, []]);
  assert.match(L.rewardHtml(r), /第 1／5 盤：⭐☆☆.*5 盤內集滿 3 顆星就達標/s);
  assert.equal(s.recordComplete('easy', 1000, 0, miss).reward.pass, false);
  assert.equal(s.recordComplete('easy', 1000, 0, star).reward.pass, false);
  r = s.recordComplete('easy', 1000, 0, star).reward;
  assert.equal(r.pass, true);
  assert.deepEqual(rewardIds().slice(0, 2), ['crossmath:easy:clear', 'crossmath:easy:perfect']);
  assert.deepEqual(s.pendingSet('easy'), []);
  assert.equal(s.loadStats().easy.passed, 1);
  assert.equal(s.loadStats().easy.completed, 4);
  // 三盤沒有星星就不可能達標：直接重新開始收集。
  s.recordComplete('easy', 1000, 0, miss);
  s.recordComplete('easy', 1000, 0, miss);
  r = s.recordComplete('easy', 1000, 0, miss).reward;
  assert.deepEqual([r.pass, r.set.done, s.pendingSet('easy')], [false, true, []]);
  assert.match(L.rewardHtml(r), /下一盤重新開始收集/);
});

test('數學填字中等盤：2 盤合計；換掉填錯的盤只扣填錯的格子，不算一盤', () => {
  const s = store;
  s.recordAbandon({ difficulty: 'medium', completed: false, mistakes: 2, hintsUsed: 1, missed: [true, false, false], hinted: [false, true, false] });
  assert.equal(s.recordComplete('medium', 1000, 0, { correct: 5, total: 5 }).reward.set.done, false);
  const r = s.recordComplete('medium', 1000, 0, { correct: 3, total: 5 }).reward;
  assert.deepEqual([r.score, r.pass], [{ correct: 8, total: 12 }, true]);
  assert.equal(rewardIds().includes('crossmath:medium:perfect'), false, '換掉的盤用過提示，不算全對');
  // 沒有錯誤的盤換掉不扣分；每盤判定的難度不累計。
  s.recordAbandon({ difficulty: 'medium', completed: false, mistakes: 0, hintsUsed: 0 });
  s.recordAbandon({ difficulty: 'hard', completed: false, mistakes: 2, hintsUsed: 0 });
  assert.deepEqual([s.pendingSet('medium'), s.pendingSet('hard')], [[], []]);
});

test('數學填字：累計資料損毀時重新累計；改版前已過關的玩家不受影響', () => {
  const s = store;
  for (const bad of ['{', '[]', '{"easy":"x"}', '{"easy":[null,{"correct":9,"total":1}]}']) {
    data.set('crossmath.set', bad);
    assert.equal(s.recordComplete('easy', 1000, 0, { correct: 3, total: 3 }).reward.set.played, 1);
  }
  data.clear();
  data.set('crossmath.stats', JSON.stringify({ easy: { started: 5, completed: 4, bestMs: 1, totalMs: 4, noHint: 2 } }));
  for (let k = 0; k < 3; k++) s.recordComplete('easy', 1000, 0, { correct: 3, total: 3 });
  assert.deepEqual(rewardIds().map((id) => id.split(':')[0]), ['daily'], '不重複給第一次過關，但照常給入場卷');
  assert.equal(s.loadStats().easy.passed, 5);
});
