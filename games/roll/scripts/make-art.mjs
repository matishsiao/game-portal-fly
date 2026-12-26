// 把 design/ 的設計圖去背、裁切、縮小並壓縮成遊戲用的 src/img/*.webp。
// 用法：node scripts/make-art.mjs（需要本機 Chrome；其他位置以 CHROME_PATH 指定）

import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { openArt } from './art-browser.mjs';

const OUT = new URL('../src/img/', import.meta.url);
/** 有洋紅色背景、需要去背的設計圖。 */
const KEYED = ['hero-poses', 'objects', 'effects', 'ui-icons', 'wall-caps', 'ladder'];
/** 不需去背的設計圖。 */
const PLAIN = ['bg-1', 'bg-2', 'bg-3', 'bg-4', 'chapter-cards', 'home-hero', 'tips', 'wall-textures', 'water'];
/** 滾滾的姿勢，依設計圖由左到右、由上到下。 */
const POSES = ['idle', 'step-a', 'step-b', 'push', 'fall', 'land', 'win', 'dizzy', 'climb'];
/** 介面圖示，依設計圖順序。 */
const ICONS = ['undo', 'restart', 'hint', 'pause', 'gear', 'lock', 'book', 'trophy', 'pad', 'house', 'play', 'grid', 'left', 'up', 'down', 'right'];
/** 效果圖，依設計圖順序。 */
const EFFECTS = ['dust', 'splash', 'drop', 'shard-1', 'shard-2', 'shard-3', 'sparkle', 'leaf', 'ring'];
/** 圖鑑插圖，依設計圖順序（與 tips.js 的鍵相同）。 */
const TIP_KEYS = ['gravity', 'box', 'ladder', 'stone', 'water', 'balloon', 'ice', 'crumble', 'spring'];
/** 盤面物件：[名稱, 第幾格, 放在格子中的方式]；fill 為剛好填滿一格，其餘為 [最大寬, 最大高, 垂直對齊]（以格為單位）。 */
const OBJECTS = [
  ['box', 0, 'fill'], ['stone', 1, 'fill'], ['ice', 2, 'fill'],
  ['balloon', 3, [0.96, 1, 'top']], ['crumble', 4, 'fill'], ['spring', 5, 'fill'],
  ['goal', 6, [1, 1, 'bottom']], ['star', 7, [1, 1, 'middle']], ['star-empty', 8, [1, 1, 'middle']],
];

const art = await openArt([...KEYED, ...PLAIN]);
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.webp')) unlinkSync(new URL(f, OUT));
await art.run(`for (const n of ${JSON.stringify(KEYED)}) art.key(n);`);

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

// 滾滾：所有姿勢用同一個比例；1 格 = 待機高度 ÷ 1.24。畫面框為 1.5 × 1.5 格，腳底對齊框的下緣上方 0.04 格。
const unit = await art.run(`${cellBox('hero-poses', 3, 0)} return b[3] / 1.24;`);
for (const [i, name] of POSES.entries()) {
  const size = name === 'win' ? 360 : 224;
  await save(`hero-${name}`, 0.86, `${cellBox('hero-poses', 3, i)}
    const u = ${size} / 1.5 / ${unit}; const w = b[2] * u, h = b[3] * u;
    return art.crop('hero-poses', b, ${size}, ${size}, [(${size} - w) / 2, ${size} * (1 - 0.04 / 1.5) - h, w, h]);`);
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
  await save(`ui-${name}`, 0.86, `${cellBox('ui-icons', 4, i)} const u = 104 / Math.max(b[2], b[3]); const w = b[2] * u, h = b[3] * u;
    return art.crop('ui-icons', b, 104, 104, [(104 - w) / 2, (104 - h) / 2, w, h]);`);
}
// 梯子：一格剛好 3 根橫木，上下可以無縫相接。橫木間距由左側直柱旁的橫木位置量出。
await save('ladder', 0.86, `const c = art.cache.get('ladder'); const g = c.getContext('2d'); const x = Math.floor(c.width / 2);
  const d = g.getImageData(x, 0, 1, c.height).data; const starts = [];
  for (let y = 1; y < c.height; y++) if (d[y * 4 + 3] > 128 && d[(y - 1) * 4 + 3] <= 128) starts.push(y);
  const gap = (starts.at(-1) - starts[0]) / (starts.length - 1);
  const b = art.bbox('ladder', [0, 0, c.width, c.height]);
  return art.crop('ladder', [b[0], starts[1] - gap * 0.33, b[2], gap * 3], 176, 176, [176 * 0.11, 0, 176 * 0.78, 176]);`);
for (let ch = 1; ch <= 4; ch++) {
  await save(`bg-${ch}`, 0.8, `const c = art.cache.get('bg-${ch}'); return art.crop('bg-${ch}', [0, 0, c.width, c.height], 780, Math.round(780 * c.height / c.width));`);
  // 牆面：避開四格交界 6 px；遊戲中左右、上下鏡射相接，保證沒有接縫。
  await save(`wall-${ch}`, 0.82, `const S = 627; return art.crop('wall-textures', [${(ch - 1) % 2} * S + 6, ${Math.floor((ch - 1) / 2)} * S + 6, S - 12, S - 12], 420, 420);`);
  // 牆頂：每一條取自己的橫帶，高度以該條的外框為準。
  await save(`cap-${ch}`, 0.84, `const c = art.cache.get('wall-caps'); const H = Math.floor(c.height / 4); const b = art.bbox('wall-caps', [4, ${ch - 1} * H, c.width - 8, H]);
    return art.crop('wall-caps', b, 900, Math.round(900 * b[3] / b[2]));`);
  await save(`card-${ch}`, 0.78, `const c = art.cache.get('chapter-cards'); const H = c.height / 4; return art.crop('chapter-cards', [0, ${ch - 1} * H + 3, c.width, H - 6], 860, Math.round(860 * (H - 6) / c.width));`);
}
await save('home', 0.78, `const c = art.cache.get('home-hero'); return art.crop('home-hero', [0, 0, c.width, c.height], 1152, 768);`);
await save('water', 0.85, `return art.crop('water', [8, 8, 1238, 1238], 320, 320);`);
for (const [i, name] of TIP_KEYS.entries()) await save(`tip-${name}`, 0.78, `return art.crop('tips', [${i % 3} * 418 + 4, ${Math.floor(i / 3)} * 418 + 4, 410, 410], 300, 300);`);
await art.close();
console.log(`共 ${(total / 1024).toFixed(0)} KB`);
