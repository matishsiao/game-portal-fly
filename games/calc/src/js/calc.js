// 計算機核心：算式編輯與求值（純邏輯，不使用 eval）。算式內部以 + - * / % ( ) 與數字表示。

/** 單一數字最多可輸入的位數。 */
export const MAX_DIGITS = 15;
/** 算式最長字元數。 */
export const MAX_LENGTH = 200;

/** 算式最後一個數字（含指數）。 */
const LAST_NUMBER = /(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/;

/**
 * 修正浮點誤差：安全整數原樣保留，其餘取 12 位有效數字。
 * @param {number} n 數值。
 * @returns {number} 修正後的數值。
 */
export function tidy(n) {
  if (Number.isSafeInteger(n)) return n === 0 ? 0 : n;
  return Number(n.toPrecision(12));
}

/**
 * 求值。`200+10%` 依手機計算機慣例為 200 加上 200 的 10%；其他位置的 % 為除以 100。未關閉的括號自動補上。
 * @param {string} expr 算式。
 * @returns {{ok: true, value: number} | {ok: false, error: string}} 結果或錯誤說明。
 */
export function evaluate(expr) {
  const tokens = expr.match(/(\d+\.?\d*|\.\d+)(e[+-]?\d+)?|[-+*/%()]/g) || [];
  if (!tokens.length || tokens.join('') !== expr) return { ok: false, error: '算式不完整' };
  let i = 0;

  /**
   * 解析數字或括號。
   * @returns {number} 數值。
   */
  function primary() {
    const t = tokens[i++];
    if (t === '(') {
      const v = sum();
      if (i < tokens.length && tokens[i++] !== ')') throw new Error('算式不完整');
      return v;
    }
    if (t === undefined || !/^[\d.]/.test(t)) throw new Error('算式不完整');
    return Number(t);
  }

  /**
   * 解析正負號與百分號。
   * @returns {{v: number, pct: boolean}} 數值，以及是否為單獨的百分比。
   */
  function factor() {
    if (tokens[i] === '-' || tokens[i] === '+') {
      const sign = tokens[i++] === '-' ? -1 : 1;
      const f = factor();
      return { v: sign * f.v, pct: f.pct };
    }
    let v = primary();
    let pct = false;
    while (tokens[i] === '%') {
      i++;
      v /= 100;
      pct = true;
    }
    return { v, pct };
  }

  /**
   * 解析乘除。
   * @returns {{v: number, pct: boolean}} 數值，以及整項是否只有一個百分比。
   */
  function product() {
    let { v, pct } = factor();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++];
      const right = factor().v;
      if (op === '/' && right === 0) throw new Error('不能除以 0');
      v = op === '*' ? v * right : v / right;
      pct = false;
    }
    return { v, pct };
  }

  /**
   * 解析加減。
   * @returns {number} 數值。
   */
  function sum() {
    let { v } = product();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const sign = tokens[i++] === '-' ? -1 : 1;
      const right = product();
      v = tidy(v + sign * (right.pct ? v * right.v : right.v));
    }
    return v;
  }

  try {
    const value = sum();
    if (i < tokens.length) throw new Error('算式不完整');
    if (!Number.isFinite(value)) throw new Error('數字太大');
    return { ok: true, value: tidy(value) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * 計算還沒關閉的括號數。
 * @param {string} expr 算式。
 * @returns {number} 數量。
 */
function openParens(expr) {
  return expr.split('(').length - expr.split(')').length;
}

/**
 * 依按鍵更新算式；不合法的按鍵不改變算式。等號由呼叫端以 evaluate 處理。
 * @param {{expr: string, done: boolean}} state 算式，以及是否為剛算出的結果。
 * @param {string} key 0-9、.、+、-、*、/、%、(、)、neg、back、clear。
 * @returns {{expr: string, done: boolean}} 新狀態。
 */
export function press(state, key) {
  const { done } = state;
  let { expr } = state;
  if (key === 'clear' || (key === 'back' && done)) return { expr: '', done: false };
  if (key === 'back') return { expr: expr.endsWith('(-') ? expr.slice(0, -2) : expr.slice(0, -1), done: false };
  // 剛算出結果時輸入數字或左括號：開始新的算式。
  if (done && /^[\d.(]$/.test(key)) expr = '';
  if (expr.length >= MAX_LENGTH) return state;
  const last = expr.slice(-1);
  const afterValue = /[\d.)%]/.test(last);

  if (/^[\d.]$/.test(key)) {
    if (last === ')' || last === '%') expr += '*';
    const m = expr.match(LAST_NUMBER);
    const num = m ? m[0] : '';
    if (key === '.') {
      if (num.includes('.')) return state;
      expr += num ? '.' : '0.';
    } else if (num === '0') {
      expr = expr.slice(0, -1) + key;
    } else {
      if (num.replace('.', '').length >= MAX_DIGITS) return state;
      expr += key;
    }
  } else if (/^[-+*/]$/.test(key)) {
    if (afterValue) expr += key;
    else if (expr === '' || last === '(') {
      if (key !== '-') return state;
      expr += '-';
    } else if (/(^|\()-$/.test(expr)) {
      return state; // 開頭的負號不能換成其他運算子。
    } else expr = expr.slice(0, -1) + key;
  } else if (key === '(') {
    expr += afterValue ? '*(' : '(';
  } else if (key === ')') {
    if (!afterValue || openParens(expr) <= 0) return state;
    expr += ')';
  } else if (key === '%') {
    if (!afterValue) return state;
    expr += '%';
  } else if (key === 'neg') {
    const m = expr.match(LAST_NUMBER);
    if (!m) {
      if (afterValue) return state;
      if (expr.endsWith('(-')) expr = expr.slice(0, -2);
      else expr += '(-';
    } else {
      const head = expr.slice(0, m.index);
      if (head.endsWith('(-')) expr = head.slice(0, -2) + m[0];
      else if (head === '-') expr = m[0];
      else expr = `${head}(-${m[0]}`;
    }
  } else return state;
  return { expr, done: false };
}

/**
 * 將算式轉成顯示文字：整數部分加千分位，運算子換成 × ÷ −。
 * @param {string} expr 算式。
 * @returns {string} 顯示文字。
 */
export function display(expr) {
  return expr
    .replace(/(\d+)(\.\d*)?(e[+-]?\d+)?/g, (_, int, frac = '', exp = '') => int.replace(/\B(?=(\d{3})+$)/g, ',') + frac + exp)
    .replace(/(?<!e)-/g, '−')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷');
}
