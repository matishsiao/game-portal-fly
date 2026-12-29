// 亂猜機器人（測試用）：用每款學習遊戲真正的題庫、出題器與作答規則玩完一局，完全不看答案，回傳第一次作答的成績。

import { readFileSync } from 'node:fs';
import { seededRng } from '../games/pocketdungeon/src/js/pd/rules.js';
import * as olympiadBank from '../games/olympiad/src/js/olympiad/bank.js';
import * as olympiadPick from '../games/olympiad/src/js/olympiad/pick.js';
import * as olympiadGame from '../games/olympiad/src/js/game.js';
import * as writingBank from '../games/writing/src/js/writing/bank.js';
import * as writingPick from '../games/writing/src/js/writing/pick.js';
import * as writingGame from '../games/writing/src/js/game.js';
import * as scienceBank from '../games/science/src/js/science/bank.js';
import * as sciencePick from '../games/science/src/js/science/pick.js';
import * as scienceGame from '../games/science/src/js/game.js';
import * as socialBank from '../games/social/src/js/social/bank.js';
import * as socialPick from '../games/social/src/js/social/pick.js';
import { questionFromId } from '../games/social/src/js/social/templates.js';
import * as socialGame from '../games/social/src/js/game.js';
import * as wordsDeck from '../games/words/src/js/deck.js';
import * as wordsGame from '../games/words/src/js/game.js';
import { WORDS } from '../games/words/src/js/words-data.js';
import { buildIndex } from '../games/idiom/src/js/idiom/data.js';
import { generateGame } from '../games/idiom/src/js/idiom/generator.js';
import * as idiomGame from '../games/idiom/src/js/game.js';
import { generatePuzzle } from '../games/crossmath/src/js/crossmath/generator.js';
import * as crossGame from '../games/crossmath/src/js/game.js';
import { buildBanks } from '../games/exam/scripts/bank.mjs';
import { createBank as examBank } from '../games/exam/src/js/exam/bank.js';
import { pickExam } from '../games/exam/src/js/exam/pick.js';
import * as examGame from '../games/exam/src/js/game.js';
import { parseNumber } from '../games/exam/src/js/exam/number.js';
import { generateRound } from '../games/spelling/src/js/deck.js';
import { LEVELS, unpackLevel } from '../games/spelling/src/js/lexicon.js';
import * as spellingGame from '../games/spelling/src/js/game.js';

/**
 * 讀取遊戲的 JSON 資料。
 * @param {string} path `games/` 之後的路徑。
 * @returns {any} 內容。
 */
const json = (path) => JSON.parse(readFileSync(new URL(`../games/${path}`, import.meta.url), 'utf8'));

/**
 * 從陣列隨機挑一個。
 * @param {any[]} list 陣列。
 * @param {() => number} rng 亂數。
 * @returns {any} 元素。
 */
const any = (list, rng) => list[Math.floor(rng() * list.length)];

/**
 * 亂選選擇題直到答對，再前往下一題。
 * @param {object} game 遊戲規則模組。
 * @param {object} state 遊戲狀態（會被修改）。
 * @param {(id: string) => object} lookup 查詢題目。
 * @param {() => number} rng 亂數。
 * @param {boolean} full choose 的第三個參數是整題（true）還是答案索引（false）。
 */
function guessQuiz(game, state, lookup, rng, full) {
  while (!game.isOver(state)) {
    const item = game.currentItem(state);
    const q = lookup(item.id);
    if (!full || item.type === 'choice') {
      while (!item.done) game.choose(state, any(item.order.map((_, i) => i).filter((i) => !item.picked.includes(i)), rng), full ? q : q.answer);
    } else {
      while (!item.done) {
        if (item.type === 'order') {
          const left = item.order.map((_, i) => i).filter((i) => !item.place.includes(i));
          game.placeOrder(state, any(left, rng));
        } else {
          const card = item.place.findIndex((p) => p < 0);
          game.placeSort(state, card, Math.floor(rng() * q.bins.length), q);
        }
        if (game.canCheck(item)) game.check(state, q);
      }
    }
    game.nextQuestion(state);
  }
}

const oBank = olympiadBank.createBank(json('olympiad/src/data/questions.json'));
const wBank = writingBank.createBank(json('writing/src/data/questions.json'));
const sBank = scienceBank.createBank(json('science/src/data/questions.json'), json('science/src/data/cards.json'));
const cBank = socialBank.createBank(json('social/src/data/questions.json'), json('social/src/data/cards.json'));
const idioms = buildIndex({ idioms: json('idiom/src/data/idioms.json'), levels: json('idiom/src/data/idiom-levels.json'), check: json('idiom/src/data/idiom-check.json') });
const spellWords = LEVELS.flatMap((level) => unpackLevel(level, json(`spelling/src/data/level-${level}.json`)));
const spellById = new Map(spellWords.map((w) => [w.id, w]));

