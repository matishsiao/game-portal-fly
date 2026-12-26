// 怪物研究冊的單元測試：收錄範圍與內容格式、打倒數、三枚印章、回村提問、傷害加成、存檔與舊存檔、沒有額外獎勵。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREAS, AREA_KEYS, CODEX, FLOORS, MONSTERS } from '../src/js/pd/data.js';
import { CODEX_PAGES } from '../src/js/pd/codexData.js';
import { CODEX_TYPES, answerCodex, codexNews, codexQuestion, markRead, newCodex, normalizeCodex, returnHome, stampCount } from '../src/js/pd/codex.js';
import { World } from '../src/js/pd/world.js';
import { seededRng } from '../src/js/pd/rules.js';
import { settleRun } from '../src/js/pd/village.js';
import { loadAll, newCharacter, saveCodex, saveProgress } from '../src/js/storage.js';

/**
 * 建立一趟探險。
 * @param {object | null} codex 研究冊。
 * @param {object} [run] 覆寫的探險設定。
 * @returns {World} 探險。
 */
const dive = (codex, run = {}) => new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor: 0, codex, ...run }, seededRng(1));

/**
 * 在探險中放一隻怪物並打倒牠。
 * @param {World} w 探險。
 * @param {string} type 怪物種類。
 * @param {object} [extra] 覆寫的怪物欄位（例如 summoned）。
 */
function slay(w, type, extra = {}) {
  const m = Object.assign(w.spawnMonster(type, w.player.x + 1, w.player.y, { small: extra.small, elite: extra.elite }), extra);
  m.split = true;
  w.hitMonster(m, 1e6);
}

/**
 * 打滿一種怪物並讀過頁面的研究冊。
 * @param {...string} types 怪物種類。
 * @returns {object} 研究冊。
 */
function studied(...types) {
  const c = newCodex();
  for (const t of types) {
    c.kills[t] = CODEX.study;
    assert.ok(markRead(c, t));
  }
  return c;
}

test('收錄前三區的 15 種怪物，每種都有一頁，沒有多出來的頁面', () => {
  assert.equal(CODEX_TYPES.length, 15);
  assert.deepEqual([...CODEX_TYPES].sort(), Object.keys(CODEX_PAGES).sort());
  assert.deepEqual([...new Set(['grass', 'easy', 'medium'].flatMap((a) => AREAS[a].monsters))], CODEX_TYPES);
});

test('內容格式：句子短、難字都出現在頁面上、每種至少 2 題且選項不重複，審查文件逐題都有紀錄', () => {
  const review = readFileSync(new URL('../data/reviews/codex.md', import.meta.url), 'utf8');
  const prompts = new Set();
  for (const [type, p] of Object.entries(CODEX_PAGES)) {
    const name = MONSTERS[type].name;
    assert.ok(p.topic && p.game && p.tip, name);
    assert.ok(p.real.length >= 2 && p.real.length <= 3, name);
    for (const s of p.real) assert.ok(s.length <= 48, `${name}：${s}`);
    assert.ok(p.real.join('').length <= 112, `${name} 太長：${p.real.join('').length}`);
    assert.ok((p.game + p.tip).length <= 70, `${name} 遊戲欄太長`);
    for (const [word, text] of p.words) {
      assert.ok(p.real.join('').includes(word), `${name} 的「${word}」沒有出現在內文`);
      assert.ok(text.length <= 22);
    }
    assert.ok(p.asks.length >= 2, name);
    p.asks.forEach((a, k) => {
      assert.ok(!prompts.has(a.q), `重複的題目：${a.q}`);
      prompts.add(a.q);
      assert.equal(new Set(a.options).size, 3);
      assert.ok(a.q.length <= 34 && a.why.length <= 34 && a.options.every((o) => o.length <= 14), `${name}：${a.q}`);
      assert.ok(review.includes(`\`${type}-${k + 1}\``), `審查文件缺少 ${type}-${k + 1}`);
    });
  }
});

test('打倒數：一般與菁英怪物算 1 隻；Boss 召喚的、分裂出來的、沒收錄的不算；沒有研究冊時照常戰鬥', () => {
  const c = newCodex();
  const w = dive(c);
  slay(w, 'bat');
  slay(w, 'bat', { elite: true });
  slay(w, 'slime', { summoned: true });
  slay(w, 'slime', { small: true });
  slay(w, 'yeti');
  assert.deepEqual(c.kills, { bat: 2 });
  assert.deepEqual(w.found, { met: ['bat'], open: [] });
  slay(dive(null), 'bat');
});

