// 填數字題的數值（純邏輯）：以有理數解析與比較整數、小數、分數與帶分數，不使用浮點數。

/**
 * 最大公因數。
 * @param {bigint} a 非負整數。
 * @param {bigint} b 非負整數。
 * @returns {bigint} 最大公因數。
 */
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * 解析答案字串。
 * @param {string} text 例如 `1250`、`3.75`、`3/4`、`1 3/4`。
 * @returns {{n: bigint, d: bigint, simplest: boolean} | null} 分子、分母（未約分）與分數部分是否最簡；格式不合或分母為 0 時為 null。
 */
export function parseNumber(text) {
  const plain = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (plain) return { n: BigInt(plain[1] + (plain[2] || '')), d: 10n ** BigInt((plain[2] || '').length), simplest: !plain[2] };
  const frac = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(text);
  if (!frac || BigInt(frac[3]) === 0n) return null;
  const [whole, n, d] = [BigInt(frac[1] || 0), BigInt(frac[2]), BigInt(frac[3])];
  // 帶分數的分數部分必須小於 1，而且約到最簡、不留 0 或分母 1，才算最簡分數。
  const simplest = d > 1n && n > 0n && gcd(n, d) === 1n && (frac[1] === undefined || (whole > 0n && n < d));
  return { n: whole * d + n, d, simplest };
}

/**
 * 兩個答案的數值是否相等。
 * @param {string} a 答案字串。
 * @param {string} b 答案字串。
 * @returns {boolean} 都能解析而且相等時為 true。
 */
export function sameValue(a, b) {
  const [x, y] = [parseNumber(a), parseNumber(b)];
  return !!x && !!y && x.n * y.d === y.n * x.d;
}

/**
 * 把輸入格的內容組成答案字串。
 * @param {string[]} entry 輸入格：`[整數或小數, 分子, 分母]`。
 * @param {string} input 題目的 `input`（integer、decimal、fraction）。
 * @returns {string | null} 答案字串；還沒填完整時為 null。
 */
export function entryText([main, num, den], input) {
  if (input !== 'fraction') return main && !main.endsWith('.') && !main.startsWith('.') ? main : null;
  if (!num && !den) return main || null;
  if (!num || !den || /^0+$/.test(den)) return null;
  // 整數格填 0（0又3/4）和留空相同。
  return `${main && main !== '0' ? `${main} ` : ''}${num}/${den}`;
}

/**
 * 判定填數字題的答案。
 * @param {{answer: string, accept?: string, input: string}} q 題目。
 * @param {string} text 玩家的答案字串。
 * @returns {'correct' | 'form' | 'wrong'} form 為數值正確但還沒約成最簡分數。
 */
export function judgeNumber(q, text) {
  if (!sameValue(text, q.answer)) return 'wrong';
  // 答案是整數時（例如 4/2），最簡的寫法就是整數。
  const value = parseNumber(text);
  return q.accept === 'simplest' && !value.simplest ? 'form' : 'correct';
}

/** 各欄位最多幾個數字：整數或小數、分子、分母。 */
const MAX_DIGITS = { plain: 9, part: 4 };

/**
 * 在輸入格按一個鍵。
 * @param {string[]} entry 輸入格。
 * @param {number} field 目前的格子（0 整數、1 分子、2 分母）。
 * @param {string} key `0`～`9`、`.`、`back`、`clear`。
 * @param {string} input 題目的 `input`。
 * @returns {string[] | null} 新的輸入格；這個鍵無效時為 null。
 */
export function pressKey(entry, field, key, input) {
  const next = entry.slice();
  if (key === 'clear') return next.some(Boolean) ? ['', '', ''] : null;
  const old = next[field];
  if (key === 'back') next[field] = old.slice(0, -1);
  else if (key === '.') {
    // 整數題也有小數點鍵，鍵盤才不會透露答案是不是整數。
    if (input === 'fraction' || old.includes('.')) return null;
    next[field] = `${old || '0'}.`;
  } else {
    if (old.replace('.', '').length >= (input === 'fraction' ? MAX_DIGITS.part : MAX_DIGITS.plain)) return null;
    // 開頭的 0 以新的數字取代，不出現「05」。
    next[field] = old === '0' ? key : old + key;
  }
  return next[field] === old ? null : next;
}

/**
 * 分數題在實體鍵盤按「/」：依「3/4」「1 3/4」的寫法換格。只填了整數格時，那個數字其實是分子。
 * @param {string[]} entry 輸入格。
 * @param {number} field 目前的格子。
 * @returns {{entry: string[], field: number}} 新的輸入格與格子（分母）。
 */
export function pressSlash([main, num, den], field) {
  return { entry: field === 0 && main && !num ? ['', main, den] : [main, num, den], field: 2 };
}
