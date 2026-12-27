// 共用介面素材工具：把設計圖去背、裁切、縮小並壓縮成網頁用的 WebP（需要本機 Chrome；其他位置以 CHROME_PATH 指定）。
// 用法：node scripts/make-ui-art.mjs            重新產生共用圖示 shared/ui/img/
//       node scripts/make-ui-art.mjs <目錄> …   重新產生指定遊戲的主圖、背景與角色 games/<目錄>/src/img/
// 設計圖的規格見 games/ui-guide.md「素材規格」；去背與編碼函式沿用 games/roll/scripts/art-browser.mjs。

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { openArt } from '../games/roll/scripts/art-browser.mjs';

const ROOT = new URL('../', import.meta.url);
/** 專案根目錄相對於滾滾解謎設計圖資料夾的位置（art-browser.mjs 以該資料夾為準）。 */
const UP = '../../../';
/** 共用圖示的邊長（px）；畫面上最大 48 CSS px。 */
const ICON_SIZE = 96;
/** 新圖示的設計圖，由左到右、由上到下；null 為沒有使用的格子。 */
const NEW_ICONS = ['erase', 'notes', 'info', 'today', 'mix', 'stats', 'search', 'eye', 'wrong', 'star', 'check', 'cards', 'theme', 'source', 'flag', 'sleep'];
/** 導覽圖示的設計圖 shared/ui/design/icons-nav.webp，左右兩格：返回上一層、回遊戲首頁。 */
const NAV_ICONS = ['back', 'start'];
/** 沿用滾滾解謎的介面圖示（設計圖 games/roll/design/ui-icons.webp 的第幾格）。 */
const ROLL_ICONS = { undo: 0, restart: 1, hint: 2, pause: 3, menu: 4, lock: 5, book: 6, trophy: 7, rules: 8, home: 9, play: 10, grid: 11 };
/** 滾滾介面圖示設計圖的直向與橫向分界（px），與 games/roll/scripts/make-art.mjs 相同。 */
const ROLL_COLS = [0, 337, 622, 924, 1254];
const ROLL_ROWS = [0, 347, 640, 920, 1254];
/** 沿用大廳的介面圖示（設計圖 design/icons.webp 的第幾格）。 */
const LOBBY_ICONS = { gift: 1, puzzle: 2, sparkle: 5, clock: 6, clipboard: 10, sun: 12, moon: 13 };
/** 角色設計圖由左到右三欄的輸出檔名：過關、暫停、想一想（空白狀態）。 */
const POSES = ['win', 'rest', 'think'];

/**
 * 執行一段產生畫布的程式並寫成 WebP。
 * @param {object} art 素材工具。
 * @param {URL} file 輸出檔案。
 * @param {number} quality 品質 0～1。
 * @param {string} code 回傳畫布的程式。
 * @returns {Promise<number>} 檔案大小（bytes）。
 */
async function save(art, file, quality, code) {
  const data = Buffer.from(await art.run(`return art.webp(await (async () => { ${code} })(), ${quality});`), 'base64');
  writeFileSync(file, data);
  console.log(`${file.pathname.split('/').slice(-3).join('/').padEnd(26)} ${(data.length / 1024).toFixed(1)} KB`);
  return data.length;
}

/**
 * 把設計圖中的物件等比例置中放進方形畫布的程式。
 * @param {string} sheet 設計圖。
 * @param {string} rect 搜尋範圍的程式片段（陣列）。
 * @param {number} size 輸出邊長（px）。
 * @returns {string} 程式片段。
 */
const centered = (sheet, rect, size) => `const b = art.bbox('${sheet}', ${rect}); const u = ${size} / Math.max(b[2], b[3]); const w = b[2] * u, h = b[3] * u;
  return art.crop('${sheet}', b, ${size}, ${size}, [(${size} - w) / 2, (${size} - h) / 2, w, h]);`;

/** 產生共用圖示。 */
async function makeIcons() {
  const [kit, nav, lobby, roll] = [`${UP}shared/ui/design/icons`, `${UP}shared/ui/design/icons-nav`, `${UP}design/icons`, 'ui-icons'];
  const out = new URL('shared/ui/img/', ROOT);
  mkdirSync(out, { recursive: true });
  const art = await openArt([kit, nav, lobby, roll]);
  for (const sheet of [kit, nav, lobby, roll]) await art.run(`art.key('${sheet}', 'magenta', false);`);
  /** 4 × 4 等分設計圖中第 i 格的範圍（程式片段）。 */
  const cell = (sheet, i) => `(() => { const S = Math.floor(art.cache.get('${sheet}').width / 4); return [${i % 4} * S, ${Math.floor(i / 4)} * S, S, S]; })()`;
  for (const [i, name] of NEW_ICONS.entries()) if (name) await save(art, new URL(`${name}.webp`, out), 0.86, centered(kit, cell(kit, i), ICON_SIZE));
  for (const [i, name] of NAV_ICONS.entries()) await save(art, new URL(`${name}.webp`, out), 0.86, centered(nav, `[${i * 512}, 0, 512, 1024]`, ICON_SIZE));
  for (const [name, i] of Object.entries(LOBBY_ICONS)) await save(art, new URL(`${name}.webp`, out), 0.86, centered(lobby, cell(lobby, i), ICON_SIZE));
  for (const [name, i] of Object.entries(ROLL_ICONS)) {
    const [x, y] = [i % 4, Math.floor(i / 4)];
    const rect = [ROLL_COLS[x], ROLL_ROWS[y], ROLL_COLS[x + 1] - ROLL_COLS[x], ROLL_ROWS[y + 1] - ROLL_ROWS[y]];
    await save(art, new URL(`${name}.webp`, out), 0.86, centered(roll, JSON.stringify(rect), ICON_SIZE));
  }
  await art.close();
}

/**
 * 產生一款遊戲的主圖、背景與角色。
 * @param {string} dir 遊戲目錄名稱。
 */
async function makeGame(dir) {
  const design = new URL(`games/${dir}/design/`, ROOT);
  const missing = ['hero', 'bg', 'poses'].filter((name) => !existsSync(new URL(`${name}.webp`, design)));
  if (missing.length) throw new Error(`games/${dir}/design/ 缺少 ${missing.join('、')}.webp`);
  const [hero, bg, poses] = ['hero', 'bg', 'poses'].map((name) => `${UP}games/${dir}/design/${name}`);
  const out = new URL(`games/${dir}/src/img/`, ROOT);
  mkdirSync(out, { recursive: true });
  const art = await openArt([hero, bg, poses]);
  await art.run(`art.key('${poses}', 'magenta', false);`);
  let total = await save(art, new URL('hero.webp', out), 0.8, `const c = art.cache.get('${hero}'); return art.crop('${hero}', [0, 0, c.width, c.height], 1152, 768);`);
  total += await save(art, new URL('bg.webp', out), 0.78, `const c = art.cache.get('${bg}'); return art.crop('${bg}', [0, 0, c.width, c.height], 780, Math.round(780 * c.height / c.width));`);
  for (const [i, name] of POSES.entries()) {
    const rect = `(() => { const c = art.cache.get('${poses}'); const w = Math.floor(c.width / 3); return [${i} * w, 0, w, c.height]; })()`;
    total += await save(art, new URL(`${name}.webp`, out), 0.86, centered(poses, rect, 336));
  }
  console.log(`${dir} 合計 ${(total / 1024).toFixed(0)} KB`);
  await art.close();
}

const dirs = process.argv.slice(2);
if (dirs.length) await Promise.all(dirs.map(makeGame));
else await makeIcons();
