// 工具程式共用檔案的一致性檢查。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * 讀取 games/ 下的檔案。
 * @param {string} path 相對於 games/ 的路徑。
 * @returns {string} 內容。
 */
const read = (path) => readFileSync(new URL(`../games/${path}`, import.meta.url), 'utf8');

test('計算機與錄音程式的共用檔案完全相同', () => {
  for (const file of ['src/js/shell.js', 'src/css/base.css']) assert.equal(read(`calc/${file}`), read(`recorder/${file}`), file);
});

test('CI 分開執行的題庫與平衡檢查，合起來等於 check:puzzles 的全部內容', () => {
  /** 讀取專案根目錄的檔案。 */
  const root = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const { scripts } = JSON.parse(root('package.json'));
  assert.equal(scripts['check:puzzles'], 'npm run check:banks && npm --prefix games/pocketdungeon run check:balance');
  const ci = root('.github/workflows/ci.yml');
  assert.match(ci, /run: npm run check:banks\n/);
  const parts = JSON.parse(read('pocketdungeon/scripts/check-balance.mjs').match(/^const PARTS = (\[.*\]);$/m)[1].replaceAll("'", '"'));
  const listed = [...ci.matchAll(/run: npm --prefix games\/pocketdungeon run check:balance -- --part (\S+)\n/g)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), parts.sort());
});
