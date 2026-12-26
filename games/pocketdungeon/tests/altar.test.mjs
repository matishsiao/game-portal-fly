// 求知祭壇的單元測試：位置、作答與選祝福的流程、六種祝福的效果、中途存檔與舊存檔、沒有額外獎勵。
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCharacter } from '../src/js/storage.js';
import { ALTAR, AREA_KEYS, BLESSINGS, BREAK, CLASSES, FLOORS, LIMITS } from '../src/js/pd/data.js';
import { World } from '../src/js/pd/world.js';
import { generateFloor, distances, STAIRS, FLOOR } from '../src/js/pd/dungeon.js';
import { altarRng, answerAltar, chooseBlessing, nearAltar, openAltar, readyAltar, setAltarQuestion } from '../src/js/pd/altar.js';
import { studyQuestion } from '../src/js/pd/study.js';
import { mathQuestion } from '../src/js/pd/quiz.js';
import { seededRng } from '../src/js/pd/rules.js';
import { classPassives, upgradePassive } from '../src/js/pd/skills.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };
/** 時間步（秒）。 */
const DT = 1 / 60;
/** 測試用的複習題。 */
const ROW = ['easy-001', '蜘蛛有幾隻腳？', '八隻', '六隻', '四隻', '十隻', '蜘蛛有八隻腳，不是昆蟲。'];

/**
 * 建立一趟探險，玩家站在祭壇旁，場上沒有怪物。
 * @param {object} [run] 覆寫的探險設定。
 * @returns {World} 探險。
 */
function atAltar(run = {}) {
  const w = new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor: 0, ...run }, seededRng(1));
  w.monsters = [];
  return goAltar(w);
}

/**
 * 把玩家移到這一層的祭壇。
 * @param {World} w 探險。
 * @returns {World} 同一趟探險。
 */
function goAltar(w) {
  Object.assign(w.player, { x: w.floor.altar.x, y: w.floor.altar.y });
  return w;
}

/**
 * 翻開書並放入一題複習題。
 * @param {World} w 探險。
 * @returns {object} 題目。
 */
function ask(w) {
  assert.ok(openAltar(w));
  return setAltarQuestion(w, studyQuestion('science', ROW, altarRng(w, 1)));
}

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

/**
 * 推進一段時間。
 * @param {World} w 探險。
 * @param {number} sec 秒。
 * @param {object} [input] 輸入。
 */
function run(w, sec, input = IDLE) {
  for (let t = 0; t < sec; t += DT) w.update(DT, input);
}

test('第 1 層與第 3 層各一座，其他樓層與進化挑戰沒有；位置靠牆、走得到、不在樓梯路線的必經之處', () => {
  let onPath = 0;
  let total = 0;
  for (let seed = 1; seed <= 300; seed++) {
    for (let floor = 0; floor <= FLOORS; floor++) {
      const f = generateFloor({ seed: seed * 7919, area: AREA_KEYS[seed % AREA_KEYS.length], depth: 1, floor });
      assert.equal(!!f.altar, [0, 2].includes(floor));
      if (!f.altar) continue;
      total++;
      const [x, y] = [Math.floor(f.altar.x), Math.floor(f.altar.y)];
      assert.equal(f.tiles[y * f.w + x], FLOOR);
      assert.ok(distances(f.tiles, f.w, f.h, Math.floor(f.start.x), Math.floor(f.start.y))[y * f.w + x] > 0);
      // 把祭壇四周 3 × 3 格都堵住，仍然走得到樓梯，表示可以完全不理它。
      const tiles = f.tiles.slice();
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) tiles[(y + j) * f.w + x + i] = 0;
      const d = distances(tiles, f.w, f.h, Math.floor(f.start.x), Math.floor(f.start.y));
      if (d[f.tiles.indexOf(STAIRS)] < 0) onPath++;
    }
  }
  assert.ok(onPath / total < 0.01, `${onPath}／${total} 座擋在路上`);
  assert.equal(new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, evo: true }, seededRng(1)).floor.altar, null);
});

