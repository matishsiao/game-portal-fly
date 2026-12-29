// 國語題庫檢查：格式、用語、注音、提示不洩題、閱讀依據、查證紀錄、重複與正解分布，並列出各單元的題數、題型與難度。
// 用法：node games/exam/data/chinese/scripts/check-bank.mjs

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBank } from '../lib/load.mjs';
import { GRADES, LEVELS, TYPES, bankErrors, bigrams, distribution, signature, similarity } from '../lib/rules.mjs';
import { refErrors } from '../lib/refs.mjs';

/** 與其他遊戲的題目相似度達到此值時列出，由人工判斷。 */
const OTHER_MIN = 0.45;

const bank = loadBank();
const errors = [...bankErrors(bank), ...refErrors(bank)];

console.log('單元\t題數\t選擇\t排序\t分類\t基礎\t應用\t挑戰');
for (const u of bank.units) {
  const qs = bank.questions.filter((q) => q.unit === u.id);
  console.log([`${u.id} ${u.title}`, qs.length, ...TYPES.map((t) => qs.filter((q) => q.type === t).length), ...LEVELS.map((l) => qs.filter((q) => q.level === l).length)].join('\t'));
}
for (const g of GRADES) {
  const qs = bank.questions.filter((q) => q.grade === g);
  const d = distribution(qs);
  console.log(`小${'四五六'[g - 4]}：${qs.length} 題、短文 ${bank.passages.filter((p) => p.grade === g).length} 篇；選擇題正解位置 ${d.position.join('／')}，正解是唯一最長選項 ${d.longest}／${d.total}`);
}

// 和作文工坊的題目、口袋地城的書比對。
const games = fileURLToPath(new URL('../../../../', import.meta.url));
const others = [];
const writing = join(games, 'writing/src/data/questions.json');
if (existsSync(writing)) for (const q of JSON.parse(readFileSync(writing, 'utf8')).questions) others.push([`作文工坊 ${q.id}`, bigrams(q.question + q.choices.join(''))]);
const books = join(games, 'pocketdungeon/src/js/pd/booksData.js');
if (existsSync(books)) for (const b of (await import(pathToFileURL(books))).BOOKS) others.push([`口袋地城「${b.title}」`, bigrams(b.title + b.text)]);
// 成語填字只有單一成語：以「成語＋例句」比對題目，並列出兩邊都有的成語（題型不同，列出供人工判斷）。
const idiomFile = join(games, 'idiom/src/data/idioms.json');
const idioms = existsSync(idiomFile) ? JSON.parse(readFileSync(idiomFile, 'utf8')) : [];
for (const i of idioms) for (const s of i.examples.flat()) others.push([`成語填字「${i.text}」例句`, bigrams(s)]);
const mine = [...bank.questions.map((q) => [q.id, bigrams(signature(q))]), ...bank.passages.map((p) => [p.id, bigrams(p.title + p.text)])];
let near = 0;
for (const [id, a] of mine) {
  for (const [name, b] of others) {
    const s = similarity(a, b);
    if (s >= OTHER_MIN) {
      near++;
      console.log(`⚠ ${id} 與${name}相似 ${s.toFixed(2)}`);
    }
  }
}
const used = idioms.filter((i) => bank.questions.some((q) => /-idiom$/.test(q.unit) && signature(q).includes(i.text)));
console.log(`成語填字共 ${idioms.length} 個成語，其中 ${used.length} 個也出現在成語單元的題目裡`);
console.log(`與其他遊戲比對 ${others.length} 筆，相似 ${near} 筆`);

for (const e of errors) console.log(`✕ ${e}`);
console.log(errors.length ? `國語題庫檢查失敗：${errors.length} 項` : `國語題庫檢查通過：${bank.questions.length} 題、${bank.passages.length} 篇短文`);
process.exit(errors.length ? 1 : 0);
