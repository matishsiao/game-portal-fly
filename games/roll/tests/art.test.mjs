// 圖片素材與短效果的測試：引用的圖片都存在、總量不超過上限、效果出現在正確的時間與位置。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { applyMove, initialState } from '../src/js/engine.js';
import { effectsFor } from '../src/js/effects.js';
import { TIPS } from '../src/js/tips.js';
import { OBJECT_IMAGE, POSES } from '../src/js/sprites.js';

const SRC = new URL('../src/', import.meta.url);
/** 圖片素材總量上限（bytes）。 */
const MAX_BYTES = 2 * 1024 * 1024;
const files = readdirSync(new URL('img/', SRC));

/**
 * 執行一步並列出效果種類與位置。
 * @param {string[]} rows 盤面。
 * @param {string} moves 操作，只檢查最後一步。
 * @returns {string[]} 例如「splash@3,2」。
 */
function effects(rows, moves) {
  let s = initialState(rows);
  for (const m of moves.slice(0, -1)) s = applyMove(s, m).state;
  const frames = [];
  const r = applyMove(s, moves.at(-1), frames);
  assert.ok(r.ok);
  const list = effectsFor(s, frames, r.state);
  assert.ok(list.every((e) => e.frame >= -1 && e.frame < frames.length));
  return list.map((e) => `${e.kind}@${e.x},${e.y}`);
}

test('程式、樣式與頁面引用的圖片都存在', () => {
  const names = new Set([...POSES.flatMap((p) => [`body-${p}`, `bun-${p}`]), ...TIPS.map((t) => `tip-${t.key}`)]);
  for (let c = 1; c <= 4; c++) for (const kind of ['bg', 'wall', 'cap', 'card']) names.add(`${kind}-${c}`);
  const effectSource = readFileSync(new URL('js/effects.js', SRC), 'utf8');
  for (const [, name] of effectSource.matchAll(/\['([a-z]+(?:-\d)?)', -?[\d.]+,/g)) names.add(`fx-${name}`);
  const appSource = readFileSync(new URL('js/app.js', SRC), 'utf8');
  for (const [, name] of appSource.matchAll(/\bimg\('([a-z0-9-]+)'/g)) names.add(name);
  for (const [, name] of appSource.matchAll(/\['(fx-[a-z]+)'/g)) names.add(name);
  for (const [, name] of appSource.matchAll(/'(ui-(?:theme|sun|moon))'/g)) names.add(name);
  // 依狀態二選一的圖片，例如 img(亮 ? 'star' : 'star-empty')。
  for (const [, one, two] of appSource.matchAll(/\bimg\([^(),]*\? '([a-z0-9-]+)' : '([a-z0-9-]+)'/g)) names.add(one).add(two);
  for (const file of ['index.html', 'css/style.css']) {
    for (const [, name] of readFileSync(new URL(file, SRC), 'utf8').matchAll(/img\/([a-z0-9-]+)\.webp/g)) names.add(name);
  }
  assert.ok(names.size > 50);
  assert.deepEqual([...names].filter((n) => !files.includes(`${n}.webp`)), []);
  // 沒有用到的圖片不留在專案裡，避免新舊風格混用與多餘的下載量。
  const known = new Set([...names, ...Object.values(OBJECT_IMAGE), 'ladder', 'goal', 'crumble', 'spring']);
  assert.deepEqual(files.map((f) => f.replace('.webp', '')).filter((n) => !known.has(n)), []);
});

test('圖片素材總量不超過 2 MB', () => {
  const total = files.reduce((sum, f) => sum + statSync(new URL(`img/${f}`, SRC)).size, 0);
  assert.ok(total < MAX_BYTES, `目前 ${(total / 1024).toFixed(0)} KB`);
});

test('推動、入水與落地的效果位置正確', () => {
  assert.deepEqual(effects(['######', '#@B.*#', '######'], 'R'), ['dust@1,1']);
  assert.deepEqual(effects(['######', '#@B.*#', '###~##', '######'], 'R'), ['dust@1,1', 'splash@3,2']);
  assert.deepEqual(effects(['######', '#@B.*#', '###.##', '######'], 'R'), ['dust@1,1', 'land@3,2']);
});

test('碎裂、彈起與過關的效果位置正確', () => {
  assert.ok(effects(['#####', '#@S.#', '###.#', '###.#', '###x#', '#..*#', '#####'], 'R').includes('crumble@3,4'));
  assert.ok(effects(['#####', '#..*#', '#..##', '#@..#', '##^##', '#####'], 'R').includes('spring@2,4'));
  assert.ok(effects(['####', '#@*#', '####'], 'R').includes('win@2,1'));
});
