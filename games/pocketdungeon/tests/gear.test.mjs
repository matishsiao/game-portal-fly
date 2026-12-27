// 裝備推薦（gear.js）測試：固定值與百分比、職業差異、單雙手與飾品欄、不來回推薦、各畫面結論一致、不改動角色與滿背包的速度。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLASS_KEYS, EQUIP_SLOTS } from '../src/js/pd/data.js';
import { characterStats, makeItem, rollGem, seededRng, weaponHands } from '../src/js/pd/rules.js';
import { GEAR_WEIGHTS, MIN_GAIN, gearAdvisor, gearPower, gearReason, wearing } from '../src/js/pd/gear.js';
import { bulkTargets, equip, isUpgrade, upgradesIn } from '../src/js/pd/village.js';
import { gearedCharacter } from '../scripts/bot.mjs';

/** 一件指定屬性的裝備。 */
const gear = (id, slot, type, stats, more = {}) => ({ id, slot, type, name: id, level: 10, rarity: 1, enhance: 0, stats, gems: [], ...more });

/** 某職業、等級、轉職次數的角色，穿著普通裝備，背包是空的。 */
const hero = (cls, level, rebirth = 0) => Object.assign(gearedCharacter(cls, level, 0, 0), { level, rebirth, bag: [], bagSize: 100 });

/** 隨機的角色與背包：等級、稀有度、強化、寶石、單雙手武器都有。 */
function randomHero(cls, rng, count = 24) {
  const ch = hero(cls, 3 + Math.floor(rng() * 27), Math.floor(rng() * 4));
  ch.bag = Array.from({ length: count }, (_, k) => {
    const slot = ['weapon', 'offhand', 'helmet', 'armor', 'boots', 'accessory'][k % 6];
    const it = makeItem({ slot, cls, level: ch.level, rarity: Math.floor(rng() * 4) }, rng);
    if (slot !== 'weapon' && rng() < 0.4) it.gems = [rollGem(20, rng)].filter((g) => !/^(venom|dream|thunder)/.test(g));
    return Object.assign(it, { id: `r${k}`, enhance: Math.floor(rng() * 5) });
  });
  for (const { key } of EQUIP_SLOTS) if (rng() < 0.15) ch.equipped[key] = null;
  return ch;
}

test('攻擊低時固定數值勝過百分比，攻擊高時相反；說明寫出實際增加的數值', () => {
  const flat = gear('闊劍', 'weapon', '劍', { atk: 40 });
  const pct = gear('細劍', 'weapon', '劍', { atk: 34, atkPct: 10 });
  /** 身上穿 a 時，b 是不是比較好。 */
  const better = (ch, a, b) => {
    ch.equipped.weapon = a;
    ch.bag = [b];
    return isUpgrade(ch, b);
  };
  const low = hero('warrior', 3);
  low.equipped.acc1 = null;
  low.equipped.acc2 = null;
  assert.equal(better(low, pct, flat), true);
  const why = gearReason(low, flat, 'weapon', gearAdvisor(low)(flat));
  assert.match(why.text, /^攻擊 \+40，比原本的 \+34 和 \+10%（實際 \+\d+）更多。$/);
  assert.equal(better(low, flat, pct), false);
  const high = hero('warrior', 60, 3);
  assert.equal(better(high, flat, pct), true);
  assert.equal(better(high, pct, flat), false);
});

test('同一件裝備，不同職業有不同結論', () => {
  const guard = gear('重甲', 'armor', '鎧甲', { def: 30, hp: 150 });
  const fierce = gear('猛攻甲', 'armor', '鎧甲', { def: 22, hp: 112, atkPct: 12 });
  /** 穿著重甲時，猛攻甲是不是比較好。 */
  const wants = (cls) => {
    const ch = hero(cls, 24);
    ch.equipped.armor = guard;
    ch.bag = [fierce];
    return isUpgrade(ch, fierce);
  };
  assert.equal(wants('mage'), true);
  assert.equal(wants('archer'), true);
  assert.equal(wants('knight'), false);
  assert.deepEqual(Object.keys(GEAR_WEIGHTS), CLASS_KEYS, '每個職業都有自己的比重');
});

test('別的職業的武器與拿雙手武器時的副手不推薦；差距很小時不推薦', () => {
  const ch = hero('warrior', 20);
  const axe = gear('斧', 'weapon', '斧', { atk: 60 });
  const shield = gear('盾', 'offhand', '盾牌', { def: 30, hp: 200 });
  const staff = gear('杖', 'weapon', '法杖', { atk: 999 });
  Object.assign(ch.equipped, { weapon: axe, offhand: null });
  ch.bag = [shield, staff, { ...axe, id: '斧2', stats: { atk: 61 } }];
  assert.deepEqual(ch.bag.map((it) => gearAdvisor(ch)(it).block), ['hands', 'class', '']);
  assert.equal(upgradesIn(ch).size, 0);
  assert.equal(gearReason(ch, shield, 'offhand', gearAdvisor(ch)(shield)).tone, 'same');
});

