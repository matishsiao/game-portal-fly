// 把提案的設計圖去背、裁切成原型用的圖片（需要本機 Chrome）：node design/ui-proposal/crop.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { findChrome, launch } from '../../../../tests/cdp.mjs';

const HERE = new URL('./', import.meta.url);
const OUT = new URL('../../src/dev/ui-proposal/img/', HERE);
/** 圖示設計圖由左到右、由上到下的名稱。 */
const ICONS = ['gate', 'shop', 'smith', 'gem', 'bag', 'home', 'skill', 'hero', 'portal', 'rules', 'stats', 'settings', 'light', 'dark', 'system', 'back'];
/** 框架設計圖的名稱：羊皮紙、木牌、鐵框、金邊酒紅牌。 */
const FRAMES = ['parchment', 'wood', 'iron', 'plate'];

/** 在頁面中執行的裁切工具。 */
function tools() {
  /** 載入圖片並去除綠底。 */
  const load = async (src, keyed) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    if (!keyed) return c;
    const im = g.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const over = d[i + 1] - Math.max(d[i], d[i + 2]);
      if (over > 90) d[i + 3] = 0;
      else if (over > 30 && d[i + 1] > 90) d[i + 1] = Math.max(d[i], d[i + 2]);
    }
    g.putImageData(im, 0, 0);
    return c;
  };
  /** 區域內不透明像素的外框（忽略零星雜點）。 */
  const bbox = (c, x0, y0, w, h) => {
    const d = c.getContext('2d').getImageData(x0, y0, w, h).data;
    const cols = new Array(w).fill(0);
    const rows = new Array(h).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) { cols[x]++; rows[y]++; }
    /** 第一個與最後一個有內容的位置。 */
    const first = (a) => a.findIndex((n) => n > 3);
    const last = (a) => a.length - 1 - [...a].reverse().findIndex((n) => n > 3);
    return [x0 + first(cols), y0 + first(rows), last(cols) - first(cols) + 1, last(rows) - first(rows) + 1];
  };
  /** 等比例縮到方框內置中。 */
  const fit = (c, b, w, h) => {
    const o = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = o.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const k = Math.min(w / b[2], h / b[3]);
    g.drawImage(c, ...b, (w - b[2] * k) / 2, (h - b[3] * k) / 2, b[2] * k, b[3] * k);
    return o;
  };
  /** 還原成真正的像素格：每一格取中心的顏色。 */
  const grid = (c, b, size) => {
    const [w, h] = [Math.round(b[2] / size), Math.round(b[3] / size)];
    const d = c.getContext('2d').getImageData(...b).data;
    const o = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = o.getContext('2d');
    const im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (Math.floor(((y + 0.5) * b[3]) / h) * b[2] + Math.floor(((x + 0.5) * b[2]) / w)) * 4;
      for (let k = 0; k < 3; k++) im.data[(y * w + x) * 4 + k] = d[p + k];
      im.data[(y * w + x) * 4 + 3] = d[p + 3] > 128 ? 255 : 0;
    }
    g.putImageData(im, 0, 0);
    return o;
  };
  window.art = { load, bbox, fit, grid };
}

const browser = await launch(findChrome());
const page = await browser.open('about:blank');
await page.evaluate(`(${tools})()`);
/** 設計圖的 data URL。 */
const src = (name) => `data:image/png;base64,${readFileSync(new URL(`${name}.png`, HERE)).toString('base64')}`;
/** 執行產生 data URL 的程式並存檔。 */
const save = async (file, code) => {
  const buf = Buffer.from((await page.evaluate(`(async () => (${code}))()`)).split(',')[1], 'base64');
  writeFileSync(new URL(file, OUT), buf);
  console.log(file, buf.length);
};
for (const [name, keyed] of [['a-hero', false], ['b-hero', false], ['poses', true], ['b-frames', true], ['icons', true], ['icons2', true]]) await page.evaluate(`(async () => { art['${name}'] = await art.load('${src(name)}', ${keyed}); })()`);
for (const n of ['a-hero', 'b-hero']) await save(`${n}.webp`, `art.fit(art['${n}'], [0, 0, 1536, 1024], 1152, 768).toDataURL('image/webp', 0.86)`);
for (const [i, n] of ['win', 'rest'].entries()) await save(`${n}.webp`, `art.fit(art.poses, art.bbox(art.poses, ${i * 768}, 0, 768, 1024), 420, 336).toDataURL('image/webp', 0.88)`);
for (const [i, n] of FRAMES.entries()) await save(`${n}.png`, `art.grid(art['b-frames'], art.bbox(art['b-frames'], ${(i % 2) * 768}, ${i > 1 ? 490 : 0}, 768, ${i > 1 ? 534 : 490}), 9.35).toDataURL('image/png')`);
for (const [i, n] of ICONS.entries()) await save(`i-${n}.webp`, `(() => { const S = art.icons.width / 4; return art.fit(art.icons, art.bbox(art.icons, Math.round(${i % 4} * S), Math.round(${Math.floor(i / 4)} * S), Math.floor(S), Math.floor(S)), 96, 96).toDataURL('image/webp', 0.86); })()`);
for (const [i, n] of ['garden', 'camp'].entries()) await save(`i-${n}.webp`, `art.fit(art.icons2, art.bbox(art.icons2, ${i * 768}, 0, 768, 1024), 96, 96).toDataURL('image/webp', 0.86)`);
await browser.close();
