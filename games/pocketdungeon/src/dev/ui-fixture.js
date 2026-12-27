// 介面檢查頁的測試資料：以遊戲本身的規則產生裝備、角色與探險，涵蓋長名稱、各稀有度、長背包與紅點。

import * as store from '../js/storage.js';
import { makeItem, seededRng } from '../js/pd/rules.js';
import { AREA_KEYS, CRAFT, MATERIALS } from '../js/pd/data.js';
import { SKILLS } from '../js/pd/skills.js';
import { World } from '../js/pd/world.js';
import { newShared } from '../js/pd/village.js';
import { TIPS } from '../js/pd/tips.js';
import { CODEX_TYPES, newCodex } from '../js/pd/codex.js';
import { CODEX_PAGES } from '../js/pd/codexData.js';

/** 固定種子，新舊版的資料才會相同。 */
const rng = seededRng(20261227);

/**
 * 產生一件裝備並指定強化與寶石。
 * @param {string} slot 部位。
 * @param {number} level 裝備等級。
 * @param {number} rarity 稀有度。
 * @param {object} [more] type、variant、enhance、gems。
 * @returns {object} 裝備。
 */
function item(slot, level, rarity, { type, variant, enhance = 0, gems = [] } = {}) {
  const it = makeItem({ slot, cls: 'warrior', level, rarity, type, variant }, rng);
  return Object.assign(it, { id: `demo${Math.floor(rng() * 1e12).toString(36)}`, enhance, gems });
}

/**
 * 建立一個已經玩過一段時間的角色。
 * @param {string} cls 職業。
 * @param {string} name 名稱。
 * @param {object} data 其他欄位。
 * @returns {object} 角色。
 */
const hero = (cls, name, data) => Object.assign(store.newCharacter(cls, name), data);

/**
 * 解鎖到某個區域與深度。
 * @param {number} n 區域序號。
 * @param {number} depth 最後一個區域的深度。
 * @returns {Record<string, number>} 解鎖資料。
 */
const unlocked = (n, depth) => Object.fromEntries(AREA_KEYS.slice(0, n + 1).map((k, i) => [k, i === n ? depth : 5]));

/** @returns {object} 主要的示範角色：名稱最長、裝備齊全、背包有 40 多格。 */
function warrior() {
  const ch = hero('warrior', '勇敢的紅披風隊長', { level: 38, rebirth: 1, gold: 128650, unlocked: unlocked(6, 3), bagSize: 60, bagExpand: 2, potions: 12, cures: 6, scroll: 1 });
  ch.equipped = {
    weapon: item('weapon', 36, 2, { type: '劍', variant: 'flamberge', enhance: 7, gems: ['atk-3', 'leech-2'] }),
    offhand: item('offhand', 34, 2, { variant: 'lionShield', enhance: 4 }),
    helmet: item('helmet', 30, 1, { variant: 'hornHelm', enhance: 2 }),
    armor: item('armor', 35, 3, { variant: 'knightPlate', enhance: 5 }),
    boots: item('boots', 28, 0, { variant: 'strawSandals' }),
    acc1: item('accessory', 33, 2, { variant: 'luckyEarring' }),
    acc2: item('accessory', 26, 1, { variant: 'guardBrooch' }),
  };
  ch.bag = [
    item('weapon', 38, 3, { type: '劍', variant: 'runeblade', enhance: 10 }), item('helmet', 37, 2, { variant: 'greatHelm' }), item('boots', 38, 3, { variant: 'wingBoots', enhance: 3 }),
    item('weapon', 36, 2, { type: '斧', variant: 'crescentAxe' }), item('armor', 33, 2, { variant: 'scaleMail' }), item('accessory', 36, 3, { variant: 'lifeNecklace' }),
    item('offhand', 31, 1, { variant: 'towerShield' }), item('weapon', 30, 1, { type: '斧', variant: 'warHammer' }), item('helmet', 29, 0), item('armor', 27, 0),
    item('boots', 30, 1, { variant: 'furBoots' }), item('accessory', 29, 1, { variant: 'sageBadge' }), item('weapon', 28, 0, { type: '劍' }), item('offhand', 26, 0),
  ];
  ch.mats = Object.fromEntries(MATERIALS.map((m, i) => [m.key, [1284, 356, 72, 9][i] || 3]));
  ch.books = Object.fromEntries(CRAFT.books.slice(0, 5).map((b, i) => [b, 14 - i * 2]));
  const books = Object.keys(SKILLS).filter((id) => SKILLS[id].rarity !== undefined);
  /** 某個稀有度的技能書。 */
  const by = (r) => books.filter((id) => SKILLS[id].rarity === r);
  ch.gifts = { 1: 3, 2: 2, 4: 1 };
  ch.shards = { [by(0)[0]]: 2, [by(1)[0]]: 4, [by(2)[0]]: 10, [by(3)[0]]: 6 };
  ch.skillBooks = { [by(1)[1]]: 1, [by(3)[1]]: 1 };
  ch.tickets = { 1: 24, 2: 8, 3: 5 };
  ch.clears = Object.fromEntries(AREA_KEYS.slice(0, 7).flatMap((a, i) => [1, 2, 3, 4, 5].filter((d) => i < 6 || d < 3).map((d) => [`${a}-${d}`, 1 + ((i * 3 + d) % 7)])));
  Object.assign(ch.stats, { runs: 42, kills: 1893, playMs: 15480000, maxHit: 1320, legends: 11, deaths: 6 });
  ch.gems = { 'atk-1': 8, 'atk-3': 1, 'hp-2': 2, 'shield-1': 1 };
  return ch;
}

