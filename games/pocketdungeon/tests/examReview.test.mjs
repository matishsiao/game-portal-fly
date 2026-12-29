// 評量闖關錯題的單元測試：只挑短的錯題、到期優先、不重複、不碰進行中的評量；沒有錯題或資料損毀時與原本的出題完全相同；中途存檔與舊存檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildBanks } from '../../exam/scripts/bank.mjs';
import { EXAM_OPTION, EXAM_PROMPT, EXAM_SUBJECTS, EXAM_TRIPS, examQuestion, examWrongs, isBattleReady, isValidExam, noteTrip, pickExamWrong, recentExam } from '../src/js/pd/examReview.js';
import { addExamTrip, loadExamData, loadExamTrips, newCharacter } from '../src/js/storage.js';
import { answerAltar, openAltar, setAltarQuestion } from '../src/js/pd/altar.js';
import { answerBreak, resetBreak } from '../src/js/pd/break.js';
import { mathQuestion } from '../src/js/pd/quiz.js';
import { seededRng } from '../src/js/pd/rules.js';
import { World } from '../src/js/pd/world.js';

const BANKS = buildBanks();
/** 適合戰鬥的題目（id → 題目）。 */
const BANK = new Map(BANKS.flatMap((b) => b.questions).filter(isBattleReady).map((q) => [q.id, q]));
const IDS = [...BANK.keys()];
const TODAY = '2026-12-29';
/** 沒有出過任何題目。 */
const NONE = { used: [], recent: [] };

/**
 * 一筆錯題紀錄。
 * @param {string} due 下次複習日期。
 * @param {object} [more] 覆寫的欄位。
 * @returns {object} 紀錄。
 */
const wrong = (due, more = {}) => ({ seen: 1, last: 1, review: true, box: 1, due, ...more });

/** 換成測試用的 localStorage。 @returns {Map<string, string>} 內容。 */
function fakeStorage() {
  const data = new Map();
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  return data;
}

test('排版與複習日期的程式和評量闖關逐字相同，科目與排版方式一致', () => {
  for (const name of ['text.js', 'srs.js']) {
    assert.equal(readFileSync(new URL(`../src/js/exam/${name}`, import.meta.url), 'utf8'), readFileSync(new URL(`../../exam/src/js/exam/${name}`, import.meta.url), 'utf8'), `請複製 games/exam/src/js/exam/${name}`);
  }
  assert.deepEqual(BANKS.map((b) => [b.id, b.title, b.format]), Object.entries(EXAM_SUBJECTS).map(([id, s]) => [id, s.title, s.format]));
});

test('只收短的四選一：四科都有題目，沒有短文、資料、附圖、年份與鍵盤題', (t) => {
  for (const b of BANKS) {
    const ready = b.questions.filter(isBattleReady);
    t.diagnostic(`${b.title}：${ready.length} / ${b.questions.length} 題`);
    assert.ok(ready.length > 100, b.title);
    for (const q of ready) {
      assert.ok(q.type === 'choice' && !q.figure && !q.passage && !q.material && !q.asOf, q.id);
      const made = examQuestion(q, seededRng(1));
      assert.ok(isValidExam(made), q.id);
      assert.equal(made.options[made.answer], q.options[q.answer].text);
      assert.deepEqual([made.prompt, made.explain], [q.question, q.explain]);
    }
  }
  const q = BANK.get(IDS[0]);
  assert.ok(isBattleReady({ ...q, question: '字'.repeat(EXAM_PROMPT) }));
  for (const bad of [null, 5, {}, { ...q, question: '字'.repeat(EXAM_PROMPT + 1) }, { ...q, options: q.options.map((o, k) => ({ text: k + '字'.repeat(EXAM_OPTION) })) }, { ...q, figure: { svg: 'a' } }, { ...q, passage: 'p' },
    { ...q, material: {} }, { ...q, asOf: '2024' }, { ...q, type: 'number' }, { ...q, answer: 4 }, { ...q, options: null }, { ...q, options: [q.options[0], q.options[0], q.options[1], q.options[2]] }, { ...q, id: 'art:1' }, { ...q, explain: undefined }]) assert.ok(!isBattleReady(bad));
});

