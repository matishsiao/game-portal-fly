// 祭壇複習題的單元測試：短題與題庫一致、出題順序、只出做過的題目、紀錄損毀或題目移除時退回、紀錄唯讀。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStudy, renderStudy, MAX_OPTION, MAX_PROMPT } from '../scripts/gen-study-bank.mjs';
import { STUDY_GAMES, isValidStudy, pickStudy, studyHistory, studyQuestion } from '../src/js/pd/study.js';
import { seededRng } from '../src/js/pd/rules.js';
import { addAltarRecent, loadAltarRecent, loadStudyRecords } from '../src/js/storage.js';

const TEXT = readFileSync(new URL('../src/data/study.json', import.meta.url), 'utf8');
const BANK = JSON.parse(TEXT);
/** 沒有出過任何題目。 */
const NONE = { used: [], recent: [] };

/** 換成測試用的 localStorage。 @returns {Map<string, string>} 內容。 */
function fakeStorage() {
  const data = new Map();
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  return data;
}

test('短題和自然探險、社會科學的題庫一致', () => {
  assert.equal(TEXT, renderStudy(buildStudy()), '題庫有變動時執行 node scripts/gen-study-bank.mjs');
});

test('每一題都符合長度、選項不重複，正解與解說和原題相同', () => {
  const rng = seededRng(3);
  for (const game of Object.keys(STUDY_GAMES)) {
    const source = new Map(JSON.parse(readFileSync(new URL(`../../${game}/src/data/questions.json`, import.meta.url), 'utf8')).questions.map((q) => [q.id, q]));
    assert.ok(BANK[game].length > 400);
    for (const row of BANK[game]) {
      const q = studyQuestion(game, row, rng);
      const src = source.get(row[0]);
      assert.ok(isValidStudy(q), row[0]);
      assert.ok([...q.prompt].length <= MAX_PROMPT && q.options.every((o) => [...o].length <= MAX_OPTION), row[0]);
      assert.deepEqual([q.prompt, q.options[q.answer], q.explain], [src.question, src.options[src.answer].text, src.explain]);
      assert.ok(!src.figure && !src.material, `${row[0]} 需要另外看圖或資料`);
    }
  }
});

test('用兩個學習遊戲真正的紀錄函式：只算作答過的，答錯過的優先', async () => {
  const data = fakeStorage();
  const science = await import('../../science/src/js/storage.js');
  const social = await import('../../social/src/js/storage.js');
  const [a, b, c] = BANK.science.map((r) => r[0]);
  const [d, e, f] = BANK.social.map((r) => r[0]);
  science.markSeen([a, b, c], 1000);
  social.markSeen([d, e, f], 1000);
  assert.deepEqual(studyHistory(loadStudyRecords()), { wrong: [], done: [] }, '只開局、還沒答到的題目不算做過');
  science.markResult(a, false, '2026-01-01');
  science.markResult(b, true, '2026-01-01');
  social.markResult(d, false, 1000);
  social.markResult(e, true, 1000);
  const before = JSON.stringify([...data]);
  const history = studyHistory(loadStudyRecords());
  assert.deepEqual(history, { wrong: [`science:${a}`, `social:${d}`], done: [`science:${b}`, `social:${e}`] });
  const rng = seededRng(5);
  const seen = new Set();
  for (let k = 0; k < 200; k++) seen.add(pickStudy(BANK, history, NONE, rng).key);
  assert.deepEqual([...seen].sort(), history.wrong.slice().sort(), '有答錯過的就只出答錯過的');
  // 答錯過的這趟都出過了：改出做過的；都出過了就沒有（改出心算）。
  assert.ok(history.done.includes(pickStudy(BANK, history, { used: history.wrong, recent: [] }, rng).key));
  assert.equal(pickStudy(BANK, history, { used: [...history.wrong, ...history.done], recent: [] }, rng), null);
  // 最近出過的先避開；只剩最近出過的錯題時仍然出錯題。
  for (let k = 0; k < 30; k++) assert.equal(pickStudy(BANK, history, { used: [], recent: [history.wrong[0]] }, rng).key, history.wrong[1]);
  assert.ok(history.wrong.includes(pickStudy(BANK, history, { used: [], recent: history.wrong }, rng).key));
  assert.equal(JSON.stringify([...data]), before, '出題不修改任何紀錄');
  delete globalThis.localStorage;
});

test('沒有紀錄、紀錄損毀、題目已移除或太長、題庫讀取失敗：都回傳 null，不拋錯', () => {
  const data = fakeStorage();
  const rng = seededRng(6);
  const none = () => pickStudy(BANK, studyHistory(loadStudyRecords()), NONE, rng);
  assert.equal(none(), null);
  for (const bad of ['{', 'null', '5', '"a"', '[1,2]', '{"easy-001":null,"easy-002":3,"x":{"review":"yes","box":"a"}}', '{"gone-999":{"review":true}}', '{"__proto__":{"review":true}}']) {
    data.set('science.record', bad);
    data.set('social.record', bad);
    assert.equal(none(), null, bad);
  }
  const history = { wrong: [`science:${BANK.science[0][0]}`], done: [] };
  for (const bank of [null, 'x', {}, { science: 'x', social: null }]) assert.equal(pickStudy(bank, history, NONE, rng), null);
  delete globalThis.localStorage;
});

test('最近出過的題目最多記 20 題，壞資料視為沒有；只寫自己的鍵', () => {
  const data = fakeStorage();
  for (let k = 0; k < 25; k++) addAltarRecent(`science:${k}`);
  addAltarRecent('science:10');
  assert.equal(loadAltarRecent().length, 20);
  assert.equal(loadAltarRecent().at(-1), 'science:10');
  assert.deepEqual([...data.keys()], ['pocketdungeon.altar']);
  data.set('pocketdungeon.altar', '{"a":1}');
  assert.deepEqual(loadAltarRecent(), []);
  delete globalThis.localStorage;
});
