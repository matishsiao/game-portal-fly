// Boss 倒下後玩家不會再倒下的測試：解除中毒、清除殘留的攻擊、召喚的怪物、同時倒下的判定、進化 Boss、存檔重開與舊存檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/js/pd/world.js';
import { seededRng } from '../src/js/pd/rules.js';
import { settleRun } from '../src/js/pd/village.js';
import { newCharacter, saveProgress, loadAll } from '../src/js/storage.js';
import { AREA_KEYS, BREAK, EVOLVE, FLOORS, STATUS } from '../src/js/pd/data.js';

const DT = 1 / 60;
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false };

/**
 * 建立在 Boss 房的探險，玩家站在傳送點旁、剩 1 HP。
 * @param {object} [opts] 區域、是否為進化 Boss 挑戰、破關次數、亂數種子。
 * @returns {World} 探險。
 */
function bossRoom({ area = 'grass', evo = false, clears = 0, seed = 1 } = {}) {
  const ch = newCharacter('warrior', '測試');
  // 已滿級：打倒 Boss 時不會因為升級補滿 HP。
  ch.level = 30;
  ch.clears = { [`${area}-1`]: clears };
  const w = new World(ch, { area, depth: 1, seed: 7, floor: FLOORS, evo, potions: 0, scroll: 1 }, seededRng(seed));
  w.player.x = w.floor.portal.x - 3;
  w.player.y = w.floor.portal.y;
  w.player.hp = 1;
  return w;
}

/**
 * 打倒 Boss：先當作三條血的破綻題都答過了，傷害才不會停在這條血的底部（破綻的規則見 break.test.mjs）。
 * @param {World} w 探險。
 */
function slay(w) {
  w.brk.count = BREAK.bars;
  w.hitMonster(w.boss(), 1e8);
}

/**
 * 讓玩家中毒。
 * @param {World} w 探險。
 * @returns {World} 同一個探險。
 */
function poisoned(w) {
  assert.ok(w.applyStatus(w.player, 'poison'));
  return w;
}

/**
 * 推進探險。
 * @param {World} w 探險。
 * @param {number} sec 秒。
 */
function run(w, sec) {
  for (let t = 0; t < sec; t += DT) w.update(DT, IDLE);
}

/**
 * 某種事件發生的次數。
 * @param {World} w 探險。
 * @param {string} type 事件。
 * @returns {number} 次數。
 */
const count = (w, type) => w.events.filter((e) => e.type === type).length;

/**
 * 頭上顯示「解毒」的次數。
 * @param {World} w 探險。
 * @returns {number} 次數。
 */
const cured = (w) => w.effects.filter((e) => e.text === '解毒').length;

/**
 * 確認玩家活著，並走進傳送點破關、撿到地上所有的東西。
 * @param {World} w 探險。
 */
function leaves(w) {
  assert.equal(count(w, 'dead'), 0);
  assert.ok(w.player.hp >= 1);
  assert.ok(w.pickups.length > 0);
  [w.player.x, w.player.y] = [w.floor.portal.x, w.floor.portal.y];
  w.update(DT, IDLE);
  assert.equal(count(w, 'victory'), 1);
  assert.equal(w.pickups.length, 0);
  const r = settleRun(w.ch, w, 'victory');
  assert.equal(r.clears, 1);
  assert.ok(r.items.length >= 1 && r.gems.length >= 1);
}

test('每一區：中毒剩 1 HP 時打倒 Boss，中毒解除，之後不會倒下，能破關並撿到掉落物', () => {
  for (const area of AREA_KEYS) {
    const w = poisoned(bossRoom({ area }));
    w.boss().hp = 1;
    slay(w);
    assert.equal(w.player.status.poison, 0, area);
    assert.equal(w.player.poisonLeft, 0, area);
    assert.equal(cured(w), 1, area);
    run(w, STATUS.poison.dur + 1);
    leaves(w);
  }
});