test('要走到旁邊才能翻開；不翻開就完全不影響探險；翻開後世界停住', () => {
  const w = atAltar();
  w.player.x += ALTAR.reach + 0.1;
  assert.equal(openAltar(w), false);
  goAltar(w);
  run(w, 1);
  assert.equal(w.altar.open, -1, '只是經過不會打開');
  assert.ok(nearAltar(w));
  ask(w);
  assert.equal(openAltar(w), false, '不能重複翻開');
  const { elapsed } = w;
  const [x, hp] = [w.player.x, w.player.hp];
  w.hazards.push({ kind: 'circle', x, y: w.player.y, r: 3, life: 9, pct: 0.5 });
  run(w, 5, { ...IDLE, mx: 1, dodge: true, attack: true });
  assert.deepEqual([w.elapsed, w.player.x, w.player.hp], [elapsed, x, hp]);
});

test('答對 3 選 1；答錯要點正解才能 2 選 1；選完立即生效、短暫不會受傷，同一座不能再用', () => {
  const w = atAltar();
  const q = ask(w);
  assert.equal(chooseBlessing(w, 'blade'), false, '還沒作答不能選');
  assert.ok(answerAltar(w, q.answer));
  assert.equal(answerAltar(w, q.answer), false, '不能重複作答');
  assert.deepEqual([w.altar.phase, w.altar.offers.length, new Set(w.altar.offers).size], ['pick', 3, 3]);
  const other = Object.keys(BLESSINGS).find((id) => !w.altar.offers.includes(id));
  assert.equal(chooseBlessing(w, other), false, '只能選抽到的');
  const id = w.altar.offers[1];
  assert.ok(chooseBlessing(w, id));
  assert.equal(chooseBlessing(w, id), false, '不能重複領');
  assert.deepEqual([w.altar.blessings, w.altar.done, w.altar.open], [[id], [0], -1]);
  const { hp } = w.player;
  w.hurtPlayer(50);
  assert.equal(w.player.hp, hp);
  assert.ok(!nearAltar(w) && !readyAltar(w));
  assert.deepEqual(w.altar.review, []);

  // 第 2 座：答錯。
  w.loadFloor(2);
  goAltar(w);
  const q2 = ask(w);
  const wrong = (q2.answer + 1) % 4;
  assert.ok(answerAltar(w, wrong));
  assert.deepEqual([w.altar.phase, w.altar.offers], ['fix', []]);
  assert.equal(answerAltar(w, wrong), false, '看解說時只能點正解');
  assert.equal(chooseBlessing(w, 'blade'), false);
  assert.ok(answerAltar(w, q2.answer));
  assert.equal(w.altar.offers.length, 2);
  assert.ok(!w.altar.offers.includes(id), '不會抽到已有的祝福');
  assert.deepEqual(w.altar.review, [{ game: 'science', prompt: ROW[1] }]);
  assert.ok(chooseBlessing(w, w.altar.offers[0]));
  assert.equal(w.altar.blessings.length, ALTAR.max);
});

test('不給額外獎勵：作答與選祝福都不改變角色、金幣、經驗、掉落物', () => {
  const w = atAltar();
  const before = JSON.stringify([w.ch, w.loot, w.pickups]);
  const q = ask(w);
  answerAltar(w, q.answer);
  chooseBlessing(w, w.altar.offers[0]);
  assert.equal(JSON.stringify([w.ch, w.loot, w.pickups]), before);
});