test('到期的錯題優先，沒有到期的才出其他還沒學會的；已學會或沒錯過的不出', () => {
  const [a, b, c, d, e] = IDS;
  const record = { [a]: wrong('2026-12-29'), [b]: wrong('2026-12-01'), [c]: wrong('2026-12-30'), [d]: { seen: 3, last: 1, review: false, box: 0, due: null }, [e]: wrong('2027-06-01') };
  const list = examWrongs({ record, save: undefined }, TODAY);
  // 比最長間隔還遠的日期（裝置時間被往回調）和評量闖關一樣視為到期。
  assert.deepEqual(list, { due: [a, b, e], rest: [c] });
  const rng = seededRng(4);
  const seen = new Set();
  for (let k = 0; k < 100; k++) seen.add(pickExamWrong(BANK, list, NONE, rng).question.key);
  assert.deepEqual([...seen].sort(), [a, b, e].map((id) => `exam:${id}`).sort());
  const used = [a, b, e].map((id) => `exam:${id}`);
  assert.equal(pickExamWrong(BANK, list, { used, recent: [] }, rng).question.key, `exam:${c}`);
  assert.equal(pickExamWrong(BANK, list, { used: [], recent: used }, rng).question.key, `exam:${c}`);
  assert.deepEqual(pickExamWrong(BANK, list, { used, recent: [`exam:${c}`] }, rng), { question: null, found: true });
});

test('自然與社會題已在同一趟的祭壇出過時不再出', () => {
  const id = IDS.find((k) => k.startsWith('science:'));
  assert.equal(pickExamWrong(BANK, { due: [id], rest: [] }, { used: [id], recent: [] }, seededRng(1)).question, null);
});

test('進行中的評量用到的題目都不出；存檔讀不出內容時一題都不出', () => {
  const [a, b] = IDS;
  const record = { [a]: wrong('2026-12-01'), [b]: wrong('2026-12-01') };
  for (const mode of ['mock', 'quest', 'review']) assert.deepEqual(examWrongs({ record, save: { mode, submitted: false, items: [{ id: a }] } }, TODAY).due, [b], mode);
  for (const save of [null, 5, {}, { items: 'x' }, { items: [null] }, { items: [{ id: 3 }] }]) assert.deepEqual(examWrongs({ record, save }, TODAY), { due: [], rest: [] });
});

test('紀錄或題庫損毀、題目已移除：都挑不到，不拋錯', () => {
  const rng = seededRng(6);
  for (const record of [undefined, null, 5, 'a', [1], { [IDS[0]]: null }, { [IDS[0]]: { review: 'yes' } }, { [IDS[0]]: wrong('明天') }, { [IDS[0]]: wrong('2026-12-01', { box: 9 }) }, { [IDS[0]]: { review: true, box: 1 } }, { noid: wrong('2026-12-01') }, { 'toString:1': wrong('2026-12-01') }]) {
    assert.deepEqual(examWrongs({ record, save: undefined }, TODAY), { due: [], rest: [] }, JSON.stringify(record));
  }
  const gone = examWrongs({ record: { 'math:m4-99999': wrong('2026-12-01') }, save: undefined }, TODAY);
  assert.deepEqual(pickExamWrong(BANK, gone, NONE, rng), { question: null, found: false });
  assert.deepEqual(pickExamWrong(new Map(), { due: [IDS[0]], rest: [] }, NONE, rng), { question: null, found: false });
});

test('同一題隔兩趟才再出；同一趟存檔前重新整理仍挑到同一題', () => {
  const id = IDS[7];
  const list = { due: [id], rest: [] };
  let trips = [];
  const shown = [];
  for (let run = 100; run < 109; run++) {
    /** 這一趟的出題。 */
    const pick = () => pickExamWrong(BANK, list, { used: [], recent: recentExam(trips, run) }, seededRng(run));
    const { question, found } = pick();
    assert.ok(found);
    trips = noteTrip(trips, run, question?.key);
    // 還沒存檔就重新整理：同一題、同樣的選項順序。
    assert.deepEqual(pick().question, question);
    assert.ok(trips.length <= EXAM_TRIPS);
    if (question) shown.push(run);
  }
  assert.deepEqual(shown, [100, 103, 106]);
});

test('用評量闖關真正的紀錄函式：讀得到錯題，評量闖關的資料逐位元組不變，只寫口袋地城自己的鍵', async () => {
  const data = fakeStorage();
  const exam = await import('../../exam/src/js/storage.js');
  const { createGame } = await import('../../exam/src/js/game.js');
  const all = new Map(BANKS.flatMap((b) => b.questions).map((q) => [q.id, q]));
  /** 由 id 取得題目。 */
  const lookup = (id) => all.get(id) || null;
  const ids = Object.keys(EXAM_SUBJECTS).map((s) => IDS.find((id) => id.startsWith(`${s}:`)));
  const state = createGame({ difficulty: 'easy', mode: 'quest', subject: 'math', level: 'g4', scopes: [], size: 4, ids, stages: [4], lookup, now: 1 });
  exam.markSeen(ids, 1);
  for (const it of state.items) Object.assign(it, { first: 'wrong', mistakes: 1, done: true });
  exam.writeSave(state, lookup);
  // 評量還沒完成：不出。
  assert.deepEqual(examWrongs(loadExamData(), TODAY), { due: [], rest: [] });
  exam.clearSave();
  const list = examWrongs(loadExamData(), '2099-01-01');
  assert.deepEqual([...list.due, ...list.rest].sort(), [...ids].sort());
  const before = JSON.stringify([...data]);
  const { question } = pickExamWrong(BANK, list, NONE, seededRng(2));
  addExamTrip(5, question.key);
  addExamTrip(6);
  assert.deepEqual(loadExamTrips(), [{ run: 5, keys: [question.key] }, { run: 6, keys: [] }]);
  assert.equal(JSON.stringify([...data].filter(([k]) => k !== 'pocketdungeon.exam')), before);
  for (const bad of ['{', '5', '{"a":1}', '[null,{"run":"a","keys":[]},{"run":1,"keys":[2]}]']) {
    data.set('pocketdungeon.exam', bad);
    assert.deepEqual(loadExamTrips(), [], bad);
  }
  data.set('exam.save', '{');
  assert.equal(loadExamData().save, null, '損毀的存檔與沒有存檔要分得出來');
  delete globalThis.localStorage;
});

