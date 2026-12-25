// 指定結果玩完一局（測試用）：用每款學習遊戲真正的題庫與規則，讓每一題第一次就答對，或先答錯再答對。

import * as idiomGame from '../games/idiom/src/js/game.js';
import * as wordsGame from '../games/words/src/js/game.js';
import * as spellingGame from '../games/spelling/src/js/game.js';
import * as olympiadGame from '../games/olympiad/src/js/game.js';
import * as writingGame from '../games/writing/src/js/game.js';
import * as scienceGame from '../games/science/src/js/game.js';
import * as socialGame from '../games/social/src/js/game.js';
import { generateGame } from '../games/idiom/src/js/idiom/generator.js';
import * as wordsDeck from '../games/words/src/js/deck.js';
import { generateRound as spellingRound, lettersOf } from '../games/spelling/src/js/deck.js';
import { WORDS } from '../games/words/src/js/words-data.js';
import * as olympiadPick from '../games/olympiad/src/js/olympiad/pick.js';
import * as writingPick from '../games/writing/src/js/writing/pick.js';
import * as sciencePick from '../games/science/src/js/science/pick.js';
import * as socialPick from '../games/social/src/js/social/pick.js';
import { seededRng } from '../games/pocketdungeon/src/js/pd/rules.js';
import { BANKS } from './guess.mjs';

/**
 * 選擇、排序與分類題：作答整局。
 * @param {object} game 遊戲規則模組。
 * @param {(id: string) => object} lookup 查詢題目。
 * @param {boolean} full choose 的第三個參數是整題還是答案索引。
 * @returns {(state: object, right: boolean, save: (state: object) => void, misses?: number) => void} 作答函式；misses 為答錯的題數上限。
 */
const quizAnswer = (game, lookup, full) => (state, right, save, misses = Infinity) => {
  for (let k = 0; !game.isOver(state); k++) {
    const item = game.currentItem(state);
    const q = lookup(item.id);
    const wrong = !right && k < misses;
    if (!full || item.type === 'choice') {
      const good = item.order.indexOf(q.answer);
      if (wrong) game.choose(state, (good + 1) % item.order.length, full ? q : q.answer);
      save(state);
      game.choose(state, good, full ? q : q.answer);
    } else {
      // 依序放好每一格並檢查；shift 為 1 時故意放錯（排序整個錯開一格、分類都放到下一類）。
      const fill = (shift) => {
        for (let i = 0; i < item.place.length; i++) {
          if (item.locked[i]) continue;
          if (item.type === 'order') game.placeOrder(state, item.order.indexOf((i + shift) % item.order.length));
          else game.placeSort(state, i, (q.cards[item.order[i]].bin + shift) % q.bins.length, q);
        }
        game.check(state, q);
      };
      if (wrong) fill(1);
      save(state);
      fill(0);
    }
    // 最後一題答完但還沒按「下一題」時，存檔仍是進行中。
    save(state);
    if (state.index === state.items.length - 1 && !right) return;
    game.nextQuestion(state);
  }
};