test('每個階段重新整理：同一題、同一組祝福，不能換題重抽、不能重複領，也不會卡住', () => {
  for (const right of [true, false]) {
    let w = atAltar();
    openAltar(w);
    w = reload(w);
    assert.deepEqual([w.altar.open, w.altar.phase, w.altar.question], [0, 'ask', null], '題目還沒準備好就離開：回來再出題');
    const q = setAltarQuestion(w, studyQuestion('science', ROW, altarRng(w, 1)));
    w = reload(w);
    assert.deepEqual(w.altar.question, q);
    assert.deepEqual(setAltarQuestion(w, mathQuestion(1, seededRng(9))), q, '不能換題');
    run(w, 1);
    assert.equal(w.elapsed, 0, '世界仍停住');
    if (!right) {
      answerAltar(w, (q.answer + 1) % 4);
      w = reload(w);
      assert.deepEqual([w.altar.phase, w.altar.review.length], ['fix', 1]);
    }
    answerAltar(w, q.answer);
    const { offers } = w.altar;
    assert.equal(offers.length, right ? 3 : 2);
    for (let k = 0; k < 5; k++) {
      w = reload(w);
      assert.deepEqual([w.altar.phase, w.altar.offers], ['pick', offers]);
    }
    chooseBlessing(w, offers[0]);
    w = reload(w);
    assert.deepEqual([w.altar.open, w.altar.blessings, w.altar.done], [-1, [offers[0]], [0]]);
    assert.ok(w.player.invuln > 0.9 * ALTAR.grace, '剛選完就離開，回來仍有短暫不會受傷的時間');
    assert.equal(openAltar(w), false);
    run(w, 0.5);
    assert.ok(w.elapsed > 0.4);
  }
});

test('作答結果還沒存到就被關掉：回到作答前，重答也抽到相同的祝福', () => {
  const w = atAltar();
  const q = ask(w);
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  answerAltar(w, q.answer);
  const again = World.restore(w.ch, snap, seededRng(5));
  answerAltar(again, q.answer);
  assert.deepEqual(again.altar.offers, w.altar.offers);
});

test('舊存檔（沒有祭壇資料）照常讀取，地圖不變，還沒用過；損毀的資料不會卡住', () => {
  const w = atAltar();
  const old = reload(w, (s) => { delete s.altar; });
  assert.deepEqual([old.altar.open, old.altar.blessings, old.altar.done], [-1, [], []]);
  assert.deepEqual(old.floor.tiles, w.floor.tiles);
  run(old, 0.5);
  assert.ok(old.elapsed > 0 && nearAltar(old));
  for (const bad of [null, 'x', 5, [], { open: 1 }, { open: 'a', done: 3, blessings: 'blade', used: {}, review: [null, 5], shield: 'z', safe: null }, { open: 0, done: [0] }, { open: 0, blessings: ['blade', 'gale'] }]) {
    const r = reload(w, (s) => { s.altar = bad; });
    run(r, 0.5);
    assert.ok(r.elapsed > 0, JSON.stringify(bad));
  }
  const fake = reload(w, (s) => { s.altar = { blessings: ['blade', 'blade', 'nope', 'toString', 'gale', 'scout'], shield: 1e9, safe: 1e9 }; });
  assert.deepEqual([fake.altar.blessings, fake.altar.shield], [['blade', 'gale'], 0]);
  assert.ok(fake.player.invuln <= ALTAR.grace);
  // 開啟中但題目損毀：還沒作答就重新出題；答錯過就直接選；選祝福的牌一律重新算出。
  for (const [phase, want] of [['ask', 'ask'], ['fix', 'pick'], ['pick', 'pick'], ['???', 'ask']]) {
    const r = reload(w, (s) => { s.altar = { open: 0, phase, right: false, question: { kind: 'study' }, offers: ['nope'] }; });
    assert.deepEqual([r.altar.open, r.altar.phase, r.altar.question, r.altar.offers.length], [0, want, null, want === 'pick' ? 2 : 0], phase);
  }
});

test('利刃：攻擊 +5%；甘露：一般樓層多補 10%、Boss 層多補 2%', () => {
  const [a, b] = [atAltar(), atAltar({ blessings: ['blade'] })];
  assert.ok(Math.abs(b.effAtk() / a.effAtk() - 1.05) < 1e-9);
  for (const [floor, blessings, pct] of [[0, [], 0.4], [0, ['nectar'], 0.5], [FLOORS, ['nectar'], 0.42]]) {
    const w = new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor, blessings }, seededRng(1));
    w.monsters = [];
    w.player.hp = 1;
    w.update(DT, { ...IDLE, potion: true });
    assert.equal(w.player.hp, 1 + Math.round(w.player.maxHp * pct));
  }
});

