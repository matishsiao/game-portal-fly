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
