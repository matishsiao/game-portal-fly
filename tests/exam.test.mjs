// 評量闖關與其他遊戲的約定：名稱一致、亂猜拿不到獎勵、換範圍不能重複拿禮包、同一題一天不能在兩款遊戲換獎勵。
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../src/learnReward.js';
import { GAME_TITLE } from '../games/exam/src/js/exam/config.js';
import { GIFT } from '../games/pocketdungeon/src/js/pd/data.js';
import { seededRng } from '../games/pocketdungeon/src/js/pd/rules.js';
import * as scienceGame from '../games/science/src/js/game.js';
import { answer, newGame } from '../games/exam/tests/helpers.mjs';
import { BANKS, guessExam } from './guess.mjs';

/** 記憶體版的 localStorage 內容。 */
const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
const store = await import('../games/exam/src/js/storage.js');
const science = await import('../games/science/src/js/storage.js');
const { loadRewards } = await import('../games/pocketdungeon/src/js/storage.js');
const bank = BANKS.exam;

/**
 * 讀取文字檔。
 * @param {string} path 專案根目錄之後的路徑。
 * @returns {string} 內容。
 */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** 獎勵紀錄的代碼。 */
const rewardIds = () => JSON.parse(data.get(L.REWARD_KEY) || '[]').map((r) => r.id);
/** 自然與社會各年級的題目 id。 */
const idsOf = (subject, level) => bank.subject(subject).questions.filter((q) => q.level === level).map((q) => q.id);
/** 全部一次答對並判定。 */
const playAll = (ids) => {
  const s = newGame(bank, ids);
  for (const _ of ids) {
    answer(s, bank, true);
    store.countItems(s, bank.lookup);
  }
  return store.judgeRewards();
};

beforeEach(() => data.clear());

test('遊戲名稱：遊戲、大廳與口袋地城相同', () => {
  assert.match(read('src/portal.js'), new RegExp(`dir: 'exam', title: '${GAME_TITLE}'.*reward: true`));
  assert.equal(GIFT.games.exam, GAME_TITLE);
  assert.ok(GIFT.learning.includes('exam'));
  assert.ok(read('games/exam/src/index.html').includes(`<h1>${GAME_TITLE}</h1>`));
  assert.equal(JSON.parse(read('games/exam/src/manifest.webmanifest')).short_name, GAME_TITLE);
});

test('亂猜：每個科目與年級，累計 10 題的達標機率都低於 15%', () => {
  const rng = seededRng(20261225);
  const rates = [];
  for (const s of bank.subjects) {
    for (const l of s.levels) {
      const scopes = bank.scopesOf(s.id, l.id).map((x) => x.id);
      // 只有數學有填數字題，兩種亂填方式都要試。
      for (const style of s.id === 'math' ? ['random', 'numbers'] : ['numbers']) {
        // 連續作答，每 10 題判定一次，與實際的累計方式相同。
        const pool = [];
        while (pool.length < 10000) pool.push(...guessExam(s.id, scopes, 24, rng, style));
        let pass = 0;
        for (let k = 0; k < 1000; k++) if (pool.slice(k * 10, k * 10 + 10).filter((r) => r.ok).length >= 6) pass++;
        const typed = pool.filter((r) => r.type === 'number');
        rates.push([`${s.title}${l.label}`, style, pass / 1000, typed.length ? `填數字猜中 ${((typed.filter((r) => r.ok).length / typed.length) * 100).toFixed(1)}%` : '']);
        assert.ok(pass / 1000 < 0.15, `${s.title}${l.label} 亂猜達標率 ${pass / 1000}`);
      }
    }
  }
  if (process.env.SHOW_RATES) console.log(rates.map((r) => r.join(' ')).join('\n'));
});

test('換範圍、科目或題數：同難度的第一次過關只有一次，每日入場卷所有遊戲合計 3 張', () => {
  playAll(idsOf('science', 'easy').slice(0, 20));
  playAll(idsOf('social', 'g3').slice(0, 20));
  playAll(idsOf('social', 'g4').slice(0, 10));
  assert.deepEqual(rewardIds().filter((id) => id.startsWith('exam:')), ['exam:easy:clear', 'exam:easy:perfect']);
  assert.equal(rewardIds().filter((id) => id.startsWith('daily:')).length, 3);
});

test('今天在自然探險作答過的題目，在評量闖關不加入累計；不影響自然探險自己的紀錄', () => {
  const ids = idsOf('science', 'easy').slice(0, 10);
  const s = scienceGame.createGame({ difficulty: 'easy', mode: 'mixed', unit: null, ids: ids.map((id) => id.slice(8)), lookup: BANKS.science.lookup });
  const q = BANKS.science.lookup(scienceGame.currentItem(s).id);
  assert.equal(q.type, 'choice');
  scienceGame.choose(s, scienceGame.currentItem(s).order.indexOf(q.answer), q);
  science.writeSave(s);
  const before = data.get('science.tries');
  assert.ok(before.includes(q.id));
  playAll(ids);
  assert.equal(store.loadSet().easy.length, 9);
  assert.equal(data.get('science.tries'), before);
});

test('今天在評量闖關作答過的題目，在自然探險與社會科學都不能再換獎勵', () => {
  const ids = [...idsOf('science', 'easy').slice(0, 5), ...idsOf('social', 'g3').slice(0, 5)];
  playAll(ids);
  const io = { read: (k) => JSON.parse(data.get(k) || 'null') };
  for (const game of ['science', 'social']) {
    const own = ids.filter((id) => id.startsWith(`${game}:`)).map((id) => ({ id: id.slice(game.length + 1), level: L.TRY.CLEAN }));
    assert.deepEqual([L.scoreTries(io, game, own).correct, L.scoreTries(io, game, own).repeat], [0, 5]);
  }
  // 隔天重新計算；其他遊戲不受影響。
  assert.deepEqual(L.loadTries(io, 'science', new Date(Date.now() + 864e5)), {});
  assert.deepEqual(L.loadTries(io, 'olympiad'), {});
  assert.equal(data.has('science.tries'), false, '不寫入其他遊戲的鍵');
});

test('口袋地城：領得到評量闖關的禮包；完成但沒達標的評量不會補發', () => {
  const s = newGame(bank, idsOf('science', 'easy').slice(0, 5));
  for (let i = 0; i < 5; i++) answer(s, bank, true);
  store.recordComplete(s);
  assert.equal(store.loadStats().easy.completed, 1);
  assert.deepEqual(loadRewards().filter((r) => r.game === 'exam'), []);
  playAll(idsOf('science', 'easy').slice(0, 10));
  assert.deepEqual(loadRewards().filter((r) => r.id.startsWith('exam:')).map((r) => [r.id, r.tier]), [['exam:easy:clear', 1], ['exam:easy:perfect', 2]]);
});

test('加入數學與國語後，同難度的第一次過關仍只有一次，每日入場卷仍最多 3 張', () => {
  playAll(idsOf('science', 'easy').slice(0, 10));
  playAll(idsOf('math', 'g4').slice(0, 20));
  playAll(idsOf('chinese', 'g4').slice(0, 20));
  playAll(idsOf('math', 'g5').slice(0, 20));
  playAll(idsOf('chinese', 'g6').slice(0, 20));
  assert.deepEqual(rewardIds().filter((id) => id.startsWith('exam:')).sort(), ['exam:easy:clear', 'exam:easy:perfect', 'exam:medium:clear', 'exam:medium:perfect']);
  assert.equal(rewardIds().filter((id) => id.startsWith('daily:')).length, 3);
});
