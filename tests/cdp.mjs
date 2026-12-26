// 以除錯管線（--remote-debugging-pipe）操作本機 Chrome 的最小工具，不需要任何 npm 套件。

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 可用的 Chrome 位置；CHROME_PATH 優先。 */
const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

/**
 * 尋找本機的 Chrome。
 * @returns {string | undefined} 執行檔路徑；沒有時為 undefined。
 */
export const findChrome = () => CANDIDATES.find((path) => path && existsSync(path));

/**
 * 等待一段時間。
 * @param {number} ms 毫秒。
 * @returns {Promise<void>} 時間到時完成。
 */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 啟動無頭 Chrome（使用全新的暫存設定檔）。
 * @param {string} path 執行檔路徑。
 * @returns {Promise<{open: (url: string, script?: string) => Promise<object>, close: () => Promise<void>}>} 瀏覽器。
 */
export async function launch(path) {
  const profile = mkdtempSync(join(tmpdir(), 'update-test-'));
  const args = ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=390,844', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox');
  const child = spawn(path, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const waiting = new Map();
  let seq = 0;
  let buffer = '';
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data', (chunk) => {
    const parts = (buffer + chunk).split('\0');
    buffer = parts.pop();
    for (const part of parts) {
      const message = JSON.parse(part);
      const entry = waiting.get(message.id);
      if (!entry) continue;
      waiting.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    }
  });
  /**
   * 送出除錯指令。
   * @param {string} method 指令。
   * @param {object} [params] 參數。
   * @param {string} [sessionId] 分頁的工作階段。
   * @returns {Promise<any>} 結果。
   */
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { resolve, reject });
      child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });

  /**
   * 開啟新分頁。
   * @param {string} url 網址。
   * @param {string} [script] 每次載入頁面前先執行的程式。
   * @returns {Promise<object>} 分頁：evaluate、until、reload，以及送出其他除錯指令的 send。
   */
  const open = async (url, script = '') => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    // 同時開多個分頁時，每一頁都視為在前景；否則較早開的分頁會被當成在背景。
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
    if (script) await send('Page.addScriptToEvaluateOnNewDocument', { source: script }, sessionId);
    /**
     * 在頁面執行程式並取得結果。
     * @param {string} expression 運算式。
     * @returns {Promise<any>} 結果。
     */
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    /**
     * 等到條件成立；頁面重新載入途中的錯誤會忽略。
     * @param {string} expression 條件。
     * @param {string} what 逾時訊息。
     * @param {number} [ms=15000] 最久等多久。
     * @returns {Promise<number>} 等了多少毫秒。
     */
    const until = async (expression, what, ms = 15000) => {
      const start = Date.now();
      while (Date.now() - start < ms) {
        if (await evaluate(expression).catch(() => false)) return Date.now() - start;
        await sleep(50);
      }
      throw new Error(`逾時：${what}`);
    };
    await send('Page.navigate', { url }, sessionId);
    return { evaluate, until, reload: () => send('Page.reload', {}, sessionId), send: (method, params) => send(method, params, sessionId) };
  };

  /** 關閉瀏覽器並刪除暫存設定檔。 */
  const close = async () => {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    send('Browser.close').catch(() => {});
    await Promise.race([exited, sleep(5000).then(() => child.kill('SIGKILL'))]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { open, close };
}
