// 分數運算：以整數分子、分母精確計算，避免小數誤差（出題檢查與作答判定共用，瀏覽器也能使用）。

/**
 * 最大公因數。
 * @param {number} a 整數。
 * @param {number} b 整數。
 * @returns {number} 最大公因數（非負）。
 */
export function gcd(a, b) {
  let [x, y] = [Math.abs(a), Math.abs(b)];
  while (y) [x, y] = [y, x % y];
  return x;
}

/**
 * 最小公倍數。
 * @param {number} a 正整數。
 * @param {number} b 正整數。
 * @returns {number} 最小公倍數。
 */
export const lcm = (a, b) => (a / gcd(a, b)) * b;

/**
 * 建立已約分的分數。
 * @param {number} n 分子（整數）。
 * @param {number} [d] 分母（非 0 整數）。
 * @returns {{n: number, d: number}} 最簡分數，分母為正。
 */
export function frac(n, d = 1) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) throw new Error(`不合法的分數 ${n}/${d}`);
  const g = gcd(n, d) || 1;
  const s = d < 0 ? -1 : 1;
  return { n: (s * n) / g, d: (s * d) / g };
}

/**
 * 把數字文字換成分數。接受整數、小數、`3/4`、`2又3/4`、`25%`（全形半形皆可）。
 * @param {string | number | {n: number, d: number}} value 數字文字、數字或分數。
 * @returns {{n: number, d: number} | null} 分數；看不懂時為 null。
 */
export function toFrac(value) {
  if (value && typeof value === 'object') return value;
  const s = String(value).trim().replace(/％/g, '%');
  let m = /^(-?)(\d+)(?:\.(\d+))?(%?)$/.exec(s);
  if (m) {
    const dec = m[3] || '';
    const n = Number(m[2] + dec) * (m[1] ? -1 : 1);
    return frac(n, 10 ** dec.length * (m[4] ? 100 : 1));
  }
  m = /^(?:(\d+)又)?(\d+)\/(\d+)$/.exec(s);
  if (!m || Number(m[3]) === 0) return null;
  return frac(Number(m[1] || 0) * Number(m[3]) + Number(m[2]), Number(m[3]));
}

/** 相加。 */
export const add = (a, b) => { const [x, y] = [toFrac(a), toFrac(b)]; return frac(x.n * y.d + y.n * x.d, x.d * y.d); };
/** 相減。 */
export const sub = (a, b) => { const y = toFrac(b); return add(a, { n: -y.n, d: y.d }); };
/** 相乘。 */
export const mul = (a, b) => { const [x, y] = [toFrac(a), toFrac(b)]; return frac(x.n * y.n, x.d * y.d); };
/** 相除。 */
export const div = (a, b) => { const y = toFrac(b); return mul(a, { n: y.d, d: y.n }); };
/** 是否相等。 */
export const eq = (a, b) => { const [x, y] = [toFrac(a), toFrac(b)]; return x.n === y.n && x.d === y.d; };
/** 換成一般數字（只用於比大小與繪圖）。 */
export const num = (a) => { const x = toFrac(a); return x.n / x.d; };

/**
 * 計算一段算式。支援 ＋－×÷（）、整數、小數、分數與帶分數；`：` 視為最後才算的除法（比值）。
 * @param {string} text 算式，例如「2又1/2 × （3 ＋ 0.5）」。
 * @returns {{n: number, d: number} | null} 結果；不是完整算式時為 null。
 */
export function evaluate(text) {
  const tokens = text.replace(/\s/g, '').match(/\d+又\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?[%％]?|[＋－×÷（）：]|./g) || [];
  let i = 0;
  /** 讀一個數或括號。 */
  const atom = () => {
    const t = tokens[i++];
    if (t === '（') {
      const v = ratio();
      if (tokens[i++] !== '）') throw new Error('括號不成對');
      return v;
    }
    const v = t === undefined ? null : toFrac(t);
    if (!v) throw new Error(`看不懂「${t}」`);
    return v;
  };
  /** 讀乘除。 */
  const term = () => {
    let v = atom();
    while (tokens[i] === '×' || tokens[i] === '÷') v = tokens[i++] === '×' ? mul(v, atom()) : div(v, atom());
    return v;
  };
  /** 讀加減。 */
  const sum = () => {
    let v = term();
    while (tokens[i] === '＋' || tokens[i] === '－') v = tokens[i++] === '＋' ? add(v, term()) : sub(v, term());
    return v;
  };
  /** 讀比。 */
  const ratio = () => {
    let v = sum();
    while (tokens[i] === '：') { i++; v = div(v, sum()); }
    return v;
  };
  try {
    const v = ratio();
    return i === tokens.length ? v : null;
  } catch {
    return null;
  }
}
