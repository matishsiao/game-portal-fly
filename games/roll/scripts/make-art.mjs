// 把 design/ 的設計圖去背、裁切、縮小並壓縮成遊戲用的 src/img/*.webp。
// 用法：node scripts/make-art.mjs（需要本機 Chrome；其他位置以 CHROME_PATH 指定）

import { copyFileSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { openArt } from './art-browser.mjs';

const OUT = new URL('../src/img/', import.meta.url);
/** 有洋紅色背景、需要去背的設計圖；滾滾另用藍色背景與毛絨邊緣的去背方式。 */
const KEYED = ['objects', 'effects', 'ui-icons', 'wall-caps-12', 'wall-caps-34', 'ladder'];
/** 不需去背的設計圖。 */
const PLAIN = ['bg-1', 'bg-2', 'bg-3', 'bg-4', 'chapter-cards', 'home-hero', 'tips', 'wall-tiles-12', 'wall-tiles-34'];
/** 滾滾的姿勢，依設計圖由左到右、由上到下。 */
const POSES = ['idle', 'step-a', 'step-b', 'push', 'fall', 'land', 'win', 'dizzy', 'climb'];
/** 介面圖示，依設計圖順序。 */
const ICONS = ['undo', 'restart', 'hint', 'pause', 'gear', 'lock', 'book', 'trophy', 'pad', 'house', 'play', 'grid', 'left', 'up', 'down', 'right'];
/** 效果圖，依設計圖順序。 */
const EFFECTS = ['dust', 'splash', 'drop', 'shard-1', 'shard-2', 'shard-3', 'sparkle', 'yarn', 'ring'];
/** 介面圖示設計圖的直向與橫向分界（px）；圖示間距不平均，不能直接等分。 */
const UI_COLS = [0, 337, 622, 924, 1254];
const UI_ROWS = [0, 347, 640, 920, 1254];

/**
 * 介面圖示在設計圖中的範圍。
 * @param {number} i 第幾個圖示（4 × 4 格）。
 * @returns {number[]} [x, y, w, h]。
 */
function uiRect(i) {
  const [x, y] = [i % 4, Math.floor(i / 4)];
  return [UI_COLS[x], UI_ROWS[y], UI_COLS[x + 1] - UI_COLS[x], UI_ROWS[y + 1] - UI_ROWS[y]];
}

/** 四張章節卡在設計圖中的 [上緣, 高度]（px），避開相鄰兩張的交界。 */
const CARD_ROWS = [[2, 378], [388, 376], [773, 360], [1143, 390]];
/** 圖鑑插圖每一列在設計圖中的 [上緣, 邊長]（px）。 */
const TIP_ROWS = [[4, 410], [422, 378], [830, 410]];
/** 圖鑑插圖，依設計圖順序（與 tips.js 的鍵相同）。 */
const TIP_KEYS = ['gravity', 'box', 'ladder', 'stone', 'water', 'balloon', 'ice', 'crumble', 'spring'];
/** 盤面物件：[名稱, 第幾格, 放在格子中的方式]；fill 為剛好填滿一格，其餘為 [最大寬, 最大高, 垂直對齊]（以格為單位）。 */
const OBJECTS = [
  ['box', 0, 'fill'], ['stone', 1, 'fill'], ['ice', 2, 'fill'],
  ['balloon', 3, [0.96, 1, 'top']], ['crumble', 4, 'fill'], ['spring', 5, 'fill'],
  ['goal', 6, [1, 1, 'bottom']], ['star', 7, [1, 1, 'middle']], ['star-empty', 8, [1, 1, 'middle']],
];

const art = await openArt(['hero-poses', ...KEYED, ...PLAIN]);
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.webp')) unlinkSync(new URL(f, OUT));
await art.run(`for (const n of ${JSON.stringify(KEYED)}) art.key(n, 'magenta', false); art.key('hero-poses', 'blue', true); art.warm('hero-poses');
  { const c = art.cache.get('wall-caps-34'); const H = Math.floor(c.height / 2); art.coral('wall-caps-34', [0, H, c.width, c.height - H]); }
  art.coral('chapter-cards', [436, 1438, 588, 98]);`);

let total = 0;
/**
 * 執行一段產生畫布的程式並寫成 WebP。
 * @param {string} name 輸出檔名（不含副檔名）。
 * @param {number} quality 品質 0～1。
 * @param {string} code 回傳畫布的程式。
 */
async function save(name, quality, code) {
  const data = Buffer.from(await art.run(`return art.webp(await (async () => { ${code} })(), ${quality});`), 'base64');
  writeFileSync(new URL(`${name}.webp`, OUT), data);
  total += data.length;
  console.log(`${name.padEnd(14)} ${(data.length / 1024).toFixed(1)} KB`);
}

/**
 * 取得 n × n 設計圖中第 i 格的外框程式。
 * @param {string} sheet 設計圖。
 * @param {number} n 每列格數。
 * @param {number} i 第幾格。
 * @returns {string} 程式片段，定義 S（格寬）與 b（外框）。
 */
const cellBox = (sheet, n, i) => `const S = Math.floor(art.cache.get('${sheet}').width / ${n}); const b = art.bbox('${sheet}', [${i % n} * S, ${Math.floor(i / n)} * S, S, S]);`;

// 滾滾：所有姿勢用同一個比例；1 格 = 待機高度 ÷ 1.3。畫面框為 1.5 × 1.5 格，腳底對齊框的下緣上方 0.04 格。
// 每個姿勢輸出身體與髮髻兩張；身體下緣疊上淡淡的環境色，讓毛線和塑膠場景的光線一致。
const unit = await art.run(`${cellBox('hero-poses', 3, 0)} return b[3] / 1.3;`);
for (const [i, name] of POSES.entries()) {
  const size = 224;
  /** 把目前姿勢放進指定邊長的畫面框（程式片段）。 */
  const place = (px) => `const b = window.pose; const u = ${px} / 1.5 / ${unit}; const w = b[2] * u, h = b[3] * u; const box = [(${px} - w) / 2, ${px} * (1 - 0.04 / 1.5) - h, w, h];`;
  await art.run(`${cellBox('hero-poses', 3, i)} window.pose = b;`);
  // 首頁、關卡列表、暫停與過關畫面用的完整圖。
  if (name === 'idle' || name === 'win') await save(`hero-${name}`, 0.88, `${place(336)} return art.crop('hero-poses', b, 336, 336, box);`);
  await art.run(`const S = Math.floor(art.cache.get('hero-poses').width / 3); window.bun = art.splitBun('hero-poses', [${i % 3} * S, ${Math.floor(i / 3)} * S, S, S]);`);
  await save(`body-${name}`, 0.86, `${place(size)} const c = art.crop('hero-poses', b, ${size}, ${size}, box); const g = c.getContext('2d');
    g.globalCompositeOperation = 'source-atop'; const v = g.createLinearGradient(0, ${size} * 0.62, 0, ${size} * 0.97);
    v.addColorStop(0, 'rgba(70,60,190,0)'); v.addColorStop(1, 'rgba(70,60,190,.12)'); g.fillStyle = v; g.fillRect(0, 0, ${size}, ${size}); return c;`);
  await save(`bun-${name}`, 0.86, `${place(size)} return art.crop('hero-poses-bun', b, ${size}, ${size}, box);`);
  console.log('  髮髻轉軸（%）', await art.run(`${place(size)} const k = window.bun; return [(box[0] + (k[0] + k[2] / 2 - b[0]) * u) / ${size}, (box[1] + (k[1] + k[3] * 0.86 - b[1]) * u) / ${size}].map((n) => Math.round(n * 100)).join(' ');`));
}
for (const [name, i, fit] of OBJECTS) {
  const size = 176;
  await save(name, 0.86, `${cellBox('objects', 3, i)}
    ${fit === 'fill' ? `return art.crop('objects', b, ${size}, ${size});` : `const u = Math.min(${size * fit[0]} / b[2], ${size * fit[1]} / b[3]); const w = b[2] * u, h = b[3] * u;
    return art.crop('objects', b, ${size}, ${size}, [(${size} - w) / 2, ${{ top: '0', bottom: `${size} - h`, middle: `(${size} - h) / 2` }[fit[2]]}, w, h]);`}`);
}
for (const [i, name] of EFFECTS.entries()) {
  await save(`fx-${name}`, 0.8, `${cellBox('effects', 3, i)} const u = 112 / Math.max(b[2], b[3]); const w = b[2] * u, h = b[3] * u;
    return art.crop('effects', b, 112, 112, [(112 - w) / 2, (112 - h) / 2, w, h]);`);
}
for (const [i, name] of ICONS.entries()) {
  await save(`ui-${name}`, 0.86, `const b = art.bbox('ui-icons', ${JSON.stringify(uiRect(i))}); const u = 104 / Math.max(b[2], b[3]); const w = b[2] * u, h = b[3] * u;
    return art.crop('ui-icons', b, 104, 104, [(104 - w) / 2, (104 - h) / 2, w, h]);`);
}
// 返回箭頭與主題圖示沿用共用介面套件（shared/ui/img/），直接複製。
for (const name of ['back', 'theme', 'sun', 'moon']) copyFileSync(new URL(`../../../shared/ui/img/${name}.webp`, import.meta.url), new URL(`ui-${name}.webp`, OUT));
// 梯子：一格剛好 3 根橫木，上下可以無縫相接。橫木間距由左側直柱旁的橫木位置量出。
await save('ladder', 0.86, `const c = art.cache.get('ladder'); const g = c.getContext('2d'); const x = Math.floor(c.width / 2);
  const d = g.getImageData(x, 0, 1, c.height).data; const starts = [];
  for (let y = 1; y < c.height; y++) if (d[y * 4 + 3] > 128 && d[(y - 1) * 4 + 3] <= 128) starts.push(y);
  const gap = (starts.at(-1) - starts[0]) / (starts.length - 1);
  const b = art.bbox('ladder', [0, 0, c.width, c.height]);
  return art.crop('ladder', [b[0], starts[1] - gap * 0.33, b[2], gap * 3], 176, 176, [176 * 0.11, 0, 176 * 0.78, 176]);`);
for (let ch = 1; ch <= 4; ch++) {
  await save(`bg-${ch}`, 0.8, `const c = art.cache.get('bg-${ch}'); return art.crop('bg-${ch}', [0, 0, c.width, c.height], 780, Math.round(780 * c.height / c.width));`);
  // 牆面：設計圖左右各一章、每章 3 × 6 塊積木，剛好對應 3 × 6 格。
  const pair = ch < 3 ? '12' : '34';
  const half = (ch - 1) % 2;
  await save(`wall-${ch}`, 0.84, `const c = art.cache.get('wall-tiles-${pair}'); const W = c.width / 2; return art.crop('wall-tiles-${pair}', [${half} * W, 0, W, c.height], 396, 792);`);
  // 牆頂：上下兩條各一章，高度以該條的外框為準。
  await save(`cap-${ch}`, 0.84, `const c = art.cache.get('wall-caps-${pair}'); const H = Math.floor(c.height / 2); const b = art.bbox('wall-caps-${pair}', [6, ${half} * H, c.width - 12, H]);
    b[0] += 10; b[2] -= 20; // 切掉兩端的柔邊，左右相接才沒有細線。
    return art.crop('wall-caps-${pair}', b, 1000, Math.round(1000 * b[3] / b[2]));`);
  await save(`card-${ch}`, 0.8, `const c = art.cache.get('chapter-cards'); return art.crop('chapter-cards', [0, ${CARD_ROWS[ch - 1][0]}, c.width, ${CARD_ROWS[ch - 1][1]}], 900, Math.round((900 * ${CARD_ROWS[ch - 1][1]}) / c.width));`);
}
await save('home', 0.78, `const c = art.cache.get('home-hero'); return art.crop('home-hero', [0, 0, c.width, c.height], 1152, 768);`);
for (const [i, name] of TIP_KEYS.entries()) {
  const [y, size] = TIP_ROWS[Math.floor(i / 3)];
  await save(`tip-${name}`, 0.8, `return art.crop('tips', [${i % 3} * 418 + ${Math.round((418 - size) / 2)}, ${y}, ${size}, ${size}], 320, 320);`);
}
await art.close();
console.log(`共 ${(total / 1024).toFixed(0)} KB`);
