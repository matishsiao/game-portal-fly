// 打倒 Boss 後離開 Boss 房自動撿起掉落物的測試：每種掉落物與親手撿的所得一致、每種離開方式、背包滿、撿過一部分、重複離開、存檔重開、舊存檔、Boss 未倒下。
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/js/pd/world.js';
import { seededRng, sellPrice } from '../src/js/pd/rules.js';
import { settleRun, skillBookPrice, bagUsed, bagLimit } from '../src/js/pd/village.js';
import { sweptText } from '../src/js/pd/sweep.js';
import { bookSkillIds, SKILLS } from '../src/js/pd/skills.js';
import { newCharacter, saveProgress, loadAll } from '../src/js/storage.js';
import { BREAK, LIMITS, FLOORS, STONES, MAT_DROP, CRAFT } from '../src/js/pd/data.js';
import { HOME_MAX, HOME_SHOP, HOME_ITEMS } from '../src/js/pd/homeData.js';

const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false };
/** 測試用角色的樣板：複製同一份，才能逐欄比較。 */
const BASE = { warrior: newCharacter('warrior', '測試'), mage: newCharacter('mage', '測試') };
/** 新角色還沒學會的家具製作書。 */
const RECIPE = Object.keys(HOME_ITEMS).find((k) => HOME_ITEMS[k].rarity === 1 && !BASE.warrior.home.recipes.includes(k));
/** 傳說與普通的技能書各一。 */
const [LEGEND, COMMON] = [3, 0].map((r) => bookSkillIds().find((id) => (SKILLS[id].rarity || 0) === r));

/**
 * 建立測試用的裝備。
 * @param {string} id 代碼。
 * @param {number} rarity 稀有度。
 * @returns {object} 裝備。
 */
const gear = (id, rarity) => ({ id, slot: 'armor', type: '鎧甲', level: 5, rarity, enhance: 0, stats: { def: 3, hp: 5 }, name: `鎧甲${id}`, gems: [] });

/** 所有種類的掉落物各一（與 world.js 的 addPickup 相同格式）。 */
const KINDS = {
  gold: { kind: 'gold', amount: 123 },
  bagExpand: { kind: 'bagExpand' },
  skillBook: { kind: 'skillBook', skill: LEGEND },
  mat: { kind: 'mat', mat: 'iron', n: 3 },
  homeMat: { kind: 'homeMat', mat: 'wood', n: 4 },
  recipe: { kind: 'recipe', recipe: RECIPE },
  meat: { kind: 'meat', n: 2 },
  seed: { kind: 'seed', seed: 'hay' },
  book: { kind: 'book', slot: 'weapon' },
  potion: { kind: 'potion' },
  stone: { kind: 'stone', stone: 'enhance', n: 2 },
  upgrade: { kind: 'stone', stone: 'upgrade', n: 1 },
  cure: { kind: 'cure' },
  item: { kind: 'item', item: gear('drop', 2) },
  gem: { kind: 'gem', gem: 'atk-3' },
};

/**
 * 打倒 Boss：先當作三條血的破綻題都答過了，傷害才不會停在這條血的底部（破綻的規則見 break.test.mjs）。
 * @param {World} w 探險。
 */
function slay(w) {
  w.brk.count = BREAK.bars;
  w.hitMonster(w.boss(), 1e8);
}

/**
 * 建立站在 Boss 房的探險；down 為 true 時 Boss 已被打倒，地上留著真正的掉落物與寶箱。
 * @param {number} [seed=1] 亂數種子。
 * @param {boolean} [down=true] Boss 是否已倒下。
 * @returns {World} 探險。
 */
function bossRoom(seed = 1, down = true) {
  const w = new World(structuredClone(BASE.warrior), { area: 'grass', depth: 2, seed: 7, floor: FLOORS, potions: 3, scroll: 1, cures: 1 }, seededRng(seed));
  if (down) slay(w);
  w.events = [];
  return w;
}

/**
 * 清空地上的東西，只放指定的掉落物（離玩家很遠，不會剛好碰到）。
 * @param {World} w 探險。
 * @param {object[]} list 掉落物。
 * @returns {World} 同一個探險。
 */