/** 每款遊戲：create（以種子出題，可避開題目）、answer（作答）、ids、load（讀存檔）、restart、firstTryScore。 */
export const PLAY = {
  idiom: {
    create: (seed, tried = []) => idiomGame.createGame(generateGame('easy', BANKS.idioms, { rng: seededRng(seed), priority: { tried } })),
    answer: (state, right, save, misses = Infinity) => {
      const all = idiomGame.answersFor(state, (id) => BANKS.idioms.byId.get(id).text);
      state.boards.forEach((b, i) => {
        state.index = i;
        for (const [n, cell] of b.blanks.entries()) {
          const bad = [...idiomGame.remainingChars(b)].find(([c, k]) => k > 0 && c !== all[i][cell]);
          if (!right && i < misses && n === 0 && bad) idiomGame.inputChar(state, b, all[i], cell, bad[0]);
          save(state);
          idiomGame.inputChar(state, b, all[i], cell, all[i][cell]);
        }
        b.recorded.fill(true);
        save(state);
      });
    },
    ids: (s) => s.boards.flatMap((b) => b.words.map((w) => w.id)),
    load: (store) => store.loadSave((id) => BANKS.idioms.byId.get(id)?.text),
    firstTryScore: idiomGame.firstTryScore,
  },
  words: {
    create: (seed, tried = []) => wordsGame.createGame({ source: 'mix', difficulty: 'easy', boards: wordsDeck.generateRound(WORDS, { source: 'mix', difficulty: 'easy', tried, rng: seededRng(seed) }).boards }),
    answer: (state, right, save, misses = Infinity) => {
      let k = 0;
      do {
        const { left } = wordsGame.currentBoard(state);
        for (const [i, id] of left.entries()) {
          if (!right && k++ < misses && i < left.length - 1) {
            wordsGame.tapCard(state, 'left', id);
            wordsGame.tapCard(state, 'right', left[i + 1]);
            save(state);
          }
          wordsGame.tapCard(state, 'left', id);
          wordsGame.tapCard(state, 'right', id);
          save(state);
        }
      } while (wordsGame.nextBoard(state));
    },
    ids: (s) => s.boards.flatMap((b) => b.ids),
    load: (store) => store.loadSave(() => true),
    firstTryScore: wordsGame.firstTryScore,
  },
  spelling: {
    create: (seed, tried = []) => spellingGame.createGame({ range: 1, difficulty: 'easy', items: spellingRound(BANKS.spellWords, { range: 1, difficulty: 'easy', tried, rng: seededRng(seed) }).items }, BANKS.spellById),
    answer: (state, right, save, misses = Infinity) => {
      do {
        const word = BANKS.spellById(spellingGame.currentItem(state).id);
        const { tiles } = spellingGame.currentItem(state);
        const target = lettersOf(word.en);
        if (!right && state.index < misses) {
          // 倒著放：一定不是正確答案時才算拼錯。
          while (!spellingGame.isFull(state)) spellingGame.placeTile(state, tiles.findLastIndex((_, i) => !spellingGame.usedTiles(state).has(i)));
          spellingGame.checkAnswer(state, word);
          save(state);
        }
        while (!state.solved) {
          while (!spellingGame.isFull(state)) {
            const used = spellingGame.usedTiles(state);
            const pos = state.slots.indexOf(null);
            spellingGame.placeTile(state, tiles.findIndex((ch, i) => ch === target[pos] && !used.has(i)));
          }
          spellingGame.checkAnswer(state, word);
        }
        save(state);
      } while (spellingGame.nextWord(state, BANKS.spellById));
    },
    ids: (s) => s.items.map((i) => i.id),
    load: (store) => store.loadSave(BANKS.spellById),
    firstTryScore: spellingGame.firstTryScore,
  },
  olympiad: {
    create: (seed, tried = []) => olympiadGame.createGame({ difficulty: 'easy', ids: olympiadPick.pickRound({ difficulty: 'easy', questions: BANKS.olympiad.questions, tried, rng: seededRng(seed) }), rng: seededRng(seed) }),
    answer: quizAnswer(olympiadGame, BANKS.olympiad.lookup, false),
    load: (store) => store.loadSave(BANKS.olympiad.lookup),
    firstTryScore: olympiadGame.firstTryScore,
  },
  writing: {
    create: (seed, tried = []) => writingGame.createGame({ difficulty: 'easy', ids: writingPick.pickRound({ difficulty: 'easy', questions: BANKS.writing.questions, tried, rng: seededRng(seed) }), rng: seededRng(seed) }),
    answer: quizAnswer(writingGame, BANKS.writing.lookup, false),
    load: (store) => store.loadSave(BANKS.writing.lookup),
    firstTryScore: writingGame.firstTryScore,
  },
  science: {
    create: (seed, tried = []) => scienceGame.createGame({ difficulty: 'easy', mode: 'mixed', unit: null, ids: sciencePick.pickRound({ difficulty: 'easy', mode: 'mixed', questions: BANKS.science.questions, today: '2026-12-25', tried, rng: seededRng(seed) }), lookup: BANKS.science.lookup, rng: seededRng(seed) }),
    answer: quizAnswer(scienceGame, BANKS.science.lookup, true),
    load: (store) => store.loadSave(BANKS.science.lookup),
    restart: (s) => scienceGame.restartGame(s, BANKS.science.lookup),
    firstTryScore: scienceGame.firstTryScore,
  },
  social: {
    create: (seed, tried = []) => socialGame.createGame({ difficulty: 'easy', subject: 'all', topics: [], ids: socialPick.pickRound({ difficulty: 'easy', subject: 'all', questions: BANKS.social.questions, tried, rng: seededRng(seed) }).ids, lookup: BANKS.socialLookup, rng: seededRng(seed) }),
    answer: quizAnswer(socialGame, BANKS.socialLookup, true),
    load: (store) => store.loadSave(BANKS.socialLookup),
    restart: (s) => socialGame.restartGame(s, BANKS.socialLookup),
    firstTryScore: socialGame.firstTryScore,
  },
};
for (const game of ['olympiad', 'writing', 'science', 'social']) PLAY[game].ids = (s) => s.items.map((i) => i.id);
