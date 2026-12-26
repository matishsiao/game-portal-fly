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
   * 去除洋紅色背景：背景附近 3 px 內依洋紅比例計算透明度，並扣掉混入邊緣的洋紅；離背景較遠的像素不動。
   * @param {string} name 設計圖名稱。
   */
  function key(name) {
    const c = cache.get(name);
    const g = c.getContext('2d');
    const { width: w, height: h } = c;
    const im = g.getImageData(0, 0, w, h);
    const d = im.data;
    const excess = (i) => Math.min(d[i], d[i + 2]) - d[i + 1];
    const near = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (excess(p * 4) > 185) near[p] = 1;
    for (let pass = 1; pass <= 3; pass++) {
      const prev = near.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!prev[p] && (prev[p - 1] || prev[p + 1] || prev[p - w] || prev[p + w])) near[p] = pass + 1;
      }
    }
    for (let p = 0; p < w * h; p++) {
      if (!near[p]) continue;
      const i = p * 4;
      const a = near[p] === 1 ? 0 : 1 - Math.min(1, Math.max(0, excess(i)) / 225);
      if (a < 0.06) { d[i] = 70; d[i + 1] = 40; d[i + 2] = 22; d[i + 3] = 0; continue; }
      for (const [k, bg] of [[0, 250], [1, 5], [2, 250]]) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - (1 - a) * bg) / a));
      // 邊緣仍偏紫時壓回深棕色外框。
      const over = Math.min(d[i], d[i + 2]) - d[i + 1];
      if (over > 0) { d[i] -= over * 0.4; d[i + 2] -= over; }
      d[i + 3] = Math.round(a * 255);
    }
    g.putImageData(im, 0, 0);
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
    let x0 = rw, y0 = rh, x1 = -1, y1 = -1;
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (d[(y * rw + x) * 4 + 3] > 100) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return [rx + x0, ry + y0, x1 - x0 + 1, y1 - y0 + 1];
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
  window.art = { cache, load, key, bbox, crop, webp, rgb };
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
