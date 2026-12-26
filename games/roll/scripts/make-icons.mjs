// 從 design/app-icon.webp 產生 PWA 圖示（PNG）與分頁、大廳卡片用的 SVG。
// 用法：node scripts/make-icons.mjs（需要本機 Chrome；其他位置以 CHROME_PATH 指定）

import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { openArt } from './art-browser.mjs';

const OUT = new URL('../src/icons/', import.meta.url);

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

const art = await openArt(['app-icon']);
mkdirSync(OUT, { recursive: true });
/** 一般圖示裁掉外圍，讓滾滾大一點；maskable 用整張圖，主角在安全區內。 */
const TIGHT = '[110, 85, 1010, 1010]';
/** 圖示：[檔名, 邊長, 來源範圍]。 */
const ICONS = [['icon-192', 192, TIGHT], ['icon-512', 512, TIGHT], ['icon-maskable-512', 512, '[0, 0, 1254, 1254]'], ['apple-touch-icon', 180, TIGHT]];
for (const [name, size, src] of ICONS) {
  const rgb = Buffer.from(await art.run(`return art.rgb(art.crop('app-icon', ${src}, ${size}, ${size}));`), 'base64');
  const png = encodePng(rgb, size);
  writeFileSync(new URL(`${name}.png`, OUT), png);
  console.log(`${name}.png ${(png.length / 1024).toFixed(1)} KB`);
}
const webp = await art.run(`return art.webp(art.crop('app-icon', ${TIGHT}, 180, 180), 0.84);`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><defs><clipPath id="r"><rect width="56" height="56" rx="12"/></clipPath></defs><image width="56" height="56" clip-path="url(#r)" href="data:image/webp;base64,${webp}"/></svg>\n`;
writeFileSync(new URL('icon.svg', OUT), svg);
console.log(`icon.svg ${(svg.length / 1024).toFixed(1)} KB`);
await art.close();
