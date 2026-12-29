// 以教育部辭典下載檔重新核對 refs.json：每個字詞的編號與注音是否和辭典相同。辭典檔很大，不放進專案。
// 用法：node games/exam/data/chinese/scripts/verify-dict.mjs <放辭典 zip 的目錄>
// 下載：https://language.moe.gov.tw/001/Upload/Files/site_content/M0001/respub/index.html

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readSheet } from '../../../../idiom/scripts/xlsx.mjs';
import { readJson } from '../lib/load.mjs';

/** 各辭典的檔名開頭，以及詞、編號、注音所在的欄位名稱。 */
const FILES = {
  簡編本: ['dict_concised_', '字詞名', '字詞號', '注音一式'],
  修訂本: ['dict_revised_', '字詞名', '字詞號', '注音一式'],
  成語典: ['dict_idioms_', '成語', '編號', '注音'],
};

const dir = process.argv[2];
if (!dir) {
  console.log('請指定放辭典 zip 的目錄');
  process.exit(1);
}
const { words } = readJson('refs.json');
let checked = 0;
let failed = 0;
for (const [dict, [prefix, ...cols]] of Object.entries(FILES)) {
  const name = readdirSync(dir).filter((f) => f.startsWith(prefix) && /^\D+\d{4}_\d{8}\.zip$/.test(f)).sort().pop();
  if (!name) {
    console.log(`✕ 找不到${dict}（${prefix}*.zip）`);
    failed++;
    continue;
  }
  const [head, ...rows] = readSheet(join(dir, name));
  const [w, n, z] = cols.map((c) => head.indexOf(c));
  const seen = new Set(rows.map((r) => [r[w], r[n], (r[z] || '').replace(/　/g, ' ').trim()].join('|')));
  for (const [word, list] of Object.entries(words)) {
    for (const x of list.filter((y) => y.dict === dict)) {
      checked++;
      if (!seen.has([word, x.no, x.zhuyin].join('|'))) {
        failed++;
        console.log(`✕ ${word}：${dict} ${x.no} ${x.zhuyin} 與 ${name} 不同`);
      }
    }
  }
}
console.log(`核對 ${checked} 筆，不同 ${failed} 筆`);
process.exit(failed ? 1 : 0);
