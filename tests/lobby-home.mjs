// 左上角小房子（回到大廳）的流程檢查，由 Chrome（lobby-home.browser.mjs）與 WebKit（lobby-home.webkit.mjs）共用：
// 首頁、遊戲中與子頁面的位置相同；各按一次都能回到大廳，回來後接著玩的進度相同。

import assert from 'node:assert/strict';

/** 各遊戲的操作：start 開始一局、move 操作一步、subpages 子頁面（開啟方式與返回按鈕）、progress 存檔中不可改變的內容。 */
export const FLOWS = {
  sudoku: {
    start: ["document.querySelector('[data-difficulty=easy]').click()"],
    move: "[...document.querySelectorAll('#board .cell')].find((c) => !c.classList.contains('given')).click(); document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  idiom: {
    start: ["document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('#bank button').click()",
    subpages: [["document.querySelector('#book-btn').click()", '#book', '#book-back']],
  },
  science: {
    start: ["document.querySelector('.unit-btn').click()", "[...document.querySelectorAll('.modal-actions button')].find((b) => b.textContent === '練習').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  crossmath: {
    start: ["document.querySelector('[data-difficulty=easy]').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  numberlink: {
    start: ["document.querySelector('[data-difficulty=easy]').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  codebreaker: {
    start: ["document.querySelector('[data-difficulty=easy]').click()"],
    move: "document.querySelector('.color-btn').click()",
    subpages: [],
  },
  words: {
    start: ["document.querySelector('.category-card').click()", "document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  spelling: {
    start: ["document.querySelector('.level-card').click()", "document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('.tile:not(.used)').click()",
    subpages: [],
  },
  olympiad: {
    start: ["document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  social: {
    start: ["document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  exam: {
    start: ["document.querySelector('.category-card').click()", "document.querySelector('#start-btn').click()", "document.querySelector('button.stage-node').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [["document.querySelector('#parent-btn').click()", '#parent', '#parent-back'], ["document.querySelector('.category-card').click()", '#setup', '#setup-back']],
  },
  writing: {
    start: ["document.querySelector('.difficulty-btn').click()"],
    move: "document.querySelector('#hint-btn').click()",
    subpages: [],
  },
  roll: {
    start: ["document.querySelector('.chapter-card').click()", "document.querySelector('.level-btn').click()", "document.querySelector('.modal-actions .primary')?.click()"],
    move: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))",
    subpages: [["document.querySelector('.chapter-card').click()", '#chapter', '#chapter-back-btn']],
  },
};

/** 在頁面中執行：目前畫面上看得見的小房子位置；數量不是 1 時為 null。 */
const HOUSE = `(() => { const list = [...document.querySelectorAll('a.lobby-home')].filter((a) => a.getBoundingClientRect().width); if (list.length !== 1) return null;
  const r = list[0].getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { at: [Math.round(r.left), Math.round(r.top)], size: [r.width, r.height], name: list[0].getAttribute('aria-label'), hit: list[0].contains(top) }; })()`;
/** 在頁面中執行：首頁右上角主題按鈕與左上角小房子的底色在淺色與深色是否都相同；結束後還原主題。 */
const SAME_FACE = `(() => { const root = document.documentElement; const old = root.dataset.theme;
  const face = (s) => { const c = getComputedStyle(document.querySelector(s)); return c.backgroundImage + c.backgroundColor; };
  const same = ['light', 'dark'].every((theme) => { root.dataset.theme = theme; return face('#home .icon-btn') === face('#home .lobby-home'); });
  if (old === undefined) delete root.dataset.theme; else root.dataset.theme = old; return same; })()`;
/** 進度：存檔去掉耗時（回大廳前的零點幾秒仍在計時）。 */
const SAVE = "((s) => { if (!s) return null; const o = JSON.parse(s); delete o.elapsedMs; delete o.updatedAt; delete o.savedAt; return JSON.stringify(o); })(localStorage.getItem(location.pathname.split('/').at(-2) + '.save'))";

/**
 * 檢查一款遊戲。
 * @param {object} page 分頁：evaluate、until。
 * @param {(url: string) => Promise<void>} go 開啟網址。
 * @param {string} base 大廳網址（結尾為斜線）。
 * @param {string} dir 遊戲目錄。
 * @param {string} at 出錯時顯示的位置。
 * @param {{top?: number, left?: number}} [insets] 安全區（動態島、瀏海），小房子不可落在裡面。
 */
export async function checkLobbyHome(page, go, base, dir, at, { top = 0, left = 0 } = {}) {
  const flow = FLOWS[dir];
  const path = new URL(base).pathname;
  /** 執行一段操作，等畫面更新。 */
  const act = async (code) => {
    await page.evaluate(`(() => { ${code}; return 1; })()`);
    await new Promise((resolve) => setTimeout(resolve, 60));
  };
  /** 按下後等到條件成立；資料還沒載入時（慢的機器）遊戲會忽略點擊，所以沒有反應就再按一次。 */
  const press = async (code, done, what) => {
    for (let i = 0; i < 30; i++) {
      await page.until(`(() => { try { ${code}; return true; } catch { return false; } })()`, what);
      if (await page.until(done, what, 500).then(() => true, () => false)) return;
    }
    throw new Error(`沒有反應：${what}`);
  };
  /** 開啟遊戲並等首頁可以操作。 */
  const open = async () => {
    await go(`${base}${dir}/`);
    await page.until("document.querySelector('#home .lobby-home') && !document.querySelector('#home .lobby-home').hidden && document.querySelector('.difficulty-btn, .unit-btn, .chapter-card, .category-card, .level-card')", `${at} 首頁`);
  };
  /** 確認目前畫面的小房子並回傳位置。 */
  const house = async (where) => {
    const h = await page.evaluate(HOUSE);
    assert.ok(h, `${at} ${where}：看得見的小房子不是剛好一個`);
    assert.ok(h.hit && h.size.every((v) => v >= 44) && h.name === '回到大廳', `${at} ${where}：小房子被遮住、太小或名稱不對 ${JSON.stringify(h)}`);
    assert.ok(h.at[0] >= left && h.at[1] >= top, `${at} ${where}：小房子落在安全區 ${h.at}`);
    return h.at;
  };
  /** 按下小房子，確認到了大廳。 */
  const leave = async (where) => {
    await act("[...document.querySelectorAll('a.lobby-home')].find((a) => a.getBoundingClientRect().width).click()");
    await page.until(`location.pathname === '${path}' && document.readyState === 'complete' && document.querySelector('.game-card')`, `${at} 從${where}回到大廳`);
  };

  await go(base);
  await page.until("document.querySelector('.game-card')", '大廳');
  await page.evaluate(`localStorage.removeItem('${dir}.save')`);
  await open();
  const spot = await house('首頁');
  assert.ok(await page.evaluate(SAME_FACE), `${at} 首頁：主題按鈕與小房子的底色不同`);
  await leave('首頁');

  for (const [enter, screen, back] of flow.subpages) {
    await open();
    await press(enter, `!document.querySelector('${screen}').hidden`, `${at} ${screen}`);
    assert.deepEqual(await house(screen), spot, `${at} ${screen}：小房子的位置與首頁不同`);
    assert.ok(await page.evaluate(`!document.querySelector('${back} img').src.match(/home|house/)`), `${at} ${screen}：返回按鈕不可使用小房子圖示`);
    await act(`document.querySelector('${back}').click()`);
    await page.until("!document.querySelector('#home').hidden", `${at} ${screen} 返回首頁`);
    await press(enter, `!document.querySelector('${screen}').hidden`, `${at} ${screen}`);
    await leave(screen);
  }

  await open();
  await press(flow.start[0], "document.querySelector('#home').hidden || !!document.querySelector('.overlay:not([hidden])')", `${at} 開始遊戲`);
  await new Promise((resolve) => setTimeout(resolve, 150));
  for (const code of flow.start.slice(1)) {
    await page.until(`(() => { try { ${code}; return true; } catch { return false; } })()`, `${at} 開始遊戲`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  await page.until("!document.querySelector('#game').hidden && !document.querySelector('#loading:not([hidden]), .overlay:not([hidden])')", `${at} 遊戲畫面`);
  assert.deepEqual(await house('遊戲中'), spot, `${at} 遊戲中：小房子的位置與首頁不同`);
  const before = await page.evaluate(SAVE);
  await act(flow.move);
  await new Promise((resolve) => setTimeout(resolve, 400));
  await leave('遊戲中');
  const saved = await page.evaluate(SAVE.replace("location.pathname.split('/').at(-2)", `'${dir}'`));
  assert.ok(saved && saved !== before, `${at}：回大廳前的操作沒有存檔`);
  assert.ok(await page.evaluate(`!!document.querySelector('#continue-list a[href="./${dir}/"]')`), `${at}：大廳的「繼續遊戲」沒有這一局`);
  assert.equal(await page.evaluate("document.querySelector('#resume-label').textContent"), '繼續玩', `${at}：大廳的「接著玩」接不回來`);
  await open();
  await press("document.querySelector('#continue-btn').click()", "!document.querySelector('#game').hidden", `${at} 繼續遊戲`);
  await act("window.dispatchEvent(new Event('pagehide'))");
  assert.equal(await page.evaluate(SAVE), saved, `${at}：接著玩的進度與離開時不同`);
  // 瀏覽器返回鍵仍然從遊戲回到遊戲首頁。
  await act('history.back()');
  await page.until("document.querySelector('#game').hidden", `${at} 返回鍵`);
}
