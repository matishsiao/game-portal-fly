// 素材工具：把設計圖 design/ 去背、縮小成 src/img/ 的 WebP，並複製用到的共用圖示（需要本機 Chrome）。
// 用法：node scripts/make-art.mjs

import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { usedIcons } from '../../../scripts/sync-ui.mjs';
import { openArt } from '../../roll/scripts/art-browser.mjs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('src/img/', ROOT);
/** 設計圖相對於滾滾解謎設計圖資料夾的位置（art-browser.mjs 以該資料夾為準）。 */
const DESIGN = '../../recorder/design/';
/** 設計圖：背景色、欄數、列數，以及各格的輸出檔名與邊長（px）；null 為沒有使用的格子。 */
const SHEETS = {
  poses: { back: 'blue', cols: 3, rows: 1, cells: [['tool', 96], ['empty', 336], null] },
  icons: {
    back: 'magenta', cols: 3, rows: 3,
    cells: [['download', 96], ['share', 96], ['trash', 96], ['import', 96], ['cut', 96], ['copy', 96], ['trim', 96], ['mute', 96], ['wave', 96]],
  },
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const art = await openArt(Object.keys(SHEETS).map((name) => DESIGN + name));
for (const [name, { back, cols, rows, cells }] of Object.entries(SHEETS)) {
  const sheet = DESIGN + name;
  await art.run(`art.key('${sheet}', '${back}', false);`);
  for (const [i, cell] of cells.entries()) {
    if (!cell) continue;
    const [file, size] = cell;
    // 找出格子內的物件，等比例置中放進方形畫布；範圍往左移 4%、右側少取 6%，配合設計圖的位置，避免混到右邊那格。
    const data = await art.run(`return art.webp(await (async () => {
      const c = art.cache.get('${sheet}'), W = Math.floor(c.width / ${cols}), H = Math.floor(c.height / ${rows});
      const b = art.bbox('${sheet}', [Math.max(0, Math.round((${i % cols} - 0.04) * W)), ${Math.floor(i / cols)} * H, Math.floor(W * 0.94), H]);
      const u = ${size} / Math.max(b[2], b[3]), w = b[2] * u, h = b[3] * u;
      return art.crop('${sheet}', b, ${size}, ${size}, [(${size} - w) / 2, (${size} - h) / 2, w, h]);
    })(), 0.86);`);
    writeFileSync(new URL(`${file}.webp`, OUT), Buffer.from(data, 'base64'));
  }
}
await art.close();
// 共用介面套件只取 ui.js 與用到的圖示；不執行 sync:ui，因為它會一併放入工具用不到的 ui.css。
copyFileSync(new URL('../../shared/ui/ui.js', ROOT), new URL('src/js/ui.js', ROOT));
mkdirSync(new URL('ui/', OUT));
for (const name of usedIcons('recorder')) copyFileSync(new URL(`../../shared/ui/img/${name}.webp`, ROOT), new URL(`ui/${name}.webp`, OUT));
console.log('已更新 src/img/');
