// 「技能還沒用」提醒的單元測試：什麼時候提醒、同一批只在出發前提醒一次、紀錄會存檔，舊存檔與損壞的紀錄照常讀取。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAll, saveProgress, newCharacter, isValidCharacter } from '../src/js/storage.js';
import { World } from '../src/js/pd/world.js';
import { pendingTips } from '../src/js/pd/tips.js';
import { skillHint, departHint, markHinted } from '../src/js/pd/skillHint.js';
import { SKILLS, classSkills, classPassives, equipSkill, upgradeSkill, upgradePassive, resetSkills, skillLevel, skillPoints } from '../src/js/pd/skills.js';
import { rebirth } from '../src/js/pd/village.js';
import { gearedCharacter } from '../scripts/bot.mjs';

/**
 * 建立指定等級、從沒打開過技能頁的戰士。
 * @param {number} level 等級。
 * @returns {object} 角色。
 */
function hero(level) {
  const ch = newCharacter('warrior', '小劍');
  ch.level = level;
  return ch;
}

/**
 * 把所有能升級、能學習的技能都點滿，並把技能欄裝滿。
 * @param {object} ch 角色（會被修改）。
 */
function learnAll(ch) {
  classSkills(ch.cls).filter((id) => skillLevel(ch, id)).forEach((id, k) => {
    equipSkill(ch, id, k);
    while (upgradeSkill(ch, id).ok);
  });
  for (const id of classPassives(ch.cls)) while (upgradePassive(ch, id).ok);
}

test('新角色沒有技能點、也沒有沒裝備的技能，不提醒', () => {
  assert.equal(skillHint(hero(1)), null);
  assert.equal(departHint(hero(1)), null);
});

test('有技能點時提醒，並指出學會卻沒裝備的技能', () => {
  assert.deepEqual(skillHint(hero(2)), { points: 1, idle: [], tab: 'active' });
  assert.deepEqual(skillHint(hero(5)), { points: 4, idle: ['charge'], tab: 'active' });
  // 點數用完但技能沒裝上，還是要提醒。
  const ch = hero(5);
  for (let k = 0; k < 4; k++) upgradeSkill(ch, 'whirl');
  assert.deepEqual(skillHint(ch), { points: 0, idle: ['charge'], tab: 'active' });
  equipSkill(ch, 'charge', 1);
  assert.equal(skillHint(ch), null);
});

test('點數有剩，但已經沒有能升級或學習的技能時不提醒，新手提示也不出現', () => {
  const ch = hero(30);
  ch.stats.runs = 1;
  learnAll(ch);
  assert.ok(skillPoints(ch) > 0, '全部點滿後還有剩');
  assert.equal(skillHint(ch), null);
  assert.ok(!pendingTips(ch, [], false).some((t) => t.id === 'skillpt'));
});

test('主動技能都滿級、只剩被動可以學時，先看被動頁', () => {
  const ch = hero(8);
  equipSkill(ch, 'charge', 1);
  ch.skills.lv = { whirl: 5, charge: 4 };
  assert.equal(skillHint(ch), null, '7 點都用完');
  ch.level = 10;
  ch.skills.lv.charge = 5;
  assert.deepEqual(skillHint(ch), { points: 1, idle: [], tab: 'passive' });
});

test('技能欄已經裝滿時，多出來的技能不算沒裝備', () => {
  const ch = hero(20);
  const book = Object.keys(SKILLS).find((id) => SKILLS[id].book && SKILLS[id].cls === 'warrior');
  ch.skills.learned.push(book);
  learnAll(ch);
  assert.ok(!ch.skills.slots.includes(book));
  assert.deepEqual(skillHint(ch)?.idle || [], []);
});

test('同一批技能點在出發前只提醒一次；用掉一部分不再提醒，升級拿到新的點才再提醒', () => {
  const ch = hero(4);
  assert.equal(departHint(ch).points, 3);
  markHinted(ch);
  assert.equal(departHint(ch), null);
  assert.ok(skillHint(ch), '倒下時仍然可以提醒');
  upgradeSkill(ch, 'whirl');
  assert.equal(departHint(ch), null);
  ch.level = 5;
  assert.deepEqual(departHint(ch), { points: 3, idle: ['charge'], tab: 'active' });
  markHinted(ch);
  assert.equal(departHint(ch), null);
});

