// 素材工具共用：啟動無頭 Chrome 並在頁面中注入去背、裁切、縮放與編碼的函式。只供 make-art.mjs 與 make-icons.mjs 使用，不隨網站散布。

import { readFileSync } from 'node:fs';
import { findChrome, launch } from '../../../tests/cdp.mjs';

/** 設計圖資料夾。 */
export const DESIGN = new URL('../design/', import.meta.url);

/** 在頁面中執行的函式（以字串注入，不能使用外部變數）。 */
function pageTools() {
  const cache = new Map();
  /**
   * 載入設計圖。
   * @param {string} src 圖片資料網址。
   * @returns {Promise<HTMLCanvasElement>} 畫布。
   */
  async function load(name, src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
    cache.set(name, c);
  }
  /**
   * 去除單色背景：靠近背景的像素依背景色的比例計算透明度並扣掉混入的背景色，邊緣改用內側相鄰像素的顏色，避免色邊與暗點。
   * @param {string} name 設計圖名稱。
   * @param {'magenta' | 'blue'} color 背景色。
   * @param {boolean} fur 是否為毛絨邊緣；是的話外緣多往內縮，去掉混到背景色的細毛。
   */
  function key(name, color, fur) {
    const c = cache.get(name);
    const g = c.getContext('2d');
    const { width: w, height: h } = c;
    const im = g.getImageData(0, 0, w, h);
    const d = im.data;
    const excess = color === 'blue' ? (i) => d[i + 2] - Math.max(d[i], d[i + 1]) : (i) => Math.min(d[i], d[i + 2]) - d[i + 1];
    const corner = (8 * w + 8) * 4;
    const bg = [d[corner], d[corner + 1], d[corner + 2]];
    const full = excess(corner);
    /** 處理的深度（px）。 */
    const depth = fur ? 11 : 5;
    /** 離背景的距離：1 為背景，2 為緊鄰背景的一圈；0 為不處理的內部。 */
    const near = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (excess(p * 4) > full * 0.86) near[p] = 1;
    for (let pass = 1; pass < depth; pass++) {
      const prev = near.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!prev[p] && (prev[p - 1] || prev[p + 1] || prev[p - w] || prev[p + w])) near[p] = pass + 1;
      }
    }
    for (let p = 0; p < w * h; p++) {
      if (!near[p]) continue;
      const i = p * 4;
      const a = near[p] === 1 ? 0 : 1 - Math.min(1, Math.max(0, excess(i)) / full);
      if (a < 0.08) { d[i + 3] = 0; continue; }
      for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - (1 - a) * bg[k]) / a));
      d[i + 3] = Math.round(a * 255);
      if (fur) d[i + 3] = near[p] < 5 ? 0 : near[p] === 5 ? 90 : near[p] === 6 ? 190 : 255;
    }
    for (let ring = depth; ring >= 2; ring--) for (let p = w + 1; p < w * h - w - 1; p++) {
      if (near[p] !== ring || (!fur && d[p * 4 + 3] > 242)) continue;
      const sum = [0, 0, 0];
      let n = 0;
      for (const o of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) {
        if ((near[p + o] || 99) <= ring || !d[(p + o) * 4 + 3]) continue;
        n++;
        for (let k = 0; k < 3; k++) sum[k] += d[(p + o) * 4 + k];
      }
      if (n) for (let k = 0; k < 3; k++) d[p * 4 + k] = sum[k] / n;
    }
    g.putImageData(im, 0, 0);
  }
  /**
   * 把滾滾的黃色髮髻拆成獨立的圖層，讓髮髻可以自己晃動：原圖留下身體，另存成「<名稱>-bun」。
   * @param {string} name 設計圖名稱。
   * @param {number[]} r 一個姿勢的範圍 [x, y, w, h]。
   * @returns {number[]} 髮髻的外框 [x, y, w, h]。
   */
  function splitBun(name, [rx, ry, rw, rh]) {
    const src = cache.get(name);
    if (!cache.has(`${name}-bun`)) cache.set(`${name}-bun`, new OffscreenCanvas(src.width, src.height));
    const g = src.getContext('2d');
    const im = g.getImageData(rx, ry, rw, rh);
    const d = im.data;
    const yellow = new Uint8Array(rw * rh);
    for (let p = 0; p < rw * rh; p++) {
      const i = p * 4;
      if (d[i + 3] && d[i + 1] - d[i + 2] > 55 && d[i] > 150 && d[i + 1] > d[i] * 0.5) yellow[p] = 1;
    }
    // 取最大的一塊相連區域，排除手腳上的雜點。
    let best = [];
    for (let p = 0; p < rw * rh; p++) {
      if (yellow[p] !== 1) continue;
      const list = [p];
      yellow[p] = 2;
      for (let k = 0; k < list.length; k++) for (const o of [-1, 1, -rw, rw]) if (yellow[list[k] + o] === 1) {
        yellow[list[k] + o] = 2;
        list.push(list[k] + o);
      }
      if (list.length > best.length) best = list;
    }
    const mask = new Uint8Array(rw * rh);
    for (const p of best) mask[p] = 1;
    for (let pass = 0; pass < 4; pass++) {
      const prev = mask.slice();
      for (let p = rw; p < rw * rh - rw; p++) if (!prev[p] && (prev[p - 1] || prev[p + 1] || prev[p - rw] || prev[p + rw])) mask[p] = 1;
    }
    let x0 = rw, y0 = rh, x1 = 0, y1 = 0;
    for (const p of best) {
      x0 = Math.min(x0, p % rw); x1 = Math.max(x1, p % rw);
      y0 = Math.min(y0, Math.floor(p / rw)); y1 = Math.max(y1, Math.floor(p / rw));
    }
    // 身體（不含髮髻）每一列的左右範圍，用來求凸包：髮髻底下落在凸包內的部分補上較深的毛色，晃動時不會露出缺口。
    const pts = [];
    for (let y = 0; y < rh; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < rw; x++) if (!mask[y * rw + x] && d[(y * rw + x) * 4 + 3] > 200) { if (a < 0) a = x; b = x; }
      if (a >= 0 && b - a > 6) pts.push([a, y], [b, y]);
    }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const upper = [];
    for (const q of pts) {
      while (upper.length > 1) {
        const [m, n] = [upper.at(-2), upper.at(-1)];
        if ((n[0] - m[0]) * (q[1] - m[1]) - (n[1] - m[1]) * (q[0] - m[0]) > 0) break;
        upper.pop();
      }
      upper.push(q);
    }
    const top = new Float32Array(rw).fill(rh);
    for (let k = 1; k < upper.length; k++) {
      const [m, n] = [upper[k - 1], upper[k]];
      for (let x = m[0]; x <= n[0]; x++) top[x] = m[1] + ((n[1] - m[1]) * (x - m[0])) / Math.max(1, n[0] - m[0]);
    }
    const bun = new ImageData(rw, rh);
    for (let p = 0; p < rw * rh; p++) {
      if (!mask[p]) continue;
      const i = p * 4;
      for (let k = 0; k < 4; k++) bun.data[i + k] = d[i + k];
      if (d[i + 3] > 200 && Math.floor(p / rw) > top[p % rw] - 3) [d[i], d[i + 1], d[i + 2]] = [218, 46, 108];
      else d[i + 3] = 0;
    }
    g.putImageData(im, rx, ry);
    cache.get(`${name}-bun`).getContext('2d').putImageData(bun, rx, ry);
    return [rx + x0, ry + y0, x1 - x0 + 1, y1 - y0 + 1];
  }
  /**
   * 找出範圍內不透明像素的外框。
   * @param {string} name 設計圖名稱。
   * @param {number[]} r 範圍 [x, y, w, h]。
   * @returns {number[]} 外框 [x, y, w, h]。
   */
  function bbox(name, [rx, ry, rw, rh]) {
    const c = cache.get(name);
    const d = c.getContext('2d').getImageData(rx, ry, rw, rh).data;
    const cols = new Uint16Array(rw);
    const rows = new Uint16Array(rh);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (d[(y * rw + x) * 4 + 3] > 100) {
      cols[x]++;
      rows[y]++;
    }
    // 至少要有幾個像素才算，忽略去背後殘留的雜點。
    const [x0, x1, y0, y1] = [cols.findIndex((n) => n > 5), cols.findLastIndex((n) => n > 5), rows.findIndex((n) => n > 5), rows.findLastIndex((n) => n > 5)];
    return [rx + x0, ry + y0, x1 - x0 + 1, y1 - y0 + 1];
  }
  /**
   * 把毛色調得暖一點：滾滾是西瓜粉，不偏紫。
   * @param {string} name 設計圖名稱。
   */
  function warm(name) {
    const c = cache.get(name);
    const g = c.getContext('2d');
    const im = g.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] - d[i + 1] > 70 && d[i + 2] > d[i + 1]) {
      d[i] = Math.min(255, d[i] * 1.05);
      d[i + 1] = Math.min(255, d[i + 1] * 1.08 + 4);
      d[i + 2] *= 0.94;
    }
    g.putImageData(im, 0, 0);
  }
  /**
   * 把範圍內的黃色換成珊瑚色：第 4 章的牆頂不能和彈簧的黃色墊子同色。白色亮點與其他顏色不變。
   * @param {string} name 設計圖名稱。
   * @param {number[]} rect 範圍 [x, y, w, h]。
   */
  function coral(name, rect) {
    const g = cache.get(name).getContext('2d');
    const im = g.getImageData(...rect);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const t = Math.max(0, Math.min(1, (Math.min(d[i], d[i + 1]) - d[i + 2]) / 150));
      d[i + 2] = Math.min(255, d[i + 2] + t * 0.34 * d[i]);
      d[i + 1] *= 1 - t * 0.42;
    }
    g.putImageData(im, rect[0], rect[1]);
  }
  /**
   * 裁切並縮放。
   * @param {string} name 設計圖名稱。
   * @param {number[]} src 來源範圍 [x, y, w, h]。
   * @param {number} w 輸出寬。
   * @param {number} h 輸出高。
   * @param {number[]} [dst] 放在輸出畫布中的位置 [x, y, w, h]，預設填滿。
   * @returns {OffscreenCanvas} 畫布。
   */
  function crop(name, src, w, h, dst = [0, 0, w, h]) {
    const o = new OffscreenCanvas(w, h);
    const g = o.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cache.get(name), ...src, ...dst);
    return o;
  }
  /**
   * 編碼成 WebP 的 base64。
   * @param {OffscreenCanvas} canvas 畫布。
   * @param {number} quality 品質 0～1。
   * @returns {Promise<string>} base64。
   */
  async function webp(canvas, quality) {
    const b = await canvas.convertToBlob({ type: 'image/webp', quality });
    const bytes = new Uint8Array(await b.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  }
  /**
   * 取得畫布的 RGB 像素（base64）。
   * @param {OffscreenCanvas} canvas 畫布。
   * @returns {string} base64。
   */
  function rgb(canvas) {
    const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let s = '';
    for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(d[i], d[i + 1], d[i + 2]);
    return btoa(s);
  }
  window.art = { cache, load, key, splitBun, warm, coral, bbox, crop, webp, rgb };
}

/**
 * 啟動瀏覽器並載入設計圖。
 * @param {string[]} names 設計圖名稱（不含副檔名）。
 * @returns {Promise<{run: (code: string) => Promise<any>, close: () => Promise<void>}>} 工具。
 */
export async function openArt(names) {
  const path = findChrome();
  if (!path) throw new Error('找不到 Chrome，請以 CHROME_PATH 指定位置');
  const browser = await launch(path);
  const tab = await browser.open('about:blank');
  await tab.evaluate(`(${pageTools})()`);
  for (const name of names) {
    const data = readFileSync(new URL(`${name}.webp`, DESIGN)).toString('base64');
    await tab.evaluate(`art.load(${JSON.stringify(name)}, "data:image/webp;base64,${data}")`);
  }
  return { run: (code) => tab.evaluate(`(async () => { ${code} })()`), close: browser.close };
}
