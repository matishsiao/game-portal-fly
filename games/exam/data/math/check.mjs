// 數學題庫檢查：格式、洩題、等式、附圖、獨立驗算、重複題，並列出各單元題數與題型、深淺分布。
// 用法：node games/exam/data/math/check.mjs [--similar 0.5 列出相似度較高、需要人工判讀的題目]

import { DEPTHS, TYPES, checkBank, findSimilar, loadBank } from './lib/check.mjs';

const bank = await loadBank();
const result = checkBank(bank);
/** 依欄位計數。 */
const count = (list, key, value) => list.filter((q) => q[key] === value).length;

console.log(['單元', '名稱', '題數', ...Object.values(TYPES), ...Object.values(DEPTHS), '附圖'].join('\t'));
for (const u of bank.units) {
  const qs = bank.questions.filter((q) => q.unit === u.id);
  if (qs.length) console.log([u.id, u.title, qs.length, ...Object.keys(TYPES).map((t) => count(qs, 'type', t)), ...Object.keys(DEPTHS).map((d) => count(qs, 'depth', d)), qs.filter((q) => q.figure).length].join('\t'));
}
for (const g of [4, 5, 6, null]) {
  const qs = bank.questions.filter((q) => g === null || q.grade === g);
  console.log([g === null ? '合計' : `小${'四五六'[g - 4]}`, '', qs.length, ...Object.keys(TYPES).map((t) => count(qs, 'type', t)), ...Object.keys(DEPTHS).map((d) => count(qs, 'depth', d)), qs.filter((q) => q.figure).length].join('\t'));
}
const at = process.argv.indexOf('--similar');
if (at > 0) for (const [a, b, s] of findSimilar(bank.questions, Number(process.argv[at + 1]) || 0.5)) console.log(`· ${a} ↔ ${b}：${(s * 100).toFixed(0)}%`);
console.log(`程式驗算 ${result.verified} 題、等式 ${result.equations} 個；觀念題（只靠盲答審查）${result.concept.length} 題`);
for (const e of result.errors) console.log(`✕ ${e}`);
if (result.errors.length) { console.log(`題庫檢查失敗（${result.errors.length} 項）`); process.exit(1); }
console.log(`題庫檢查通過（${bank.questions.length} 題）`);