test('沒有中毒：不顯示「解毒」；睡眠與暈眩不會扣血，不受影響', () => {
  const w = bossRoom();
  w.applyStatus(w.player, 'stun');
  slay(w);
  assert.equal(cured(w), 0);
  assert.ok(w.player.status.stun > 0);
});

test('Boss 還沒倒下與一般房間：中毒照舊扣血，可以毒死', () => {
  const normal = new World(newCharacter('warrior', '測試'), { area: 'grass', depth: 1, seed: 7 }, seededRng(1));
  normal.player.hp = 1;
  for (const w of [bossRoom(), normal]) {
    // 打倒 Boss 以外的怪物不會解毒。
    const o = w.spawnMonster('slime', w.player.x + 3, w.player.y, { small: true });
    poisoned(w);
    w.hitMonster(o, 1e6);
    assert.ok(w.player.poisonLeft > 0);
    assert.equal(cured(w), 0);
    for (const m of w.monsters) m.stun = 99;
    run(w, STATUS.poison.tick + 0.1);
    assert.equal(count(w, 'dead'), 1);
    assert.equal(w.player.hp, 0);
  }
});

test('進化 Boss：原本的 Boss 復活時中毒照舊，打倒進化 Boss 後才解除', () => {
  let w;
  // 找出會復活的亂數種子。
  for (let seed = 1; !w || !w.boss(); seed++) {
    w = poisoned(bossRoom({ clears: EVOLVE.clears, seed }));
    slay(w);
  }
  assert.ok(w.boss().evolved && !w.bossDefeated);
  assert.ok(w.player.poisonLeft > 0);
  assert.equal(cured(w), 0);
  slay(w);
  assert.ok(w.bossDefeated && w.evolvedDefeated);
  assert.equal(w.player.poisonLeft, 0);
  run(w, STATUS.poison.dur + 1);
  assert.equal(count(w, 'dead'), 0);
  const evo = poisoned(bossRoom({ evo: true }));
  slay(evo);
  run(evo, STATUS.poison.dur + 1);
  leaves(evo);
});

/**
 * 在玩家身上放滿敵方的攻擊：預警、投射物、熔岩、場地邊緣的火焰，以及死亡時會爆炸或留下熔岩的召喚怪物。
 * @param {World} w 探險。
 */
function surround(w) {
  const { x, y } = w.player;
  w.telegraph({ shape: 'circle', x, y, r: 2, t: 0.2, dmg: 999, status: ['poison', 1] });
  w.telegraph({ shape: 'circle', x, y, r: 2, t: 0.2, delay: 1, dmg: 999 });
  for (const d of [1, 3]) w.projectiles.push({ team: 'e', kind: 'fire', x: x - d, y, vx: 5, vy: 0, speed: 5, r: 0.2, life: 5, dmg: 999, homing: 1, status: ['poison', 1] });
  w.hazards.push({ kind: 'circle', x, y, r: 1, life: 9, pct: 0.5 }, { kind: 'edge', size: 9, max: 9, pct: 0.5 });
  for (const type of ['magmaSlime', 'crystal', 'imp']) w.spawnMonster(type, x, y).aggro = true;
}

test('Boss 倒下後：預警、投射物、熔岩、火焰與召喚的怪物都清除，不再造成傷害', () => {
  const w = poisoned(bossRoom());
  surround(w);
  slay(w);
  assert.deepEqual([w.telegraphs.length, w.projectiles.length, w.hazards.length, w.monsters.length], [0, 0, 0, 0]);
  run(w, 6);
  assert.equal(count(w, 'hurt'), 0);
  leaves(w);
});

