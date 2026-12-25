// 看破與破綻的單元測試：判定、寶石門檻、破綻與重擊、作答只算一次、沒有額外獎勵，以及中途存檔與舊存檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCharacter, loadSettings, loadLearnedWords } from '../src/js/storage.js';
import { AREAS, AREA_KEYS, BREAK } from '../src/js/pd/data.js';
import { World } from '../src/js/pd/world.js';
import { answerBreak, breakNeed, breakHp } from '../src/js/pd/break.js';
import { makeQuestion } from '../src/js/pd/quiz.js';
import { seededRng } from '../src/js/pd/rules.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };
/** 時間步（秒）。 */
const DT = 1 / 60;

/**
 * 建立 Boss 層的探險，Boss 定住不動（只測預警的判定）。
 * @param {string} [area] 區域。
 * @returns {{w: World, m: object}} 探險與 Boss。
 */
function arena(area = 'medium') {
  const w = new World(newCharacter('warrior', 'a'), { area, depth: 1, seed: 7, floor: 3 }, seededRng(1));
  const m = w.boss();
  m.stun = 999;
  return { w, m };
}

/**
 * 在玩家腳下放一個 Boss 招式的圓形預警。
 * @param {World} w 探險。
 * @param {object} [extra] 覆寫的欄位。
 */
function warn(w, extra = {}) {
  w.telegraphs.push({ shape: 'circle', x: w.player.x, y: w.player.y, r: 0.8, t: 0.7, total: 0.7, delay: 0, dmg: 5, boss: true, src: 'treant', ...extra });
}

/**
 * 推進一段時間並收集事件。
 * @param {World} w 探險。
 * @param {number} sec 秒。
 * @param {(t: number) => object} [input] 依經過的秒數決定輸入。
 * @returns {string[]} 事件種類。
 */
function run(w, sec, input = () => IDLE) {
  const out = [];
  for (let t = 0; t < sec; t += DT) {
    w.update(DT, input(t));
    out.push(...w.events.splice(0).map((e) => e.type));
  }
  return out;
}

/** 命中前 0.4 秒翻滾。 */
const LATE_ROLL = (t) => ({ ...IDLE, my: 1, dodge: t > 0.4 && t < 0.45 });

/**
 * 直接把寶石集滿並打出破綻。
 * @param {World} w 探險。
 * @returns {string[]} 事件種類。
 */
function open(w) {
  w.brk.gauge = breakNeed(w.area);
  return run(w, DT);
}

test('命中前 0.5 秒內還在範圍裡、最後閃開才算看破；早就離開、站著被打、不是 Boss 或普攻都不算', () => {
  const late = arena().w;
  warn(late);
  assert.ok(run(late, 0.8, LATE_ROLL).includes('read'));
  assert.equal(late.brk.gauge, 1);

  const early = arena().w;
  warn(early, { t: 1.2 });
  run(early, 1.3, (t) => ({ ...IDLE, my: t < 0.6 ? 1 : 0 }));
  assert.equal(early.brk.gauge, 0, '太早離開');

  const still = arena().w;
  warn(still);
  assert.ok(run(still, 0.8).includes('hurt'));
  assert.equal(still.brk.gauge, 0, '站著被打');

  for (const extra of [{ boss: false }, { hidden: true }, { dmg: 0 }]) {
    const { w } = arena();
    warn(w, extra);
    run(w, 0.8, LATE_ROLL);
    assert.equal(w.brk.gauge, 0, JSON.stringify(extra));
  }
});

test('站在範圍裡靠翻滾的無敵時間閃過也算；靠護盾擋下或剛受傷的無敵時間不算', () => {
  const { w } = arena();
  warn(w, { r: 6 });
  run(w, 0.8, (t) => ({ ...IDLE, my: 1, dodge: t > 0.55 && t < 0.6 }));
  assert.equal(w.brk.gauge, 1);

  const s = arena().w;
  s.player.shield = 9999;
  s.player.shieldT = 99;
  warn(s);
  run(s, 0.8);
  assert.equal(s.brk.gauge, 0, '護盾');

  const h = arena().w;
  h.player.invuln = 2;
  warn(h);
  run(h, 0.8);
  assert.equal(h.brk.gauge, 0, '無敵中站著不動');
});

test('每秒最多算 1 次；同時落下的多個預警只算一次', () => {
  const { w } = arena('expert');
  warn(w);
  warn(w);
  warn(w, { t: 0.8 });
  run(w, 1, LATE_ROLL);
  assert.equal(w.brk.gauge, 1);
});

