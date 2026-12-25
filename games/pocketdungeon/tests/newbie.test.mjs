// 新手開場的單元測試：初始武器、三步教學、第一趟不打擾，以及第一個 Boss 較弱的近身普攻。
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCharacter, isValidCharacter } from '../src/js/storage.js';
import { CLASSES, CLASS_KEYS, AREAS, BOSS_BASIC } from '../src/js/pd/data.js';
import { World } from '../src/js/pd/world.js';
import { pendingTips } from '../src/js/pd/tips.js';
import { TUTORIAL_ID, TUTORIAL_STEPS, isFirstRun, needTutorial, createTutorial, updateTutorial } from '../src/js/pd/tutorial.js';
import { seededRng } from '../src/js/pd/rules.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };

/**
 * 建立第一趟探險。
 * @param {object} ch 角色。
 * @param {object} [opts] 覆寫的探險設定。
 * @returns {World} 探險。
 */
const start = (ch, opts = {}) => new World(ch, { area: 'grass', depth: 1, seed: 7, potions: 3, scroll: 1, ...opts }, seededRng(1));

test('每個職業的新角色都穿著自己的普通 Lv.1 武器，數值固定，id 不重複', () => {
  for (const cls of CLASS_KEYS) {
    const a = newCharacter(cls, 'a');
    const b = newCharacter(cls, 'b');
    assert.ok(isValidCharacter(a), cls);
    const { weapon } = a.equipped;
    assert.equal(weapon.type, CLASSES[cls].weapon[0]);
    assert.deepEqual([weapon.level, weapon.rarity, weapon.enhance, weapon.status, weapon.variant], [1, 0, 0, undefined, undefined]);
    assert.ok(weapon.stats.atk > 0);
    assert.deepEqual(weapon.stats, b.equipped.weapon.stats);
    assert.notEqual(weapon.id, b.equipped.weapon.id);
  }
});

test('第一趟之前不提示種田，完成一趟後才提示', () => {
  const ch = newCharacter('warrior', 'a');
  assert.ok(isFirstRun(ch));
  assert.deepEqual(pendingTips(ch, [], false).map((t) => t.id), []);
  ch.stats.runs = 1;
  assert.ok(!isFirstRun(ch));
  assert.ok(pendingTips(ch, [], false).some((t) => t.id === 'homefarm'));
});

test('教學依序為移動、攻擊、閃避，做到才進下一步', () => {
  const w = start(newCharacter('warrior', 'a'));
  assert.ok(needTutorial(w, []));
  assert.ok(!needTutorial(w, [TUTORIAL_ID]));
  const t = createTutorial(w);
  assert.equal(updateTutorial(t, w), false);
  w.player.x += 1;
  assert.equal(updateTutorial(t, w), false);
  w.player.x -= 1;
  assert.ok(updateTutorial(t, w), '來回走 2 格就算');
  assert.equal(TUTORIAL_STEPS[t.step].id, 'attack');
  w.monsters[0].hp -= 1;
  assert.ok(updateTutorial(t, w));
  assert.equal(TUTORIAL_STEPS[t.step].id, 'dodge');
  w.update(1 / 60, { ...IDLE, dodge: true });
  assert.ok(updateTutorial(t, w));
  assert.equal(t.step, TUTORIAL_STEPS.length);
  assert.equal(updateTutorial(t, w), false);
});

test('下樓就結束教學；第 2 層以後與已完成過探險的角色不顯示', () => {
  const ch = newCharacter('mage', 'a');
  const w = start(ch);
  const t = createTutorial(w);
  w.nextFloor();
  assert.ok(updateTutorial(t, w));
  assert.equal(t.step, TUTORIAL_STEPS.length);
  assert.ok(!needTutorial(w, []));
  ch.stats.runs = 3;
  assert.ok(!needTutorial(start(ch), []));
});

test('第一個 Boss 的近身普攻較弱、蓄力較久；其他區域不變', () => {
  /**
   * Boss 在玩家身邊出手的普攻預警。
   * @param {string} area 區域。
   * @returns {{t: object, atk: number}} 預警與 Boss 攻擊。
   */
  const swing = (area) => {
    const w = start(newCharacter('warrior', 'a'), { area, floor: 3 });
    const m = w.boss();
    w.telegraphs = [];
    m.state = 'move';
    m.basicT = 0;
    w.bossBasic(m, 0.01, 1);
    return { t: w.telegraphs[0], m };
  };
  const g = swing('grass');
  const e = swing('easy');
  assert.equal(g.t.t, AREAS.grass.bossBasic.wind);
  assert.equal(e.t.t, BOSS_BASIC.wind);
  assert.ok(g.m.basicT > e.m.basicT);
  assert.ok(AREAS.grass.bossBasic.mult < BOSS_BASIC.mult);
});
