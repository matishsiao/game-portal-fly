// 評量闖關國語題庫（games/exam/data/chinese/）的檢查：規則本身抓得到錯誤，正式題庫沒有錯誤。

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBank } from '../games/exam/data/chinese/lib/load.mjs';
import { badZhuyin, bankErrors, questionErrors, validZhuyin } from '../games/exam/data/chinese/lib/rules.mjs';
import { refErrors } from '../games/exam/data/chinese/lib/refs.mjs';

const bank = loadBank();
const units = new Map(bank.units.map((u) => [u.id, u]));
const passages = new Map(bank.passages.map((p) => [p.id, p]));

/**
 * 複製符合條件的第一題，修改後回傳檢查結果。
 * @param {(q: object) => boolean} pick 條件。
 * @param {(q: object) => void} change 修改。
 * @returns {string} 錯誤訊息。
 */
function broken(pick, change) {
  const q = structuredClone(bank.questions.find(pick));
  change(q);
  return questionErrors(q, units, passages).join('\n');
}

test('國語題庫的格式、用語、依據、重複與正解分布都通過檢查', () => {
  assert.deepEqual(bankErrors(bank), []);
});

test('字詞題都有辭典依據，說明類短文與古詩都有來源', () => {
  assert.deepEqual(refErrors(bank), []);
});

test('注音與聲調的檢查', () => {
  for (const z of ['ㄔㄨㄥˊ', '˙ㄉㄜ', 'ㄓ', 'ㄕˋ', 'ㄦˊ', 'ㄩㄢˊ', 'ㄧㄠˋ']) assert.ok(validZhuyin(z), z);
  for (const z of ['ㄅㄩ', 'ㄐㄚ', 'ˊㄇㄚ', '˙ㄇㄚˊ', 'ㄍㄧ', 'ㄅ', 'ㄨㄨ', 'ㄓㄧˋ']) assert.ok(!validZhuyin(z), z);
  assert.deepEqual(badZhuyin('ㄣ和ㄥ不同，「重」讀ㄔㄨㄥˊ'), []);
  assert.deepEqual(badZhuyin('讀ㄔㄥㄨˊ'), ['ㄔㄥㄨˊ']);
});

test('規則抓得到壞掉的題目', () => {
  const choice = (q) => q.type === 'choice' && !q.passage;
  assert.match(broken(choice, (q) => { q.options[1].text = q.options[0].text; }), /4 個不同的選項/);
  assert.match(broken(choice, (q) => { q.keys[0] = `答案是${q.options[q.answer].text}`; }), /提示含正確答案/);
  assert.match(broken(choice, (q) => { q.explain += '讀ㄍㄧˊ'; }), /注音不合法/);
  assert.match(broken(choice, (q) => { q.explain += '台灣'; }), /不使用的用語/);
  assert.match(broken((q) => q.passage, (q) => { q.evidence = ['短文裡沒有的句子']; }), /依據不在短文裡/);
  assert.match(broken((q) => q.type === 'sort', (q) => { q.cards[0].hint = q.bins[q.cards[0].bin]; }), /寫出類別/);
  assert.match(broken((q) => q.type === 'sort', (q) => { q.explain += '前三句是敘述。'; }), /卡片會打亂/);
  assert.match(broken((q) => q.type === 'order', (q) => { q.items.length = 2; }), /3～5 個/);
});
