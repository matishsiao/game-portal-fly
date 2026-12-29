// 瀏覽器檢查用的本機伺服器：直接提供原始碼，/ 為大廳，/<目錄>/ 為各遊戲。

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { writeBanks } from '../games/exam/scripts/bank.mjs';

const ROOT = new URL('../', import.meta.url);
/** 檔案類型。 */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
/** 大廳 src/ 裡的目錄，其餘第一層目錄都是遊戲。 */
const LOBBY_DIRS = ['img', 'icons'];

/**
 * 啟動伺服器，使用系統分配的連接埠；設定環境變數 SITE_URL（結尾為斜線）時改為檢查該網站，例如部署後的正式網址。
 * @returns {Promise<{url: string, stop: () => void}>} 網址（結尾為斜線）與停止函式。
 */
export async function serveSource() {
  if (process.env.SITE_URL) return { url: process.env.SITE_URL, stop: () => {} };
  // 評量闖關的題庫不進版本控制，由其他遊戲的題庫產生。
  writeBanks();
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1);
    const [, dir, rest] = path.match(/^([a-z]+)\/(.*)$/) || [];
    const file = (dir && !LOBBY_DIRS.includes(dir) ? rest : path) || 'index.html';
    const base = dir && !LOBBY_DIRS.includes(dir) ? `games/${dir}/src/` : 'src/';
    try {
      const body = await readFile(new URL(base + file, ROOT));
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, resolve));
  return {
    url: `http://localhost:${server.address().port}/`,
    /** 停止伺服器並中斷所有連線。 */
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
