// 產生介面圖片（需要本機 Chrome）：把 design/guild/ 的設計圖去背、縮小成 src/img/guild/，並以程式畫出外框與木牆，寫成 src/css/frames.css。
// 用法：node scripts/make-guild-art.mjs [--frames 只重新產生外框]

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { findChrome, launch } from '../../../tests/cdp.mjs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('src/img/guild/', ROOT);
/** 三張 4 × 4 圖示設計圖由左到右、由上到下的名稱；空字串為不使用。 */
const ICONS = {
  icons1: ['gate', 'shop', 'smith', 'gem', 'bag', 'home', 'skill', 'hero', '', 'rules', 'stats', 'settings', 'light', 'dark', 'system', 'back'],
  icons3: ['lock', 'flame', 'codex', 'diary', 'study', 'market', 'wheat', 'egg', 'stew', 'chest', 'dye', 'swap', '', 'search', 'crate', 'grave'],
};
/** 圖示的邊長（像素）；畫面上最大顯示 40 CSS px。 */
const ICON = 88;

/** 外框配色：line 外框線、rim 內圈、face 面、hi 上緣亮邊、lo 下緣暗邊、lip 厚邊與 lipH 厚邊格數、stud 四角的釘子。 */
const FRAMES = {
  light: {
    paper: { line: '#5a2e14', rim: '#d49a52', face: '#fff1d2', hi: '#fffaf0', lo: '#efcf98', torn: true },
    well: { line: '#d9b272', face: '#fae3b2' },
    empty: { line: '#cfa566', face: '#f1d6a0', lo: '#e2c083' },
    wood: { line: '#2f150a', face: '#8b4f2b', hi: '#bd7b46', lip: '#54290f', lipH: 1 },
    dim: { line: '#7a4a26', face: '#cf9a62', hi: '#e2b580', lip: '#9c6434', lipH: 1 },
    sign: { line: '#2f150a', face: '#8b4f2b', hi: '#bd7b46', lo: '#6d3a1c', lip: '#54290f', lipH: 1, stud: '#e8c27a' },
    plate: { line: '#33070e', rim: '#f2b93f', face: '#9a1f30', hi: '#ffe08a', lip: '#a4640f', lipH: 1 },
    slot: { line: '#1d1420', rim: '#7f7888', face: '#352b3b' },
    r0: { line: '#1d1420', rim: '#a9a3b0', face: '#40374a' },
    r1: { line: '#1d1420', rim: '#58c068', face: '#1f4f2e' },
    r2: { line: '#1d1420', rim: '#62a4ff', face: '#1f3d72' },
    r3: { line: '#1d1420', rim: '#ffbb33', face: '#74490c' },
    book: { line: '#1d1420', rim: '#b98be6', face: '#422b5e' },
  },
  dark: {
    paper: { line: '#0d0605', rim: '#8a5a34', face: '#35221d', hi: '#4a3028', lo: '#291915', torn: true },
    well: { line: '#5f4031', face: '#462e27' },
    empty: { line: '#54382c', face: '#2a1a17', lo: '#22140f' },
    wood: { line: '#0d0605', face: '#6d3d22', hi: '#95603a', lip: '#331a0d', lipH: 1 },
    dim: { line: '#0d0605', face: '#4a2b1d', hi: '#6b4430', lip: '#271410', lipH: 1 },
    sign: { line: '#0d0605', face: '#6d3d22', hi: '#95603a', lo: '#532c17', lip: '#331a0d', lipH: 1, stud: '#e0b05a' },
  },
};
/** 木牆：木板四種深淺、縫隙、縫隙下的亮邊與木紋。 */
const WALLS = {
  light: { planks: ['#d29d62', '#cd965a', '#d6a269', '#cf995e'], gap: '#8d5630', hi: '#e6ba80', grain: '#c08850' },
  dark: { planks: ['#4b2c21', '#46281e', '#502f23', '#482a1f'], gap: '#241210', hi: '#643e2c', grain: '#3e231a' },
};

