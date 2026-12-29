// 測試獎勵不能靠重開取得：同一題只算第一次作答、出題避開今天答過的題目，以及舊存檔相容。
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../src/learnReward.js';
import { GIFT } from '../games/pocketdungeon/src/js/pd/data.js';
import * as rounds from './rounds.mjs';

/** 記憶體版的 localStorage 內容。 */
const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };

/** 每款遊戲的 storage 模組。 */
const stores = Object.fromEntries(await Promise.all(GIFT.learning.map(async (g) => [g, await import(`../games/${g}/src/js/storage.js`)])));
/** 以題目 id 計算「同一題只算第一次」的遊戲（數學填字每盤都是新產生的，不需要；評量闖關累計 10 題判定，另見 tests/exam.test.mjs）。 */
const BY_ID = GIFT.learning.filter((g) => !['crossmath', 'exam'].includes(g));

/** 目前的獎勵紀錄代碼。 */
const rewardIds = () => JSON.parse(data.get(L.REWARD_KEY) || '[]').map((r) => r.id);

/**
 * 以指定日期執行（同時替換 Date，讓 storage 使用同一天）。
 * @param {string} iso 本機時間，例如 `2026-12-26T10:00:00`。
 * @param {() => any} fn 要執行的內容。
 * @returns {any} fn 的回傳值。
 */
function at(iso, fn) {
  const Real = globalThis.Date;
  const fixed = new Real(iso).getTime();
  globalThis.Date = class extends Real {
    // 沒有參數時固定為指定時間。
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    // 目前時間。
    static now() { return fixed; }
  };
  try { return fn(); } finally { globalThis.Date = Real; }
}

/**
 * 完成一局並發放獎勵。
 * @param {string} game 遊戲目錄。
 * @param {object} state 已作答完的狀態。
 * @returns {object} 獎勵發放結果。
 */
function complete(game, state) {
  const store = stores[game];
  const perfect = ['idiom', 'words', 'spelling'].includes(game) ? state.hintsUsed : state.mistakes === 0 && state.hintsUsed === 0;
  // 舊版沒有 scoreRound，直接用這一局的成績。
  const score = store.scoreRound ? store.scoreRound(state) : rounds.PLAY[game].firstTryScore(state);
  const { reward } = store.recordComplete(state.difficulty, 1000, perfect, score);
  store.clearSave();
  return reward;
}

beforeEach(() => data.clear());

