// 獨立驗算用的小工具：從文字取數、計算算式、角度與因數列舉（只供檢查程式使用，不放進遊戲）。

import { evaluate, num } from '../lib/rational.mjs';

/** 需要人判讀的觀念題：沒有可計算的答案，只靠盲答審查把關。 */
export const CONCEPT = Symbol('concept');
/** 計算算式文字，回傳一般數字；不是算式時為 NaN。 */
export const ev = (s) => { const v = evaluate(s); return v ? num(v) : Number.NaN; };
/** 取出文字中的所有整數與小數。 */
export const nums = (s) => (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
/** 列出一個數的所有因數。 */
export const factors = (n) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => n % d === 0);
/** 是否為質數。 */
export const prime = (n) => factors(n).length === 2;
/** 由小到大找第一個符合條件的整數；限定範圍內找不到時為 null。 */
export const first = (test, from = 0, to = 100000) => { for (let i = from; i <= to; i++) if (test(i)) return i; return null; };
/** 範圍內所有符合條件的整數。 */
export const all = (test, from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(test);
/** 兩數相差是否可忽略（浮點誤差）。 */
export const near = (a, b) => Math.abs(a - b) < 1e-9;
/** 長度文字（公里、公尺、公分）換成公尺。 */
export const meters = (s) => { let t = 0; for (const [, v, u] of s.matchAll(/(\d+(?:\.\d+)?) ?(公里|公尺|公分)/g)) t += Number(v) * { 公里: 1000, 公尺: 1, 公分: 0.01 }[u]; return t; };
/** 座標求多邊形面積。 */
export const shoelace = (ps) => Math.abs(ps.reduce((a, p, i) => { const q = ps[(i + 1) % ps.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
/** 兩點距離。 */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 展開八分之幾、三分之幾這類「幾/幾」文字的數值。 */
export const ratio = (s) => { const [a, b] = s.split('：'); return ev(a) / ev(b); };
/** 鐘面時針與分針較小的夾角。 */
export const clock = (h, m) => { const d = Math.abs((h % 12) * 30 + m / 2 - m * 6); return Math.min(d, 360 - d); };
