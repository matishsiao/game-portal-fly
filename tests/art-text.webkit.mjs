// 插圖疊字的 WebKit 檢查（與 iPhone 的 Safari 相同引擎，只能在 macOS 執行）：每個字的外框中心須落在字塊中央。
// 自動涵蓋所有已採用共用介面套件的遊戲首頁，以及大廳的卡片、「接著玩」、最近玩過、繼續遊戲與遊玩歷程的縮圖。

import test from 'node:test';
import assert from 'node:assert/strict';
import { adopted } from '../scripts/sync-ui.mjs';
import { serveSource } from './server.mjs';
import { hasWebKit, launchWebKit } from './webkit.mjs';

/** 檢查的畫面大小（CSS px）。 */
const SIZES = [[320, 568], [375, 667], [393, 852], [430, 932]];
/** 字的外框中心與標定座標最多相差多少（CSS px）。 */
const MAX_PX = 0.5;
/** 字的中心與圖片上實際字塊的中心最多相差字塊大小的比例。 */
const MAX_OFFSET = 0.06;
/** 大廳有疊字的插圖。 */
const LOBBY = ['sudoku', 'crossmath', 'idiom', 'words', 'spelling', 'calc'];

/**
 * 在頁面中執行：量出畫面上每個疊字與標定座標（off）、與圖片上字塊中心（tileOff）的差距。
 * 標定座標依圖片元素的位置換算，與 SVG 自己的排版無關。首頁主圖與大廳卡片另外由圖片找出字塊：
 * 從字的位置往外擴張，直到顏色差太多；擴張到隔壁方塊（數獨的白色方塊）或縮圖太小時 tile 為 null。
 */
const MEASURE = `(async () => {
  const items = [];
  for (const svg of document.querySelectorAll('svg.art-text, svg.hero-art')) {
    if (!svg.getBoundingClientRect().width) continue;
    const img = svg.parentElement.querySelector('img');
    img.loading = 'eager';
    await img.decode();
    // 另外解碼原圖來取像素；直接畫頁面上的圖片時，WebKit 有時給的是縮小解碼的版本。
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const W = bitmap.width, H = bitmap.height;
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
    c.fillStyle = '#888';
    c.fillRect(0, 0, W, H);
    c.drawImage(bitmap, 0, 0);
    const d = c.getImageData(0, 0, W, H).data;
    const a = img.getBoundingClientRect(), v = svg.viewBox.baseVal;
    for (const p of svg.querySelectorAll('path, text')) {
      const r = p.getBoundingClientRect();
      const [x, y] = (p.dataset.at || p.getAttribute('transform') || '').match(/-?[\\d.]+/g)?.map(Number) || [];
      const at = [a.left + ((x - v.x) / v.width) * a.width, a.top + ((y - v.y) / v.height) * a.height];
      const mid = [r.left + r.width / 2, r.top + r.height / 2];
      const item = { src: img.getAttribute('src'), tag: p.tagName, size: [r.width, r.height], off: [mid[0] - at[0], mid[1] - at[1]], tile: null };
      items.push(item);
      if (item.src.includes('thumb-') || !(x >= 0)) continue;
      const kx = a.width / W, ky = a.height / H;
      const start = Math.round(((y - v.y) / v.height) * H) * W + Math.round(((x - v.x) / v.width) * W);
      const near = (i) => Math.hypot(d[i * 4] - d[start * 4], d[i * 4 + 1] - d[start * 4 + 1], d[i * 4 + 2] - d[start * 4 + 2]) < 45;
      const seen = new Uint8Array(W * H), queue = [start];
      seen[start] = 1;
      let [x0, y0, x1, y1] = [W, H, 0, 0];
      while (queue.length) {
        const i = queue.pop(), px = i % W, py = (i - px) / W;
        [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
        for (const [ok, j] of [[px > 0, i - 1], [px < W - 1, i + 1], [py > 0, i - W], [py < H - 1, i + W]]) if (ok && !seen[j] && near(j)) { seen[j] = 1; queue.push(j); }
      }
      const tile = [(x1 - x0 + 1) * kx, (y1 - y0 + 1) * ky];
      if (tile[0] > item.size[0] * 5) continue;
      item.tile = tile;
      item.tileOff = [mid[0] - (a.left + x0 * kx + tile[0] / 2), mid[1] - (a.top + y0 * ky + tile[1] / 2)];
    }
  }
  return items;
})()`;

