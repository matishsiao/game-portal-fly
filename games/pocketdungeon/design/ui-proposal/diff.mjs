// 比較兩張同尺寸的截圖，列出不同的像素數與範圍（需要本機 Chrome）：node design/ui-proposal/diff.mjs <a.png> <b.png>

import { readFileSync } from 'node:fs';
import { findChrome, launch } from '../../../../tests/cdp.mjs';

const urls = process.argv.slice(2, 4).map((f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`);
const browser = await launch(findChrome());
const page = await browser.open('about:blank');
console.log(await page.evaluate(`(async () => {
  const [a, b] = await Promise.all(${JSON.stringify(urls)}.map(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height); const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); }));
  let n = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0, most = 0;
  for (let p = 0; p < a.data.length; p += 4) { const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a.data[p + k] - b.data[p + k]))); if (!d) continue; n++; most = Math.max(most, d); const x = (p / 4) % a.width, y = Math.floor(p / 4 / a.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return JSON.stringify({ n, most, box: n ? [x0, y0, x1, y1] : null });
})()`));
await browser.close();
