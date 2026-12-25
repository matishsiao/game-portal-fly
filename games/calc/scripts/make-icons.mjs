// 產生 PWA 圖示（PNG 與 SVG），只用 Node 內建模組。圖案：深藍漸層底上的計算機：螢幕與按鍵；SVG 與大廳卡片圖示相同。
// 用法：node scripts/make-icons.mjs

import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'icons');
/** 背景漸層（左上到右下）的兩個顏色。 */
const FROM = '#3f64a0';
const TO = '#263d68';
/** 圖案的圓角矩形：[x, y, 寬, 高, 顏色, 圓角]，以 56 × 56 的座標表示。 */
const SHAPES = [
  [12, 8, 32, 40, '#ffffff', 5],
  [16, 12, 24, 9, '#263d68', 2],
  [16, 25, 6, 5, '#b9c6dd', 1.5],
  [25, 25, 6, 5, '#b9c6dd', 1.5],
  [34, 25, 6, 5, '#f0a53a', 1.5],
  [16, 32, 6, 5, '#b9c6dd', 1.5],
  [25, 32, 6, 5, '#b9c6dd', 1.5],
  [34, 32, 6, 5, '#f0a53a', 1.5],
  [16, 39, 6, 5, '#b9c6dd', 1.5],
  [25, 39, 6, 5, '#b9c6dd', 1.5],
  [34, 39, 6, 5, '#f0a53a', 1.5],
];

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
 * @param {Buffer} data 區塊資料。
 * @returns {Buffer} 完整區塊。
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
 * 將 #rrggbb 轉為 RGB。
 * @param {string} hex 顏色。
 * @returns {number[]} RGB。
 */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * 取得圖示座標 (u, v)（0～56，超出時為背景）上的顏色。
 * @param {number} u 水平座標。
 * @param {number} v 垂直座標。
 * @returns {number[]} RGB。
 */
function colorAt(u, v) {
  for (const [x, y, w, h, color, r] of [...SHAPES].reverse()) {
    const dx = Math.max(Math.abs(u - x - w / 2) - w / 2 + r, 0);
    const dy = Math.max(Math.abs(v - y - h / 2) - h / 2 + r, 0);
    if (Math.hypot(dx, dy) <= r) return rgb(color);
  }
  const t = Math.min(1, Math.max(0, (u + v) / 112));
  const to = rgb(TO);
  return rgb(FROM).map((c, i) => c + (to[i] - c) * t);
}

/**
 * 繪製圖示並編碼為 PNG，每個像素取 3 × 3 點平均以消除鋸齒。
 * @param {number} size 邊長像素。
 * @param {number} padRatio 圖案四周額外留白比例（maskable 需較大安全區）。
 * @returns {Buffer} PNG 檔案內容。
 */
function drawIcon(size, padRatio) {
  const pad = size * padRatio;
  const scale = 56 / (size - pad * 2);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let k = 0; k < 9; k++) {
        const color = colorAt((x + ((k % 3) + 0.5) / 3 - pad) * scale, (y + (Math.floor(k / 3) + 0.5) / 3 - pad) * scale);
        color.forEach((c, i) => (sum[i] += c));
      }
      sum.forEach((c, i) => (raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(c / 9)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 產生 SVG 版本的圖示。
 * @returns {string} SVG 內容。
 */
function drawSvg() {
  const shapes = SHAPES.map(([x, y, w, h, color, r]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${FROM}"/><stop offset="1" stop-color="${TO}"/></linearGradient></defs><rect width="56" height="56" rx="12" fill="url(#g)"/>${shapes}</svg>\n`;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'icon-192.png'), drawIcon(192, 0));
writeFileSync(join(OUT, 'icon-512.png'), drawIcon(512, 0));
writeFileSync(join(OUT, 'icon-maskable-512.png'), drawIcon(512, 0.1));
writeFileSync(join(OUT, 'apple-touch-icon.png'), drawIcon(180, 0));
writeFileSync(join(OUT, 'icon.svg'), drawSvg());
console.log(`圖示已輸出到 ${OUT}`);