/**
 * 依測試狀態改動主要角色：empty 沒有裝備與道具、rebirth 可以轉職且有技能點、full 每格都是傳說長名稱且背包 60 件以上。
 * @param {object} ch 角色。
 * @param {string} state 狀態。
 */
function applyState(ch, state) {
  if (state === 'empty') {
    ch.equipped = Object.fromEntries(Object.keys(ch.equipped).map((k) => [k, null]));
    Object.assign(ch, { bag: [], mats: {}, books: {}, gifts: {}, shards: {}, skillBooks: {}, gems: {}, tickets: {}, potions: 0, cures: 0, scroll: 0, bagExpand: 0, gold: 0 });
  }
  // 可以轉職，有技能點與技能書技能，沒有裝上技能。
  if (state === 'rebirth') {
    const books = Object.keys(SKILLS).filter((id) => SKILLS[id].rarity !== undefined);
    Object.assign(ch, { level: 40, potions: 3, cures: 1, tickets: { 5: 2 } });
    ch.skills.learned = [books[0], books[5], books[9]];
    for (const id of ch.skills.learned) ch.skills.lv[id] = 1;
  }
  if (state === 'full') {
    const all = [['weapon', '劍'], ['offhand'], ['helmet'], ['armor'], ['boots'], ['accessory'], ['weapon', '斧']];
    ch.bagSize = 90;
    for (let k = 0; ch.bag.length < 66; k++) {
      const [slot, type] = all[k % all.length];
      ch.bag.push(item(slot, 20 + (k % 19), k % 4, { type, enhance: k % 11 }));
    }
    for (const it of Object.values(ch.equipped)) Object.assign(it, { rarity: 3, enhance: 10, gems: ['atk-5', 'leech-5'] });
  }
}

/**
 * 寫入測試存檔。
 * @param {{run: boolean, state: string, tips: boolean, theme: string}} options 是否有進行中的探險、角色狀態、是否顯示新手提示與主題。
 * @returns {Promise<void>}
 */