test('單手武器連同背包裡的盾牌一起比較，換過去之後不會推薦換回來', () => {
  const ch = hero('knight', 24);
  const spear = gear('長槍', 'weapon', '長槍', { atk: 60 });
  const sword = gear('騎士劍', 'weapon', '騎士劍', { atk: 50 });
  const shield = gear('大盾', 'offhand', '盾牌', { def: 24, hp: 130 });
  Object.assign(ch.equipped, { weapon: spear, offhand: null });
  ch.bag = [sword];
  assert.equal(isUpgrade(ch, sword), false, '沒有盾牌時只是攻擊變低');
  ch.bag = [sword, shield];
  const advice = gearAdvisor(ch)(sword);
  assert.equal(advice.better, true);
  assert.equal(advice.shield, shield);
  assert.match(gearReason(ch, sword, 'weapon', advice).text, /再拿「大盾」一起用/);
  assert.ok(!bulkTargets(ch, 1).includes(shield), '要搭配的盾牌不會被一次賣掉');
  assert.ok(equip(ch, sword.id, 'weapon').ok);
  assert.deepEqual([...upgradesIn(ch).keys()], [shield], '接著推薦盾牌，不推薦換回長槍');
  assert.ok(equip(ch, shield.id, 'offhand').ok);
  assert.equal(upgradesIn(ch).size, 0);
});

test('兩個飾品欄：推薦換掉比較差的那一格；空的一格只要不變弱就推薦', () => {
  const ch = hero('mage', 24);
  Object.assign(ch.equipped, { acc1: gear('好戒指', 'accessory', '飾品', { atkPct: 15 }), acc2: gear('差戒指', 'accessory', '飾品', { defPct: 5 }) });
  const ring = gear('新戒指', 'accessory', '飾品', { atkPct: 10 });
  ch.bag = [ring];
  assert.equal(upgradesIn(ch).get(ring), 'acc2');
  assert.equal(gearAdvisor(ch)(ring, 'acc1').better, false);
  ch.equipped.acc1 = null;
  const coin = gear('幸運戒', 'accessory', '飾品', { goldPct: 10 });
  ch.bag = [coin];
  assert.equal(upgradesIn(ch).get(coin), 'acc1');
});

test('照著推薦一直換，一定會停下來，不會換回穿過的組合，戰力也不會越換越低', () => {
  for (const cls of CLASS_KEYS) {
    const rng = seededRng(77 + CLASS_KEYS.indexOf(cls));
    for (let n = 0; n < 40; n++) {
      const ch = randomHero(cls, rng);
      const seen = new Set();
      const first = gearPower(ch);
      for (;;) {
        const key = EQUIP_SLOTS.map((e) => (ch.equipped[e.key] || {}).id).join();
        assert.ok(!seen.has(key), `${cls} 換回了穿過的組合`);
        seen.add(key);
        const ups = [...upgradesIn(ch)];
        if (!ups.length) break;
        // 孩子不一定從最好的開始換：隨機挑一件。
        const [it, slot] = ups[Math.floor(rng() * ups.length)];
        const old = ch.equipped[slot];
        const pair = gearAdvisor(ch)(it).shield;
        const power = gearPower(ch);
        assert.ok(equip(ch, it.id, slot).ok);
        if (!pair) assert.ok(gearPower(ch) >= power, `${cls} 換上推薦的裝備後戰力下降`);
        if (old) assert.equal(isUpgrade(ch, old), false, `${cls} 立刻推薦換回來`);
      }
      assert.ok(gearPower(ch) >= first);
    }
  }
});

test('各畫面共用同一個結論：標示、比較說明、一次賣出一致，而且不改動角色', () => {
  const rng = seededRng(9);
  for (const cls of CLASS_KEYS) {
    for (let n = 0; n < 20; n++) {
      const ch = randomHero(cls, rng);
      const before = JSON.stringify(ch);
      const ups = upgradesIn(ch);
      const sold = bulkTargets(ch, 3);
      const advise = gearAdvisor(ch);
      for (const it of ch.bag) {
        const a = advise(it);
        assert.equal(ups.has(it), a.better);
        assert.equal(isUpgrade(ch, it), a.better);
        const why = gearReason(ch, it, a.slot, a);
        assert.equal(why.tone === 'up', a.better, '說明與標示一致');
        assert.ok(why.text && !/undefined|NaN|Infinity/.test(why.text), why.text);
        assert.ok(!/多 0|少 0|[\u4e00-\u9fff]HP/.test(why.text), why.text);
        if (a.better) assert.ok(!sold.includes(it));
        if (it.enhance > 0) assert.ok(!sold.includes(it), '強化過的不會被一次賣出');
      }
      assert.equal(JSON.stringify(ch), before, '推薦不修改角色與裝備');
    }
  }
  // 畫面程式不自己另外算分數。
  const app = readFileSync(new URL('../src/js/app.js', import.meta.url), 'utf8');
  assert.ok(!/powerScore/.test(app));
});

