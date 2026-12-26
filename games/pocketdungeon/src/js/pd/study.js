// 求知祭壇的複習題（純邏輯）：依學習遊戲的紀錄挑一題短題。只讀紀錄，不修改；挑不到時由呼叫端改出心算。

/** 可以出題的學習遊戲：目錄與顯示名稱。 */
export const STUDY_GAMES = { science: '自然探險', social: '社會科學' };
/** 選項數。 */
const OPTIONS = 4;

/**
 * 由學習遊戲的題目紀錄整理出答錯過與做過的題目。只算真正作答過的：開局時就記下、但還沒答到的題目不算。
 * @param {Record<string, any>} records 以遊戲目錄為鍵的原始紀錄（`science.record`、`social.record`）；沒有或損毀時視為空白。
 * @returns {{wrong: string[], done: string[]}} 待複習（答錯過）與其他做過的題目，格式為「遊戲:題目 id」。
 */
export function studyHistory(records) {
  const out = { wrong: [], done: [] };
  for (const game of Object.keys(STUDY_GAMES)) {
    const data = records && records[game];
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    for (const [id, r] of Object.entries(data)) {
      if (!r || typeof r !== 'object') continue;
      if (r.review === true) out.wrong.push(`${game}:${id}`);
      // 自然探險以複習盒（box）、社會科學以已掌握（mastered）記錄答過的題目。
      else if (r.box > 0 || r.mastered === true) out.done.push(`${game}:${id}`);
    }
  }
  return out;
}

/**
 * 把短題轉成題目（選項隨機排列）。
 * @param {string} game 遊戲目錄。
 * @param {string[]} row 短題（見 scripts/gen-study-bank.mjs）。
 * @param {() => number} rng 亂數。
 * @returns {object} 題目（見 isValidStudy）。
 */
export function studyQuestion(game, row, rng) {
  const [id, prompt, right, ...rest] = row;
  const explain = rest.pop();
  const options = [right, ...rest];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { kind: 'study', game, key: `${game}:${id}`, prompt, options, answer: options.indexOf(right), explain };
}

/**
 * 挑一題複習題：答錯過的優先，其次是做過的；同一層先避開最近在祭壇出過的題目。絕不出沒做過的題目。
 * @param {Record<string, string[][]> | null} bank 短題題庫（讀取失敗時為 null）。
 * @param {{wrong: string[], done: string[]}} history 學習紀錄（見 studyHistory）。
 * @param {{used: string[], recent: string[]}} skip 這一趟已出過（不再出）與最近幾趟出過（盡量不出）的題目。
 * @param {() => number} rng 亂數。
 * @returns {object | null} 題目；沒有可出的題目時為 null。
 */
export function pickStudy(bank, history, { used, recent }, rng) {
  if (!bank || typeof bank !== 'object') return null;
  const rows = new Map();
  for (const game of Object.keys(STUDY_GAMES)) if (Array.isArray(bank[game])) for (const row of bank[game]) rows.set(`${game}:${row[0]}`, [game, row]);
  for (const list of [history.wrong, history.done]) {
    // 題庫中已移除、或不適合手機的題目在這裡略過。
    const pool = list.filter((key) => rows.has(key) && !used.includes(key));
    const fresh = pool.filter((key) => !recent.includes(key));
    const from = fresh.length ? fresh : pool;
    if (from.length) return studyQuestion(...rows.get(from[Math.floor(rng() * from.length)]), rng);
  }
  return null;
}

/**
 * 判斷存檔中的複習題是否完整。
 * @param {any} q 題目。
 * @returns {boolean} 完整時為 true。
 */
export function isValidStudy(q) {
  return !!q && q.kind === 'study' && typeof STUDY_GAMES[q.game] === 'string' && ['key', 'prompt', 'explain'].every((k) => typeof q[k] === 'string')
    && Array.isArray(q.options) && q.options.length === OPTIONS && q.options.every((o) => typeof o === 'string') && new Set(q.options).size === OPTIONS
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < OPTIONS;
}
