// 截下提案的實際畫面（需要本機 Chrome）：node design/ui-proposal/shoot.mjs <輸出目錄> [只截符合此正規式的名稱]
// 檔名為「<外觀>-<畫面>-<寬>[-long][-dark].png」；long 為整頁長圖。

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findChrome, launch, sleep } from '../../../../tests/cdp.mjs';

const [out, only = ''] = process.argv.slice(2);
const PORT = Number(process.env.PORT) || 5391;
/** 要截的畫面：外觀、畫面、寬、高、主題、是否整頁。 */
const SHOTS = [];
for (const style of ['now', 'a', 'b']) {
  for (const screen of ['home', 'bag', 'result', 'compare', 'defeat', 'pause']) SHOTS.push([style, screen, 375, 812, 'light', false]);
  SHOTS.push([style, 'battle', 375, 812, 'light', false], [style, 'battle', 667, 375, 'light', false]);
  for (const screen of ['home', 'bag', 'result']) SHOTS.push([style, screen, 375, 812, 'dark', false]);
  for (const screen of ['home', 'bag', 'result', 'compare']) SHOTS.push([style, screen, 320, 568, 'light', false]);
  SHOTS.push([style, 'bag', 320, 812, 'light', false], [style, 'bag', 375, 812, 'light', true], [style, 'bag', 320, 812, 'light', true]);
}
/** 檢查水平捲動、太小的按鈕與被截斷的文字。 */
const CHECK = `(() => {
  const root = document.querySelector('#modal').hidden ? document.querySelector('#pause-cover:not([hidden])') || document.querySelector('main:not([hidden])') : document.querySelector('#modal');
  const seen = [...root.querySelectorAll('button, a')].filter((e) => e.getClientRects().length);
  const name = (e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 14);
  return {
    overflow: document.documentElement.scrollWidth - innerWidth,
    outside: seen.filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map(name),
    small: seen.map((e) => [name(e), e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5).map(([n, r]) => n + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)),
    cut: [...root.querySelectorAll('*')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.className + ':' + e.textContent.trim().slice(0, 12)),
    spill: seen.flatMap((e) => { const b = e.getBoundingClientRect(); return [...e.querySelectorAll('b, small, span')].filter((t) => { if (!t.textContent.trim()) return false; const g = document.createRange(); g.selectNodeContents(t); const r = g.getBoundingClientRect(); return r.width && (r.right > b.right - 1 || r.left < b.left + 1 || (r.bottom > b.bottom && !t.matches('.cell-count'))); }).map((t) => t.textContent.trim().slice(0, 14)); }),
    minFont: Math.min(...[...root.querySelectorAll('*')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))),
  };
})()`;

mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [new URL('../../scripts/serve.mjs', import.meta.url).pathname, '--port', String(PORT)], { stdio: 'ignore' });
await sleep(700);
const browser = await launch(findChrome());
try {
  /** 截一張。 */
  const take = async ([style, screen, width, height, theme, long]) => {
    const name = `${style}-${screen}-${width}x${height}${long ? '-long' : ''}${theme === 'dark' ? '-dark' : ''}`;
    if (!new RegExp(only).test(name)) return;
    const page = await browser.open('about:blank');
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.send('Emulation.setScrollbarsHidden', { hidden: true });
    await page.send('Page.navigate', { url: `http://localhost:${PORT}/dev/ui-proposal/index.html?style=${style}&screen=${screen}&theme=${theme}` });
    await page.until('document.documentElement.dataset.ready === "1"', name, 8000);
    await sleep(350);
    console.log(name, JSON.stringify(await page.evaluate(CHECK)));
    const metrics = await page.send('Page.getLayoutMetrics');
    const clip = long ? { x: 0, y: 0, width, height: Math.ceil(metrics.cssContentSize.height), scale: 1 } : undefined;
    const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: long, ...(clip ? { clip } : {}) });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.data, 'base64'));
    await page.send('Page.close');
  };
  // 測試存檔共用同一個資料庫，所以每個工作各用一個瀏覽器設定檔會更慢；改為依序載入，避免互相覆蓋。
  for (const shot of SHOTS) await take(shot);
} finally {
  await browser.close();
  server.kill();
}