test('目前的裝備因為鑲了寶石才比較好時，提醒寶石可以移過去，也不會被一次賣出', () => {
  const ch = hero('warrior', 20);
  ch.equipped.weapon = gear('舊劍', 'weapon', '劍', { atk: 30 }, { gems: ['atk-5'] });
  const next = gear('新劍', 'weapon', '劍', { atk: 34 });
  ch.bag = [next];
  const advice = gearAdvisor(ch)(next);
  assert.equal(advice.better, false);
  assert.match(gearReason(ch, next, 'weapon', advice).text, /把寶石移過去的話，這件會更好。$/);
  assert.deepEqual(bulkTargets(ch, 1), []);
});

test('建議換上或差不多的裝備會讓金幣或經驗加成變少時，說明寫出實際差異；推薦結果不受影響', () => {
  const ch = hero('warrior', 20);
  /** 說明。 */
  const why = (it, slot) => gearReason(ch, it, slot, gearAdvisor(ch)(it, slot));
  Object.assign(ch.equipped, {
    boots: gear('草鞋', 'boots', '鞋子', { def: 5, spd: 5, goldPct: 13 }),
    acc1: gear('幸運戒', 'accessory', '飾品', { goldPct: 20, xpPct: 10 }),
    acc2: gear('智慧戒', 'accessory', '飾品', { atkPct: 4, xpPct: 8 }),
  });
  const up = why(gear('好鞋', 'boots', '鞋子', { def: 20, spd: 15 }), 'boots');
  assert.deepEqual([up.tone, up.note], ['up', '金幣加成會少 13%。']);
  const same = why(gear('舊鞋', 'boots', '鞋子', { def: 5, spd: 5, goldPct: 6 }), 'boots');
  assert.deepEqual([same.tone, same.text, same.note], ['same', '強弱幾乎沒有差別。', '金幣加成會少 7%。']);
  // 強化過的加成以實際數值計算；飾品兩格各自說明。
  ch.equipped.acc1.enhance = 5;
  const ring = gear('力量戒', 'accessory', '飾品', { atkPct: 15, xpPct: 3 });
  assert.equal(why(ring, 'acc1').note, '金幣加成會少 24%，經驗加成會少 9%。');
  assert.equal(why(ring, 'acc2').note, '經驗加成會少 5%。');
  // 變多、沒變，或目前的比較好時不提醒。
  assert.equal(why(gear('金鞋', 'boots', '鞋子', { def: 20, spd: 15, goldPct: 13 }), 'boots').note, '');
  assert.deepEqual([why(gear('破鞋', 'boots', '鞋子', { def: 1 }), 'boots')].map((w) => [w.tone, w.note]), [['down', '']]);
  // 金幣與經驗不影響推薦。
  const gain = gearAdvisor(ch)(ring, 'acc1').gain;
  ch.equipped.acc1.stats = {};
  assert.equal(gearAdvisor(ch)(ring, 'acc1').gain, gain);
  // 換成雙手武器會卸下副手，副手上的加成也算進去。
  Object.assign(ch.equipped, { weapon: gear('短劍', 'weapon', '劍', { atk: 5 }), offhand: gear('賢者盾', 'offhand', '盾牌', { def: 1, xpPct: 12 }) });
  assert.equal(why(gear('巨斧', 'weapon', '斧', { atk: 99 }), 'weapon').note, '經驗加成會少 12%。');
});

test('能力以遊戲的公式計算：推薦的變強來自實際換上後的屬性', () => {
  const ch = hero('warrior', 40, 1);
  const armor = makeItem({ slot: 'armor', level: 40, rarity: 3 }, () => 0.5);
  const eq = wearing(ch.equipped, armor, 'armor');
  const [now, next] = [ch.equipped, eq].map((e) => characterStats('warrior', 40, Object.values(e), 1));
  assert.ok(next.hp > now.hp && next.def > now.def);
  assert.ok(gearAdvisor(ch)(armor).gain >= MIN_GAIN);
  assert.equal(weaponHands(wearing(ch.equipped, gear('斧', 'weapon', '斧', { atk: 1 }), 'weapon').offhand), 0, '雙手武器會卸下副手');
});

test('滿背包 100 件時，算出所有推薦在 25 毫秒以內', () => {
  const ch = randomHero('warrior', seededRng(3), 100);
  upgradesIn(ch);
  const times = Array.from({ length: 9 }, () => {
    const t = performance.now();
    upgradesIn(ch);
    return performance.now() - t;
  }).sort((a, b) => a - b);
  assert.ok(times[4] < 25, `${times[4].toFixed(1)} 毫秒`);
});
