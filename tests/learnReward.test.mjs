// 測試學習獎勵共用模組（src/learnReward.js）：達標門檻、每日上限、舊紀錄相容、各遊戲複本一致，以及亂猜拿不到獎勵。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../src/learnReward.js';
import { GIFT } from '../games/pocketdungeon/src/js/pd/data.js';
import { GUESSERS, guessPassRate } from './guess.mjs';

/** 測試日期。 */
const NOW = new Date(2026, 11, 26, 10);
/** 測試日期的紀錄代碼。 */
const DAY = 'daily:2026-12-26';
/** 達標與未達標的成績。 */
const PASS = { correct: 6, total: 10 };
const FAIL = { correct: 5, total: 10 };

/**
 * 建立記憶體版的共用鍵讀寫。
 * @param {any} [initial] 初始紀錄。
 * @returns {{list: any, writes: number, read: () => any, write: (key: string, value: any) => void}} 讀寫介面。
 */
function memory(initial = null) {
  return {
    list: initial,
    writes: 0,
    // 讀取紀錄。
    read() { return this.list && structuredClone(this.list); },
    // 寫入紀錄。
    write(key, value) { this.list = value; this.writes++; },
  };
}

/**
 * 發放一局獎勵。
 * @param {object} io 讀寫介面。
 * @param {object} [info] 覆寫的內容。
 * @returns {object} 發放結果。
 */
const grant = (io, info = {}) => L.grantRewards({ read: () => io.read(), write: (k, v) => io.write(k, v) }, { game: 'idiom', difficulty: 'easy', score: PASS, now: NOW, ...info });

test('學習遊戲與口袋地城的複本與正本逐字相同', () => {
  const source = readFileSync(new URL('../src/learnReward.js', import.meta.url), 'utf8');
  for (const dir of [...GIFT.learning, 'pocketdungeon']) assert.equal(readFileSync(new URL(`../games/${dir}/src/js/learnReward.js`, import.meta.url), 'utf8'), source, `${dir} 的複本要與 src/learnReward.js 相同`);
});

test('設定：60% 達標、前三局各 1 張、每日上限 3 張', () => {
  assert.deepEqual(L.LEARN_REWARD, { passRate: 0.6, dailyTickets: [1, 1, 1], reviewGold: 50 });
  assert.equal(L.DAILY_TICKET_MAX, 3);
  assert.ok(L.isPass(PASS) && L.isPass({ correct: 3, total: 5 }));
  assert.ok(!L.isPass(FAIL) && !L.isPass({ correct: 0, total: 0 }) && !L.isPass(undefined));
});

test('沒達標時不寫入任何紀錄，也不用掉今天的名額與第一次過關', () => {
  const io = memory();
  const r = grant(io, { score: FAIL, firstClear: true, firstPerfect: true, review: true });
  assert.deepEqual([r.pass, r.rewards, io.writes], [false, [], 0]);
  assert.match(L.rewardHtml(r), /再試一局/);
  assert.equal(grant(io, { firstClear: true }).rewards.length, 2);
});

test('每日上限：所有遊戲合計前三個達標局各 1 張，隔天重新計算；禮包與今日複習不占名額', () => {
  const io = memory();
  for (const game of ['idiom', 'words', 'science', 'social', 'olympiad']) grant(io, { game, firstClear: true, firstPerfect: true, review: true });
  assert.deepEqual(io.list.filter((r) => r.type === 'daily').map((r) => r.id).sort(), [`${DAY}:1`, `${DAY}:2`, `${DAY}:3`, `${DAY}:review`]);
  assert.equal(io.list.filter((r) => r.type !== 'daily').length, 10);
  assert.equal([...L.dailyTickets(io.list).values()].reduce((a, b) => a + b, 0), 3);
  assert.equal(io.list.find((r) => r.id === `${DAY}:review`).gold, L.LEARN_REWARD.reviewGold);
  grant(io, { now: new Date(2026, 11, 27) });
  assert.ok(io.list.some((r) => r.id === 'daily:2026-12-27:1'));
});

test('舊紀錄：改版前一天一筆照舊是 3 張，當天不再另外給；既有紀錄不被修改', () => {
  const old = [{ id: DAY, game: 'idiom', type: 'daily', tier: 1, label: 'x', at: 1 }, { id: 'words:easy:clear', game: 'words', type: 'clear', tier: 1, label: 'y', at: 2 }];
  const io = memory(structuredClone(old));
  assert.equal(L.dailyTickets(old).get(DAY), 3);
  assert.deepEqual(grant(io).rewards, []);
  assert.deepEqual(io.list, old);
});

test('統計：改版前完成的局數視為達標，不會重複算第一次；新的統計逐局累計', () => {
  const old = { completed: 4, noHint: 1 };
  assert.deepEqual(L.countPass(old, true, true), { firstClear: false, firstPerfect: false });
  assert.deepEqual([old.passed, old.passedNoHint], [5, 2]);
  const fresh = { completed: 0, noHint: 0 };
  assert.deepEqual(L.countPass(fresh, false, true), { firstClear: false, firstPerfect: false });
  fresh.completed = 1;
  fresh.noHint = 1;
  assert.deepEqual(L.countPass(fresh, true, false), { firstClear: true, firstPerfect: false });
  assert.deepEqual(L.countPass(fresh, true, true), { firstClear: false, firstPerfect: true });
});

test('每款學習遊戲的 recordComplete：沒達標不寫入獎勵，達標才寫入', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  for (const game of GIFT.learning) {
    store.clear();
    const s = await import(`../games/${game}/src/js/storage.js`);
    s.recordComplete('easy', 1000, 0, FAIL);
    assert.equal(store.has(L.REWARD_KEY), false, `${game} 沒達標不寫入`);
    s.recordComplete('easy', 1000, 0, PASS);
    const ids = JSON.parse(store.get(L.REWARD_KEY)).map((r) => r.id);
    assert.ok(ids.includes(`${game}:easy:clear`), `${game} 達標給第一次過關禮包`);
    assert.equal(ids.filter((id) => id.startsWith('daily:')).length, 1);
    assert.equal(s.loadStats().easy.passed, 1, `${game} 的統計保留達標次數`);
  }
  delete globalThis.localStorage;
});

test('亂猜拿不到獎勵：用真正的題庫亂選，達標機率很低', () => {
  assert.deepEqual(Object.keys(GUESSERS).sort(), [...GIFT.learning].sort(), '每款學習遊戲都要有亂猜機器人');
  for (const game of GIFT.learning) {
    for (const difficulty of ['easy', 'medium', 'hard', 'expert']) {
      // 數字填字的專家盤出題慢（空格 15 個以上，亂猜不可能達標），不在單元測試裡產生。
      if (game === 'crossmath' && difficulty === 'expert') continue;
      const rate = guessPassRate(game, difficulty, L.isPass, game === 'crossmath' && difficulty === 'easy' ? 400 : 100);
      if (rate === null) continue;
      // 數字填字的簡單盤只有 3～4 個空格，亂填全對的機會本來就高。
      const limit = game === 'crossmath' ? { easy: 0.3, medium: 0.25 }[difficulty] || 0.1 : 0.15;
      assert.ok(rate <= limit, `${game} ${difficulty} 亂猜達標率 ${rate}`);
    }
  }
});