test('Boss 的衝撞：站在路線上再閃開算看破，被撞到不算', () => {
  /**
   * 讓牛王朝玩家衝撞。
   * @param {(t: number) => object} input 輸入。
   * @returns {World} 探險。
   */
  const charge = (input) => {
    const { w, m } = arena('grass');
    w.player.x = m.x;
    w.player.y = m.y + 4;
    m.stun = 0;
    Object.assign(m, { state: 'move', cd: 0, pattern: 0, basicT: 99 });
    const hurt = run(w, 1.75, input).includes('hurt');
    w.hurtSeen = hurt;
    return w;
  };
  const dodge = charge((t) => ({ ...IDLE, mx: t > 0.45 ? 1 : 0, dodge: t > 0.5 && t < 0.55 }));
  assert.equal(dodge.brk.count + dodge.brk.gauge, 1);
  const hit = charge(() => IDLE);
  assert.ok(hit.hurtSeen);
  assert.equal(hit.brk.count + hit.brk.gauge, 0);
});

test('各區需要的次數：第 1、2 區 1、第 3～5 區 2、第 6 區起 3；血量加成從天空之城開始', () => {
  assert.deepEqual(AREA_KEYS.map(breakNeed), [1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3]);
  assert.deepEqual(AREA_KEYS.map(breakHp), [1, 1, 1, 1, ...Array(8).fill(1.15)]);
  const off = new World(newCharacter('warrior', 'a'), { area: 'sky', depth: 1, seed: 7, floor: 3, brk: false }, seededRng(1));
  assert.ok(Math.abs(arena('sky').m.maxHp / off.boss().maxHp - 1.15) < 0.001);
  assert.ok(AREAS.sky.bossPower.hp > 0);
});

test('寶石集滿：Boss 停住、清掉牠的招式、世界停住等待作答；答對扣 8%，剩下的時間可以攻擊', () => {
  const { w, m } = arena();
  m.stun = 0;
  warn(w);
  w.shoot(m, 5, 0, 1);
  assert.ok(open(w).includes('break'));
  assert.deepEqual([w.telegraphs.length, w.projectiles.length, w.brk.asking, w.brk.count, w.brk.gauge], [0, 0, true, 1, 0]);
  const { elapsed } = w;
  const [x, hp] = [w.player.x, w.player.hp];
  run(w, 5, () => ({ ...IDLE, mx: 1, attack: true, dodge: true }));
  assert.deepEqual([w.elapsed, w.player.x, w.player.hp, m.hp], [elapsed, x, hp, m.maxHp], '作答時完全不推進');

  assert.equal(answerBreak(w, true), true);
  assert.equal(answerBreak(w, true), false, '不能重複作答');
  assert.ok(run(w, DT).includes('break-strike'));
  assert.equal(m.hp, m.maxHp - Math.round(m.maxHp * BREAK.pct));
  // 作答後 1 秒內不會受傷，Boss 停滿 3 秒。
  w.hurtPlayer(50);
  assert.equal(w.player.hp, hp);
  const at = m.x + m.y;
  run(w, 2.8);
  assert.equal(m.x + m.y, at);
  assert.ok(m.stun > 0);
  run(w, 0.3);
  assert.ok(m.stun <= 0);
});

test('答錯或跳過：沒有重擊也不扣血，破綻時間照樣有；每場最多 2 次', () => {
  const { w, m } = arena();
  for (let k = 1; k <= 2; k++) {
    open(w);
    assert.equal(w.brk.count, k);
    answerBreak(w, false);
    run(w, 0.5);
    assert.ok(w.brk.down > 2);
  }
  assert.equal(m.hp, m.maxHp);
  assert.ok(!open(w).includes('break'), '第 3 次不再觸發');
  w.brk.gauge = 0;
  warn(w);
  run(w, 0.8, LATE_ROLL);
  assert.equal(w.brk.gauge, 0, '次數用完後不再累積');
});

test('Boss 消失或回復中先不打出破綻，現身後才觸發', () => {
  const { w, m } = arena();
  m.intangible = true;
  assert.ok(!open(w).includes('break'));
  m.intangible = false;
  m.state = 'healing';
  assert.ok(!run(w, DT).includes('break'));
  m.state = 'move';
  assert.ok(run(w, DT).includes('break'));
});

test('不給額外獎勵：答對的重擊不增加金幣、經驗、掉落物與入場卷，只有打倒 Boss 照原本的掉落', () => {
  const { w, m } = arena();
  const before = JSON.stringify([w.ch, w.loot, w.pickups]);
  open(w);
  answerBreak(w, true);
  run(w, 0.2);
  assert.equal(JSON.stringify([w.ch, w.loot, w.pickups]), before);
  m.hp = 1;
  open(w);
  answerBreak(w, true);
  assert.ok(run(w, DT).includes('boss-defeated'));
});