test('沒有新點數但學會新技能時再提醒一次；重置技能退回點數後也再提醒一次', () => {
  const ch = hero(5);
  learnAll(ch);
  assert.equal(departHint(ch), null);
  markHinted(ch);
  ch.skills.learned.push(Object.keys(SKILLS).find((id) => SKILLS[id].book && SKILLS[id].cls === 'warrior'));
  assert.equal(departHint(ch).idle.length, 1);
  markHinted(ch);
  assert.equal(departHint(ch), null);
  resetSkills(ch);
  assert.equal(departHint(ch).points, 4);
});

test('轉職回到 Lv.1：只因為新解鎖的轉職技能提醒一次，同一批點數不算新的', () => {
  const ch = hero(30);
  markHinted(ch);
  assert.ok(rebirth(ch).ok);
  assert.equal(ch.level, 1);
  assert.ok(departHint(ch).idle.some((id) => SKILLS[id].rebirth === 1));
  // 上次提醒時就已經知道這些技能：點數沒有增加，不再提醒。
  ch.skills.hint.idle = skillHint(ch).idle;
  assert.equal(departHint(ch), null);
  markHinted(ch);
  ch.level = 2;
  assert.ok(departHint(ch).points > 0);
});

test('提醒紀錄會存檔，重新讀取後不會再提醒', async () => {
  const ch = hero(6);
  markHinted(ch);
  await saveProgress(ch);
  const back = (await loadAll()).characters.get('warrior');
  assert.deepEqual(back.skills.hint, { earned: 5, idle: ['charge'] });
  assert.equal(departHint(back), null);
  assert.deepEqual(back, ch);
});

test('舊存檔（沒有紀錄）與損壞的紀錄都照常讀取，打到一半的探險也不受影響', async () => {
  for (const hint of [undefined, null, 'x', { earned: -1, idle: [] }, { earned: 3 }, { earned: 3, idle: [7] }]) {
    const ch = hero(6);
    if (hint !== undefined) ch.skills.hint = hint;
    const w = new World(ch, { area: 'grass', depth: 1, seed: 3, potions: 2, scroll: 1 });
    const run = { charId: ch.id, snap: w.snapshot() };
    await saveProgress(ch, run);
    const data = await loadAll();
    const back = data.characters.get('warrior');
    assert.deepEqual(data.problems, []);
    assert.ok(isValidCharacter(back));
    assert.ok(!('hint' in back.skills));
    assert.deepEqual(data.run, JSON.parse(JSON.stringify(run)));
    assert.equal(departHint(back).points, 5);
    assert.equal(World.restore(back, data.run.snap).player.hp, w.player.hp);
  }
});

test('平衡檢查的「沒學技能」角色真的沒有用技能點，裝備和學好技能的相同，只有盾牌可以另外拿掉', () => {
  const [full, none, bare] = [{}, { learn: 'none' }, { shield: false }].map((o) => gearedCharacter('warrior', 17, 1, 2, o));
  assert.deepEqual(none.equipped, full.equipped);
  assert.equal(skillPoints(none), 16);
  assert.equal(skillPoints(full), 0);
  assert.deepEqual(none.skills, newCharacter('warrior', '').skills);
  assert.deepEqual({ ...bare.equipped, offhand: full.equipped.offhand }, full.equipped);
  const good = gearedCharacter('monk', 47, 1, 2, { learn: 'good' });
  assert.ok(good.skills.slots.includes('healChi'), '學好技能的武僧會帶治癒');
  assert.equal(skillHint(gearedCharacter('knight', 17, 1, 2, { learn: 'good' })), null);
  assert.equal(bare.equipped.offhand, null);
  assert.deepEqual(bare.skills, full.skills);
});