/** 在頁面中執行的繪圖工具。 */
function tools() {
  /** 每一格外框像素輸出成幾個圖片像素；1 格顯示為 2 CSS px，2 倍與 3 倍螢幕都能對齊。 */
  const S = 6;
  /** 建立畫布。 */
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  /** 載入設計圖並去除綠底（背景色與綠色邊緣）。 */
  const load = async (src, keyed) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = canvas(img.width, img.height);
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
  /** 區域內不透明像素的範圍（忽略零星雜點）。 */
  const bbox = (c, x0, y0, w, h) => {
    const d = c.getContext('2d').getImageData(x0, y0, w, h).data;
    const cols = new Array(w).fill(0);
    const rows = new Array(h).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) { cols[x]++; rows[y]++; }
    /** 第一個有內容的位置。 */
    const first = (a) => a.findIndex((n) => n > 3);
    /** 最後一個有內容的位置。 */
    const last = (a) => a.length - 1 - first([...a].reverse());
    return [x0 + first(cols), y0 + first(rows), last(cols) - first(cols) + 1, last(rows) - first(rows) + 1];
  };
  /** 等比例縮到方框內置中，輸出 WebP。 */
  const fit = (c, b, w, h, q) => {
    const o = canvas(w, h);
    const g = o.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const k = Math.min(w / b[2], h / b[3]);
    g.drawImage(c, ...b, (w - b[2] * k) / 2, (h - b[3] * k) / 2, b[2] * k, b[3] * k);
    return o.toDataURL('image/webp', q);
  };
  /** 畫出九宮格外框：四角為階梯，上下左右各 4 格不伸縮。 */
  const frame = ({ line, rim, face, hi, lo, lip, lipH = 0, stud, torn }) => {
    const W = 12;
    const H = 12 + lipH;
    const c = canvas(W * S, H * S);
    const g = c.getContext('2d');
    /** 填一個矩形（單位為格）。 */
    const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x * S, y * S, w * S, h * S); };
    /** 四角各缺一格的矩形。 */
    const box = (x, y, w, h, fill) => { rect(x + 1, y, w - 2, h, fill); rect(x, y + 1, w, h - 2, fill); };
    box(0, 0, W, H, line);
    if (lip) box(1, 1, W - 2, H - 2, lip);
    box(1, 1, W - 2, 10, rim || face);
    if (rim) box(2, 2, W - 4, 8, face);
    const inset = rim ? 2 : 1;
    if (lo) rect(inset + 1, 11 - inset, W - 2 * inset - 2, 1, lo);
    if (hi) rect(rim && lip ? 2 : inset + 1, rim && lip ? 1 : inset, rim && lip ? W - 4 : W - 2 * inset - 2, 1, hi);
    if (stud) for (const x of [2, W - 3]) rect(x, 5, 1, 2, stud);
    // 羊皮紙只在四角各留一個小缺口，邊緣保持平直。
    if (torn) for (const [x, y] of [[3, 0], [W - 4, H - 1], [0, H - 4], [W - 1, 3]]) { g.clearRect(x * S, y * S, S, S); rect(x + (x === 0 ? 1 : x === W - 1 ? -1 : 0), y + (y === 0 ? 1 : y === H - 1 ? -1 : 0), 1, 1, line); }
    return c.toDataURL();
  };
  /** 畫出可以無縫重複的木牆：四列木板，每列接縫位置不同。 */
  const wall = ({ planks, gap, hi, grain }) => {
    const [W, P] = [96, 20];
    const c = canvas(W, P * planks.length);
    const g = c.getContext('2d');
    /** 固定的亂數，讓每次產生的圖相同。 */
    let seed = 7;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    planks.forEach((color, k) => {
      const y = k * P;
      g.fillStyle = color;
      g.fillRect(0, y, W, P);
      g.fillStyle = grain;
      for (let n = 0; n < 5; n++) g.fillRect(rnd(W - 22), y + 4 + rnd(P - 7), 8 + rnd(14), 1);
      g.fillStyle = hi;
      g.fillRect(0, y + 1, W, 1);
      g.fillStyle = gap;
      g.fillRect(0, y, W, 1);
      g.fillRect([20, 68, 44, 86][k], y, 1, P);
    });
    return c.toDataURL();
  };
  window.art = { load, bbox, fit, frame, wall };
}

const browser = await launch(findChrome());
const page = await browser.open('about:blank');
await page.evaluate(`(${tools})()`);

/** 寫出外框與木牆的 CSS 變數；圖片直接放在樣式中，第一次顯示時不會閃爍。 */
const lines = [];
for (const theme of ['light', 'dark']) {
  const vars = [];
  for (const [name, c] of Object.entries(FRAMES[theme])) vars.push(`  --f-${name}: url("${await page.evaluate(`art.frame(${JSON.stringify(c)})`)}");`);
  vars.push(`  --wall: url("${await page.evaluate(`art.wall(${JSON.stringify(WALLS[theme])})`)}");`);
  if (theme === 'light') lines.push(`:root {\n${vars.join('\n')}\n}`);
  else lines.push(`@media (prefers-color-scheme: dark) {\n:root:not([data-theme="light"]) {\n${vars.join('\n')}\n}\n}`, `:root[data-theme="dark"] {\n${vars.join('\n')}\n}`);
}
const css = `/* 介面外框與木牆的像素圖；由 scripts/make-guild-art.mjs 產生，不要手動修改。 */\n${lines.join('\n')}\n`;
writeFileSync(new URL('src/css/frames.css', ROOT), css);
console.log('frames.css', css.length);

if (!process.argv.includes('--frames')) {
  mkdirSync(OUT, { recursive: true });
  /** 執行產生 data URL 的程式並存檔。 */
  const save = async (name, code) => {
    const buf = Buffer.from((await page.evaluate(`(async () => (${code}))()`)).split(',')[1], 'base64');
    writeFileSync(new URL(`${name}.webp`, OUT), buf);
    console.log(name, buf.length);
  };
  for (const name of ['hero-day', 'hero-night', 'poses', 'icons1', 'icons2', 'icons3']) {
    const src = `data:image/png;base64,${readFileSync(new URL(`design/guild/${name}.png`, ROOT)).toString('base64')}`;
    await page.evaluate(`(async () => { art['${name}'] = await art.load('${src}', ${!name.startsWith('hero')}); })()`);
  }
  for (const n of ['hero-day', 'hero-night']) await save(n, `art.fit(art['${n}'], [0, 0, 1536, 1024], 1080, 720, 0.8)`);
  for (const [i, n] of ['win', 'rest'].entries()) await save(n, `art.fit(art.poses, art.bbox(art.poses, ${i * 768}, 0, 768, 1024), 270, 216, 0.86)`);
  for (const [sheet, names] of Object.entries(ICONS)) {
    for (const [i, n] of names.entries()) if (n) await save(`i-${n}`, `(() => { const s = art.${sheet}; const S = s.width / 4; return art.fit(s, art.bbox(s, Math.round(${i % 4} * S), Math.round(${Math.floor(i / 4)} * S), Math.floor(S), Math.floor(S)), ${ICON}, ${ICON}, 0.84); })()`);
  }
  for (const [i, n] of ['garden', 'camp'].entries()) await save(`i-${n}`, `art.fit(art.icons2, art.bbox(art.icons2, ${i * 768}, 0, 768, 1024), ${ICON}, ${ICON}, 0.84)`);
}
await browser.close();