/**
 * 檢查量到的每個疊字。
 * @param {object[]} items MEASURE 的結果。
 * @param {string} at 出錯時顯示的位置。
 */
function check(items, at) {
  const measured = new Map();
  items.forEach(({ src, tag, off, tile, tileOff }, i) => {
    const what = `${at} ${src} 第 ${i + 1} 個字`;
    if (process.env.VERBOSE) console.log(what, [off, tile, tileOff].map((v) => v?.map((n) => n.toFixed(2)).join(',')).join(' | '));
    assert.equal(tag, 'path', `${what}：疊字不可使用 <text>，請改用 npm run art:text 產生的 <path>`);
    // 寫成 !(… <= …)，缺少標定座標（NaN）時也會失敗。
    assert.ok(!off.some((v) => !(Math.abs(v) <= MAX_PX)), `${what}：偏離標定座標 ${off.map((v) => v.toFixed(1))} px`);
    measured.set(src, (measured.get(src) || 0) + (tile ? 1 : 0));
    if (!tile) return;
    // 單字卡（words）的字刻意放在圖案下方，只檢查水平。
    for (const k of src.includes('words') ? [0] : [0, 1]) {
      assert.ok(Math.abs(tileOff[k]) <= tile[k] * MAX_OFFSET, `${what}：${k ? '垂直' : '水平'}偏離字塊中央 ${tileOff[k].toFixed(1)} px（字塊 ${tile[k].toFixed(1)} px）`);
    }
  });
  for (const [src, n] of measured) assert.ok(n || src.includes('thumb-'), `${at} ${src}：圖片上找不到任何字塊`);
}

test('WebKit 插圖疊字', { skip: hasWebKit ? false : '只有 macOS 內建 WebKit' }, async (t) => {
  const server = await serveSource();
  const page = await launchWebKit();
  t.after(() => {
    page.close();
    server.stop();
  });
  for (const dir of adopted()) {
    await t.test(`${dir} 首頁主圖`, async () => {
      await page.open(`${server.url}${dir}/`);
      await page.until("document.querySelector('img.hero-art')?.complete", `${dir} 首頁`);
      for (const [width, height] of SIZES) for (const dark of [false, true]) {
        await page.view(width, height, dark);
        const r = await page.evaluate(MEASURE);
        check(r, `${dir} ${width} 寬`);
      }
    });
  }
  await t.test('大廳的卡片與縮圖', async () => {
    await page.open(server.url);
    for (const first of LOBBY) {
      // 每款輪流當最近玩的遊戲，讓「接著玩」的縮圖都檢查到。
      await page.evaluate(`(() => {
        const order = ${JSON.stringify([...LOBBY.filter((d) => d !== first), first])};
        localStorage.setItem('games.history', JSON.stringify(order.map((game, i) => ({ id: game + ':' + i, game, start: Date.now() - (20 - i) * 60000, end: Date.now() - (20 - i) * 60000 + 30000, ms: 30000 }))));
        for (const dir of order) localStorage.setItem(dir + '.save', JSON.stringify({ difficulty: 'easy', elapsedMs: 60000, completed: false }));
      })()`);
      await page.open(server.url);
      await page.until("document.querySelector('#resume-thumb svg')", '接著玩');
      const seen = new Set();
      for (const [width, height] of first === LOBBY[0] ? SIZES : SIZES.slice(0, 1)) {
        await page.view(width, height, width === 375);
        for (const tab of ['continue', 'reward', 'puzzle', 'tool']) {
          await page.evaluate(`document.getElementById('tab-${tab}').click()`);
          const r = await page.evaluate(MEASURE);
          for (const { src } of r) seen.add(src);
          check(r, `大廳 ${width} 寬 ${tab}`);
        }
      }
      for (const dir of LOBBY) for (const kind of ['card', 'thumb']) assert.ok(seen.has(`img/${kind}-${dir}.webp`), `沒有檢查到 ${kind}-${dir}`);
    }
  });
});
