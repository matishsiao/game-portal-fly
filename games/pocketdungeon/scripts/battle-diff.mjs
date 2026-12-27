// 逐像素比對兩個版本的戰鬥畫面與房屋內的像素畫面，確認改介面時沒有動到（需要本機 Chrome）。
// 用法：node scripts/battle-diff.mjs <舊版的 src 目錄> [輸出目錄] [battle|house]

import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findChrome, launch, sleep } from '../../../tests/cdp.mjs';

const [old, out = '', part = ''] = process.argv.slice(2);
const HERE = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PORT) || 5395;
/** 比對的尺寸：直向、窄螢幕、橫向、平板。 */
const SIZES = [[375, 812], [320, 568], [667, 375], [820, 1180]];
/** 停在同一格，並把戰鬥中會出現的元件都打開（訊息、教學、祭壇按鈕、寶石按鈕、低血量）。 */
const BATTLE = `(async () => {
  document.querySelector('#continue-btn').click();
  await window.__until(() => window.__app.world);
  const $ = (id) => document.getElementById(id);
  $('pause-cover').hidden = true;
  if (__MORE__) {
    $('toast').textContent = '撿到了 傳說 闊劍'; $('toast').classList.add('show');
    $('tutorial').hidden = false; $('tutorial-title').textContent = '移動'; $('tutorial-text').textContent = '左下按住拖曳';
    $('altar-btn').hidden = false; $('gem1-btn').hidden = false; $('gem2-btn').hidden = false;
    $('stick').classList.remove('idle');
  }
  document.activeElement?.blur();
  await new Promise((r) => setTimeout(r, 500));
  document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 0; });
  return true;
})()`;
/** 走進家裡，回傳畫布的內容與顯示大小；佈置模式的面板高度本來就會影響顯示大小，只比內容。 */
const HOUSE = `(async () => {
  const until = window.__until, tap = async (s) => { (await until(() => document.querySelector(s))).click(); await new Promise((r) => setTimeout(r, 200)); };
  await tap('[data-char="warrior"]'); await tap('[data-tab="home"]'); await tap('[data-go-house]');
  const c = document.querySelector('#house-canvas'), r = c.getBoundingClientRect();
  if (__EDIT__) await tap('#house-edit-btn');
  await new Promise((r) => setTimeout(r, 300));
  return JSON.stringify([__EDIT__ ? 0 : [r.width, r.height], c.width, c.height, c.toDataURL()]);
})()`;
/** 在頁面比對兩張圖，回傳不同的像素數與範圍。 */
const COMPARE = `async (a, b) => {
  const load = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const [x, y] = [await load(a), await load(b)];
  let n = x.width !== y.width || x.height !== y.height ? -1 : 0, box = [1e9, 1e9, 0, 0], max = 0;
  if (!n) for (let k = 0; k < x.data.length; k += 4) if (x.data[k] !== y.data[k] || x.data[k + 1] !== y.data[k + 1] || x.data[k + 2] !== y.data[k + 2]) { n++; max = Math.max(max, Math.abs(x.data[k] - y.data[k]), Math.abs(x.data[k + 1] - y.data[k + 1]), Math.abs(x.data[k + 2] - y.data[k + 2])); const p = k / 4, u = p % x.width, v = Math.floor(p / x.width); box = [Math.min(box[0], u), Math.min(box[1], v), Math.max(box[2], u), Math.max(box[3], v)]; }
  return { n, box, max };
}`;

cpSync(join(HERE, 'src/dev'), join(old, 'dev'), { recursive: true });
/** 舊版與新版的開發伺服器。 */
const servers = [resolve(old, '..'), HERE].map((root, i) => spawn(process.execPath, [join(root, 'scripts/serve.mjs'), '--port', String(PORT + i)], { stdio: 'ignore' }));
await sleep(700);
const browser = await launch(findChrome());
let bad = 0;
try {
  const tool = await browser.open('about:blank');
  /**
   * 截下某一版的戰鬥畫面。
   * @param {number} side 0 為舊版、1 為新版。
   * @param {number[]} size 寬與高。
   * @param {string} theme 主題。
   * @param {boolean} more 是否打開所有戰鬥元件。
   * @returns {Promise<string>} PNG（base64）。
   */
  const shoot = async (side, [width, height], theme, more) => {
    const page = await browser.open('about:blank');
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.send('Page.navigate', { url: `http://localhost:${PORT + side}/dev/ui-check.html?run=1&freeze=1&theme=${theme}` });
    await page.until('document.documentElement.dataset.ready === "1"', '載入', 15000);
    await page.evaluate(BATTLE.replace('__MORE__', String(more)));
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await page.send('Page.close');
    return data;
  };
  if (part !== 'house') for (const size of SIZES) for (const [theme, more] of [['light', false], ['dark', true]]) {
    // 開場的光影會隨機落在兩種結果之一（舊版比舊版也一樣），所以最多各拍 5 次，只要有一對完全相同就是沒有動到。
    const shots = [[], []];
    let best = { n: Infinity };
    let a;
    let b;
    for (let k = 0; k < 5 && best.n; k++) {
      const pair = await Promise.all([shoot(0, size, theme, more), shoot(1, size, theme, more)]);
      pair.forEach((data, side) => shots[side].push(data));
      for (const x of shots[0]) for (const y of shots[1]) {
        if (!best.n || (x !== pair[0] && y !== pair[1])) continue;
        const r = x === y ? { n: 0 } : await tool.evaluate(`(${COMPARE})(${JSON.stringify(x)}, ${JSON.stringify(y)})`);
        if (r.n >= 0 && r.n < best.n) [best, a, b] = [r, x, y];
      }
    }
    const { n, box, max } = best;
    if (n) bad++;
    const name = `戰鬥-${size.join('x')}-${theme}${more ? '-全部元件' : ''}`;
    console.log(n ? '✗' : '✓', name, n ? `有 ${n} 個像素不同，最大色差 ${max}／255，範圍 ${box}` : '完全相同');
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, `${name}-舊.png`), Buffer.from(a, 'base64'));
      writeFileSync(join(out, `${name}-新.png`), Buffer.from(b, 'base64'));
    }
  }
  // 房屋：畫布的每個像素與顯示大小都要相同。
  if (part !== 'battle') for (const size of SIZES) await Promise.all([false, true].map(async (edit) => {
    const [x, y] = await Promise.all([0, 1].map(async (side) => {
      const page = await browser.open('about:blank');
      await page.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 2, mobile: true });
      await page.send('Page.navigate', { url: `http://localhost:${PORT + side}/dev/ui-check.html?state=home&freeze=1&slot=${edit ? 1 : 0}` });
      await page.until('document.documentElement.dataset.ready === "1"', '載入', 15000);
      const data = await page.evaluate(HOUSE.replaceAll('__EDIT__', String(edit)));
      await page.send('Page.close');
      return data;
    }));
    if (x !== y) bad++;
    console.log(x === y ? '✓' : '✗', `房屋-${size.join('x')}${edit ? '-佈置' : ''}`, x === y ? '完全相同' : `不同：${x.slice(0, 40)} → ${y.slice(0, 40)}`);
  }));
} finally {
  await browser.close();
  servers.forEach((s) => s.kill());
}
process.exitCode = bad ? 1 : 0;
