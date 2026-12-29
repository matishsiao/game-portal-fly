// 題庫：與來源逐字相同、id 不重複、年級與範圍正確；數學與國語的格式、附圖與注音檢查。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXTRA, bankIndex, buildBanks } from '../scripts/bank.mjs';
import { assertExtra, compactSvg } from '../scripts/bank-rules.mjs';
import { createBank, subjectOf } from '../src/js/exam/bank.js';
import { FIXTURES, extra, real } from './helpers.mjs';

/**
 * 讀取 JSON。
 * @param {string} path 相對於本檔案的路徑。
 * @returns {any} 內容。
 */
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('自然與社會的題目逐字取自來源，數量相同，id 不重複', () => {
  for (const [id, path] of [['science', '../../science/src/data/questions.json'], ['social', '../../social/src/data/questions.json']]) {
    const source = json(path).questions;
    const mine = real.subject(id).questions;
    assert.equal(mine.length, source.length);
    source.forEach((q, i) => {
      const { subjectId, level, scope, ...rest } = mine[i];
      assert.deepEqual(rest, { ...q, id: `${id}:${q.id}` });
      assert.equal(subjectId, id);
      assert.ok(real.scope(id, scope).level === level && real.level(id, level), `${q.id} 的範圍與年級`);
    });
  }
  assert.equal(new Set(real.questions.map((q) => q.id)).size, real.questions.length);
});

test('數學與國語的題目逐字取自來源；國語的 level 換成深淺，只供檢查的依據不放進遊戲', () => {
  for (const [id, files] of [['math', ['g4-2', 'g4', 'g5-2', 'g5', 'g6-2', 'g6']], ['chinese', ['g4', 'g5', 'g6']]]) {
    const source = files.flatMap((f) => json(`../data/${id}/${f}.json`).questions);
    const mine = new Map(real.subject(id).questions.map((q) => [q.id, q]));
    assert.equal(mine.size, source.length);
    for (const { evidence, level: hard, ...q } of source) {
      const { subjectId, level, scope, difficulty, ...rest } = mine.get(`${id}:${q.id}`);
      assert.deepEqual(rest, { ...q, id: `${id}:${q.id}`, ...(hard && { depth: ['basic', 'apply', 'challenge'][hard - 1] }) });
      assert.deepEqual([subjectId, level, scope, difficulty], [id, `g${q.grade}`, q.unit, q.grade === 4 ? 'easy' : 'medium']);
    }
  }
  assert.deepEqual(real.subjects.map((s) => s.title), ['數學', '國語', '自然', '社會']);
});

test('索引：不含題目；依科目載入後查得到題目，題數與實際相同', () => {
  const banks = buildBanks();
  const bank = createBank(JSON.parse(JSON.stringify(bankIndex(banks))).subjects);
  assert.equal(bank.questions.length, 0);
  assert.equal(bank.lookup('math:m4-001'), null);
  assert.ok(bank.scope('math', 'm4-angle') && !bank.has('math'));
  bank.add(banks[0]);
  bank.add(banks[0]);
  assert.deepEqual([bank.has('math'), bank.has('chinese'), bank.questions.length], [true, false, banks[0].questions.length]);
  assert.equal(bank.lookup('math:m4-001').subjectId, 'math');
  for (const s of real.subjects) {
    assert.equal(s.count, s.questions.length);
    for (const x of s.scopes) assert.equal(x.count, real.inScopes(s.id, [x.id]).length, x.id);
  }
  assert.ok(real.questions.every((q) => subjectOf(q.id) === q.subjectId));
});

test('每個年級只有一種難度；自然不推定年級，只用學習階段', () => {
  for (const s of real.subjects) {
    for (const l of s.levels) assert.equal(new Set(s.questions.filter((q) => q.level === l.id).map((q) => q.difficulty)).size, 1, `${s.id} ${l.id}`);
  }
  assert.deepEqual(real.subject('science').levels.map((l) => l.label), ['低年級', '中高年級', '國中']);
  assert.deepEqual(real.subject('social').levels.map((l) => l.id), ['g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9']);
});

test('測試題庫：題目、短文與附圖都能查到', () => {
  assert.deepEqual(extra.subjects.map((s) => [s.id, s.questions.length]), [['math', 5], ['chinese', 5]]);
  const q = extra.lookup('chinese:c4-001');
  assert.match(extra.passage(q).title, /路上的/);
  assert.equal(extra.passage(extra.lookup('chinese:c4-004')), null);
  assert.match(extra.subject('math').figures['right-triangle'], /^<svg [^>]*viewBox="0 0 280 170">.*<\/svg>$/);
  assert.equal(extra.lookup('math:m4-001').difficulty, 'easy');
  assert.equal(extra.lookup('math:m5-001').difficulty, 'medium');
});

/**
 * 修改測試題庫的一題後檢查，應該出錯。
 * @param {string} subject 科目代碼。
 * @param {string} file 檔名。
 * @param {(data: object) => void} change 修改題目檔的內容。
 * @param {RegExp} message 錯誤訊息。
 */
function rejects(subject, file, change, message) {
  const read = (name) => JSON.parse(readFileSync(new URL(`${subject}/${name}`, FIXTURES), 'utf8'));
  const data = read(file);
  const passages = subject === 'chinese' ? read('passages.json').passages : [];
  assertExtra(EXTRA[subject], read('units.json').units, data.questions, passages);
  change(data, passages);
  assert.throws(() => assertExtra(EXTRA[subject], read('units.json').units, data.questions, passages), message);
}

test('格式檢查：抓得出常見的題庫錯誤', () => {
  rejects('math', 'g4.json', (d) => { d.questions[0].answer = 55; }, /answer 格式不合/);
  rejects('math', 'g4.json', (d) => { d.questions[0].wrong[0].value = '55'; }, /等於答案/);
  rejects('math', 'g4.json', (d) => { d.questions[0].grade = 5; }, /id 須為|年級不同/);
  rejects('math', 'g4.json', (d) => { d.questions[2].options[0].text = '一百二十度'; d.questions[2].keys[0] = '答案是一百二十度。'; }, /提示出現答案/);
  rejects('math', 'g5.json', (d) => { d.questions[0].answer = '2 2/8'; }, /最簡/);
  rejects('chinese', 'g4.json', (d) => { d.questions[3].question = '{蝴蝶|ㄏㄨˊ}'; }, /注音標記/);
  rejects('chinese', 'g4.json', (d) => { d.questions[3].question = '{蝴|hu}'; }, /注音標記/);
  rejects('chinese', 'g4.json', (d) => { d.questions[0].passage = 'c4-p999'; }, /找不到短文/);
  rejects('chinese', 'g4.json', (d) => { d.questions.splice(1, 2); }, /須有 2～5 題/);
});

test('附圖檢查：只允許指定的元素、屬性與 class', () => {
  const svg = (body, box = '0 0 200 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`;
  assert.equal(compactSvg(svg('\n <line class="f-line" x1="0" y1="0" x2="9" y2="9"/>\n'), 'a'), svg('<line class="f-line" x1="0" y1="0" x2="9" y2="9"/>'));
  for (const bad of ['<script>1</script>', '<path fill="red" d="M0 0"/>', '<path onclick="x" d="M0 0"/>', '<path class="big" d="M0 0"/>', '<image href="x"/>', "<path d='M0 0'/>", '<path d="M0 0" onload=x />']) assert.throws(() => compactSvg(svg(bad), 'a'), /附圖 a/, bad);
  assert.throws(() => compactSvg(svg('', '0 0 900 100'), 'a'), /viewBox/);
});
