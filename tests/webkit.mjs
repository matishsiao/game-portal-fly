// 操作系統內建 WebKit（與 Safari 相同的引擎）的最小工具，只能在裝有 Xcode 指令工具的 macOS 使用，不需要任何 npm 套件。

import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

/** 是否可以使用 WebKit：只有 macOS 內建。 */
export const hasWebKit = process.platform === 'darwin';

/**
 * 編譯並啟動 WebKit 畫面；所有指令依序執行。
 * @returns {Promise<{open: (url: string) => Promise<void>, view: (width: number, height: number, dark?: boolean) => Promise<void>, evaluate: (code: string) => Promise<any>, shot: (path: string) => Promise<void>, until: (code: string, what: string, ms?: number) => Promise<void>, close: () => void}>} 畫面。
 */
export async function launchWebKit() {
  const dir = mkdtempSync(join(tmpdir(), 'webkit-test-'));
  const bin = join(dir, 'webkit');
  execFileSync('swiftc', ['-O', '-swift-version', '5', '-o', bin, fileURLToPath(new URL('webkit.swift', import.meta.url))], { stdio: ['ignore', 'ignore', 'inherit'] });
  // 固定顯示佔寬度的捲軸（接滑鼠的 Mac 就是如此），版面不可因此偏移。
  const child = spawn(bin, ['-AppleShowScrollBars', 'Always'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    const { result, error } = JSON.parse(line);
    const { resolve, reject } = waiting.shift();
    if (error) reject(new Error(error));
    else resolve(result);
  });
  child.on('exit', () => waiting.splice(0).forEach(({ reject }) => reject(new Error('WebKit 已結束'))));
  /**
   * 送出指令並等待回覆。
   * @param {object} command 指令。
   * @returns {Promise<any>} 結果。
   */
  const send = (command) =>
    new Promise((resolve, reject) => {
      waiting.push({ resolve, reject });
      child.stdin.write(`${JSON.stringify(command)}\n`);
    });
  /**
   * 在頁面執行運算式並取得結果。
   * @param {string} code 運算式，可以是 Promise。
   * @returns {Promise<any>} 結果。
   */
  const evaluate = async (code) => {
    const text = await send({ cmd: 'evaluate', code });
    return text ? JSON.parse(text) : undefined;
  };
  return {
    open: (url) => send({ cmd: 'open', url }),
    view: (width, height, dark = false) => send({ cmd: 'view', width, height, dark }),
    evaluate,
    shot: (path) => send({ cmd: 'shot', path }),
    /** 等到條件成立，逾時則丟出錯誤。 */
    until: async (code, what, ms = 15000) => {
      const start = Date.now();
      while (Date.now() - start < ms) {
        if (await evaluate(code).catch(() => false)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`逾時：${what}`);
    },
    /** 結束程式並刪除暫存檔。 */
    close: () => {
      child.kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