for (const game of BY_ID) {
  const play = rounds.PLAY[game];
  const store = stores[game];

  test(`${game}：答錯看過答案後，同一組題目重開憑記憶全對，也拿不到任何獎勵`, () => {
    const s = play.create(1);
    play.answer(s, false, store.writeSave);
    // 離開再進來：存檔讀回後放棄，重新開始同一組題目。
    assert.equal(play.load(store).status, 'ok');
    const again = play.create(1);
    assert.deepEqual(play.ids(again), play.ids(s));
    play.answer(again, true, store.writeSave);
    const reward = complete(game, again);
    assert.deepEqual([reward.pass, reward.rewards, rewardIds()], [false, [], []]);
    assert.ok(reward.score.repeat > 0);
    assert.match(L.rewardHtml(reward), /今天已經作答過，不重複計分/);
  });

  test(`${game}：同一組題目達標後再玩一次，不會再拿到入場卷；換新題目可以`, () => {
    const first = play.create(1);
    play.answer(first, true, store.writeSave);
    assert.equal(complete(game, first).pass, true);
    const before = rewardIds();
    const again = play.create(1);
    play.answer(again, true, store.writeSave);
    complete(game, again);
    assert.deepEqual(rewardIds(), before);
    // 換新的一局：避開今天答過的題目。
    const fresh = play.create(2, store.triedToday ? store.triedToday() : []);
    assert.deepEqual(play.ids(fresh).filter((id) => play.ids(first).includes(id)), [], '題庫足夠時不出今天答過的題目');
    play.answer(fresh, true, store.writeSave);
    assert.equal(complete(game, fresh).pass, true);
    assert.equal(rewardIds().filter((id) => id.startsWith('daily:')).length, 2);
  });

  test(`${game}：答錯過少數題目後重開全對，不給第一次全對`, () => {
    const s = play.create(1);
    play.answer(s, false, store.writeSave, 1);
    const again = play.create(1);
    play.answer(again, true, store.writeSave);
    const reward = complete(game, again);
    assert.equal(reward.pass, true);
    assert.equal(rewardIds().some((id) => id.endsWith(':perfect')), false);
  });

  test(`${game}：隔天再遇到同一題重新計分；跨日繼續昨天的一局不會影響今天的題目`, () => {
    const s = play.create(1);
    at('2026-12-26T20:00:00', () => play.answer(s, false, store.writeSave));
    at('2026-12-27T08:00:00', () => {
      const saved = play.load(store);
      assert.equal(saved.status, 'ok');
      store.writeSave(saved.state);
      const again = play.create(1);
      play.answer(again, true, store.writeSave);
      assert.equal(complete(game, again).pass, true);
    });
  });

  test(`${game}：改版前的存檔照常讀取，已答錯的題目重開後仍以第一次計分`, () => {
    const s = play.create(1);
    play.answer(s, false, () => {});
    const old = JSON.parse(JSON.stringify(s));
    delete old.noted;
    data.set(`${game}.save`, JSON.stringify(old));
    data.set(`${game}.stats`, JSON.stringify({ easy: { started: 3, completed: 2, bestMs: 900, totalMs: 2000, noHint: 1 } }));
    data.set(L.REWARD_KEY, JSON.stringify([{ id: `${game}:easy:clear`, game, type: 'clear', tier: 1, label: 'x', at: 1 }]));
    const saved = play.load(store);
    assert.equal(saved.status, 'ok');
    const { noted, ...rest } = saved.state;
    assert.deepEqual(rest, old, '進行中的內容不變');
    const again = play.create(1);
    play.answer(again, true, store.writeSave);
    assert.equal(complete(game, again).pass, false);
    assert.deepEqual(rewardIds(), [`${game}:easy:clear`], '既有獎勵保留');
    assert.equal(store.loadStats().easy.completed, 3);
  });
}

for (const game of ['science', 'social']) {
  test(`${game}：今日複習重開題目不變，已答錯的題目即使跨日仍以第一次計分`, () => {
    const play = rounds.PLAY[game];
    const s = play.create(1);
    s.mode = 'review';
    at('2026-12-26T23:50:00', () => play.answer(s, false, stores[game].writeSave));
    at('2026-12-27T00:10:00', () => {
      const again = play.restart(s);
      assert.deepEqual(play.ids(again), play.ids(s));
      play.answer(again, true, stores[game].writeSave);
      assert.equal(play.load(stores[game]).status, 'ok');
      assert.equal(L.isPass(stores[game].scoreRound(again)), false);
    });
  });
}

test('每款遊戲的重開都換新題（今日複習除外），出題都避開今天答過的題目', () => {
  for (const game of GIFT.learning) {
    const app = readFileSync(new URL(`../games/${game}/src/js/app.js`, import.meta.url), 'utf8');
    const body = app.slice(app.indexOf('async function restartCurrent'));
    assert.match(body.slice(0, body.indexOf('\n}\n')), /startNewGame\(.*restart: true/s, `${game} 重開要開新題目`);
    if (game !== 'crossmath') assert.match(app, /triedToday\(\)/, `${game} 出題要避開今天答過的題目`);
  }
});

test('損毀或過期的作答紀錄視為空白，不影響遊戲', () => {
  const io = (value) => ({ read: () => value, write() {} });
  for (const bad of [null, [], 'x', { day: 'x', items: { a: 0 } }, { day: L.rewardDay(), items: null }, { day: L.rewardDay(), items: { a: 9 } }]) assert.deepEqual(L.loadTries(io(bad), 'words'), {});
});
