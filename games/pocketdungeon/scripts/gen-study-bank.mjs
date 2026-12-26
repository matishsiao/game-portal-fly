// 產生求知祭壇的短題題庫（src/data/study.json）：從自然探險與社會科學的題庫，挑出手機上一眼看得完的選擇題。
// 用法：node scripts/gen-study-bank.mjs（題庫有變動時重新執行；測試會檢查輸出是否與題庫一致）。

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { STUDY_GAMES } from '../src/js/pd/study.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** 題幹的字數上限。 */
export const MAX_PROMPT = 60;
/** 每個選項的字數上限。 */
export const MAX_OPTION = 16;

/**
 * 是否為適合手機的短題：選擇題、字數在上限內，而且不需要另外看圖、資料或適用年份。
 * @param {object} q 原題。
 * @returns {boolean} 適合時為 true。
 */
export function isShort(q) {
  return q.type === 'choice' && !q.figure && !q.material && !q.asOf
    && [...q.question].length <= MAX_PROMPT && q.options.every((o) => [...o.text].length <= MAX_OPTION);
}

/**
 * 依兩個學習遊戲的題庫產生短題。
 * @returns {Record<string, string[][]>} 以遊戲目錄為鍵；每題為 [id, 題幹, 正解, 錯誤選項 1～3, 解說]。
 */
export function buildStudy() {
  return Object.fromEntries(Object.keys(STUDY_GAMES).map((game) => {
    const { questions } = JSON.parse(readFileSync(join(root, `../${game}/src/data/questions.json`), 'utf8'));
    return [game, questions.filter(isShort).map((q) => [q.id, q.question, q.options[q.answer].text, ...q.options.filter((o, k) => k !== q.answer).map((o) => o.text), q.explain])];
  }));
}

/**
 * 產生 study.json 的內容（一題一行，方便比對差異）。
 * @param {Record<string, string[][]>} bank 短題。
 * @returns {string} 檔案內容。
 */
export function renderStudy(bank) {
  return `{\n${Object.entries(bank).map(([game, list]) => `"${game}":[\n${list.map((q) => JSON.stringify(q)).join(',\n')}\n]`).join(',\n')}\n}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bank = buildStudy();
  mkdirSync(join(root, 'src/data'), { recursive: true });
  writeFileSync(join(root, 'src/data/study.json'), renderStudy(bank));
  console.log(Object.entries(bank).map(([game, list]) => `${game}: ${list.length} 題`).join('、'));
}
