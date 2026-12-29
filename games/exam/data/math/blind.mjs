// 盲答卷：匯出不含答案的題目（選項、排序項目、分類卡片都打亂），並把審查者的答案和題庫比對。
// 用法：node blind.mjs export <年級> <輸出檔> [批次]   匯出盲答卷；寫明批次時只匯出那一批的單元
//       node blind.mjs compare <答案檔…>          比對；答案檔為 { "<題目 id>": 答案 }

import { readFileSync, writeFileSync } from 'node:fs';
import { eq, toFrac } from './lib/rational.mjs';
import { loadBank, shownSpec, written } from './lib/check.mjs';

/**
 * 依題目 id 固定打亂順序，匯出與比對時得到同樣的結果。
 * @param {string} id 題目 id。
 * @param {any[]} list 陣列。
 * @returns {any[]} 打亂後的新陣列。
 */
function shuffle(id, list) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const [, , mode, ...args] = process.argv;
const { questions, units } = await loadBank();

/** 盲答卷中一題的文字。 */
const paper = (q) => {
  const out = [`## ${q.id}`, q.question];
  if (q.figure) {
    out.push(`［附圖說明］${q.figure.alt}`, `［附圖資料］${JSON.stringify(shownSpec(q.figure.spec))}`);
  }
  if (q.type === 'choice') out.push('（選擇，答案寫 A～D）', ...shuffle(q.id, q.options).map((o, i) => `${'ABCD'[i]}. ${o.text}`));
  if (q.type === 'number') out.push(`（填數字：${q.prefix || ''}____ ${q.suffix || ''}；答案寫成字串，帶分數寫 "1 3/4"）`);
  if (q.type === 'order') out.push('（排序，答案寫項目代號，例如 "BDAC"）', ...shuffle(q.id, q.items).map((t, i) => `${'ABCDE'[i]}. ${t}`));
  if (q.type === 'sort') out.push(`（分類，類別：${q.bins.map((b, i) => `${i}＝${b}`).join('；')}。依卡片順序寫類別編號，例如 "01101"）`, ...shuffle(q.id, q.cards).map((c, i) => `${i + 1}. ${c.text}`));
  return out.join('\n');
};

/** 題庫答案，格式與審查者的答案相同。 */
const key = (q) => {
  if (q.type === 'choice') return 'ABCD'[shuffle(q.id, q.options).findIndex((o) => o.hint === undefined)];
  if (q.type === 'order') { const s = shuffle(q.id, q.items); return q.items.map((t) => 'ABCDE'[s.indexOf(t)]).join(''); }
  if (q.type === 'sort') return shuffle(q.id, q.cards).map((c) => c.bin).join('');
  return q.answer;
};

if (mode === 'export') {
  const batch = new Map(units.map((u) => [u.id, u.batch]));
  const list = questions.filter((q) => q.grade === Number(args[0]) && (!args[2] || batch.get(q.unit) === Number(args[2])));
  writeFileSync(args[1], `${list.map(paper).join('\n\n')}\n`);
  console.log(`已匯出 ${list.length} 題`);
} else {
  const given = Object.assign({}, ...args.map((f) => JSON.parse(readFileSync(f, 'utf8'))));
  let [same, total] = [0, 0];
  for (const q of questions.filter((x) => given[x.id] !== undefined)) {
    total++;
    const [want, got] = [key(q), given[q.id]];
    const number = q.type === 'number' && toFrac(written(String(got)));
    const ok = q.type === 'number' ? Boolean(number) && eq(number, written(want)) : String(got).replace(/[^A-Z0-9]/g, '') === want;
    if (ok) same++;
    else console.log(`${q.id}：審查者 ${JSON.stringify(got)}，題庫 ${JSON.stringify(want)}`);
  }
  console.log(`盲答 ${total} 題，一致 ${same} 題，不一致 ${total - same} 題`);
}