/**
 * 建立打到 Boss、破綻題開著的探險。
 * @param {object | null} question 題目。
 * @returns {World} 探險。
 */
function atBreak(question) {
  const w = new World(newCharacter('warrior', 'a'), { area: 'medium', depth: 1, seed: 7, floor: 3 }, seededRng(1));
  Object.assign(w.brk, { asking: true, count: 1, total: 1, down: 3, question });
  return w;
}

/**
 * 存檔後重新讀取。
 * @param {World} w 探險。
 * @returns {World} 讀回的探險。
 */
const reload = (w) => World.restore(newCharacter('warrior', 'a'), JSON.parse(JSON.stringify(w.snapshot())), seededRng(1));

test('破綻題：中途存檔保留同一題與選項順序；這個 Boss 換過題的紀錄保留，進化 Boss 重新算', () => {
  const question = examQuestion(BANK.get(IDS[3]), seededRng(9));
  const w = atBreak(question);
  w.brk.exam = true;
  const back = reload(w);
  assert.deepEqual(back.brk.question, question);
  assert.equal(back.brk.exam, true);
  assert.ok(back.brk.asking);
  resetBreak(back);
  assert.ok(!back.brk.exam);
  assert.deepEqual(atBreak({ ...question, options: ['a'] }).snapshot().brk.question.options, ['a']);
  assert.equal(reload(atBreak({ ...question, options: ['a'] })).brk.question, null, '損毀的題目不恢復，重新出題');
});

test('答對評量錯題和答對心算的重擊相同，答錯都沒有重擊', () => {
  /** 作答後推進一步，回傳 Boss 剩下的血量。 */
  const hp = (question, right) => {
    const w = atBreak(question);
    assert.ok(answerBreak(w, right));
    assert.ok(!answerBreak(w, right), '只能作答一次');
    w.update(1 / 60, { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false });
    return w.boss().hp;
  };
  const exam = examQuestion(BANK.get(IDS[3]), seededRng(9));
  const math = mathQuestion(1, seededRng(9));
  assert.equal(hp(exam, true), hp(math, true));
  assert.equal(hp(exam, false), hp(math, false));
  assert.ok(hp(exam, true) < hp(exam, false));
});

test('沒有換過評量錯題時，探險存檔的內容和加入之前相同', () => {
  assert.deepEqual(Object.keys(atBreak(mathQuestion(1, seededRng(2))).snapshot().brk), ['bars', 'gauge', 'count', 'total', 'down', 'asking', 'strike', 'question', 'used', 'safe']);
});

test('祭壇：評量錯題與心算抽到相同的祝福；答錯記入結算的複習，看解說途中重新整理仍是同一題', () => {
  /** 用一題打開祭壇並作答。 */
  const play = (question, right) => {
    const w = new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor: 0 }, seededRng(1));
    w.monsters = [];
    Object.assign(w.player, { x: w.floor.altar.x, y: w.floor.altar.y });
    assert.ok(openAltar(w));
    setAltarQuestion(w, question);
    assert.ok(answerAltar(w, right ? question.answer : (question.answer + 1) % question.options.length));
    return w;
  };
  const exam = examQuestion(BANK.get(IDS[3]), seededRng(9));
  const math = mathQuestion(1, seededRng(9));
  assert.deepEqual(play(exam, true).altar.offers, play(math, true).altar.offers);
  const w = play(exam, false);
  assert.deepEqual(w.altar.review, [{ game: 'exam', subject: exam.subject, prompt: exam.prompt }]);
  const back = reload(w);
  assert.deepEqual([back.altar.phase, back.altar.question, back.altar.review], ['fix', exam, w.altar.review]);
  assert.ok(answerAltar(back, exam.answer));
  const plain = play(math, false);
  answerAltar(plain, math.answer);
  assert.deepEqual(back.altar.offers, plain.altar.offers);
});
