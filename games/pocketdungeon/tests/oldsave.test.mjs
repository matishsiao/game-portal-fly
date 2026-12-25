// 舊存檔讀取與升級的測試：各個版本留下來的角色、共用倉庫、領取紀錄都要能讀取，裝備、金幣、入場卷與禮包不能減少。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAll, saveProgress, saveClaimed, newCharacter, loadRewards } from '../src/js/storage.js';
import { CLASSES, TICKET, STONES } from '../src/js/pd/data.js';
import { characterStats } from '../src/js/pd/rules.js';

/**
 * 建立一件舊格式的裝備（只有當時就有的欄位）。
 * @param {string} id 代碼。
 * @param {string} slot 部位。
 * @param {string} type 類型。
 * @param {object} stats 屬性。
 * @param {object} [extra] 其他欄位。
 * @returns {object} 裝備。
 */
const item = (id, slot, type, stats, extra = {}) => ({ id, slot, type, name: `舊${type}`, level: 12, rarity: 2, enhance: 4, stats, ...extra });

/** 最早版本的角色：裝備欄只有武器、防具、飾品；沒有技能、寶石、材料、家園與入場卷。 */
const FIRST = {
  id: 'warrior', cls: 'warrior', name: '老戰士', level: 17, xp: 321, gold: 4567,
  equipped: { weapon: item('w1', 'weapon', '劍', { atk: 30 }), armor: item('a1', 'armor', '鎧甲', { def: 20, hp: 40 }), accessory: item('c1', 'accessory', '飾品', { spd: 9 }, { enhance: 0 }) },
  bag: [item('b1', 'helmet', '頭盔', { def: 8 })], potions: 7, scroll: 1, unlocked: { easy: 5, medium: 3, hard: 1 },
  shop: null, created: 1, stats: { playMs: 9, kills: 8, maxHit: 7, legends: 1, deaths: 2, runs: 20 },
};

/** 上線前最後一版的角色：已有全部欄位，貨幣與道具都有數量。 */
const LATEST = {
  ...newCharacter('thief', '小賊'), level: 28, gold: 98765, rebirth: 1, potions: 321, cures: 45, gems: { 'atk-3': 2 }, mats: { iron: 12 }, books: { weapon: 2 },
  gifts: { 1: 3, 5: 1 }, shards: {}, tickets: { 1: 18, 2: 7, 3: 1 }, stones: { enhance: 77, upgrade: 5 }, clears: { 'grass-1': 9 }, unlocked: { grass: 5, easy: 2 },
  equipped: { weapon: null, offhand: null, helmet: null, armor: null, boots: null, acc1: null, acc2: null },
};

test('最早版本的角色：等級、金幣、裝備、背包都保留，缺少的欄位補上', async () => {
  await saveProgress(structuredClone(FIRST));
  const { characters, problems } = await loadAll();
  assert.deepEqual(problems, []);
  const ch = characters.get('warrior');
  for (const k of ['name', 'level', 'xp', 'gold', 'potions', 'scroll', 'stats']) assert.deepEqual(ch[k], FIRST[k], k);
  assert.deepEqual(ch.equipped.weapon, FIRST.equipped.weapon);
  assert.deepEqual(ch.equipped.armor, FIRST.equipped.armor);
  assert.deepEqual(ch.equipped.acc1, FIRST.equipped.accessory, '飾品移到飾品 1');
  assert.deepEqual(ch.bag, FIRST.bag);
  for (const [k, d] of Object.entries(FIRST.unlocked)) assert.ok(ch.unlocked[k] >= d, `${k} 維持解鎖`);
  assert.equal(ch.tickets[1], TICKET.start);
  assert.deepEqual(ch.stones, STONES.start);
  assert.ok(characterStats(ch.cls, ch.level, Object.values(ch.equipped)).atk > 0);
});

test('上線前一版的角色：貨幣、入場卷、禮包、強化石與空的武器欄原封不動，重複讀取結果相同', async () => {
  await saveProgress(structuredClone(LATEST));
  const first = (await loadAll()).characters.get('thief');
  for (const k of Object.keys(LATEST)) if (k !== 'home') assert.deepEqual(first[k], LATEST[k], k);
  await saveProgress(first);
  assert.deepEqual((await loadAll()).characters.get('thief'), first);
  // 職業數值調整只會讓舊角色變強，不會變弱。
  assert.ok(CLASSES.thief.base.hp >= 95 && CLASSES.thief.base.def >= 5);
});

test('領取紀錄保留：已領的不會再出現一次，沒領的舊每日練習仍是 3 張', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  store.set('games.rewards', JSON.stringify([
    { id: 'idiom:easy:clear', game: 'idiom', type: 'clear', tier: 1, label: 'a', at: 1 },
    { id: 'daily:2026-12-20', game: 'idiom', type: 'daily', tier: 1, label: 'b', at: 2 },
  ]));
  await saveClaimed(structuredClone(LATEST), { claimed: ['idiom:easy:clear'], at: { 'idiom:easy:clear': 5 }, claimedAt: { 'idiom:easy:clear': 5 }, cleared: 0 });
  const { claimed } = await loadAll();
  assert.deepEqual(claimed, ['idiom:easy:clear']);
  const pending = loadRewards().filter((r) => !claimed.includes(r.id));
  assert.deepEqual(pending.map((r) => [r.id, r.tickets]), [['daily:2026-12-20', 3]]);
  delete globalThis.localStorage;
});