/**
 * 社會題目查詢：模板題由 id 還原。
 * @param {string} id 題目 id。
 * @returns {object} 題目。
 */
const socialLookup = (id) => cBank.lookup(id) || questionFromId(id);

const eBank = examBank(buildBanks());

/** 真正的題庫與查詢函式，供其他測試共用。 */
export const BANKS = { olympiad: oBank, writing: wBank, science: sBank, social: cBank, socialLookup, idioms, spellWords, spellById: (id) => spellById.get(id), exam: eBank };

/**
 * 填數字題的亂填方式。
 * - `random`：不看題目，隨便按 1～3 個數字；分數題亂填分子與分母，小數題有一半機會加小數點。
 * - `numbers`：看得到題目裡的數字，但不會算：直接抄一個，或任選兩個數加、減、乘、除。
 */
export const NUMBER_GUESS = {
  random: (q, rng) => {
    /** 1～n 位、不以 0 開頭的數字。 */
    const digits = (n) => String(1 + Math.floor(rng() * (10 ** (1 + Math.floor(rng() * n)) - 1)));
    if (q.input === 'fraction') return rng() < 0.25 ? digits(1) : `${digits(1)}/${digits(1)}`;
    return rng() < 0.5 && /\d\.\d/.test(q.question) ? `${digits(2)}.${digits(1)}` : digits(3);
  },
  numbers: (q, rng) => {
    const seen = q.question.match(/\d+又\d+\/\d+|\d+\/\d+|\d+\.\d+|\d+/g) || ['1'];
    /** 數值，寫成 [分子, 分母]。 */
    const value = (t) => {
      const v = parseNumber(t.replace('又', ' '));
      return [v.n, v.d];
    };
    const [[a, b], [c, d]] = [value(any(seen, rng)), value(any(seen, rng))];
    const [n, m] = any([[a, b], [a * d + c * b, b * d], [a * d > c * b ? a * d - c * b : c * b - a * d, b * d], [a * c, b * d], c ? [a * d, b * c] : [a, b]], rng);
    if (q.input === 'fraction') {
      /** 最大公因數。 */
      const gcd = (x, y) => (y ? gcd(y, x % y) : x);
      const g = gcd(n, m);
      return m === g ? String(n / g) : `${n / g}/${m / g}`;
    }
    // 除不盡時取到小數第二位。
    const hundredths = (n * 100n) / m;
    const text = `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, '0')}`;
    return text.replace(/\.?0+$/, '');
  },
};

/**
 * 評量闖關：亂猜一份評量，每題猜到答對為止（不做訂正關）。
 * @param {string} subject 科目代碼。
 * @param {string[]} scopes 範圍。
 * @param {number} size 題數。
 * @param {() => number} rng 亂數。
 * @param {'random' | 'numbers'} [style='numbers'] 填數字題的亂填方式，預設用比較容易猜中的一種。
 * @returns {{ok: boolean, type: string, difficulty: string}[]} 依作答順序，每題第一次是否答對。
 */
export function guessExam(subject, scopes, size, rng, style = 'numbers') {
  const { ids, stages } = pickExam({ questions: eBank.inScopes(subject, scopes), size, today: '2026-12-25', rng });
  const s = examGame.createGame({ difficulty: eBank.lookup(ids[0]).difficulty, mode: 'quest', subject, level: '', scopes, size, ids, stages, lookup: eBank.lookup, now: 1, rng });
  while (s.phase === 'play' && s.index < s.items.length) {
    const item = examGame.currentItem(s);
    const q = eBank.lookup(item.id);
    while (!item.done) {
      const empty = item.place.findIndex((p) => p < 0);
      if (q.type === 'number') {
        if (examGame.reveal(s)) continue;
        // 和玩家一樣逐鍵輸入；超過位數的鍵不會有作用。題目裡的數字能組出的答案有限，第一次之後改成隨便按，才不會一直重複。
        examGame.typeKey(s, 'clear', q);
        const [whole, n, d] = NUMBER_GUESS[item.first ? 'random' : style](q, rng).match(/^(?:([\d.]+)|(\d+)\/(\d+))$/).slice(1);
        [whole, n, d].forEach((text, field) => {
          examGame.setField(s, field, q);
          for (const k of text || '') examGame.typeKey(s, k, q);
        });
        examGame.check(s, q);
      } else if (q.type === 'choice') examGame.choose(s, any(item.order.map((_, i) => i).filter((i) => !item.picked.includes(i)), rng), q);
      else if (empty < 0) examGame.check(s, q);
      else if (q.type === 'order') examGame.placeOrder(s, any(item.order.map((_, i) => i).filter((i) => !item.place.includes(i)), rng));
      else examGame.placeSort(s, empty, Math.floor(rng() * q.bins.length), q);
    }
    examGame.nextQuestion(s, eBank.lookup, rng);
  }
  return s.items.map((it) => ({ ok: it.first === 'ok', type: it.type, difficulty: eBank.lookup(it.id).difficulty }));
}

