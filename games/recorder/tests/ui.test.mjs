// 共用介面套件的檢查：本工具只使用 ui.js 與圖示，複本須與正本 shared/ui/ 相同，圖示不缺也不多。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { usedIcons } from '../../../scripts/sync-ui.mjs';

const SRC = new URL('../src/', import.meta.url);
const KIT = new URL('../../../shared/ui/', import.meta.url);

test('ui.js 與圖示和共用介面套件的正本相同（不同時請執行 npm run art）', () => {
  assert.ok(readFileSync(new URL('js/ui.js', SRC)).equals(readFileSync(new URL('ui.js', KIT))), 'ui.js 與正本不同');
  const names = usedIcons('recorder');
  assert.deepEqual(readdirSync(new URL('img/ui/', SRC)).sort(), names.map((n) => `${n}.webp`), '圖示與實際使用的不同');
  for (const n of names) assert.ok(readFileSync(new URL(`img/ui/${n}.webp`, SRC)).equals(readFileSync(new URL(`img/${n}.webp`, KIT))), `圖示 ${n} 與正本不同`);
});
