// 本機儲存：存檔、獎勵累計 10 題判定、題目紀錄、家長頁紀錄、設定與資料損毀。
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_LIMIT } from '../src/js/exam/config.js';
import { answer, newGame, real } from './helpers.mjs';

/** 記憶體版的 localStorage 內容。 */
const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
const store = await import('../src/js/storage.js');

/** 低年級自然的題目 id。 */
const IDS = real.subject('science').questions.filter((q) => q.level === 'easy').map((q) => q.id);
/** 獎勵紀錄的代碼。 */
const rewards = () => JSON.parse(data.get('games.rewards') || '[]').map((r) => r.id);
/** 作答幾題並存檔。 */
const play = (ids, right = () => true) => {
  const s = newGame(real, ids, { now: Date.now() });
  ids.forEach((_, i) => {
    answer(s, real, right(i));
    store.countItems(s, real.lookup);
  });
  return s;
};

beforeEach(() => data.clear());

test('存檔讀回相同；損毀時回報', () => {
  const s = newGame(real, IDS.slice(0, 5));
  answer(s, real, false);
  store.writeSave(s, real.lookup);
  assert.deepEqual(store.loadSave(real.lookup), { status: 'ok', state: s });
  data.set('exam.save', '{');
  assert.equal(store.loadSave(real.lookup).status, 'corrupt');
  store.clearSave();
  assert.equal(store.loadSave(real.lookup).status, 'none');
});

test('獎勵：累計 10 題才判定，6 題答對達標，剩下的留到下次', () => {
  play(IDS.slice(0, 8), (i) => i > 1);
  let r = store.judgeRewards();
  assert.deepEqual([r.results.length, r.waiting.easy, rewards()], [0, 8, []]);
  play(IDS.slice(8, 13), (i) => i < 1);
  r = store.judgeRewards();
  assert.deepEqual([r.results.length, r.results[0].score, r.waiting.easy], [1, { correct: 7, total: 10 }, 3]);
  assert.deepEqual(rewards().map((id) => id.replace(/\d{4}-\d{2}-\d{2}/, 'D')), ['exam:easy:clear', 'daily:D:1']);
  assert.equal(store.judgeRewards().results.length, 0, '再判定一次不會重複發');
  assert.equal(store.loadStats().easy.passed, 1);
});

test('獎勵：10 題只對 5 題不達標；全對另給第一次全對，看過解題重點就不算', () => {
  play(IDS.slice(0, 10), (i) => i < 5);
  assert.equal(store.judgeRewards().results[0].pass, false);
  assert.deepEqual(rewards(), []);
  play(IDS.slice(10, 20));
  store.judgeRewards();
  assert.ok(rewards().includes('exam:easy:clear') && rewards().includes('exam:easy:perfect'));
});

test('獎勵：同一題今天只加入累計一次，重複存檔、換一份評量都一樣', () => {
  const s = play(IDS.slice(0, 5));
  store.countItems(s, real.lookup);
  assert.equal(store.loadSet().easy.length, 5);
  const again = play(IDS.slice(0, 5));
  assert.equal(store.loadSet().easy.length, 5);
  assert.ok(again.items.every((it) => it.counted === 'repeat'));
  assert.deepEqual(store.triedToday().sort(), IDS.slice(0, 5).sort());
});

test('題目紀錄：第一次答錯進入複習，訂正不更新；出現次數另計', () => {
  store.markSeen(IDS.slice(0, 2), 1000);
  play(IDS.slice(0, 2), (i) => i === 1);
  const r = store.loadRecord();
  assert.deepEqual([r[IDS[0]].review, r[IDS[0]].box, r[IDS[0]].seen], [true, 1, 1]);
  assert.equal(r[IDS[1]].review, false);
});

test('統計：完成才計入；重設後保留達標次數，不會再拿一次第一次過關', () => {
  store.recordStart('easy');
  const s = play(IDS.slice(0, 10));
  store.recordComplete(s);
  store.judgeRewards();
  assert.deepEqual([store.loadStats().easy.started, store.loadStats().easy.completed, store.loadStats().easy.noHint, store.loadStats().easy.bestMs], [1, 1, 1, null]);
  store.resetStats();
  assert.deepEqual([store.loadStats().easy.completed, store.loadStats().easy.passed], [0, 1]);
});

test('家長頁：同一份更新不重複，最多 50 份，刪除一份不影響其他資料', () => {
  const entry = (id) => ({ id, at: id, mode: 'quest', subject: 'science', level: 'easy', correct: 4, total: 5, ms: 1, scopes: [{ subject: 'science', scope: 'e-body', correct: 4, total: 5 }], wrong: [IDS[0]], fixed: false });
  for (let i = 1; i <= HISTORY_LIMIT + 2; i++) store.saveHistory(entry(i));
  assert.equal(store.loadHistory().length, HISTORY_LIMIT);
  store.saveHistory({ ...entry(20), fixed: true });
  assert.equal(store.loadHistory().length, HISTORY_LIMIT);
  assert.equal(store.loadHistory().find((h) => h.id === 20).fixed, true);
  play(IDS.slice(0, 3), () => false);
  const before = ['exam.record', 'exam.set', 'exam.tries', 'exam.stats'].map((k) => data.get(k));
  store.deleteHistory(20);
  assert.ok(!store.loadHistory().some((h) => h.id === 20));
  assert.deepEqual(['exam.record', 'exam.set', 'exam.tries', 'exam.stats'].map((k) => data.get(k)), before);
});

test('資料損毀時使用預設值，不會中斷', () => {
  for (const bad of ['{', '[]', 'null', '"x"', '{"easy":"x"}', '[null,{"id":1}]']) {
    for (const k of ['set', 'stats', 'record', 'history', 'settings', 'tries']) data.set(`exam.${k}`, bad);
    assert.deepEqual(store.loadSet().easy, []);
    assert.equal(store.loadStats().easy.completed, 0);
    assert.deepEqual(store.loadHistory(), []);
    assert.equal(store.loadSettings().size, 24);
    assert.deepEqual(store.triedToday(), []);
    play(IDS.slice(0, 1));
  }
});