function only(w, list) {
  w.pickups = [];
  w.chests = [];
  const { x, y } = w.floor.portal;
  list.forEach((it, k) => w.addPickup({ ...structuredClone(it), x: x + 2 + (k % 4), y: y + 1 + Math.floor(k / 4), t: 0 }));
  w.player.x = x - 2;
  w.player.y = y;
  return w;
}

/**
 * 親手撿完：走到每個寶箱與掉落物上，用一般的更新撿起。
 * @param {World} w 探險。
 */
function byHand(w) {
  for (let guard = 0; guard < 200; guard++) {
    const goal = w.chests.find((c) => !c.opened) || w.pickups[0];
    if (!goal) return;
    [w.player.x, w.player.y] = [goal.x, goal.y];
    w.updatePickups(0.35);
  }
  assert.fail('撿不完');
}

/**
 * 可以比較的所得：角色與本趟紀錄（裝備代碼是隨機的，不比；背包順序不比）。
 * @param {World} w 探險。
 * @returns {object} 所得。
 */
function gains(w) {
  const plain = JSON.parse(JSON.stringify({ ch: w.ch, loot: w.loot, potions: w.player.potions, cures: w.player.cures }));
  const sorted = (list) => list.map((i) => JSON.stringify({ ...i, id: '' })).sort();
  plain.ch.bag = sorted(plain.ch.bag);
  plain.loot.items = sorted(plain.loot.items);
  plain.loot.gems.sort();
  return plain;
}

test('每種掉落物：自動撿起與親手撿的所得完全相同', () => {
  for (const [key, it] of Object.entries(KINDS)) {
    const hand = only(bossRoom(), [it]);
    byHand(hand);
    const auto = only(bossRoom(), [it]);
    const before = gains(auto);
    auto.collectAll();
    assert.deepEqual(gains(auto), gains(hand), key);
    assert.notDeepEqual(gains(auto), before, `${key} 有入帳`);
    assert.equal(auto.pickups.length, 0);
    assert.equal(auto.swept.length, 1);
    assert.ok(sweptText(auto.swept).startsWith('自動撿起：'), key);
  }
});

test('真正的 Boss 掉落與寶箱（含進化 Boss）：自動撿起與親手撿一致', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const make = () => {
      const w = new World(structuredClone(BASE.mage), { area: 'demon', depth: 3, seed, floor: FLOORS, evo: seed % 3 === 0 }, seededRng(seed));
      slay(w);
      return w;
    };
    const [hand, auto] = [make(), make()];
    byHand(hand);
    auto.collectAll();
    assert.deepEqual(gains(auto), gains(hand), `種子 ${seed}`);
  }
});

test('達到上限時：自動與親手撿一致，多的換成金幣，不會消失', () => {
  const fill = (w) => {
    const ch = w.ch;
    ch.mats = { iron: LIMITS.stack - 1 };
    ch.books = { weapon: LIMITS.stack };
    ch.skillBooks = { [LEGEND]: LIMITS.stack };
    ch.stones = { enhance: STONES.hold - 1, upgrade: STONES.hold };
    ch.home.mats.wood = HOME_MAX - 1;
    ch.home.produce.meat = HOME_MAX - 1;
    ch.home.seeds.hay = HOME_MAX;
    ch.home.recipes.push(RECIPE);
    [ch.potions, ch.cures, w.player.potions, w.player.cures] = [LIMITS.potionHold, LIMITS.cureHold, LIMITS.potions, LIMITS.cures];
    return w;
  };
  const list = Object.values(KINDS).filter((k) => !['gold', 'item', 'gem', 'bagExpand'].includes(k.kind));
  const [hand, auto] = [fill(only(bossRoom(), list)), fill(only(bossRoom(), list))];
  const start = auto.ch.gold;
  byHand(hand);
  auto.collectAll();
  assert.deepEqual(gains(auto), gains(hand));
  const want = MAT_DROP.matGold * (2 + 3 + 1 + 1) + skillBookPrice(LEGEND) + Math.round(CRAFT.bookPrice / 4)
    + Math.round(STONES.enhance.price / 4) + Math.round(STONES.upgrade.price / 4) + LIMITS.potionPrice / 2 + LIMITS.curePrice / 2 + HOME_SHOP.recipeSell[HOME_ITEMS[RECIPE].rarity];
  assert.equal(auto.ch.gold - start, want);
  assert.equal(auto.ch.mats.iron, LIMITS.stack);
  assert.match(sweptText(auto.swept), /換成金幣：/);
  for (const r of auto.swept) assert.ok(r.got + r.sold === (r.it.n || 1), r.name);
});

