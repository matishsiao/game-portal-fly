// 以 Chrome 檢查左上角小房子（回到大廳）的流程，內容見 tests/lobby-home.mjs。

import test from 'node:test';
import { findChrome, launch } from './cdp.mjs';
import { FLOWS, checkLobbyHome } from './lobby-home.mjs';
import { serveSource } from './server.mjs';

/** 檢查的畫面大小（CSS px）與安全區：小手機、有動態島的手機直向與橫向、手機橫向。 */
const SIZES = [[320, 568, {}], [430, 932, { top: 59 }], [667, 375, {}], [932, 430, { left: 59, right: 59 }]];

test('Chrome 回到大廳', { skip: findChrome() ? false : '找不到 Chrome' }, async (t) => {
  const server = await serveSource();
  const browser = await launch(findChrome());
  t.after(async () => {
    await browser.close();
    server.stop();
  });
  for (const dir of Object.keys(FLOWS)) {
    await t.test(dir, async () => {
      const page = await browser.open('about:blank');
      for (const [width, height, insets] of SIZES) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
        await page.send('Emulation.setSafeAreaInsetsOverride', { insets });
        await checkLobbyHome(page, (url) => page.send('Page.navigate', { url }), server.url, dir, `${dir} ${width} × ${height}`, insets);
      }
    });
  }
});
