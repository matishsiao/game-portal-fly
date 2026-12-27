// 首頁主視覺的瀏覽器檢查：標題、小房子、主題按鈕與主圖的主角不可互相重疊，兩個按鈕的觸控區與名稱正確（需要本機 Chrome）。
// 自動涵蓋所有已採用共用介面套件的遊戲；主角的位置由主圖的清楚邊緣判斷（天空與雲沒有清楚邊緣）。

import test from 'node:test';
import assert from 'node:assert/strict';
import { adopted } from '../scripts/sync-ui.mjs';
import { findChrome, launch } from './cdp.mjs';
import { serveSource } from './server.mjs';

/** 檢查的畫面大小（CSS px）：小手機、一般手機、平板、桌面與手機橫向；第三個數字是上方安全區（瀏海）。 */
const SIZES = [[320, 568], [320, 700], [360, 740], [375, 667], [375, 812], [430, 932], [768, 1024], [1280, 800], [568, 320], [667, 375], [844, 390], [375, 812, 47], [320, 568, 20]];
/** 主角與標題、副標題、主題按鈕之間至少保留的距離（CSS px）；標題含描邊與陰影。 */
const GAP = { 標題: 8, 副標題: 4, 主題按鈕: 2, 小房子: 2 };

/** 在頁面中執行：回傳有重疊的項目與按鈕資料。 */
const CHECK = `(async () => {
  const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const GAP = ${JSON.stringify(GAP)};
  const button = document.querySelector('#theme-btn');
  const items = [['標題', box(document.querySelector('.hero h1'))], ['副標題', box(document.querySelector('.hero-sub'))], ['主題按鈕', button.getBoundingClientRect()]];
  const house = document.querySelector('#home .lobby-home');
  if (!house.hidden) items.push(['小房子', house.getBoundingClientRect()]);
  const art = document.querySelector('img.hero-art');
  await art.decode();
  const W = 384, H = 256, c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
  c.drawImage(art, 0, 0, W, H);
  const d = c.getImageData(0, 0, W, H).data;
  const diff = (i, j) => Math.max(...[0, 1, 2].map((k) => Math.abs(d[i + k] - d[j + k])));
  const a = art.getBoundingClientRect();
  const hits = new Map();
  let edges = 0;
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    const i = (y * W + x) * 4;
    if (Math.max(diff(i, i - 4), diff(i, i - W * 4)) < 40) continue;
    edges++;
    const px = a.left + (x / W) * a.width, py = a.top + (y / H) * a.height;
    for (const [name, r] of items) if (px > r.left - GAP[name] && px < r.right + GAP[name] && py > r.top - GAP[name] && py < r.bottom + GAP[name]) hits.set(name, (hits.get(name) || 0) + 1);
  }
  const overlaps = [...hits].map(([name, n]) => name + '與主圖太近或重疊（' + n + ' 點）');
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const [p, q] = [items[i][1], items[j][1]];
    if (p.left < q.right && q.left < p.right && p.top < q.bottom - 6 && q.top < p.bottom - 6) overlaps.push(items[i][0] + '與' + items[j][0] + '重疊');
  }
  const b = items[2][1], h = house.getBoundingClientRect();
  return { overlaps, house: [h.width, h.height], homeName: house.getAttribute('aria-label'), scroll: document.documentElement.scrollWidth > innerWidth, edges, artHeight: Math.round(a.height), button: [b.width, b.height], label: button.getAttribute('aria-label') };
})()`;

test('首頁主視覺', { skip: findChrome() ? false : '找不到 Chrome' }, async (t) => {
  const server = await serveSource();
  const browser = await launch(findChrome());
  t.after(async () => {
    await browser.close();
    server.stop();
  });
  // 滾滾沒有使用套件，主圖是整片場景（到處都有清楚邊緣），只檢查標題與按鈕之間。
  for (const [dir, portal] of [...adopted(), 'roll'].flatMap((d) => [[d, false], [d, true]])) {
    await t.test(`${dir}（${portal ? '從大廳進入' : '單獨開啟'}）：標題、按鈕與主角不重疊`, async () => {
      const page = await browser.open(`${server.url}${dir}/`, portal ? "localStorage.setItem('games.portal', '/')" : "localStorage.removeItem('games.portal')");
      await page.until("document.querySelector('#theme-btn img') && document.querySelector('img.hero-art').complete", `${dir} 首頁`);
      for (const [width, height, top = 0] of SIZES) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 });
        await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { top } });
        const r = await page.evaluate(CHECK);
        if (dir === 'roll') r.overlaps = r.overlaps.filter((o) => !o.includes('主圖'));
        const at = `${dir} ${width} × ${height}${top ? `（上方安全區 ${top}）` : ''}`;
        assert.ok(r.edges > 500, `${at}：主圖沒有載入`);
        assert.deepEqual(r.overlaps, [], at);
        assert.ok(r.artHeight >= 100, `${at}：主圖高度只有 ${r.artHeight}`);
        assert.ok(!r.scroll, `${at}：出現水平捲動`);
        assert.equal(r.homeName, '回到大廳');
        assert.ok(r.house.every((v) => (portal ? v >= 44 : v === 0)), `${at}：小房子大小 ${r.house}`);
        assert.ok(r.button.every((v) => v >= 44), `${at}：主題按鈕小於 44 × 44`);
      }
      const labels = [];
      for (let i = 0; i < 3; i++) {
        labels.push(await page.evaluate("document.querySelector('#theme-btn').getAttribute('aria-label')"));
        await page.evaluate("document.querySelector('#theme-btn').click()");
      }
      assert.deepEqual(labels.sort(), ['切換主題，目前為深色', '切換主題，目前為淺色', '切換主題，目前為跟隨系統'].sort());
    });
  }
});