/** 每款學習遊戲：亂猜玩完一局並回傳成績。 */
export const GUESSERS = {
  olympiad: (difficulty, rng) => {
    const s = olympiadGame.createGame({ difficulty, ids: olympiadPick.pickRound({ difficulty, questions: oBank.questions, rng }), rng });
    guessQuiz(olympiadGame, s, oBank.lookup, rng, false);
    return olympiadGame.firstTryScore(s);
  },
  writing: (difficulty, rng) => {
    const s = writingGame.createGame({ difficulty, ids: writingPick.pickRound({ difficulty, questions: wBank.questions, rng }), rng });
    guessQuiz(writingGame, s, wBank.lookup, rng, false);
    return writingGame.firstTryScore(s);
  },
  science: (difficulty, rng) => {
    const ids = sciencePick.pickRound({ difficulty, mode: 'mixed', questions: sBank.questions, today: '2026-12-25', rng });
    if (!ids.length) return null;
    const s = scienceGame.createGame({ difficulty, mode: 'mixed', unit: null, ids, lookup: sBank.lookup, rng });
    guessQuiz(scienceGame, s, sBank.lookup, rng, true);
    return scienceGame.firstTryScore(s);
  },
  social: (difficulty, rng) => {
    const { ids } = socialPick.pickRound({ difficulty, subject: 'all', questions: cBank.questions, rng });
    if (!ids.length) return null;
    const s = socialGame.createGame({ difficulty, subject: 'all', topics: [], ids, lookup: socialLookup, rng });
    guessQuiz(socialGame, s, socialLookup, rng, true);
    return socialGame.firstTryScore(s);
  },
  exam: (difficulty, rng) => {
    // 任選一個這個難度的年級；累計 10 題判定一次。
    const levels = eBank.subjects.flatMap((s) => s.levels.map((l) => [s.id, eBank.scopesOf(s.id, l.id).map((x) => x.id)])).filter(([s, scopes]) => eBank.inScopes(s, scopes)[0].difficulty === difficulty);
    const [subject, scopes] = any(levels, rng);
    const first = guessExam(subject, scopes, 16, rng).slice(0, 10);
    return { correct: first.filter((r) => r.ok).length, total: first.length };
  },
  words: (difficulty, rng) => {
    const { boards } = wordsDeck.generateRound(WORDS, { source: wordsDeck.MIX, difficulty, book: {}, recent: [], rng });
    const s = wordsGame.createGame({ source: wordsDeck.MIX, difficulty, boards });
    do {
      const board = wordsGame.currentBoard(s);
      // 由上到下，每個英文單字從還沒試過的中文裡亂點，直到連對。
      for (const left of board.left) {
        const tried = new Set();
        while (!wordsGame.isMatched(s, left)) {
          const right = any(board.right.filter((id) => !wordsGame.isMatched(s, id) && !tried.has(id)), rng);
          tried.add(right);
          wordsGame.tapCard(s, 'left', left);
          wordsGame.tapCard(s, 'right', right);
        }
      }
    } while (wordsGame.nextBoard(s));
    return wordsGame.firstTryScore(s);
  },
  idiom: (difficulty, rng) => {
    const s = idiomGame.createGame(generateGame(difficulty, idioms, { rng }));
    const all = idiomGame.answersFor(s, (id) => idioms.byId.get(id).text);
    s.boards.forEach((board, b) => {
      // 每個空格從字庫剩下的字裡亂填；填錯就清掉再試別的字。
      for (const cell of board.blanks) {
        const tried = new Set();
        while (!idiomGame.isCorrect(board, all[b], cell)) {
          const ch = any([...idiomGame.remainingChars(board)].filter(([c, n]) => n > 0 && !tried.has(c)).map(([c]) => c), rng);
          tried.add(ch);
          if (idiomGame.inputChar(s, board, all[b], cell, ch).wrong) idiomGame.erase(s, board, cell);
        }
      }
    });
    return idiomGame.firstTryScore(s);
  },
  crossmath: (difficulty, rng) => {
    const s = crossGame.createGame(generatePuzzle(difficulty, { rng }));
    for (const i of crossGame.context(s).numberCells.filter((c) => !crossGame.isGiven(s, c))) {
      const tried = new Set();
      while (!crossGame.isCorrect(s, i)) {
        const left = crossGame.remainingCounts(s).map((n, v) => (n > 0 && !tried.has(v) ? v : 0)).filter(Boolean);
        const v = any(left, rng);
        tried.add(v);
        if (crossGame.inputValue(s, i, v).wrong) crossGame.erase(s, i);
      }
    }
    return crossGame.firstTryScore(s);
  },
  spelling: (difficulty, rng) => {
    // 查詢單字。
    const getWord = (id) => spellById.get(id);
    const { items } = generateRound(spellWords, { range: any(LEVELS, rng), difficulty, rng });
    const s = spellingGame.createGame({ range: 1, difficulty, items }, getWord);
    do {
      const word = getWord(spellingGame.currentItem(s).id);
      while (!s.solved) {
        while (!spellingGame.isFull(s)) {
          const used = spellingGame.usedTiles(s);
          spellingGame.placeTile(s, any(spellingGame.currentItem(s).tiles.map((_, i) => i).filter((i) => !used.has(i)), rng));
        }
        spellingGame.checkAnswer(s, word);
      }
    } while (spellingGame.nextWord(s, getWord));
    return spellingGame.firstTryScore(s);
  },
};

