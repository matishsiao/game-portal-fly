// 產生破綻題目用的單字表（src/js/pd/quizWords.js）：從「英文單字連線」的詞庫取出英文、中文、分類、同義群組與詞性。
// 用法：node scripts/gen-quiz-words.mjs（詞庫有變動時重新執行；測試會檢查輸出是否與詞庫一致）。

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { WORDS } from '../../words/src/js/words-data.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 把詞庫縮成出題需要的欄位。
 * @returns {string[][]} 每個單字為 [id, 英文, 中文, 詞性, 分類（空白分隔）, 同義群組（空白分隔）]。
 */
export function buildWords() {
  return WORDS.map((w) => [w.id, w.en, w.zh, w.pos, w.categories.join(' '), [w.syn || []].flat().join(' ')]);
}

/**
 * 產生 quizWords.js 的內容。
 * @param {string[][]} words 單字表。
 * @returns {string} 檔案內容。
 */
export function renderWords(words) {
  return `// 由 scripts/gen-quiz-words.mjs 從「英文單字連線」的詞庫產生，請勿手動修改。

/** 破綻題目的單字：[id, 英文, 中文, 詞性, 分類, 同義群組]。 */
export const QUIZ_WORDS = [
${words.map((w) => JSON.stringify(w)).join(',\n')},
];
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = buildWords();
  writeFileSync(join(root, 'src/js/pd/quizWords.js'), renderWords(words));
  console.log(`${words.length} 個單字`);
}