test('史萊姆分裂後全部打倒，也只算 1 隻', () => {
  const c = newCodex();
  const w = dive(c);
  w.monsters = [];
  w.hitMonster(w.spawnMonster('slime', w.player.x + 1, w.player.y, {}), 1);
  assert.equal(w.monsters.length, 3);
  for (const m of [...w.monsters]) w.hitMonster(m, 1e6);
  assert.deepEqual(c.kills, { slime: 1 });
});

test('印章：打倒 1 隻是遇見，滿 15 隻開放頁面並提示一次，答對是理解', () => {
  const c = newCodex();
  const w = dive(c);
  assert.equal(stampCount(c, 'bat'), 0);
  for (let k = 0; k < CODEX.study; k++) {
    assert.equal(markRead(c, 'bat'), false, '還沒開放不算讀過');
    slay(w, 'bat');
    assert.equal(stampCount(c, 'bat'), k + 1 < CODEX.study ? 1 : 2);
  }
  slay(w, 'bat');
  assert.equal(w.events.filter((e) => e.type === 'codex').length, 1);
  assert.deepEqual(w.found.open, ['bat']);
  assert.equal(codexNews(c), 1);
  assert.equal(markRead(c, 'bat'), true);
  assert.equal(codexNews(c), 0);
  returnHome(c, seededRng(1));
  assert.equal(answerCodex(c, codexQuestion(c).answer), true);
  assert.equal(stampCount(c, 'bat'), 3);
});

test('存檔與續玩：打倒數和探險一起存，重新整理退回同一個時間點，同一隻怪物不會算兩次', async () => {
  const c = newCodex();
  const w = dive(c);
  w.monsters = [];
  for (let k = 0; k < 3; k++) w.spawnMonster('bat', w.player.x + 1 + k * 0.1, w.player.y, {});
  w.hitMonster(w.monsters[0], 1e6);
  await saveProgress(w.ch, { charId: 'warrior', snap: w.snapshot() }, c);
  // 存檔之後又打倒一隻，還沒存檔就重新整理。
  w.hitMonster(w.monsters[0], 1e6);
  assert.equal(c.kills.bat, 2);
  for (let k = 0; k < 3; k++) {
    const data = await loadAll();
    assert.equal(data.codex.kills.bat, 1);
    const again = World.restore(data.characters.get('warrior'), data.run.snap, seededRng(2), data.codex);
    assert.equal(again.monsters.length, 2);
    assert.deepEqual(again.found.met, ['bat']);
    await saveProgress(again.ch, { charId: 'warrior', snap: again.snapshot() }, data.codex);
  }
  // 續玩後打倒剩下的兩隻：總數剛好是 3。
  const data = await loadAll();
  const last = World.restore(data.characters.get('warrior'), data.run.snap, seededRng(2), data.codex);
  for (const m of [...last.monsters]) last.hitMonster(m, 1e6);
  await saveProgress(last.ch, null, data.codex);
  const end = await loadAll();
  assert.equal(end.codex.kills.bat, 3);
  assert.equal(end.run, null);
});

test('舊存檔：沒有研究冊時從 0 開始，不依角色過去的擊倒數推算；打到一半的舊探險照常續玩', async () => {
  const empty = normalizeCodex(undefined);
  assert.deepEqual(empty, newCodex());
  const w = dive(null);
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  delete snap.found;
  const old = World.restore(newCharacter('warrior', 'a'), snap, seededRng(2), empty);
  assert.deepEqual(old.found, { met: [], open: [] });
  assert.equal(old.monsters.length, w.monsters.length);
  slay(old, 'skeleton');
  assert.deepEqual(empty.kills, { skeleton: 1 });
});

test('損壞的研究冊：不合法的部分捨棄，其他照常；沒打滿或沒讀過的不能是理解', () => {
  for (const raw of [null, 1, 'x', [], { kills: 3, read: 'bat', quiz: 5 }]) assert.deepEqual(normalizeCodex(raw), newCodex());
  const c = normalizeCodex({ kills: { bat: 20, slime: -1, dragon: 9, boar: 3, spider: 15 }, read: ['bat', 'boar'], done: ['bat', 'boar', 'spider'], trip: 4, quiz: { type: 'boar', q: 0, order: [0, 1, 2] } });
  assert.deepEqual(c, { ...newCodex(), kills: { bat: 20, boar: 3, spider: 15 }, read: ['bat'], done: ['bat'], trip: 4 });
  const ask = studied('bat');
  returnHome(ask, seededRng(3));
  assert.deepEqual(normalizeCodex(JSON.parse(JSON.stringify(ask))), ask);
  assert.equal(normalizeCodex({ ...ask, quiz: { ...ask.quiz, order: [0, 0, 1] } }).quiz, null);
});

