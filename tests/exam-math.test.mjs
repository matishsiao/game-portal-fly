// 評量闖關數學題庫的測試：單元表涵蓋課綱、題庫規則與獨立驗算、附圖。
// 題庫還沒接上遊戲，先由根目錄的 npm test 執行；接上後可移到 games/exam/tests/。

import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBank, checkEquations, checkQuestion, checkShapes, checkSvg, findSimilar, loadBank, verify } from '../games/exam/data/math/lib/check.mjs';
import { figureSvg } from '../games/exam/data/math/lib/figures.mjs';
import { eq, evaluate } from '../games/exam/data/math/lib/rational.mjs';

const bank = await loadBank();
/** 以 id 取得題目的複本，測試時可以改壞。 */
const copy = (id) => structuredClone(bank.questions.find((q) => q.id === id));
const units = new Map(bank.units.map((u) => [u.id, u]));

test('單元表涵蓋小四到小六的所有學習內容', () => {
  /** 產生連續代碼。 */
  const codes = (kind, grade, n) => Array.from({ length: n }, (_, i) => `${kind}-${grade}-${i + 1}`);
  const all = [...codes('N', 4, 13), ...codes('S', 4, 8), ...codes('R', 4, 4), 'D-4-1', ...codes('N', 5, 16), ...codes('S', 5, 7), ...codes('R', 5, 3), 'D-5-1', ...codes('N', 6, 9), ...codes('S', 6, 4), ...codes('R', 6, 4), ...codes('D', 6, 2)];
  const used = new Set(bank.units.flatMap((u) => u.codes));
  assert.deepEqual([...used].filter((c) => !all.includes(c)), []);
  assert.deepEqual(all.filter((c) => !used.has(c)), []);
  for (const u of bank.units) assert.ok(u.codes.every((c) => c.split('-')[1] === String(u.grade)) && ['上', '下'].includes(u.semester), u.id);
});

test('每個單元都有題目，整個題庫通過規則與獨立驗算', () => {
  for (const u of bank.units) assert.ok(bank.questions.some((q) => q.unit === u.id), `${u.id} 沒有題目`);
  assert.deepEqual(checkBank(bank).errors, []);
});

test('檢查程式抓得到改壞的題目', () => {
  const wrong = copy('m4-016');
  wrong.answer = '8145';
  assert.equal(verify(wrong, bank.solvers[wrong.id]).status, 'fail');
  const two = copy('m4-050');
  two.options[(two.answer + 1) % 4].text = '700 ÷ 10';
  assert.equal(verify(two, bank.solvers[two.id]).status, 'fail', '兩個正解');
  const leak = copy('m4-016');
  leak.keys[0] = '答案是 8144。';
  assert.match(checkQuestion(leak, units).join(), /提示寫出答案/);
  const label = copy('m5-139');
  label.figure.spec.lines[0].label = '4 公分';
  assert.equal(checkShapes(label.figure.spec).length, 1);
  assert.equal(checkEquations('3 × 4 ＝ 11').errors.length, 1);
  assert.equal(checkEquations('9 時 45 分 ＋ 1 小時 30 分 ＝ 11 時 20 分').errors.length, 1);
  assert.deepEqual(checkEquations('9 時 45 分 ＋ 1 小時 30 分 ＝ 11 時 15 分，2.5 公頃 ＝ 250 公畝').errors, []);
  const depth = copy('m5-181');
  depth.figure.spec.depthLabel = '6 公分';
  assert.match(checkQuestion(depth, units).join(), /往後的邊標示/);
  const pie = copy('m6-196');
  pie.keys[0] = '公車是 20%。';
  assert.match(checkQuestion(pie, units).join(), /提示寫出答案 20/);
  assert.equal(checkEquations('17 ÷ 5 ＝ 3 …… 3').errors.length, 1);
  assert.deepEqual(checkEquations('3 公里 ＝ 3000 公尺，17 ÷ 5 ＝ 3 …… 2').errors, []);
  const twin = { ...copy('m4-069'), id: 'x' };
  twin.question = twin.question.replace('125', '130');
  assert.equal(findSimilar([copy('m4-069'), twin]).length, 1);
});

test('算式計算：先乘除後加減、括號、分數與小數都精確', () => {
  assert.ok(eq(evaluate('0.1 ＋ 0.2'), '0.3'));
  assert.ok(eq(evaluate('2又1/2 × （3 － 1）÷ 5'), '1'));
  assert.equal(evaluate('3 ＋'), null);
  assert.equal(evaluate('3 ÷ 0'), null);
});

test('填數字題的規則：答案形式、常見錯誤與單位', () => {
  /** 改動一題後的錯誤訊息。 */
  const errors = (id, change) => { const q = copy(id); change(q); return checkQuestion(q, units).join(); };
  assert.equal(errors('m5-091', () => {}), '');
  assert.match(errors('m5-091', (q) => { q.answer = '10/12'; }), /最簡分數/);
  assert.match(errors('m5-091', (q) => { q.question = '1/2 ＋ 1/3 ＝ ？'; }), /須寫明「最簡分數」/);
  assert.match(errors('m4-016', (q) => { q.answer = 8144; }), /answer 格式/);
  assert.match(errors('m4-016', (q) => { q.wrong = [{ value: '8144', hint: '再算一次。' }]; }), /與正確答案相同/);
  assert.match(errors('m4-061', (q) => { q.suffix = '公斤'; }), /沒有寫出單位/);
});

test('附圖只用允許的元素與樣式，文字不超出畫面', () => {
  for (const [name, spec] of Object.entries(bank.specs)) assert.deepEqual(checkSvg(figureSvg(spec)), [], name);
  /** 把內容包成合格尺寸的 SVG。 */
  const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">${body}</svg>`;
  assert.deepEqual(checkSvg(svg('<path class="f-line" d="M0 0L9 9"/>')), []);
  assert.match(checkSvg(svg('<path style="x" d="M0 0L9 9"/>')).join(), /不可使用屬性 style/);
  const small = svg('<text class="f-text" x="100" y="50" text-anchor="middle" dy="0.35em" font-size="14">字</text>').replace('0 0 200', '0 0 350');
  assert.match(checkSvg(small).join(), /手機上只有/);
  assert.match(checkSvg(svg('<text class="f-text" x="195" y="50" text-anchor="middle" dy="0.35em" font-size="16">公分</text>')).join(), /超出畫面/);
});