test('背包滿：裝備依現有規則賣出並寫在摘要；只剩一格時留下最稀有的', () => {
  const w = only(bossRoom(), [{ kind: 'item', item: gear('普', 0) }, KINDS.mat, { kind: 'skillBook', skill: COMMON }, { kind: 'item', item: gear('傳', 3) }]);
  w.ch.bag = Array.from({ length: bagLimit(w.ch) - 1 }, (_, i) => gear(`x${i}`, 0));
  const gold = w.ch.gold;
  w.collectAll();
  assert.equal(bagUsed(w.ch), bagLimit(w.ch));
  assert.ok(w.ch.bag.some((i) => i.id === '傳'));
  assert.equal(w.ch.gold - gold, sellPrice(gear('普', 0)) + skillBookPrice(COMMON) + MAT_DROP.matGold * 3);
  assert.equal(w.loot.gold, w.ch.gold - gold);
  const text = sweptText(w.swept);
  assert.match(text, /^自動撿起：裝備 1。放不下或已學過，換成金幣：/);
  for (const name of ['鎧甲普', SKILLS[COMMON].name, '鐵屑 ×3', `+${w.ch.gold - gold}G`]) assert.ok(text.includes(name), name);
});

test('每種離開方式都撿起：傳送點、回城卷軸、放棄（含首頁放棄另一個角色）；倒下不撿', () => {
  for (const result of ['victory', 'recall', 'abandon', 'dead']) {
    const w = only(bossRoom(), Object.values(KINDS));
    if (result === 'victory') {
      [w.player.x, w.player.y] = [w.floor.portal.x, w.floor.portal.y];
      w.update(1 / 60, IDLE);
      assert.deepEqual(w.events.map((e) => e.type), ['victory'], '不逐一跳訊息');
    }
    if (result === 'dead') w.player.hp = 0;
    const r = settleRun(w.ch, w, result);
    const swept = result !== 'dead';
    assert.equal(w.pickups.length, swept ? 0 : Object.keys(KINDS).length, result);
    assert.equal(r.items.length, swept ? 1 : 0, result);
    assert.equal(r.gems.length, swept ? 1 : 0, result);
    assert.equal(sweptText(w.swept) !== '', swept, result);
    // 金幣照原本的規則：放棄失去一半，其他全留。
    if (swept) assert.equal(r.gold, result === 'abandon' ? 62 : 123, result);
  }
});

test('Boss 還沒倒下、復活成進化 Boss、一般樓層：放棄或回城都不撿，也不開寶箱', () => {
  const alive = only(bossRoom(1, false), [KINDS.gold, KINDS.item]);
  const evolving = bossRoom(1, false);
  evolving.ch.clears = { 'grass-2': 5 };
  evolving.rng = () => 0.1;
  slay(evolving);
  assert.ok(evolving.boss().evolved);
  const floor = new World(newCharacter('thief', ''), { area: 'grass', depth: 1, seed: 7, floor: 0 }, seededRng(1));
  floor.addPickup({ ...KINDS.gold, x: floor.player.x + 3, y: floor.player.y, t: 0 });
  for (const w of [alive, evolving, floor]) {
    for (const result of ['recall', 'abandon']) {
      const [n, gold, chests] = [w.pickups.length, w.ch.gold, w.chests.filter((c) => c.opened).length];
      assert.ok(n > 0);
      settleRun(w.ch, w, result);
      assert.deepEqual([w.pickups.length, w.ch.gold, w.chests.filter((c) => c.opened).length], [n, gold, chests]);
      assert.equal(sweptText(w.swept), '');
    }
  }
});

