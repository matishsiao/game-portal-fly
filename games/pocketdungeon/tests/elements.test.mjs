// 元素機關房的單元測試：位置與可走性、原本的地圖不變、六職業都能啟動、導電與預測、玩家不會因此倒下、中途存檔與舊存檔、不影響產出。
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCharacter } from '../src/js/storage.js';
import { AREA_KEYS, CLASSES, ELEMENTS, FLOORS } from '../src/js/pd/data.js';
import { World } from '../src/js/pd/world.js';
import { generateFloor, validateFloor } from '../src/js/pd/dungeon.js';
import { answerElement, conducts, elementRoom, feet, inElementRoom, inWater, readyDevices, useDevice } from '../src/js/pd/elements.js';
import { seededRng } from '../src/js/pd/rules.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };
/** 時間步（秒）。 */
const DT = 1 / 60;
/** 第 1 層有機關房的種子。 */
const SEED = Array.from({ length: 50 }, (_, k) => k + 1).find((seed) => generateFloor({ seed, area: 'hard', depth: 1, floor: 0 }).elem);

/**
 * 建立一趟探險，玩家站在雷水晶外側的乾地，場上沒有怪物。
 * @param {object} [run] 覆寫的探險設定。
 * @param {string} [cls] 職業。
 * @returns {World} 探險。
 */
function inRoom(run = {}, cls = 'warrior') {
  const w = new World(newCharacter(cls, 'a'), { area: 'hard', depth: 1, seed: SEED, floor: 0, ...run }, seededRng(1));
  w.monsters = [];
  const { ice, bolt } = w.floor.elem;
  const out = Math.sign(bolt.x - ice.x);
  Object.assign(w.player, { x: bolt.x + out * 1.15, y: bolt.y, facing: { x: -out, y: 0 } });
  return w;
}

/**
 * 放一隻不會動的怪物。
 * @param {World} w 探險。
 * @param {number} dx 離水窪中心的 x 距離。
 * @param {object} [opts] 菁英等。
 * @param {string} [type] 種類。
 * @returns {object} 怪物。
 */
function put(w, dx, opts = {}, type = 'skeleton') {
  const { ice, bolt } = w.floor.elem;
  const m = w.spawnMonster(type, ice.x - Math.sign(bolt.x - ice.x) * dx, ice.y, opts);
  m.stun = 99;
  return m;
}

/**
 * 推進一段時間。
 * @param {World} w 探險。
 * @param {number} sec 秒。
 * @param {object} [input] 輸入。
 */
function run(w, sec, input = IDLE) {
  for (let t = 0; t < sec - 1e-9; t += DT) w.update(DT, input);
}

/**
 * 打翻火盆並等冰融化。
 * @param {World} w 探險。
 * @returns {World} 同一趟探險。
 */