test('疾風：閃避冷卻 −20%，即使被動技能學滿也不低於 0.7 秒，翻滾的無敵時間不到冷卻的一半', () => {
  assert.ok(Math.abs(atAltar({ blessings: ['gale'] }).dodgeTime() - 0.96) < 1e-9);
  for (const cls of Object.keys(CLASSES)) {
    const ch = newCharacter(cls, 'a');
    Object.assign(ch, { level: 60, rebirth: 3 });
    for (let k = 0; k < 10; k++) for (const id of classPassives(cls)) upgradePassive(ch, id);
    const w = new World(ch, { area: 'easy', depth: 1, seed: 7, blessings: ['gale', 'counter'] }, seededRng(1));
    w.monsters = [];
    assert.ok(w.dodgeTime() >= ALTAR.dodgeMin, `${cls} ${w.dodgeTime()}`);
    let safe = 0;
    const n = 1200;
    for (let k = 0; k < n; k++) {
      w.update(DT, { ...IDLE, dodge: true });
      if (w.player.invuln > 0) safe++;
    }
    assert.ok(safe / n < 0.5, `${cls} 一直翻滾時無敵 ${safe / n}`);
  }
});

test('反擊：翻滾後 2 秒內第一擊 +40%，只有一次；超過時間或沒有翻滾就沒有', () => {
  /**
   * 翻滾、等待後打一下固定 100 傷害。
   * @param {boolean} roll 是否翻滾。
   * @param {number} wait 等待秒數。
   * @returns {number[]} 連續兩擊的傷害。
   */
  const hits = (roll, wait) => {
    const w = atAltar({ blessings: ['counter'] });
    if (roll) w.update(DT, { ...IDLE, dodge: true });
    run(w, wait);
    const m = w.spawnMonster('slime', w.player.x + 3, w.player.y, {});
    Object.assign(m, { hp: 1e6, maxHp: 1e6 });
    return [1, 2].map(() => {
      const before = m.hp;
      w.hitMonster(m, 100, null);
      return before - m.hp;
    });
  };
  assert.deepEqual(hits(true, 1), [140, 100]);
  assert.deepEqual(hits(true, 2.1), [100, 100]);
  assert.deepEqual(hits(false, 0), [100, 100]);
});

test('守護：進入新樓層得到最大 HP 15% 的護盾，不累加、不隨時間消失，存檔後保留', () => {
  const w = atAltar();
  w.altar.blessings.push('guard');
  assert.equal(w.altar.shield, 0, '選到的那一層還沒有');
  w.nextFloor();
  const full = Math.round(w.player.maxHp * 0.15);
  assert.equal(w.altar.shield, full);
  w.monsters = [];
  run(w, 12);
  const { hp } = w.player;
  w.player.invuln = 0;
  w.hurtPlayer(5);
  assert.deepEqual([w.player.hp, w.altar.shield], [hp, full - 5]);
  const r = reload(w);
  assert.equal(r.altar.shield, full - 5);
  r.player.invuln = 0;
  r.hurtPlayer(full);
  assert.deepEqual([r.player.hp, r.altar.shield], [hp - 5, 0]);
  r.nextFloor();
  assert.equal(r.altar.shield, full);
  // 寶石護盾先用掉。
  r.player.shield = 10;
  r.player.shieldT = 5;
  r.player.invuln = 0;
  r.hurtPlayer(12);
  assert.deepEqual([r.player.shield, r.altar.shield], [0, full - 2]);
});

test('和看破與破綻同時存在：祝福不影響破綻的重擊比例，兩邊的存檔都保留', () => {
  const w = new World(newCharacter('warrior', 'a'), { area: 'grass', depth: 1, seed: 7, floor: FLOORS, blessings: ['blade', 'counter'] }, seededRng(1));
  w.brk.gauge = 1;
  w.update(DT, IDLE);
  assert.ok(w.brk.asking);
  const r = reload(w);
  assert.deepEqual([r.brk.asking, r.altar.blessings, r.altar.open], [true, ['blade', 'counter'], -1]);
  const m = r.boss();
  r.player.counterT = 2;
  r.brk.asking = false;
  r.brk.strike = true;
  r.update(DT, IDLE);
  assert.equal(m.hp, m.maxHp - Math.round(m.maxHp * BREAK.pct));
  assert.ok(LIMITS.potions > 0);
});