test('回村提問：沒讀過不問；每次回村最多 1 題；多種怪物輪流問', () => {
  const c = newCodex();
  c.kills.bat = CODEX.study;
  returnHome(c, seededRng(1));
  assert.equal(c.quiz, null);
  const d = studied('bat', 'spider', 'boar');
  const asked = [];
  for (let k = 0; k < 6; k++) {
    returnHome(d, seededRng(k + 1));
    asked.push(d.quiz.type);
    answerCodex(d, (codexQuestion(d).answer + 1) % 3);
    assert.equal(codexQuestion(d), null);
  }
  assert.deepEqual(asked, ['bat', 'spider', 'boar', 'bat', 'spider', 'boar']);
});

test('答錯：題目立刻作廢並存檔，重新整理不能重答；下次回村換一題', async () => {
  const c = studied('bat');
  returnHome(c, seededRng(1));
  const first = codexQuestion(c);
  assert.equal(answerCodex(c, (first.answer + 1) % 3), false);
  await saveCodex(c);
  const { codex } = await loadAll();
  assert.equal(codex.quiz, null);
  assert.equal(answerCodex(codex, first.answer), false, '沒有題目時不能作答');
  assert.equal(stampCount(codex, 'bat'), 2);
  returnHome(codex, seededRng(1));
  assert.notEqual(codexQuestion(codex).q, first.q);
});

test('稍後：同一題留在研究冊，下次回村再主動問同一題；重新整理時選項順序不變', async () => {
  const c = studied('bat');
  returnHome(c, seededRng(5));
  const first = codexQuestion(c);
  c.quiz.later = true;
  await saveCodex(c);
  const { codex } = await loadAll();
  assert.deepEqual(codexQuestion(codex), first);
  assert.equal(codex.quiz.later, true);
  assert.equal(codexNews(codex), 1);
  returnHome(codex, seededRng(6));
  assert.equal(codexQuestion(codex).q, first.q);
  assert.equal(codex.quiz.later, false);
});

test('選項順序隨機：正解三個位置都會出現', () => {
  const at = [0, 0, 0];
  for (let k = 1; k <= 300; k++) {
    const c = studied('bat');
    returnHome(c, seededRng(k * 97));
    at[codexQuestion(c).answer]++;
  }
  for (const n of at) assert.ok(n > 60, String(at));
});

test('傷害 +5%：只對理解的那種怪物；低傷害也剛好 5%；Boss 與 Boss 層不適用', () => {
  const c = { ...studied('bat'), done: ['bat'] };
  /**
   * 打 200 下、每下 7 點，回傳扣掉的 HP。
   * @param {World} w 探險。
   * @param {string} type 怪物種類。
   * @param {object} [opts] 怪物選項。
   * @returns {number} 扣掉的 HP。
   */
  const total = (w, type, opts = {}) => {
    const m = w.spawnMonster(type, w.player.x + 1, w.player.y, opts);
    m.hp = m.maxHp = 1e6;
    m.split = true;
    for (let k = 0; k < 200; k++) w.hitMonster(m, 7);
    return 1e6 - m.hp;
  };
  assert.equal(total(dive(c), 'bat'), 1470);
  assert.equal(total(dive(c), 'bat', { elite: true }), 1470);
  assert.equal(total(dive(c), 'slime'), 1400);
  assert.equal(total(dive(studied('bat')), 'bat'), 1400, '只有觀察章沒有加成');
  assert.equal(total(dive(c, { floor: FLOORS }), 'bat'), 1400, 'Boss 層');
  assert.equal(total(dive({ ...c, done: [...CODEX_TYPES] }), 'treant', { boss: true }), 1400, 'Boss');
});

test('沒有額外獎勵：蓋滿印章的研究冊，結算的金幣、經驗與道具和沒有研究冊時相同', () => {
  const results = [null, { ...newCodex(), kills: { slime: CODEX.study - 1 } }].map((codex) => {
    const w = dive(codex);
    slay(w, 'slime');
    const r = settleRun(w.ch, w, 'recall');
    if (codex) {
      markRead(codex, 'slime');
      returnHome(codex, seededRng(1));
      answerCodex(codex, codexQuestion(codex).answer);
      assert.equal(stampCount(codex, 'slime'), 3);
    }
    return { gold: r.gold, xp: r.xp, items: r.items.length, ch: { gold: w.ch.gold, tickets: w.ch.tickets, gems: w.ch.gems, gifts: w.ch.gifts, xp: w.ch.xp } };
  });
  assert.deepEqual(results[0], results[1]);
  assert.ok(AREA_KEYS.length > CODEX.areas);
});
