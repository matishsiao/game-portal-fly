// 截下選單的實際畫面並檢查版面（需要本機 Chrome；加 --webkit 改用 macOS 內建的 WebKit）。
// 用法：node scripts/ui-shots.mjs <輸出目錄> [--only 正規式] [--sizes 375x812,320x568] [--themes light,dark] [--webkit] [--long] [--contrast] [--src 其他版本的 src 目錄]
// 檔名為「<畫面>-<寬>x<高>[-dark].png」。

import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findChrome, launch, sleep } from '../../../tests/cdp.mjs';
import { launchWebKit } from '../../../tests/webkit.mjs';
import { SCREENS, CHECK, TEXTS, CONTRAST } from './ui-screens.mjs';

const [out, ...rest] = process.argv.slice(2);
/**
 * 讀取參數的值。
 * @param {string} name 參數名稱。
 * @param {string} fallback 沒有時的值。
 * @returns {string} 值。
 */
const arg = (name, fallback) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : fallback);
const only = new RegExp(arg('--only', '.'));
const sizes = arg('--sizes', '375x812').split(',').map((s) => s.split('x').map(Number));
const themes = arg('--themes', 'light').split(',');
const long = rest.includes('--long');
const contrast = rest.includes('--contrast') && !rest.includes('--webkit');
const PORT = Number(process.env.PORT) || 5391;
const HERE = resolve(import.meta.dirname, '..');
const src = arg('--src', '');

mkdirSync(out, { recursive: true });
// 其他版本：借用它自己的開發伺服器，並放入同一份檢查頁與測試存檔。
if (src) cpSync(join(HERE, 'src/dev'), join(src, 'dev'), { recursive: true });
const root = src ? resolve(src, '..') : HERE;
const server = spawn(process.execPath, [join(root, 'scripts/serve.mjs'), '--port', String(PORT)], { stdio: 'ignore' });
await sleep(700);
const webkit = rest.includes('--webkit') ? await launchWebKit() : null;
const chrome = webkit ? null : await launch(findChrome());
let bad = 0;

/**
 * 截一張並檢查版面。
 * @param {{name: string, query?: string, run?: string, width: number, height: number, theme: string}} job 要截的畫面。
 * @param {number} slot 第幾個工作（測試存檔各自一份）。
 */
async function take({ name, query = '', run = '', width, height, theme }, slot) {
  const id = `${name}-${width}x${height}${theme === 'dark' ? '-dark' : ''}`;
  const url = `http://localhost:${PORT}/dev/ui-check.html?slot=${slot}&theme=${theme}${webkit ? '&timer=1' : ''}&${query}`;
  const page = webkit || await chrome.open('about:blank');
  if (webkit) {
    await page.view(width, height, theme === 'dark');
    await page.open(url);
  } else {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Emulation.setScrollbarsHidden', { hidden: true });
    await page.send('Page.navigate', { url });
  }
  try {
    await page.until('document.documentElement.dataset.ready === "1"', id, 15000);
    await page.evaluate(`Promise.race([new Promise((r, reject) => setTimeout(() => reject(new Error('步驟逾時')), 9000)), (async () => { const app = window.__app, until = window.__until, $ = (s) => document.querySelector(s), tap = async (s) => { const el = await Promise.race([until(() => $(s)), new Promise((r) => setTimeout(r, 4000))]); if (!el) throw new Error('找不到 ' + s); el.click(); await new Promise((r) => setTimeout(r, 60)); }; ${run}; document.activeElement?.blur(); return true; })()])`);
    // 沒有顯示在螢幕上的 WebKit 不會推進動畫，截圖前直接跑完。
    await page.evaluate('document.getAnimations().forEach((a) => a.effect.getComputedTiming().iterations !== Infinity && a.finish())');
    await sleep(300);
    const report = await page.evaluate(CHECK);
    const wrong = report.overflow > 0 || report.outside.length || report.small.length || report.cut.length || report.spill.length || report.minFont < 12;
    if (wrong) bad++;
    const detail = Object.entries(report).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ');
    console.log(wrong ? '✗' : '✓', id, detail);
    const file = join(out, `${id}.png`);
    if (webkit) await page.shot(file);
    else {
      const metrics = await page.send('Page.getLayoutMetrics');
      const clip = long ? { clip: { x: 0, y: 0, width, height: Math.ceil(metrics.cssContentSize.height), scale: 1 } } : {};
      const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: long, ...clip });
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      if (contrast) {
        const texts = await page.evaluate(TEXTS);
        await page.evaluate("document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { color: transparent !important; text-shadow: none !important; }</style>')");
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        const low = await page.evaluate(`(${CONTRAST})(${JSON.stringify(data)}, ${JSON.stringify(texts)}, 2)`);
        if (low.length) console.log('　對比不足', id, low.join('、'));
      }
    }
  } catch (error) {
    bad++;
    console.log('✗', id, error.message, await page.evaluate('document.body.innerText.slice(0, 200)').catch(() => ''));
  }
  if (!webkit) await page.send('Page.close');
}

try {
  const jobs = Object.entries(SCREENS).filter(([name]) => only.test(name)).flatMap(([name, screen]) => sizes.flatMap(([width, height]) => themes.map((theme) => ({ name, ...screen, width, height, theme }))));
  // Chrome 同時開 4 個分頁；WebKit 只有一個畫面，依序執行。
  await Promise.all(Array.from({ length: webkit ? 1 : 4 }, async (_, slot) => {
    while (jobs.length) await take(jobs.shift(), slot);
  }));
} finally {
  if (webkit) webkit.close();
  else await chrome.close();
  server.kill();
}
console.log(bad ? `有 ${bad} 個畫面需要看` : '全部通過');
