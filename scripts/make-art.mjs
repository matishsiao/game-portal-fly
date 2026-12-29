// 把 design/ 的設計圖去背、裁切、縮小並壓縮成大廳用的 src/img/*.webp。
// 用法：node scripts/make-art.mjs（需要本機 Chrome；其他位置以 CHROME_PATH 指定）
// 去背與編碼函式沿用滾滾解謎的素材工具 games/roll/scripts/art-browser.mjs，兩邊的素材處理方式一致。

import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { openArt } from '../games/roll/scripts/art-browser.mjs';

const OUT = new URL('../src/img/', import.meta.url);
/** 大廳設計圖相對於滾滾解謎設計圖資料夾的位置。 */
const LOBBY = '../../../design/';
/** 介面圖示，依設計圖由左到右、由上到下。 */
const ICONS = ['play', 'gift', 'puzzle', 'tool', 'trophy', 'sparkle', 'clock', 'lock', 'plane', 'check', 'clipboard', 'install', 'sun', 'moon', 'sunset', 'sword'];
/** 4：3 卡片插圖的設計圖範圍（px）。 */
const FULL = [0, 0, 1448, 1086];
/** 卡片插圖：遊戲目錄 → [設計圖, 卡片範圍, 縮圖範圍]，範圍為 [x, y, 寬, 高]（px）。縮圖範圍須與 src/portal.js 的 THUMB_BOX 對應。 */
const CARDS = {
  sudoku: [`${LOBBY}card-sudoku`, FULL, [396, 28, 905, 905]],
  crossmath: [`${LOBBY}card-crossmath`, FULL, [396, 28, 905, 905]],
  numberlink: [`${LOBBY}card-numberlink`, FULL, [452, 56, 905, 905]],
  idiom: [`${LOBBY}card-idiom`, FULL, [396, 28, 905, 905]],
  // 滾滾沿用遊戲首頁現有的插畫，角色與遊戲內完全相同。
  roll: ['home-hero', [640, 330, 760, 570], [790, 356, 540, 540]],
  words: [`${LOBBY}card-words`, FULL, [396, 28, 960, 960]],
  spelling: [`${LOBBY}card-spelling`, FULL, [226, 85, 960, 960]],
  olympiad: [`${LOBBY}card-olympiad`, FULL, [396, 28, 960, 960]],
  science: [`${LOBBY}card-science`, FULL, [396, 85, 905, 905]],
  writing: [`${LOBBY}card-writing`, FULL, [452, 85, 960, 960]],
  social: [`${LOBBY}card-social`, FULL, [452, 56, 960, 960]],
  exam: [`${LOBBY}card-exam`, FULL, [240, 80, 960, 960]],
  codebreaker: [`${LOBBY}card-codebreaker`, FULL, [410, 0, 960, 960]],
  calc: [`${LOBBY}card-calc`, FULL, [452, 28, 960, 960]],
  recorder: [`${LOBBY}card-recorder`, FULL, [424, 28, 1000, 1000]],
};

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) unlinkSync(new URL(file, OUT));
const art = await openArt([`${LOBBY}hero`, `${LOBBY}icons`, `${LOBBY}card-pocketdungeon`, ...new Set(Object.values(CARDS).map(([sheet]) => sheet))]);

let total = 0;
/**
 * 執行一段產生畫布的程式並寫成 WebP。
 * @param {string} name 輸出檔名（不含副檔名）。
 * @param {number} quality 品質 0～1。
 * @param {string} code 回傳畫布的程式。
 */
async function save(name, quality, code) {
  const data = Buffer.from(await art.run(`return art.webp(await (async () => { ${code} })(), ${quality});`), 'base64');
  writeFileSync(new URL(`${name}.webp`, OUT), data);
  total += data.length;
  console.log(`${name.padEnd(20)} ${(data.length / 1024).toFixed(1)} KB`);
}

await save('hero', 0.74, `return art.crop('${LOBBY}hero', [0, 0, 1536, 1024], 1080, 720);`);
await save('card-pocketdungeon', 0.8, `return art.crop('${LOBBY}card-pocketdungeon', [0, 0, 1774, 887], 900, 450);`);
await save('thumb-pocketdungeon', 0.82, `return art.crop('${LOBBY}card-pocketdungeon', [905, 285, 480, 480], 168, 168);`);
for (const [dir, [sheet, box, thumb]] of Object.entries(CARDS)) {
  // 左側淡出直接存成透明度，瀏覽器不必在捲動時計算遮罩，淺色與深色也能共用同一張圖。
  await save(`card-${dir}`, 0.8, `const c = art.crop('${sheet}', ${JSON.stringify(box)}, 560, 420); const g = c.getContext('2d');
    g.globalCompositeOperation = 'destination-in'; const v = g.createLinearGradient(0, 0, 190, 0);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, 'rgba(0,0,0,0.55)'); v.addColorStop(1, '#000'); g.fillStyle = v; g.fillRect(0, 0, 560, 420); return c;`);
  await save(`thumb-${dir}`, 0.82, `return art.crop('${sheet}', ${JSON.stringify(thumb)}, 168, 168);`);
}
await art.run(`art.key('${LOBBY}icons', 'magenta', false);`);
for (const [i, name] of ICONS.entries()) {
  await save(`ui-${name}`, 0.86, `const S = Math.floor(art.cache.get('${LOBBY}icons').width / 4); const b = art.bbox('${LOBBY}icons', [${i % 4} * S, ${Math.floor(i / 4)} * S, S, S]);
    const u = 104 / Math.max(b[2], b[3]); const w = b[2] * u, h = b[3] * u; return art.crop('${LOBBY}icons', b, 104, 104, [(104 - w) / 2, (104 - h) / 2, w, h]);`);
}
await art.close();
console.log(`合計 ${(total / 1024).toFixed(0)} KB`);
