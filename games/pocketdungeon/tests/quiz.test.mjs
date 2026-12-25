// 短題的單元測試：三級心算與英文單字的正確性、錯誤選項、正解位置、避開重複，以及單字表與詞庫一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mathQuestion, wordQuestion, makeQuestion, isValidQuestion } from '../src/js/pd/quiz.js';
import { QUIZ_WORDS } from '../src/js/pd/quizWords.js';
import { buildWords } from '../scripts/gen-quiz-words.mjs';
import { seededRng } from '../src/js/pd/rules.js';

/**
 * 計算算式。
 * @param {string} prompt 例如「7 × 8 ＝ ？」。
 * @returns {{a: number, op: string, b: number, value: number}} 兩個數、運算與答案。
 */
function solve(prompt) {
  const [, a, op, b] = prompt.match(/^(\d+) (＋|－|×|÷) (\d+) ＝ ？$/);
  const [x, y] = [Number(a), Number(b)];
  return { a: x, op, b: y, value: { '＋': x + y, '－': x - y, '×': x * y, '÷': x / y }[op] };
}

test('心算：答案正確、三個選項不重複且大於 0、範圍符合等級，正解的位置與大小順序都平均', () => {
  const rng = seededRng(3);
  for (const level of [1, 2, 3]) {
    const place = [0, 0, 0];
    const rank = [0, 0, 0];
    const n = 6000;
    for (let k = 0; k < n; k++) {
      const q = mathQuestion(level, rng);
      assert.ok(isValidQuestion(q), JSON.stringify(q));
      const { a, op, b, value } = solve(q.prompt);
      const nums = q.options.map(Number);
      assert.equal(nums[q.answer], value, q.prompt);
      assert.ok(nums.every((v) => Number.isInteger(v) && v > 0), JSON.stringify(q));
      if (level === 1) assert.ok('＋－'.includes(op) && Math.max(a, b, value) <= 20, q.prompt);
      if (level === 2) assert.ok(op === '×' ? a <= 9 && b <= 9 : op === '÷' && b <= 9 && value <= 9, q.prompt);
      if (level === 3) assert.ok(op === '×' && a >= 10 && a <= 99 && b <= 9, q.prompt);
      // 錯誤選項要接近正解，不能一眼看出。
      assert.ok(nums.every((v) => Math.abs(v - value) <= Math.max(10, value)), JSON.stringify(q));
      place[q.answer]++;
      rank[nums.filter((v) => v < value).length]++;
    }
    for (const c of place) assert.ok(Math.abs(c / n - 1 / 3) < 0.03, `等級 ${level} 位置 ${place}`);
    for (const c of rank) assert.ok(c / n > 0.2 && c / n < 0.5, `等級 ${level} 大小順序 ${rank}`);
  }
});

test('單字表與英文單字連線的詞庫一致', () => {
  assert.deepEqual(QUIZ_WORDS, buildWords(), '詞庫有變動時執行 node scripts/gen-quiz-words.mjs');
});

test('每個單字都能出題：選項不重複、只有一個正解，錯誤選項不是同義詞', () => {
  const rng = seededRng(5);
  const byZh = new Map();
  for (const w of QUIZ_WORDS) byZh.set(w[2], [...(byZh.get(w[2]) || []), w]);
  for (const w of QUIZ_WORDS) {
    const q = wordQuestion([w[0]], rng);
    assert.ok(isValidQuestion(q), w[0]);
    assert.equal(q.prompt, w[1]);
    assert.equal(q.options[q.answer], w[2]);
    const groups = w[5].split(' ').filter(Boolean);
    q.options.forEach((zh, k) => {
      if (k === q.answer) return;
      assert.ok(!zh.includes(w[2]) && !w[2].includes(zh), `${w[1]}：${q.options}`);
      assert.ok(byZh.get(zh).some((o) => !o[5].split(' ').some((g) => groups.includes(g))), `${w[1]}：${q.options}`);
    });
  }
});

test('只出學過的單字；沒有紀錄或紀錄中的單字已不在詞庫時只出心算；避開剛出過的題目', () => {
  const rng = seededRng(8);
  const kinds = new Set();
  for (let k = 0; k < 300; k++) {
    const q = makeQuestion({ level: 2, words: ['hotel', 'taxi'] }, rng);
    kinds.add(q.kind);
    if (q.kind === 'word') assert.ok(['hotel', 'taxi'].includes(q.key));
    else assert.equal(q.level, 2);
    assert.equal(makeQuestion({ level: 1 }, rng).kind, 'math');
    assert.equal(makeQuestion({ level: 1, words: ['no-such-word'] }, rng).kind, 'math');
    assert.notEqual(makeQuestion({ level: 2, words: ['hotel'], used: ['hotel', q.key] }, rng).key, 'hotel');
  }
  assert.deepEqual([...kinds].sort(), ['math', 'word']);
});