test('已撿一部分：只撿剩下的，總所得與全部親手撿相同；沒有剩餘時沒有摘要', () => {
  const list = Object.values(KINDS);
  const all = only(bossRoom(), list);
  byHand(all);
  const some = only(bossRoom(), list);
  for (let k = 0; k < 5; k++) {
    const it = some.pickups[0];
    [some.player.x, some.player.y] = [it.x, it.y];
    some.updatePickups(0.35);
  }
  const left = some.pickups.length;
  assert.ok(left > 0 && left < list.length);
  some.collectAll();
  assert.equal(some.swept.length, left);
  assert.deepEqual(gains(some), gains(all));
  all.collectAll();
  assert.deepEqual(all.swept, []);
  assert.equal(sweptText(all.swept), '');
});

test('連續離開：重複觸發不會重複領', () => {
  const w = bossRoom(5);
  [w.player.x, w.player.y] = [w.floor.portal.x, w.floor.portal.y];
  w.update(1 / 60, IDLE);
  const once = gains(w);
  const swept = w.swept.length;
  for (let k = 0; k < 5; k++) w.update(1 / 60, IDLE);
  w.collectAll();
  assert.equal(w.events.filter((e) => e.type === 'victory').length, 1);
  assert.deepEqual({ ...gains(w) }, once);
  assert.equal(w.swept.length, swept);
});

/**
 * 存檔後重新讀取探險（模擬關掉再開）。
 * @param {World} w 探險。
 * @returns {Promise<World>} 讀回的探險。
 */
async function reopen(w) {
  await saveProgress(w.ch, { charId: w.ch.id, snap: w.snapshot() });
  const { characters, run } = await loadAll();
  return World.restore(characters.get(run.charId), run.snap, seededRng(9));
}

test('離開途中關掉重開：撿之前存檔的重撿一次、撿之後存檔的不重複，結算後沒有探險', async () => {
  const base = only(bossRoom(), Object.values(KINDS));
  const early = await reopen(base);
  assert.equal(early.pickups.length, base.pickups.length);
  base.collectAll();
  const want = gains(base);
  early.collectAll();
  assert.deepEqual(gains(early), want, '撿之前存檔');
  const late = await reopen(base);
  late.collectAll();
  assert.deepEqual(gains(late), want, '撿之後存檔');
  assert.equal(sweptText(late.swept), '');
  settleRun(late.ch, late, 'victory');
  await saveProgress(late.ch, null);
  const { characters, run } = await loadAll();
  assert.equal(run, null);
  assert.equal(characters.get('warrior').gold, late.ch.gold);
});

test('更新前的存檔：Boss 已倒下、地上還有掉落物與沒開的寶箱，讀取後離開時全部撿起', async () => {
  for (const result of ['victory', 'abandon']) {
    const w = bossRoom(3);
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    // 更新前的快照沒有新欄位；確認這次沒有增加必要的欄位。
    assert.ok(!('swept' in snap));
    // 更早的版本也沒有這些欄位。
    for (const key of ['brk', 'altar', 'elem', 'found', 'meal', 'evo', 'evolvedDefeated']) delete snap[key];
    await saveProgress(w.ch, { charId: w.ch.id, snap });
    const { characters, run } = await loadAll();
    const old = World.restore(characters.get('warrior'), run.snap, seededRng(4));
    assert.ok(old.pickups.length > 3 && old.chests.some((c) => !c.opened));
    const r = settleRun(old.ch, old, result);
    assert.equal(old.pickups.length, 0);
    assert.ok(old.chests.every((c) => c.opened));
    // Boss 必掉 1 件，Boss 寶箱 1 件。
    assert.equal(r.items.length, 2);
    assert.ok(r.gems.length >= 1 && r.stones.enhance >= 2);
  }
});

test('摘要：依種類合併成一行，涵蓋每種掉落物', () => {
  const w = only(bossRoom(), Object.values(KINDS));
  w.collectAll();
  assert.equal(sweptText(w.swept), '自動撿起：裝備 1、寶石 1、技能書 1、製作書 2、擴充袋 1、石頭 3、材料 10、藥水 2、金幣 123G');
});
