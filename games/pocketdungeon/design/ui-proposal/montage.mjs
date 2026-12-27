// 把多張截圖排成一張有標題的並排圖（需要本機 Chrome）：
//   node design/ui-proposal/montage.mjs <截圖目錄> <輸出.png> <每格寬> '<JSON：[{title, note, items:[[檔名, 說明], …]}, …]>'

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findChrome, launch } from '../../../../tests/cdp.mjs';

const [dir, out, cell, json] = process.argv.slice(2);
const groups = JSON.parse(json);
const browser = await launch(findChrome());
const page = await browser.open('about:blank');
/** 圖片的 data URL。 */
const src = (name) => `data:image/png;base64,${readFileSync(join(dir, `${name}.png`)).toString('base64')}`;
const html = `<style>body{margin:0;background:#2b2633;color:#fff;font:600 17px -apple-system,"PingFang TC",sans-serif}#all{display:inline-flex;gap:26px;padding:22px;align-items:flex-start}section{background:#3b3446;padding:16px;border-radius:10px}h2{margin:0;font-size:25px}p{margin:2px 0 12px;font-weight:400;color:#d5cce0}.row{display:flex;gap:12px;align-items:flex-start}figure{margin:0}figcaption{padding:0 0 6px;font-size:16px}img{display:block;width:${cell}px}</style><div id="all">${groups.map((g) => `<section><h2>${g.title}</h2><p>${g.note || ''}</p><div class="row">${g.items.map(([f, t, w]) => `<figure><figcaption>${t}</figcaption><img ${w ? `style="width:${w}px"` : ''} src="${src(f)}"></figure>`).join('')}</div></section>`).join('')}</div>`;
await page.evaluate(`(async () => { document.body.innerHTML = ${JSON.stringify(html)}; await Promise.all([...document.images].map((i) => i.decode())); })()`);
const [width, height] = await page.evaluate("(() => { const r = document.querySelector('#all').getBoundingClientRect(); return [Math.ceil(r.width), Math.ceil(r.height)]; })()");
await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(data, 'base64'));
console.log(out, width, height);
await browser.close();
