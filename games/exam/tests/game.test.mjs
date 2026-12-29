// 評量的規則：四種題型的作答與提示、分關與星星、訂正關、模擬考與存檔驗證。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/js/game.js';
import { answer, extra, fill, newGame, real, seeded } from './helpers.mjs';

/** 自然題庫中某個題型的前幾題。 */
const ids = (type, n = 1) => real.subject('science').questions.filter((q) => q.type === type).slice(0, n).map((q) => q.id);
/** 存檔讀回後仍合法而且內容相同。 */
const roundTrip = (s, bank) => {
  const copy = JSON.parse(JSON.stringify(s));
  assert.ok(G.isValidSave(copy, bank.lookup), JSON.stringify(copy).slice(0, 300));
  assert.deepEqual(copy, s);
};

test('選擇題：第一次答錯看選項提示，第二次起加上解題重點；第一次的結果不會改變', () => {
  const s = newGame(real, ids('choice'));
  const item = G.currentItem(s);
  fill(s, real, false);
  assert.deepEqual([item.first, item.mistakes, item.keysShown, item.done], ['wrong', 1, 0, false]);
  fill(s, real, false);
  assert.deepEqual([item.mistakes, item.keysShown], [2, 1]);
  assert.equal(G.nextQuestion(s, real.lookup), null, '沒答對不能到下一題');
  fill(s, real, true);
  assert.deepEqual([item.first, item.done], ['wrong', true]);
});

test('排順序與分類：對的鎖定、錯的退回，每次有錯只算 1 次', () => {
  for (const type of ['order', 'sort']) {
    const s = newGame(real, ids(type));
    const item = G.currentItem(s);
    const q = real.lookup(item.id);
    assert.equal(G.check(s, q).result, 'ignored', '沒放滿不能檢查');
    fill(s, real, false);
    assert.equal(item.mistakes, 1);
    assert.ok(item.lastWrong.every((i) => item.place[i] === -1 && !item.locked[i]));
    roundTrip(s, real);
    fill(s, real, true);
    assert.ok(item.done && item.locked.every(Boolean) && item.first === 'wrong');
  }
});

test('填數字題：常見錯誤只看對應的提示，其他錯誤顯示解題重點；重複的答案不重複扣', () => {
  const s = newGame(extra, ['math:m4-001']);
  const q = extra.lookup('math:m4-001');
  const item = G.currentItem(s);
  /** 輸入並檢查。 */
  const tryNumber = (text) => {
    G.typeKey(s, 'clear', q);
    for (const k of text) G.typeKey(s, k, q);
    return G.check(s, q).result;
  };
  assert.equal(tryNumber('145'), 'wrong');
  assert.equal(item.keysShown, 0);
  assert.equal(tryNumber('145'), 'same');
  assert.equal(item.mistakes, 1);
  assert.equal(tryNumber('60'), 'wrong');
  assert.equal(item.keysShown, 1);
  assert.equal(G.reveal(s), false, '答錯 3 次以後才能看答案');
  tryNumber('61');
  roundTrip(s, extra);
  assert.equal(G.reveal(s), true);
  assert.deepEqual([item.done, item.first], [true, 'wrong']);
  roundTrip(s, extra);
});

test('分數題：可以切換格子；沒約分時提醒，不算答錯', () => {
  const s = newGame(extra, ['math:m5-001']);
  const q = extra.lookup('math:m5-001');
  ['2', '2', '8'].forEach((k, i) => {
    G.setField(s, i, q);
    G.typeKey(s, k, q);
  });
  assert.equal(G.check(s, q).result, 'form');
  assert.equal(G.currentItem(s).first, null);
  fill(s, extra, true);
  assert.equal(G.currentItem(s).first, 'ok');
});

test('解題重點：每 8 題 4 次，用過不算全對但仍算第一次答對', () => {
  const s = newGame(real, ids('choice', 9));
  assert.equal(s.hintLimit, 8);
  assert.equal(G.showKey(s), 'shown');
  G.showKey(s);
  assert.equal(G.showKey(s), 'all-shown');
  for (let i = 0; i < 9; i++) answer(s, real, true);
  assert.equal(G.isOver(s), true);
  assert.equal(G.isPerfect(s), false);
  assert.deepEqual(G.firstTryScore(s), { correct: 9, total: 9 });
});

test('分關：換關時回報，星星依第一次作答', () => {
  const s = newGame(real, ids('choice', 10), { stages: [5, 5] });
  const results = Array.from({ length: 10 }, (_, i) => answer(s, real, ![0, 5, 6, 7].includes(i)));
  assert.deepEqual(results, ['next', 'next', 'next', 'next', 'stage', 'next', 'next', 'next', 'next', 'play']);
  assert.deepEqual([0, 1].map((i) => G.starsOf(G.stageItems(s, i))), [2, 1]);
  assert.equal(G.starsOf(s.items.filter((it) => it.first === 'ok')), 3);
});