test('Boss 先倒下的同一個時間步：還在判定中的投射物與召喚的怪物不會打倒玩家，召喚的怪物只算一次', () => {
  // 玩家的投射物打倒 Boss，敵方投射物排在後面、已經碰到玩家。
  const shot = bossRoom();
  const b = shot.boss();
  b.hp = 1;
  b.stun = 9;
  shot.brk.count = BREAK.bars;
  const { x, y } = shot.player;
  shot.projectiles.push({ team: 'p', x: b.x, y: b.y, vx: 0, vy: 0, r: 0.2, life: 1, mult: 1, hit: new Set() });
  shot.projectiles.push({ team: 'e', kind: 'fire', x, y, vx: 0, vy: 0, speed: 0, r: 0.2, life: 5, dmg: 999 });
  shot.update(DT, IDLE);
  assert.ok(shot.bossDefeated);
  leaves(shot);
  // Boss 被毒死，召喚的史萊姆正貼著玩家，也中了毒。
  const venom = bossRoom();
  const boss = venom.boss();
  venom.brk.count = BREAK.bars;
  const s = venom.spawnMonster('slime', venom.player.x, venom.player.y);
  s.aggro = true;
  for (const m of [boss, s]) {
    venom.applyStatus(m, 'poison');
    m.hp = 1;
    m.poisonTick = 0;
  }
  venom.update(DT, IDLE);
  assert.ok(venom.bossDefeated);
  assert.equal(venom.loot.kills, 2);
  leaves(venom);
});

test('玩家先倒下的同一個時間步：維持倒下，不解毒、不撿掉落物、不算破關', () => {
  const w = poisoned(bossRoom());
  const b = w.boss();
  b.hp = 1;
  b.stun = 9;
  w.brk.count = BREAK.bars;
  w.player.poisonTick = 0;
  w.projectiles.push({ team: 'p', x: b.x, y: b.y, vx: 0, vy: 0, r: 0.2, life: 1, mult: 1, hit: new Set() });
  w.update(DT, IDLE);
  assert.ok(w.bossDefeated);
  const types = w.events.map((e) => e.type);
  assert.ok(types.indexOf('dead') >= 0 && types.indexOf('dead') < types.indexOf('boss-defeated'));
  assert.equal(w.player.hp, 0);
  assert.equal(cured(w), 0);
  const left = w.pickups.length;
  w.collectAll();
  assert.equal(w.pickups.length, left);
  assert.equal(settleRun(w.ch, w, 'dead').result, 'dead');
  assert.equal(w.ch.clears['grass-1'], 0);
});

test('存檔重開與舊存檔：Boss 倒下、剩 1 HP 時存檔，讀取後不會倒下，能破關並撿到掉落物', async () => {
  for (const evo of [false, true]) {
    for (const old of [false, true]) {
      const w = poisoned(bossRoom({ evo }));
      slay(w);
      // 更新前：Boss 倒下後身上仍有中毒，場上還有召喚怪物死亡時留下的攻擊。
      if (old) {
        w.player.poisonLeft = 10;
        w.player.status.poison = 5;
        w.hazards.push({ kind: 'circle', x: w.player.x, y: w.player.y, r: 1, life: 3, pct: 0.5 });
      }
      const snap = JSON.parse(JSON.stringify(w.snapshot()));
      if (old) for (const key of ['brk', 'altar', 'elem', 'found', 'meal', 'evolvedDefeated']) delete snap[key];
      await saveProgress(w.ch, { charId: w.ch.id, snap });
      const { characters, run: saved } = await loadAll();
      const back = World.restore(characters.get(saved.charId), saved.snap, seededRng(3));
      assert.equal(back.player.hp, 1);
      run(back, STATUS.poison.dur + 1);
      leaves(back);
    }
  }
});

test('Boss 還沒倒下時存檔重開：之後中毒再打倒 Boss，一樣會解除', () => {
  const w = bossRoom();
  const back = World.restore(w.ch, JSON.parse(JSON.stringify(w.snapshot())), seededRng(3));
  poisoned(back);
  slay(back);
  run(back, STATUS.poison.dur + 1);
  leaves(back);
});
