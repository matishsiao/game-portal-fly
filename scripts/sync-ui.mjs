// 把共用介面套件 shared/ui/ 複製到遊戲：ui.css、ui.js，以及該遊戲用到的圖示。
// 用法：node scripts/sync-ui.mjs [<目錄> …]；沒有指定時更新所有已採用的遊戲（已有 src/css/ui.css）。
// 各遊戲離線獨立運作，所以每款各放一份；tests/ui.test.mjs 檢查複本一致、圖示不缺也不多。

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const KIT = new URL('shared/ui/', ROOT);

/** 共用套件的檔案：正本 → 遊戲 src/ 下的位置。 */
export const KIT_FILES = { 'ui.css': 'css/ui.css', 'ui.js': 'js/ui.js' };

/**
 * 已採用共用介面套件的遊戲。
 * @returns {string[]} 遊戲目錄名稱。
 */
export const adopted = () => readdirSync(new URL('games/', ROOT)).filter((dir) => existsSync(new URL(`games/${dir}/src/css/ui.css`, ROOT))).sort();

/**
 * 遞迴列出目錄下的 HTML、CSS 與 JS。
 * @param {URL} dir 目錄（結尾為斜線）。
 * @returns {URL[]} 檔案。
 */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sources(new URL(`${entry.name}/`, dir));
    return /\.(html|css|js)$/.test(entry.name) ? [new URL(entry.name, dir)] : [];
  });
}

/**
 * 從原始碼找出一款遊戲用到的共用圖示：`img/ui/名稱.webp`、`uiIcon('名稱')`、選單項目的 `icon: '名稱'`。
 * @param {string} dir 遊戲目錄名稱。
 * @returns {string[]} 圖示名稱，依字母排序。
 */
export function usedIcons(dir) {
  const names = new Set();
  for (const file of sources(new URL(`games/${dir}/src/`, ROOT))) {
    for (const m of readFileSync(file, 'utf8').matchAll(/img\/ui\/([a-z0-9-]+)\.webp|uiIcon\('([a-z0-9-]+)'|\bicon: '([a-z0-9-]+)'/g)) names.add(m[1] || m[2] || m[3]);
  }
  return [...names].sort();
}

/**
 * 更新一款遊戲的複本，並移除不再使用的圖示。
 * @param {string} dir 遊戲目錄名稱。
 */
function sync(dir) {
  const src = new URL(`games/${dir}/src/`, ROOT);
  if (!existsSync(src)) throw new Error(`找不到 games/${dir}/src/`);
  for (const [from, to] of Object.entries(KIT_FILES)) copyFileSync(new URL(from, KIT), new URL(to, src));
  const icons = new URL('img/ui/', src);
  rmSync(icons, { recursive: true, force: true });
  mkdirSync(icons, { recursive: true });
  const names = usedIcons(dir);
  for (const name of names) {
    const file = new URL(`img/${name}.webp`, KIT);
    if (!existsSync(file)) throw new Error(`games/${dir} 用到不存在的圖示「${name}」`);
    copyFileSync(file, new URL(`${name}.webp`, icons));
  }
  console.log(`${dir}：已更新 ui.css、ui.js 與 ${names.length} 個圖示`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2);
  for (const dir of dirs.length ? dirs : adopted()) sync(dir);
}