export async function seed({ run, state, tips, theme }) {
  await store.openDb();
  localStorage.setItem('games.portal', '/');
  localStorage.setItem('pocketdungeon.settings', JSON.stringify({ ...store.loadSettings(), theme }));
  if (state === 'new') return;
  if (!tips) localStorage.setItem('pocketdungeon.tips', JSON.stringify([...TIPS.map((t) => t.id), 'tutorial', 'elem', 'read', 'break']));
  localStorage.setItem('games.rewards', JSON.stringify([['idiom', '中等 第一次過關', 2], ['science', '困難 第一次全對', 4], ['olympiad', '簡單 第一次過關', 1]].map(([game, label, tier], i) => ({ id: `${game}:demo${i}:clear`, game, type: 'clear', tier, label, at: 1798300000000 }))));
  // 研究冊：各種印章數都有，並留一題還沒回答。
  const ask = CODEX_TYPES[1];
  await store.saveCodex({ ...newCodex(), kills: Object.fromEntries(CODEX_TYPES.slice(0, 9).map((t, i) => [t, i < 5 ? 40 - i : 6])), read: CODEX_TYPES.slice(0, 4), done: [CODEX_TYPES[0], CODEX_TYPES[2]], quiz: { type: ask, q: 0, order: CODEX_PAGES[ask].asks[0].options.map((_, k) => k), later: true } });
  const main = warrior();
  applyState(main, state);
  const others = [
    hero('archer', '小葉子', { level: 24, gold: 8420, unlocked: unlocked(4, 2) }),
    hero('mage', '星星法師', { level: 50, rebirth: 2, gold: 965300, unlocked: unlocked(10, 5) }),
    hero('knight', '圓桌騎士阿光', { level: 9, gold: 730, unlocked: unlocked(1, 1) }),
  ];
  for (const ch of others) await store.saveProgress(ch, null);
  let saved = null;
  if (run) {
    const world = new World(main, { area: AREA_KEYS[6], depth: 3, seed: 77, floor: 3, potions: 6, scroll: 1, cures: 3 }, rng);
    world.elapsed = 437;
    saved = { charId: 'warrior', snap: world.snapshot() };
  }
  if (state === 'shared') {
    const shared = { ...newShared(), gold: 3200, items: main.bag.splice(6, 4) };
    shared.stacks.mats = { ...main.mats };
    await store.saveShared(main, shared);
  }
  await store.saveProgress(main, saved);
}

/**
 * 填入這趟的累計數字。
 * @param {World} world 探險。
 * @param {object[]} items 途中撿到的裝備。
 */
function fillLoot(world, items) {
  Object.assign(world.loot, { gold: 3860, xp: 5240, kills: 63, damageTaken: 418, levelsGained: 1, gems: ['atk-2', 'ward-1', 'atk-2'], stones: { enhance: 5, upgrade: 3 } });
  world.ch.bag.push(...items);
  world.loot.items.push(...items);
  world.ch.gold += 3860;
}

/**
 * 讓目前的探險以打倒 Boss 結束：剩下的掉落物由遊戲自動撿起，結算走正式流程。
 * @param {World} world 探險。
 */
export function winRun(world) {
  fillLoot(world, [item('accessory', 38, 1, { variant: 'powerBand' }), item('armor', 38, 0)]);
  world.monsters = [];
  world.bossDefeated = true;
  world.portalOpen = true;
  // 放在離角色幾格外，才會由「離開時自動撿起」收走。
  const { x, y } = { x: world.player.x + 4, y: world.player.y - 4 };
  world.pickups.push({ kind: 'item', item: item('weapon', 40, 3, { type: '劍', variant: 'broadsword' }), x, y }, { kind: 'item', item: item('helmet', 39, 2, { variant: 'hornHelm' }), x, y }, { kind: 'gold', amount: 312, x, y });
  world.found.met.push('slime');
  world.events.push({ type: 'victory' });
}

/**
 * 讓目前的探險以倒下結束。
 * @param {World} world 探險。
 */
export function loseRun(world) {
  fillLoot(world, [item('accessory', 38, 1, { variant: 'powerBand' })]);
  world.events.push({ type: 'dead' });
}
