// 共用介面套件的檢查：各遊戲的複本與正本一致、圖示不缺也不多、圖片路徑存在、下載量上限與主題色對比度。
// 遊戲放入 src/css/ui.css 就視為已採用，這個檔案不用跟著修改。

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { KIT_FILES, adopted, usedIcons } from '../scripts/sync-ui.mjs';

const ROOT = new URL('../', import.meta.url);
/** 每款遊戲因新介面增加的檔案（圖片、ui.css、ui.js）上限（位元組）。 */
const MAX_ADDED = 600 * 1024;

/**
 * 遞迴列出目錄下的檔案。
 * @param {URL} dir 目錄（結尾為斜線）。
 * @returns {string[]} 相對於 dir 的路徑。
 */
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(new URL(`${e.name}/`, dir)).map((f) => `${e.name}/${f}`) : [e.name]));
}

/**
 * 色碼的相對亮度（WCAG）。
 * @param {string} hex `#rrggbb`。
 * @returns {number} 0～1。
 */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * 兩色的對比度（WCAG）。
 * @param {string} a 色碼。
 * @param {string} b 色碼。
 * @returns {number} 1～21。
 */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const dir of adopted()) {
  const src = new URL(`games/${dir}/src/`, ROOT);

  test(`共用介面套件：${dir} 的複本與正本相同`, () => {
    for (const [from, to] of Object.entries(KIT_FILES)) {
      assert.ok(readFileSync(new URL(to, src)).equals(readFileSync(new URL(`shared/ui/${from}`, ROOT))), `${to} 與 shared/ui/${from} 不同，請執行 npm run sync:ui`);
    }
    const names = usedIcons(dir);
    assert.deepEqual(files(new URL('img/ui/', src)).sort(), names.map((n) => `${n}.webp`), '圖示與實際使用的不同，請執行 npm run sync:ui');
    for (const n of names) assert.ok(readFileSync(new URL(`img/ui/${n}.webp`, src)).equals(readFileSync(new URL(`shared/ui/img/${n}.webp`, ROOT))), `圖示 ${n} 與正本不同`);
  });

  test(`共用介面套件：${dir} 的樣式順序、圖片路徑與下載量`, () => {
    const html = readFileSync(new URL('index.html', src), 'utf8');
    assert.ok(html.indexOf('css/ui.css') > 0 && html.indexOf('css/ui.css') < html.indexOf('css/style.css'), 'ui.css 須在 style.css 之前載入');
    assert.ok(!/<text[ >]/.test(html), '主圖上的字不可使用 <text>（基線隨瀏覽器與字型不同），請改用 npm run art:text 產生的 <path>');
    for (const [tag] of html.matchAll(/<svg class="hero-art".*?<\/svg>/gs)) for (const [path] of tag.matchAll(/<path[^>]*>/g)) assert.match(path, / data-at="\d+ \d+"/, '主圖上的字缺少標定座標 data-at');
    const text = files(src).filter((f) => /\.(html|css|js)$/.test(f)).map((f) => readFileSync(new URL(f, src), 'utf8')).join('\n');
    const used = new Set([...text.matchAll(/img\/([\w/-]+\.webp)/g)].map((m) => m[1]));
    for (const f of used) assert.ok(existsSync(new URL(`img/${f}`, src)), `找不到圖片 img/${f}`);
    for (const f of files(new URL('img/', src)).filter((name) => !name.startsWith('ui/'))) assert.ok(used.has(f), `圖片 img/${f} 沒有使用`);
    const size = [...files(new URL('img/', src)).map((f) => `img/${f}`), ...Object.values(KIT_FILES)].reduce((sum, f) => sum + statSync(new URL(f, src)).size, 0);
    assert.ok(size <= MAX_ADDED, `新介面的檔案共 ${Math.round(size / 1024)} KB，超過 ${MAX_ADDED / 1024} KB`);
  });

  test(`共用介面套件：${dir} 的主題色對比度`, () => {
    const css = readFileSync(new URL('css/style.css', src), 'utf8');
    const defaults = [...readFileSync(new URL('shared/ui/ui.css', ROOT), 'utf8').matchAll(/var\(--t-([\w-]+), (#[0-9a-f]{6})\)/g)];
    const v = Object.fromEntries([...defaults, ...css.matchAll(/--t-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
    /** [文字色, 底色, 最低對比度]。 */
    const pairs = [
      ['#ffffff', v.c2, 4.5], ['#ffffff', v.c1, 3],
      [v.text, v.bg, 7], [v.text, v['surface-2'], 7], [v['text-muted'], v.bg, 4.5], [v['text-muted'], v['surface-2'], 4.5], [v.accent, '#ffffff', 4.5],
      ['#f2f6ff', v['surface-dark'], 7], ['#f2f6ff', v['face-1-dark'], 4.5], [v['text-muted-dark'], v['surface-2-dark'], 4.5], [v['accent-dark'], v['surface-dark'], 4.5],
    ];
    for (const [fg, bg, min] of pairs) {
      const c = contrast(fg, bg);
      assert.ok(c >= min, `${fg} 在 ${bg} 上的對比度 ${c.toFixed(2)}，至少要 ${min}`);
    }
  });
}
