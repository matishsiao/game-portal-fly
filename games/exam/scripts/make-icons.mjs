// 產生 PWA 圖示（PNG）與分頁用的 SVG：蜂蜜黃底加上地圖設計圖的倉鼠探險家（需要本機 Chrome）。PNG 編碼與滾滾解謎的 make-icons.mjs 相同。
// 用法：node scripts/make-icons.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { openArt } from '../../roll/scripts/art-browser.mjs';

const OUT = new URL('../src/icons/', import.meta.url);
/** 設計圖相對於滾滾解謎設計圖資料夾的位置。 */
const SHEET = '../../exam/design/map';
/** 檔名、邊長（px）與四周留白比例（maskable 需要較大的安全區）。 */
const ICONS = [['icon-192.png', 192, 0.07], ['icon-512.png', 512, 0.07], ['icon-maskable-512.png', 512, 0.17], ['apple-touch-icon.png', 180, 0.07]];

/**
 * 在頁面中畫一張圖示的程式；回傳畫布。
 * @param {number} size 邊長（px）。
 * @param {number} pad 留白比例。
 * @returns {string} 程式片段。
 */
const draw = (size, pad) => `const c = art.cache.get('${SHEET}'); const b = art.bbox('${SHEET}', [0, 0, 563, c.height]);
  const o = new OffscreenCanvas(${size}, ${size}); const g = o.getContext('2d'); g.imageSmoothingQuality = 'high';
  const bg = g.createLinearGradient(0, 0, 0, ${size}); bg.addColorStop(0, '#ffe28a'); bg.addColorStop(1, '#f7b733'); g.fillStyle = bg; g.fillRect(0, 0, ${size}, ${size});
  const u = ${size} * ${1 - pad * 2} / Math.max(b[2], b[3]); const [w, h] = [b[2] * u, b[3] * u];
  g.drawImage(c, ...b, (${size} - w) / 2, (${size} - h) / 2, w, h);`;

/**
 * 計算 PNG 區塊使用的 CRC32。
 * @param {Buffer} buf 資料。
 * @returns {number} CRC32 值。
 */
function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/**
 * 組成 PNG 區塊。
 * @param {string} type 區塊類型。
 * @param {Buffer} data 資料。
 * @returns {Buffer} 區塊。
 */
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/**
 * 以中位切分法選出最多 256 種代表色，縮小 PNG。
 * @param {Buffer} rgb 像素（每點 3 bytes）。
 * @returns {number[][]} 調色盤。
 */
function palette(rgb) {
  const pixels = [];
  for (let i = 0; i < rgb.length; i += 9) pixels.push([rgb[i], rgb[i + 1], rgb[i + 2]]);
  /**
   * 建立一個色盒並算出範圍最大的色版。
   * @param {number[][]} list 像素。
   * @returns {{list: number[][], axis: number, score: number}} 色盒。
   */
  const box = (list) => {
    const span = [0, 1, 2].map((k) => {
      let lo = 255;
      let hi = 0;
      for (const p of list) {
        if (p[k] < lo) lo = p[k];
        if (p[k] > hi) hi = p[k];
      }
      return hi - lo;
    });
    const axis = span.indexOf(Math.max(...span));
    return { list, axis, score: span[axis] * Math.sqrt(list.length) };
  };
  const boxes = [box(pixels)];
  while (boxes.length < 256) {
    boxes.sort((a, b) => b.score - a.score);
    const { list, axis, score } = boxes.shift();
    if (!score) break;
    list.sort((a, b) => a[axis] - b[axis]);
    const mid = list.length >> 1;
    boxes.push(box(list.slice(0, mid)), box(list.slice(mid)));
  }
  return boxes.map(({ list }) => [0, 1, 2].map((k) => Math.round(list.reduce((s, p) => s + p[k], 0) / list.length)));
}

/**
 * 編碼為 256 色 PNG；以誤差擴散保留平滑的漸層。
 * @param {Buffer} rgb 像素。
 * @param {number} size 邊長。
 * @returns {Buffer} PNG。
 */
function encodePng(rgb, size) {
  const colors = palette(rgb);
  const work = Float32Array.from(rgb);
  const raw = Buffer.alloc((size + 1) * size);
  const cache = new Map();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 3;
      const c = [0, 1, 2].map((k) => Math.max(0, Math.min(255, Math.round(work[o + k]))));
      const id = (c[0] >> 1 << 14) | (c[1] >> 1 << 7) | (c[2] >> 1);
      let best = cache.get(id);
      if (best === undefined) {
        let min = Infinity;
        colors.forEach((p, i) => {
          const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
          if (d < min) {
            min = d;
            best = i;
          }
        });
        cache.set(id, best);
      }
      raw[y * (size + 1) + 1 + x] = best;
      for (let k = 0; k < 3; k++) {
        const e = (c[k] - colors[best][k]) * 0.75;
        if (x + 1 < size) work[o + 3 + k] += (e * 7) / 16;
        if (y + 1 < size) {
          if (x) work[o + size * 3 - 3 + k] += (e * 3) / 16;
          work[o + size * 3 + k] += (e * 5) / 16;
          if (x + 1 < size) work[o + size * 3 + 3 + k] += e / 16;
        }
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('PLTE', Buffer.from(colors.flat())),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const art = await openArt([SHEET]);
await art.run(`art.key('${SHEET}', 'magenta', false);`);
mkdirSync(OUT, { recursive: true });
for (const [name, size, pad] of ICONS) {
  const file = encodePng(Buffer.from(await art.run(`${draw(size, pad)} return art.rgb(o);`), 'base64'), size);
  writeFileSync(new URL(name, OUT), file);
  console.log(`${name} ${(file.length / 1024).toFixed(1)} KB`);
}
const webp = await art.run(`${draw(180, 0.07)} return art.webp(o, 0.84);`);
writeFileSync(new URL('icon.svg', OUT), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><defs><clipPath id="r"><rect width="56" height="56" rx="12"/></clipPath></defs><image width="56" height="56" clip-path="url(#r)" href="data:image/webp;base64,${webp}"/></svg>\n`);
await art.close();