function flood(w) {
  assert.ok(useDevice(w, 'fire'));
  run(w, ELEMENTS.melt + 0.1);
  assert.ok(w.elem.water);
  return w;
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

test('只在冰晶要塞的一般樓層，約六成；地圖格子、起點、樓梯、祭壇與怪物寶箱的數量種類都和原本相同', () => {
  let rooms = 0;
  let total = 0;
  for (let k = 1; k <= 6000; k++) {
    const area = k % 3 ? 'hard' : AREA_KEYS[(k / 3) % AREA_KEYS.length];
    const params = { seed: k * 7919, area, depth: 1 + (k % 5), floor: k % (FLOORS + 1) };
    const f = generateFloor(params);
    const old = generateFloor({ ...params, elements: false });
    assert.deepEqual(validateFloor(f), []);
    for (const key of ['tiles', 'rooms', 'start', 'stairs', 'altar', 'boss']) assert.deepEqual(f[key], old[key]);
    const kinds = (list) => list.map((m) => `${m.type}${m.elite}`);
    assert.deepEqual(kinds(f.monsters), kinds(old.monsters));
    assert.equal(f.chests.length, old.chests.length);
    if (area !== 'hard' || params.floor >= FLOORS) assert.equal(f.elem, null);
    else {
      total++;
      if (f.elem) rooms++;
    }
    if (!f.elem) assert.deepEqual(f, old);
    else assert.ok(f.monsters.filter((m) => m.type !== 'wraith' && Math.abs(m.x - f.elem.ice.x) <= f.elem.room.w / 2 && Math.abs(m.y - f.elem.ice.y) <= f.elem.room.h / 2).length >= ELEMENTS.group);
  }
  assert.ok(Math.abs(rooms / total - 0.6) < 0.03, `${rooms}／${total}`);
});

test('六個職業都能只用普通攻擊打翻火盆、敲響雷水晶（瞄準輔助開或關）', () => {
  for (const cls of Object.keys(CLASSES)) {
    for (const aimAssist of [true, false]) {
      const w = inRoom({}, cls);
      w.aimAssist = aimAssist;
      const { ice, fire, bolt } = w.floor.elem;
      const side = Math.sign(fire.x - ice.x);
      const at = { x: w.player.x, y: w.player.y, facing: w.player.facing };
      Object.assign(w.player, { x: fire.x + side * 0.7, y: fire.y, facing: { x: -side, y: 0 } });
      run(w, 0.6, { ...IDLE, attack: true });
      assert.ok(w.elem.fire, `${cls} 打翻火盆`);
      run(w, 1.5);
      w.elem.asked = true;
      put(w, 0.8).hp = 9999;
      Object.assign(w.player, at, { atkCd: 0 });
      assert.ok(Math.abs(w.player.x - bolt.x) < 1.3);
      run(w, 0.6, { ...IDLE, attack: true });
      assert.equal(w.elem.charges, ELEMENTS.charges - 1, `${cls} 敲響雷水晶`);
    }
  }
});

test('身邊有怪物時，朝著雷水晶走就會瞄準雷水晶；沒有朝向它時照常打怪物', () => {
  for (const cls of ['warrior', 'archer', 'mage']) {
    const w = flood(inRoom({}, cls));
    w.elem.asked = true;
    put(w, 0.5);
    const near = w.spawnMonster('skeleton', w.player.x, w.player.y + 1.1);
    near.stun = 99;
    const { facing } = w.player;
    w.playerAttack();
    assert.deepEqual(w.player.facing, facing, `${cls} 朝向雷水晶`);
    w.player.facing = { x: 0, y: 1 };
    w.playerAttack();
    assert.ok(w.player.facing.y > 0.9, `${cls} 打怪物`);
  }
});

test('沒有水、水裡沒有怪物時敲雷水晶不會用掉次數，火盆只能用一次', () => {
  const w = inRoom();
  assert.equal(useDevice(w, 'bolt'), false);
  flood(w);
  assert.equal(useDevice(w, 'fire'), false);
  put(w, 3.1);
  assert.equal(useDevice(w, 'bolt'), false);
  assert.deepEqual([w.elem.charges, w.elem.asked], [ELEMENTS.charges, false]);
});

test('導電：水裡的一般怪物 25%、菁英 12% 並停住；乾地上與飄在空中的不受影響；玩家在水裡扣 8%', () => {
  const w = flood(inRoom());
  w.elem.asked = true;
  const list = [put(w, 0), put(w, 1, { elite: true }), put(w, 3.1), put(w, 0.5, {}, 'wraith')];
  for (const m of list) Object.assign(m, { hp: 1000, maxHp: 1000, stun: ELEMENTS.warn + 0.05 });
  useDevice(w, 'bolt');
  run(w, 0.1);
  assert.ok(w.elem.warn > 0.6, '先有預警');
  assert.equal(list[0].hp, 1000);
  Object.assign(w.player, { x: w.floor.elem.ice.x, y: w.floor.elem.ice.y + 1.5, hp: w.player.maxHp });
  run(w, ELEMENTS.warn - 0.1 + DT);
  assert.deepEqual(list.map((m) => m.hp), [750, 880, 1000, 1000]);
  assert.ok(list[0].stun > 1.4 && list[1].stun > 1.4 && list[2].stun < 0.1);
  assert.equal(w.player.maxHp - w.player.hp, Math.round(w.player.maxHp * ELEMENTS.self));
});

test('玩家不會被電倒：HP 再少也至少剩 1；剛關閉題目卡的不受傷時間照樣保留', () => {
  for (const hp of [1, 2, 3, 20]) {
    const w = flood(inRoom());
    w.elem.asked = true;
    put(w, 0);
    Object.assign(w.player, { x: w.floor.elem.ice.x, hp });
    useDevice(w, 'bolt');
    run(w, 1);
    assert.ok(w.player.hp >= 1 && w.player.hp <= hp);
    assert.ok(!w.events.some((e) => e.type === 'dead'));
  }
});

test('預測：每趟只問一次，等待時世界停住；答對停 3 秒、答錯或跳過停 1.5 秒，答錯分成漏選與多選', () => {
  const cases = [['right', '', (wet) => wet, 3], ['wrong', 'missed', (wet) => wet.slice(1), 1.5], ['wrong', 'extra', (wet, all) => all, 1.5], ['', '', () => null, 1.5]];
  for (const [pred, why, choose, stun] of cases) {
    const w = flood(inRoom());
    const list = [put(w, 0), put(w, 1), put(w, 3.1)];
    for (const m of list) Object.assign(m, { hp: 1000, maxHp: 1000 });
    useDevice(w, 'bolt');
    run(w, DT);
    assert.equal(w.elem.ask.length, 3);
    const { elapsed } = w;
    run(w, 2);
    assert.equal(w.elapsed, elapsed, '世界停住');
    for (const m of list) m.stun = 0;
    const at = w.elem.ask.map((id) => list.find((m) => m.id === id));
    const wet = at.map((m, k) => (conducts(w, m) ? k : -1)).filter((k) => k >= 0);
    assert.equal(wet.length, 2);
    w.events.length = 0;
    assert.ok(answerElement(w, choose(wet, [0, 1, 2])));
    assert.equal(answerElement(w, wet), false, '不能重複回答');
    assert.ok(w.player.invuln >= 1);
    if (!pred) for (const m of list) m.stun = ELEMENTS.askWarn;
    run(w, ELEMENTS.askWarn + DT);
    const shock = w.events.find((e) => e.type === 'elem-shock');
    assert.deepEqual([shock.hit, shock.pred, shock.why], [2, pred, why]);
    assert.ok(Math.abs(list[0].stun - stun) < 0.1, `停住 ${list[0].stun}`);
    // 第 2 次不再問。
    useDevice(w, 'bolt');
    run(w, DT);
    assert.equal(w.elem.ask, null);
    assert.ok(w.elem.warn > 0);
    w.loadFloor(1);
    assert.ok(w.elem.asked && w.elem.charges === ELEMENTS.charges, '下一層機關重置，但預測不再問');
  }
});

test('以畫出來的腳判斷是否在水裡；預測題不列入壓在邊線上的怪物，水裡只剩這種時不出題也不用掉提問', () => {
  /** 建立有水窪的房間，把怪物的腳放在離水窪中心指定的位置，敲響雷水晶。 */
  const ask = (...spots) => {
    const w = flood(inRoom());
    const { ice } = w.floor.elem;
    const list = spots.map(([type, dx, dy]) => {
      const m = put(w, 0, {}, type);
      const { y } = feet(m);
      return Object.assign(m, { x: ice.x + dx, y: ice.y + dy - (y - m.y) });
    });
    useDevice(w, 'bolt');
    run(w, DT);
    return [w, list];
  };
  const { r, edge } = ELEMENTS;
  for (const type of ['yeti', 'skeleton', 'iceWolf']) {
    const [w, list] = ask([type, 0, 0], [type, 0, r + 0.05], [type, 0, -(r - 0.05)], [type, r - edge - 0.05, 0]);
    assert.deepEqual(w.elem.ask, [list[0].id, list[3].id], `${type} 壓線的不列入`);
    assert.deepEqual(list.map((m) => conducts(w, m)), [true, false, true, true], `${type} 依腳判斷`);
  }
  const [w] = ask(['skeleton', 0, r - 0.05]);
  assert.deepEqual([w.elem.ask, w.elem.asked, w.elem.warn > 0], [null, false, true]);
});

test('預測後到放電前，怪物不會被打退或互相推開', () => {
  const w = flood(inRoom());
  const m = put(w, 0);
  put(w, 1);
  Object.assign(m, { hp: 1000, maxHp: 1000 });
  useDevice(w, 'bolt');
  run(w, DT);
  answerElement(w, [0, 1]);
  const { x, y } = m;
  w.hitMonster(m, 1, { x: 1, y: 0 });
  w.spawnMonster('skeleton', x + 0.1, y).stun = 9;
  run(w, 0.5);
  assert.deepEqual([m.x, m.y], [x, y]);
});

test('敲中雷水晶的同一瞬間怪物倒下：不會問、也不會用掉次數', () => {
  const w = flood(inRoom());
  const m = put(w, 0);
  useDevice(w, 'bolt');
  w.killMonster(m);
  run(w, DT);
  assert.deepEqual([w.elem.ask, w.elem.asked, w.elem.charges], [null, false, ELEMENTS.charges]);
});

test('中途存檔：融化中、水窪、剩餘次數、等待預測、預警、預測結果與怪物停住都會恢復，不能重複使用或重抽', () => {
  let w = inRoom();
  useDevice(w, 'fire');
  run(w, 0.5);
  w = reload(w);
  assert.ok(w.elem.fire && w.elem.melt > 0.5 && !w.elem.water);
  assert.equal(useDevice(w, 'fire'), false);
  run(w, 1);
  for (const dx of [0, 1, 3.1]) Object.assign(put(w, dx), { hp: 1000, maxHp: 1000 });
  w = reload(w);
  assert.ok(w.elem.water);
  useDevice(w, 'bolt');
  run(w, DT);
  const places = (o) => o.elem.ask.map((id) => o.monsters.find((m) => m.id === id)).map((m) => [m.x, m.y]);
  const before = places(w);
  for (let k = 0; k < 3; k++) {
    w = reload(w);
    assert.deepEqual(places(w), before, '同一組怪物');
    assert.deepEqual([w.elem.asked, w.elem.charges], [true, ELEMENTS.charges - 1]);
    const { elapsed } = w;
    run(w, 1);
    assert.equal(w.elapsed, elapsed);
  }
  const wet = w.elem.ask.map((id, k) => (conducts(w, w.monsters.find((m) => m.id === id)) ? k : -1)).filter((k) => k >= 0);
  answerElement(w, wet);
  run(w, 0.3);
  w = reload(w);
  assert.equal(w.elem.pred, 'right');
  assert.ok(w.elem.warn > 0.5 && w.elem.ask === null);
  assert.equal(answerElement(w, []), false, '不能改答案');
  w.monsters.forEach((m) => { m.stun = Math.min(m.stun, 1); });
  run(w, w.elem.warn + DT);
  w = reload(w);
  assert.ok(w.monsters[0].stun > 2.8, '停住時間');
  assert.equal(w.elem.warn, 0);
  assert.deepEqual(w.monsters.map((m) => m.hp).sort(), [1000, 750, 750].sort());
  useDevice(w, 'bolt');
  run(w, 1);
  w = reload(w);
  assert.equal(w.elem.charges, 0);
  assert.equal(readyDevices(w).length, 0, '用完就沒有了');
});

test('加入之前的存檔：這一層的怪物、寶箱與地圖不變，也沒有機關房；下一層起才會出現', () => {
  const seed = Array.from({ length: 200 }, (_, k) => k + 1).find((s) => [0, 1].every((floor) => generateFloor({ seed: s + floor * 1009, area: 'hard', depth: 1, floor }).elem));
  const old = new World(newCharacter('warrior', 'a'), { area: 'hard', depth: 1, seed, elem: false }, seededRng(1));
  const w = reload(old, (s) => {
    delete s.elem;
    for (const m of s.monsters) delete m.stun;
  });
  assert.equal(elementRoom(w), null);
  const place = (list) => list.map((o) => [o.x, o.y]);
  assert.deepEqual(place(w.monsters), place(old.monsters));
  assert.deepEqual(place(w.chests), place(old.chests));
  assert.deepEqual(w.floor.tiles, old.floor.tiles);
  assert.equal(elementRoom(reload(w)), null, '再存一次也不會冒出來');
  w.nextFloor();
  assert.ok(elementRoom(w));
});

test('損壞的機關資料不會卡住：題目壞掉就照常放電，數值限制在範圍內', () => {
  const base = flood(inRoom());
  put(base, 0);
  const bad = reload(base, (s) => { Object.assign(s.elem, { ask: [99, 'x'], charges: 1e9, warn: -5, total: NaN, pred: 'zzz' }); });
  assert.deepEqual([bad.elem.ask, bad.elem.charges, bad.elem.pred], [null, ELEMENTS.charges, '']);
  assert.ok(bad.elem.warn > 0);
  run(bad, 2);
  assert.equal(bad.elem.warn, 0);
  for (const elem of [null, 5, 'x', []]) assert.ok(reload(base, (s) => { s.elem = elem; }).elem);
});

test('Boss 層沒有機關房；進房判定與水窪判定和畫面一致', () => {
  const w = inRoom();
  assert.ok(inElementRoom(w) && !inWater(w, w.player));
  flood(w);
  const { ice, r } = w.floor.elem;
  assert.ok(inWater(w, { x: ice.x, y: ice.y + r - 0.01 }) && !inWater(w, { x: ice.x, y: ice.y + r + 0.01 }));
  w.loadFloor(FLOORS);
  assert.equal(elementRoom(w), null);
});
