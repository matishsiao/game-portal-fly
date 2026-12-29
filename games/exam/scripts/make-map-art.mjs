// 地圖插圖：把 design/map.webp（倉鼠、星星城堡、訂正帳篷，洋紅底）去背、裁切並壓縮成 src/img/map-*.webp（需要本機 Chrome）。
// 用法：node scripts/make-map-art.mjs；主圖、背景與角色另由根目錄的 npm run art:ui -- exam 產生。

import { writeFileSync } from 'node:fs';
import { openArt } from '../../roll/scripts/art-browser.mjs';

/** 設計圖相對於滾滾解謎設計圖資料夾的位置（art-browser.mjs 以該資料夾為準）。 */
const SHEET = '../../exam/design/map';
/** 輸出檔名與在設計圖中的左右範圍（px）；三個物件的間隔不是等分。 */
const PIECES = [['map-hero', 0, 563], ['map-castle', 563, 976], ['map-tent', 976, 1536]];
/** 輸出邊長（px）；畫面上最大 104 CSS px。 */
const SIZE = 240;

const art = await openArt([SHEET]);
await art.run(`art.key('${SHEET}', 'magenta', false);`);
for (const [name, x0, x1] of PIECES) {
  const data = await art.run(`const c = art.cache.get('${SHEET}');
    const b = art.bbox('${SHEET}', [${x0}, 0, ${x1 - x0}, c.height]); const u = ${SIZE} / Math.max(b[2], b[3]); const [bw, bh] = [b[2] * u, b[3] * u];
    return art.webp(art.crop('${SHEET}', b, ${SIZE}, ${SIZE}, [(${SIZE} - bw) / 2, ${SIZE} - bh, bw, bh]), 0.86);`);
  const file = Buffer.from(data, 'base64');
  writeFileSync(new URL(`../src/img/${name}.webp`, import.meta.url), file);
  console.log(`${name}.webp ${(file.length / 1024).toFixed(1)} KB`);
}
await art.close();
