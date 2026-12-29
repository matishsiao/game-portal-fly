// 讀取國語題庫的所有檔案（題庫檢查與測試共用）。

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/** 國語題庫的目錄。 */
export const DIR = process.env.CHINESE_BANK_DIR || join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 讀取一個 JSON 檔。
 * @param {string} name 檔名。
 * @returns {any} 內容。
 */
export const readJson = (name) => JSON.parse(readFileSync(join(DIR, name), 'utf8'));

/**
 * 讀取單元、題目、短文與查證依據。
 * @returns {{units: object[], questions: object[], passages: object[], refs: object}} 題庫。
 */
export function loadBank() {
  const files = readdirSync(DIR).filter((f) => /^g[456](-[a-z0-9-]+)?\.json$/.test(f)).sort();
  return {
    units: readJson('units.json').units,
    questions: files.flatMap((f) => readJson(f).questions),
    passages: readJson('passages.json').passages,
    refs: readJson('refs.json'),
  };
}
