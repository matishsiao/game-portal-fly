// 測試共用：真正的題庫、測試題庫（填數字、附圖、短文、注音）、固定亂數與依指定結果作答。

import { buildBanks, extraBank } from '../scripts/bank.mjs';
import { createBank } from '../src/js/exam/bank.js';
import * as G from '../src/js/game.js';

/** 測試題庫的目錄。 */
export const FIXTURES = new URL('fixtures/', import.meta.url);
/** 真正的題庫。 */
export const real = createBank(buildBanks());
/** 測試題庫：數學與國語。 */
export const extra = createBank(['math', 'chinese'].map((id) => extraBank(id, new URL(`${id}/`, FIXTURES))));

/**
 * 固定種子的亂數（mulberry32）。
 * @param {number} seed 種子。
 * @returns {() => number} 0～1 的亂數。
 */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 以指定題目建立一份評量。
 * @param {object} bank 題庫。
 * @param {string[]} ids 題目 id。
 * @param {object} [options] 其他選項（見 createGame）。
 * @returns {object} 遊戲狀態。
 */
export function newGame(bank, ids, options = {}) {
  const q = bank.lookup(ids[0]);
  return G.createGame({ difficulty: q.difficulty, mode: 'quest', subject: q.subjectId, level: q.level, scopes: [q.scope], size: ids.length, ids, stages: [ids.length], lookup: bank.lookup, now: 1, rng: seeded(1), ...options });
}

/**
 * 在目前這題填入正確或錯誤的答案；模擬考只填答，其他模式會檢查。
 * @param {object} state 遊戲狀態。
 * @param {object} bank 題庫。
 * @param {boolean} right 是否填正確答案。
 */
export function fill(state, bank, right) {
  const item = G.currentItem(state);
  const q = bank.lookup(item.id);
  if (q.type === 'choice') {
    const good = item.order.indexOf(q.answer);
    G.choose(state, right ? good : item.order.findIndex((_, i) => i !== good && !item.picked.includes(i)), q);
    return;
  }
  if (q.type === 'number') {
    G.typeKey(state, 'clear', q);
    const [main, frac] = q.answer.includes('/') ? [q.answer.includes(' ') ? q.answer.split(' ')[0] : '', q.answer.split(' ').at(-1)] : [q.answer, ''];
    // 填錯時把整數部分換成別的數。
    [right ? main : main === '7' ? '8' : '7', ...(frac ? frac.split('/') : [])].forEach((text, field) => {
      if (q.input === 'fraction') G.setField(state, field, q);
      for (const k of text) G.typeKey(state, k, q);
    });
  } else {
    const shift = right ? 0 : 1;
    for (let i = 0; i < item.place.length; i++) {
      if (item.locked[i]) continue;
      if (q.type === 'order') G.placeOrder(state, item.order.indexOf((i + shift) % item.order.length));
      else G.placeSort(state, i, (q.cards[item.order[i]].bin + shift) % q.bins.length, q);
    }
  }
  G.check(state, q);
}

/**
 * 完成目前這題並前往下一題。
 * @param {object} state 遊戲狀態。
 * @param {object} bank 題庫。
 * @param {boolean} right 第一次是否答對；否的話先答錯一次再答對。
 * @returns {string | null} nextQuestion 的結果。
 */
export function answer(state, bank, right) {
  if (!right) fill(state, bank, false);
  fill(state, bank, true);
  return G.nextQuestion(state, bank.lookup, seeded(9));
}
