// 大廳素材的檢查：每款遊戲都有卡片插圖、縮圖與主色，程式與頁面引用的圖片都存在，總下載量不超過規格上限。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobbyModule } from '../scripts/art-text.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
/** 大廳全部檔案的上限（bytes），見 games/spec.md「大廳的外觀」。 */
const MAX_BYTES = 1.7 * 1024 * 1024;

/**
 * 讀取大廳原始碼的文字檔。
 * @param {string} name 檔名。
 * @returns {string} 內容。
 */
const read = (name) => readFileSync(join(SRC, name), 'utf8');

const js = read('portal.js');
const css = read('portal.css');
/** 大廳遊戲清單的目錄名稱。 */
const DIRS = [...js.matchAll(/^ {2}\{ dir: '(\w+)'/gm)].map((m) => m[1]);

test('大廳清單與組合清單的遊戲相同', () => {
  const site = [...readFileSync(new URL('../scripts/assemble.mjs', import.meta.url), 'utf8').matchAll(/^\s+(\w+): 'games\/\1',$/gm)].map((m) => m[1]);
  assert.deepEqual([...DIRS].sort(), site.sort());
});

test('每款遊戲都有卡片插圖、縮圖；主打遊戲以外都有主色', () => {
  assert.ok(DIRS.length >= 15);
  for (const dir of DIRS) {
    for (const kind of ['card', 'thumb']) assert.ok(existsSync(join(SRC, 'img', `${kind}-${dir}.webp`)), `缺少 ${kind}-${dir}.webp`);
    if (dir !== 'pocketdungeon') assert.match(css, new RegExp(`\\.game-card\\[data-theme="${dir}"\\] \\{ --tint: #`), `缺少 ${dir} 的主色`);
  }
});

test('頁面引用的圖片與內嵌圖示都存在', () => {
  const html = read('index.html');
  for (const [, file] of (html + js).matchAll(/"((?:img|icons)\/[\w-]+\.\w+)"/g)) assert.ok(existsSync(join(SRC, file)), `缺少 ${file}`);
  for (const name of ['sun', 'moon', 'sunset', 'check', 'plane']) assert.ok(existsSync(join(SRC, 'img', `ui-${name}.webp`)), `缺少 ui-${name}.webp`);
  const symbols = new Set([...html.matchAll(/<symbol id="i-([\w-]+)"/g)].map((m) => m[1]));
  const used = [...html.matchAll(/href="#i-([\w-]+)"/g), ...js.matchAll(/icon\('([\w-]+)'\)/g), ...js.matchAll(/\[\['([\w-]+)', '[^']+'\], \['([\w-]+)'/g)].flatMap((m) => m.slice(1));
  for (const name of used) assert.ok(symbols.has(name), `內嵌圖示集缺少 ${name}`);
});

test('插圖上的字使用向量路徑，且與字形正本一致', () => {
  const module = read('artGlyphs.js');
  assert.equal(module, lobbyModule(), 'src/artGlyphs.js 不是最新，請執行 npm run art:text');
  assert.ok(!js.includes('<text'), '插圖疊字不可使用 <text>：基線位置隨瀏覽器與字型不同');
  const block = js.slice(js.indexOf('const ART_TEXT = {'), js.indexOf('const THUMB_BOX'));
  const texts = [...block.matchAll(/\['([^']+)', \d+, \d+/g)].map((m) => m[1]);
  assert.ok(texts.length > 25);
  for (const text of texts) assert.ok(module.includes(`  '${text}': '`), `src/artGlyphs.js 缺少「${text}」`);
});

test('大廳全部檔案不超過下載量上限', () => {
  /**
   * 計算目錄下所有檔案的大小。
   * @param {string} dir 目錄。
   * @returns {number} bytes。
   */
  const size = (dir) => readdirSync(dir).reduce((sum, name) => sum + (statSync(join(dir, name)).isDirectory() ? size(join(dir, name)) : statSync(join(dir, name)).size), 0);
  assert.ok(size(SRC) <= MAX_BYTES, `目前 ${size(SRC)} bytes`);
});