/**
 * 數學填字亂猜的達標比例：真的寫入 `storage.js`，以「結算次數」為分母（累計幾盤才結算一次的難度，累計中的盤不算一次）。
 * @param {string} difficulty 難度代碼。
 * @param {number} rounds 結算次數。
 * @param {object} store 數學填字的 storage 模組（localStorage 須已備妥）。
 * @param {{accuracy?: number, swap?: boolean}} [options] accuracy：每格第一次就會填對的機率（0 為亂猜，模擬認真作答的孩子）；
 *   swap：一填錯就換一盤，只想留下順利的盤面。
 * @returns {number} 達標比例。
 */
export function crossmathPassRate(difficulty, rounds, store, { accuracy = 0, swap = false } = {}) {
  const rng = seededRng(20261225);
  let ok = 0;
  let settled = 0;
  while (settled < rounds) {
    const s = crossGame.createGame(generatePuzzle(difficulty, { rng }));
    let dropped = false;
    for (const i of crossGame.context(s).numberCells.filter((c) => !crossGame.isGiven(s, c))) {
      const tried = new Set();
      while (!dropped && !crossGame.isCorrect(s, i)) {
        const left = crossGame.remainingCounts(s).map((n, v) => (n > 0 && !tried.has(v) ? v : 0)).filter(Boolean);
        const v = !tried.size && rng() < accuracy ? s.solution[i] : any(left, rng);
        tried.add(v);
        if (crossGame.inputValue(s, i, v).wrong) {
          crossGame.erase(s, i);
          dropped = swap;
        }
      }
    }
    if (dropped) {
      const before = JSON.stringify(store.pendingSet(difficulty));
      store.recordAbandon(s);
      // 換掉的盤讓累計提早結束（重新開始收集）時也算一次沒達標的結算。
      if (before !== '[]' && store.pendingSet(difficulty).length === 0) settled++;
      continue;
    }
    const { reward } = store.recordComplete(difficulty, 1000, 0, crossGame.firstTryScore(s));
    if (reward.set && !reward.set.done) continue;
    settled++;
    if (reward.pass) ok++;
  }
  return ok / settled;
}

/**
 * 亂猜很多局的達標比例。
 * @param {string} game 遊戲目錄。
 * @param {string} difficulty 難度代碼。
 * @param {(score: object) => boolean} pass 達標判定。
 * @param {number} rounds 局數。
 * @returns {number | null} 達標比例；這個難度沒有題目時為 null。
 */
export function guessPassRate(game, difficulty, pass, rounds) {
  const rng = seededRng(20261225);
  let ok = 0;
  for (let k = 0; k < rounds; k++) {
    const score = GUESSERS[game](difficulty, rng);
    if (!score) return null;
    if (pass(score)) ok++;
  }
  return ok / rounds;
}
