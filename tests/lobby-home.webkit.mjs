// 以 WebKit（與 iPhone 的 Safari 相同引擎，只能在 macOS 執行）檢查左上角小房子（回到大廳）的流程，內容見 tests/lobby-home.mjs。

import test from 'node:test';
import { FLOWS, checkLobbyHome } from './lobby-home.mjs';
import { serveSource } from './server.mjs';
import { hasWebKit, launchWebKit } from './webkit.mjs';

/** 檢查的畫面大小（CSS px）：小手機、大手機與手機橫向。 */
const SIZES = [[320, 568], [430, 932], [667, 375]];

test('WebKit 回到大廳', { skip: hasWebKit ? false : '只有 macOS 內建 WebKit' }, async (t) => {
  const server = await serveSource();
  const page = await launchWebKit();
  t.after(() => {
    page.close();
    server.stop();
  });
  for (const dir of Object.keys(FLOWS)) {
    await t.test(dir, async () => {
      for (const [width, height] of SIZES) {
        await page.view(width, height);
        await checkLobbyHome(page, page.open, server.url, dir, `${dir} ${width} × ${height}`);
      }
    });
  }
});
