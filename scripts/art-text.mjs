// 把插圖上的字變成向量路徑：字的外框正中央就是指定的座標，不受字型與瀏覽器影響（網頁文字的基線在 WebKit 與 Chrome 不同）。
// 用法：
//   npm run art:text                          重新產生大廳的 src/artGlyphs.js
//   npm run art:text -- <字> <x> <y> <字級>    印出一個 <path>，貼進遊戲首頁的疊字 SVG
// 字形來自 shared/ui/art-glyphs.json；要增加新的字時見 scripts/make-art-glyphs.py。

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GLYPHS = JSON.parse(readFileSync(new URL('../shared/ui/art-glyphs.json', import.meta.url), 'utf8'));
const LOBBY_FILE = new URL('../src/artGlyphs.js', import.meta.url);
/** 大廳插圖用到的字，與 src/portal.js 的 ART_TEXT 相同（tests/lobby.test.mjs 會檢查）。 */
const LOBBY_TEXTS = [...'123456789+=一諾千金ABC', 'apple', '8 + 7'];
/** 各路徑指令每組的參數個數。 */
const ARGS = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, Z: 0 };

/**
 * 解析路徑（只有絕對座標），並展開成 M、L、Q、C、Z。
 * @param {string} d 路徑。
 * @returns {Array<[string, number[]]>} 指令與座標。
 */
function parse(d) {
  const out = [];
  let [x, y, cx, cy] = [0, 0, 0, 0];
  for (const [, op, rest] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const nums = (rest.match(/-?[\d.]+/g) || []).map(Number);
    if (!(op in ARGS)) throw new Error(`不支援的路徑指令 ${op}`);
    if (op === 'Z') out.push(['Z', []]);
    for (let i = 0; i < nums.length; i += ARGS[op]) {
      let p = nums.slice(i, i + ARGS[op]);
      let to = op;
      if (op === 'H') [to, p] = ['L', [p[0], y]];
      if (op === 'V') [to, p] = ['L', [x, p[0]]];
      if (op === 'M' && i) to = 'L';
      const prev = out.at(-1)?.[0];
      if (op === 'T') [to, p] = ['Q', prev === 'Q' ? [2 * x - cx, 2 * y - cy, ...p] : [x, y, ...p]];
      if (op === 'S') [to, p] = ['C', prev === 'C' ? [2 * x - cx, 2 * y - cy, ...p] : [x, y, ...p]];
      out.push([to, p]);
      if (p.length > 2) [cx, cy] = p.slice(-4, -2);
      [x, y] = p.slice(-2);
    }
  }
  return out;
}

/**
 * 路徑外框（含曲線的極值）。
 * @param {Array<[string, number[]]>} path parse() 的結果。
 * @returns {number[]} [左, 上, 右, 下]。
 */
function bounds(path) {
  const range = [[Infinity, -Infinity], [Infinity, -Infinity]];
  let from = [0, 0];
  for (const [op, p] of path) {
    if (!p.length) continue;
    // 移動到新的起點不畫線，只算終點。
    if (op === 'M') from = p;
    for (const k of [0, 1]) {
      const v = [from[k], ...p.filter((_, i) => i % 2 === k)];
      const steps = v.length === 2 ? 1 : 200;
      for (let i = 0; i <= steps; i++) {
        // 以逐點內插取得曲線上的位置，誤差小於字級的千分之一。
        let q = v;
        while (q.length > 1) q = q.slice(1).map((b, j) => q[j] + (b - q[j]) * (i / steps));
        range[k] = [Math.min(range[k][0], q[0]), Math.max(range[k][1], q[0])];
      }
    }
    from = p.slice(-2);
  }
  return [range[0][0], range[1][0], range[0][1], range[1][1]];
}

/**
 * 產生一段文字的路徑，外框正中央對齊指定座標。
 * @param {string} text 文字，可含空白。
 * @param {number} x 中心 x。
 * @param {number} y 中心 y。
 * @param {number} size 字級，與 font-size 相同的單位。
 * @returns {string} 路徑的 d。
 */
export function textPath(text, x, y, size) {
  let left = 0;
  const path = [];
  for (const char of text) {
    if (!GLYPHS[char]) throw new Error(`shared/ui/art-glyphs.json 沒有「${char}」，請以 scripts/make-art-glyphs.py 加入`);
    const [width, d] = GLYPHS[char];
    for (const [op, p] of parse(d)) path.push([op, p.map((v, i) => (i % 2 ? v : v + left))]);
    left += width;
  }
  const [x0, y0, x1, y1] = bounds(path);
  const k = size / 1000;
  const move = [x - ((x0 + x1) / 2) * k, y - ((y0 + y1) / 2) * k];
  return path.map(([op, p]) => op + p.map((v, i) => +(v * k + move[i % 2]).toFixed(1)).join(' ')).join('');
}

/**
 * 大廳字形模組的內容；每段文字的字級為 100，中心在 (0, 0)。
 * @returns {string} JavaScript 原始碼。
 */
export function lobbyModule() {
  const lines = LOBBY_TEXTS.map((text) => `  '${text}': '${textPath(text, 0, 0, 100)}',`);
  return `// 大廳插圖上的字（向量路徑，字級 100，中心在原點）。由 npm run art:text 產生，請勿手動修改。\n\n/** 文字 → 路徑。 */\nexport const ART_GLYPHS = {\n${lines.join('\n')}\n};\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [text, x, y, size] = process.argv.slice(2);
  if (text) console.log(`<path data-at="${x} ${y}" d="${textPath(text, Number(x), Number(y), Number(size))}"/>`);
  else writeFileSync(LOBBY_FILE, lobbyModule());
}