/**
 * 存檔後重新讀取（經過 JSON，與真正的存檔相同）。
 * @param {World} w 探險。
 * @param {(snap: object) => void} [change] 讀取前修改快照。
 * @returns {World} 讀回的探險。
 */
function reload(w, change = () => {}) {
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  change(snap);
  return World.restore(w.ch, snap, seededRng(2));
}

test('作答途中重新整理：同一題還在、世界仍停住；作答後重新整理不會再問一次，重擊與破綻時間都保留', () => {
  const { w } = arena();
  open(w);
  w.brk.question = makeQuestion({ level: 2 }, seededRng(3));
  const again = reload(w);
  assert.ok(again.brk.asking);
  assert.deepEqual(again.brk.question, w.brk.question);
  assert.equal(again.brk.count, 1);
  run(again, 1);
  assert.equal(again.elapsed, w.elapsed);

  answerBreak(again, true);
  const done = reload(again);
  assert.equal(done.brk.asking, false);
  assert.equal(answerBreak(done, true), false);
  assert.ok(run(done, DT).includes('break-strike'), '還沒打出的重擊不會遺失');
  assert.ok(done.boss().stun > 2.5);
  const after = reload(done);
  assert.ok(!run(after, 0.5).includes('break-strike'), '重擊只有一次');
  assert.equal(after.brk.count, 1);
});

test('舊存檔（沒有看破資料）從 0 開始，Boss 血量沿用存檔；損毀的資料不會卡住', () => {
  const { w, m } = arena('sky');
  w.brk.gauge = 1;
  assert.equal(reload(w).brk.gauge, 1);
  const old = reload(w, (s) => {
    delete s.brk;
    for (const x of s.monsters) Object.assign(x, { hp: 500, maxHp: 1000 });
  });
  assert.deepEqual([old.brk.gauge, old.brk.count, old.brk.asking], [0, 0, false]);
  assert.deepEqual([old.boss().hp, old.boss().maxHp], [500, 1000]);
  run(old, 1);
  assert.ok(old.elapsed > w.elapsed);
  for (const bad of ['x', 5, [], { gauge: 'a', count: -4, down: 1e9, asking: 'yes', question: 3, used: 7 }]) {
    const r = reload(w, (s) => { s.brk = bad; });
    run(r, 0.5);
    assert.ok(r.elapsed > w.elapsed, JSON.stringify(bad));
  }
  const noQuestion = reload(w, (s) => { s.brk = { asking: true, count: 1, question: { prompt: '1' } }; });
  assert.ok(noQuestion.brk.asking && noQuestion.brk.question === null, '題目損毀時重新出題');
  const noBoss = reload(w, (s) => { s.monsters = []; s.brk = { asking: true, count: 1 }; });
  assert.equal(noBoss.brk.asking, false, '沒有 Boss 時不等待作答');
  assert.ok(m.maxHp > 0);
});

test('一般樓層的存檔也能照常讀取，進到 Boss 層才開始累積', () => {
  const w = new World(newCharacter('mage', 'a'), { area: 'grass', depth: 1, seed: 9 }, seededRng(1));
  run(w, 1);
  const r = reload(w, (s) => { delete s.brk; });
  run(r, 1);
  assert.deepEqual([r.floorIndex, r.brk.gauge, r.brk.asking], [0, 0, false]);
});

test('設定與單字紀錄：舊設定沒有題目等級時為未選；只取已學會的單字，壞資料視為沒有', () => {
  const data = new Map([['pocketdungeon.settings', '{"saver":true}']]);
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  assert.deepEqual([loadSettings().quizLevel, loadSettings().saver], [0, true]);
  data.set('pocketdungeon.settings', '{"quizLevel":3}');
  assert.equal(loadSettings().quizLevel, 3);
  data.set('pocketdungeon.settings', '{"quizLevel":9}');
  assert.equal(loadSettings().quizLevel, 0);
  assert.deepEqual(loadLearnedWords(), []);
  data.set('words.book', JSON.stringify({ hotel: { seen: 1, learned: true }, taxi: { seen: 2, learned: false }, x: null }));
  assert.deepEqual(loadLearnedWords(), ['hotel']);
  for (const bad of ['[1]', '"a"', '{', 'null']) {
    data.set('words.book', bad);
    assert.deepEqual(loadLearnedWords(), [], bad);
  }
  delete globalThis.localStorage;
});