test('訂正關：題目等於第一次答錯的題目，又錯的會再出現，全部一次答對才完成', () => {
  const list = ids('choice', 5);
  const s = newGame(real, list);
  for (let i = 0; i < 5; i++) answer(s, real, i > 1);
  assert.ok(G.canFix(s) && !G.isOver(s));
  roundTrip(s, real);
  assert.ok(G.startFix(s, real.lookup, seeded(3)));
  assert.deepEqual(s.fix.map((it) => it.id), list.slice(0, 2));
  assert.equal(G.hintsLeft(s), Infinity);
  const { mistakes } = s;
  assert.equal(answer(s, real, false), 'next');
  assert.equal(s.fix.length, 3);
  assert.equal(s.mistakes, mistakes, '訂正關的答錯不計入');
  roundTrip(s, real);
  assert.equal(answer(s, real, true), 'next');
  assert.deepEqual(G.fixProgress(s), { done: 1, total: 2 });
  assert.equal(answer(s, real, true), 'done');
  assert.ok(s.completed);
  assert.deepEqual(G.firstTryScore(s), { correct: 3, total: 5 }, '第一次作答的結果不受訂正影響');
});

test('全部答對時沒有訂正關，直接完成', () => {
  const s = newGame(real, ids('choice', 5));
  const results = Array.from({ length: 5 }, () => answer(s, real, true));
  assert.equal(results.at(-1), 'done');
  assert.ok(G.isPerfect(s));
});

test('模擬考：交卷前不判定、可改答案與跳題；沒作答算答錯，再進訂正關', () => {
  const list = [...ids('choice', 3), ...ids('order'), ...ids('sort')];
  const s = newGame(real, list, { mode: 'mock', timed: true });
  assert.deepEqual([s.stages, s.limitMs, s.hintLimit], [[5], 300000, 0]);
  fill(s, real, false);
  fill(s, real, true);
  const item = s.items[0];
  assert.deepEqual([item.picked.length, item.first, item.done, item.keysShown], [1, null, false, 0]);
  assert.equal(G.showKey(s), 'ignored');
  assert.equal(G.check(s, real.lookup(item.id)).result, 'ignored');
  G.goTo(s, 3);
  fill(s, real, true);
  G.goTo(s, 4);
  fill(s, real, false);
  assert.ok(s.items.every((it) => it.first === null && !it.locked.some(Boolean)), '交卷前沒有任何判定');
  roundTrip(s, real);
  assert.ok(G.submitMock(s, real.lookup));
  assert.deepEqual(s.items.map((it) => it.first), ['ok', 'wrong', 'wrong', 'ok', 'wrong']);
  assert.equal(G.submitMock(s, real.lookup), false);
  roundTrip(s, real);
  G.startFix(s, real.lookup);
  assert.equal(s.fix.length, 3);
});

test('模擬考：填數字題沒約分算答錯；全對時直接完成', () => {
  const s = newGame(extra, ['math:m5-001', 'math:m4-002'], { mode: 'mock' });
  const q = extra.lookup('math:m5-001');
  ['2', '2', '8'].forEach((k, i) => {
    G.setField(s, i, q);
    G.typeKey(s, k, q);
  });
  G.goTo(s, 1);
  fill(s, extra, true);
  G.submitMock(s, extra.lookup);
  assert.deepEqual(s.items.map((it) => it.first), ['wrong', 'ok']);
  const all = newGame(extra, ['math:m4-002'], { mode: 'mock' });
  fill(all, extra, true);
  G.submitMock(all, extra.lookup);
  assert.ok(G.isOver(all));
});

test('各範圍的結果', () => {
  const s = newGame(extra, ['math:m4-001', 'math:m4-002', 'chinese:c4-004']);
  answer(s, extra, false);
  answer(s, extra, true);
  answer(s, extra, true);
  assert.deepEqual(G.scopeResults(s, extra.lookup), [{ subject: 'math', scope: 'm4-angle', correct: 1, total: 2 }, { subject: 'chinese', scope: 'c4-words', correct: 1, total: 1 }]);
});

test('存檔驗證：不存在的題目、矛盾或被改過的資料視為損毀', () => {
  const s = newGame(real, ids('choice', 5));
  answer(s, real, false);
  /** 修改後不合法。 */
  const bad = (change) => {
    const copy = JSON.parse(JSON.stringify(s));
    change(copy);
    assert.equal(G.isValidSave(copy, real.lookup), false, change.toString());
  };
  bad((x) => { x.v = 99; });
  bad((x) => { x.items[0].id = 'science:none'; });
  bad((x) => { x.items[0].first = 'ok'; });
  bad((x) => { x.items[3].first = 'ok'; });
  bad((x) => { x.items[1].order = [0, 0, 1, 2]; });
  bad((x) => { x.stages = [4]; });
  bad((x) => { x.phase = 'fix'; });
  bad((x) => { x.index = 9; });
  bad((x) => { x.elapsedMs = -1; });
  for (const x of [null, [], 'x', {}]) assert.equal(G.isValidSave(x, real.lookup), false);
});

test('排序題一定打亂：不會剛好照正確順序顯示', () => {
  const q = real.questions.find((x) => x.type === 'order' && x.items.length <= 4);
  for (let seed = 0; seed < 200; seed++) {
    const { order } = newGame(real, [q.id], { rng: seeded(seed) }).items[0];
    assert.deepEqual(order.slice().sort(), q.items.map((_, i) => i));
    assert.notDeepEqual(order, q.items.map((_, i) => i));
  }
});
