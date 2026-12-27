// Boss 三條血與破綻的單元測試：血條分段、每條一次破綻、高傷害不跳題、中毒、進化、看破判定、寶石門檻、重擊、作答只算一次、沒有額外獎勵，以及中途存檔與舊存檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCharacter, loadSettings, loadLearnedWords } from '../src/js/storage.js';
import { AREAS, AREA_KEYS, BREAK } from '../src/js/pd/data.js';
import { World } from '../src/js/pd/world.js';
import { answerBreak, barIndex, breakNeed, breakHp, canRead } from '../src/js/pd/break.js';
import { makeQuestion } from '../src/js/pd/quiz.js';
import { seededRng } from '../src/js/pd/rules.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };
/** 時間步（秒）。 */
const DT = 1 / 60;

/**
 * 建立 Boss 層的探險，Boss 定住不動（只測預警的判定）。
 * @param {string} [area] 區域。
 * @returns {{w: World, m: object}} 探險與 Boss。
 */
function arena(area = 'medium') {
  const w = new World(newCharacter('warrior', 'a'), { area, depth: 1, seed: 7, floor: 3 }, seededRng(1));
  const m = w.boss();
  m.stun = 999;
  return { w, m };
}

/**
 * 在玩家腳下放一個 Boss 招式的圓形預警。
 * @param {World} w 探險。
 * @param {object} [extra] 覆寫的欄位。
 */
function warn(w, extra = {}) {
  w.telegraphs.push({ shape: 'circle', x: w.player.x, y: w.player.y, r: 0.8, t: 0.7, total: 0.7, delay: 0, dmg: 5, boss: true, src: 'treant', ...extra });
}

/**
 * 推進一段時間並收集事件。
 * @param {World} w 探險。
 * @param {number} sec 秒。
 * @param {(t: number) => object} [input] 依經過的秒數決定輸入。
 * @returns {string[]} 事件種類。
 */
function run(w, sec, input = () => IDLE) {
  const out = [];
  for (let t = 0; t < sec; t += DT) {
    w.update(DT, input(t));
    out.push(...w.events.splice(0).map((e) => e.type));
  }
  return out;
}

/** 命中前 0.4 秒翻滾。 */
const LATE_ROLL = (t) => ({ ...IDLE, my: 1, dodge: t > 0.4 && t < 0.45 });

/**
 * 直接把寶石集滿並打出破綻。
 * @param {World} w 探險。
 * @returns {string[]} 事件種類。
 */
function open(w) {
  w.brk.gauge = breakNeed(w.area);
  return run(w, DT);
}

test('命中前 0.5 秒內還在範圍裡、最後閃開才算看破；早就離開、站著被打、不是 Boss 或普攻都不算', () => {
  const late = arena().w;
  warn(late);
  assert.ok(run(late, 0.8, LATE_ROLL).includes('read'));
  assert.equal(late.brk.gauge, 1);

  const early = arena().w;
  warn(early, { t: 1.2 });
  run(early, 1.3, (t) => ({ ...IDLE, my: t < 0.6 ? 1 : 0 }));
  assert.equal(early.brk.gauge, 0, '太早離開');

  const still = arena().w;
  warn(still);
  assert.ok(run(still, 0.8).includes('hurt'));
  assert.equal(still.brk.gauge, 0, '站著被打');

  for (const extra of [{ boss: false }, { hidden: true }, { dmg: 0 }]) {
    const { w } = arena();
    warn(w, extra);
    run(w, 0.8, LATE_ROLL);
    assert.equal(w.brk.gauge, 0, JSON.stringify(extra));
  }
});

test('站在範圍裡靠翻滾的無敵時間閃過也算；靠護盾擋下或剛受傷的無敵時間不算', () => {
  const { w } = arena();
  warn(w, { r: 6 });
  run(w, 0.8, (t) => ({ ...IDLE, my: 1, dodge: t > 0.55 && t < 0.6 }));
  assert.equal(w.brk.gauge, 1);

  const s = arena().w;
  s.player.shield = 9999;
  s.player.shieldT = 99;
  warn(s);
  run(s, 0.8);
  assert.equal(s.brk.gauge, 0, '護盾');

  const h = arena().w;
  h.player.invuln = 2;
  warn(h);
  run(h, 0.8);
  assert.equal(h.brk.gauge, 0, '無敵中站著不動');
});

test('每秒最多算 1 次；同時落下的多個預警只算一次', () => {
  const { w } = arena('expert');
  warn(w);
  warn(w);
  warn(w, { t: 0.8 });
  run(w, 1, LATE_ROLL);
  assert.equal(w.brk.gauge, 1);
});

test('Boss 的衝撞：站在路線上再閃開算看破，被撞到不算', () => {
  /**
   * 讓牛王朝玩家衝撞。
   * @param {(t: number) => object} input 輸入。
   * @returns {World} 探險。
   */
  const charge = (input) => {
    const { w, m } = arena('grass');
    w.player.x = m.x;
    w.player.y = m.y + 4;
    m.stun = 0;
    Object.assign(m, { state: 'move', cd: 0, pattern: 0, basicT: 99 });
    const hurt = run(w, 1.75, input).includes('hurt');
    w.hurtSeen = hurt;
    return w;
  };
  const dodge = charge((t) => ({ ...IDLE, mx: t > 0.45 ? 1 : 0, dodge: t > 0.5 && t < 0.55 }));
  assert.equal(dodge.brk.count + dodge.brk.gauge, 1);
  const hit = charge(() => IDLE);
  assert.ok(hit.hurtSeen);
  assert.equal(hit.brk.count + hit.brk.gauge, 0);
});

test('各區需要的次數：第 1、2 區 1、第 3～5 區 2、第 6 區起 3；血量加成從天空之城開始', () => {
  assert.deepEqual(AREA_KEYS.map(breakNeed), [1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3]);
  assert.deepEqual(AREA_KEYS.map(breakHp), [1, 1, 1, 1, ...Array(8).fill(BREAK.hp)]);
  const off = new World(newCharacter('warrior', 'a'), { area: 'sky', depth: 1, seed: 7, floor: 3, brk: false }, seededRng(1));
  assert.ok(Math.abs(arena('sky').m.maxHp / off.boss().maxHp - BREAK.hp) < 0.001);
  assert.ok(AREAS.sky.bossPower.hp > 0);
});

test('寶石集滿：Boss 停住、清掉牠的招式、世界停住等待作答；答對扣 5%，剩下的時間可以攻擊', () => {
  const { w, m } = arena();
  m.stun = 0;
  warn(w);
  w.shoot(m, 5, 0, 1);
  assert.ok(open(w).includes('break'));
  assert.deepEqual([w.telegraphs.length, w.projectiles.length, w.brk.asking, w.brk.count, w.brk.gauge], [0, 0, true, 1, 0]);
  const { elapsed } = w;
  const [x, hp] = [w.player.x, w.player.hp];
  run(w, 5, () => ({ ...IDLE, mx: 1, attack: true, dodge: true }));
  assert.deepEqual([w.elapsed, w.player.x, w.player.hp, m.hp], [elapsed, x, hp, m.maxHp], '作答時完全不推進');

  assert.equal(answerBreak(w, true), true);
  assert.equal(answerBreak(w, true), false, '不能重複作答');
  assert.ok(run(w, DT).includes('break-strike'));
  assert.equal(m.hp, m.maxHp - Math.ceil(m.maxHp * BREAK.pct));
  // 作答後 1 秒內不會受傷，Boss 停滿 3 秒。
  w.hurtPlayer(50);
  assert.equal(w.player.hp, hp);
  const at = m.x + m.y;
  run(w, 2.8);
  assert.equal(m.x + m.y, at);
  assert.ok(m.stun > 0);
  run(w, 0.3);
  assert.ok(m.stun <= 0);
});

/**
 * 把 Boss 一直打到這條血的底部，破綻自動露出。
 * @param {World} w 探險。
 * @param {number} [dmg] 傷害。
 * @returns {string[]} 事件種類。
 */
function drain(w, dmg = 1e9) {
  w.hitMonster(w.boss(), dmg);
  return run(w, DT);
}

test('血條分段：總血量平均分成三條，剛好在交界時算下一條', () => {
  const at = (hp) => barIndex({ hp, maxHp: 900 });
  assert.deepEqual([900, 601, 600, 301, 300, 1, 0].map(at), [0, 0, 1, 1, 2, 2, 2]);
  assert.equal(BREAK.bars, 3);
});

test('傷害再高也不會跳過血條或題目：一條血一題，三題答完才會倒下（全對、全錯都一樣）', () => {
  for (const right of [true, false]) {
    const { w, m } = arena();
    const bars = [];
    for (let k = 1; k <= 3; k++) {
      const ev = drain(w);
      assert.ok(ev.includes('break'), `第 ${k} 條血的破綻`);
      assert.deepEqual([w.brk.count, w.brk.asking, barIndex(m)], [k, true, k - 1]);
      assert.ok(m.hp > 0 && !w.bossDefeated, '題目答完前不會倒下');
      assert.equal(answerBreak(w, right), true);
      const hp = m.hp;
      const next = run(w, DT);
      if (right && k < 3) assert.ok(next.includes('break-strike') && m.hp <= (m.maxHp * (3 - k)) / 3, '答對剛好打掉這條血');
      if (!right) assert.equal(m.hp, hp, '答錯不扣血');
      if (!right) next.push(...(w.hitMonster(m, k < 3 ? Math.ceil(m.maxHp * 0.06) : 1e9), run(w, DT)));
      bars.push(next.filter((t) => t === 'boss-bar').length);
    }
    assert.deepEqual(bars, [1, 1, 0], '每換一條提醒一次');
    assert.ok(w.bossDefeated);
    assert.equal(w.brk.total, 3);
  }
});

test('同一條血只有一次破綻：提早看破後這條不再出題，換到下一條才能再累積', () => {
  const { w, m } = arena();
  open(w);
  answerBreak(w, false);
  run(w, 0.5);
  assert.ok(w.brk.down > 2, '自己看破停得比較久');
  assert.equal(m.hp, m.maxHp, '答錯沒有重擊');
  assert.ok(!canRead(w));
  assert.ok(!open(w).includes('break'));
  w.brk.gauge = 0;
  warn(w);
  run(w, 0.8, LATE_ROLL);
  assert.equal(w.brk.gauge, 0, '這條已經出過題，不再累積');
  w.hitMonster(m, Math.ceil(m.maxHp * 0.4));
  assert.equal(barIndex(m), 1);
  assert.ok(canRead(w));
  assert.ok(open(w).includes('break'));
  assert.equal(w.brk.count, 2);
});

test('自動露出的破綻停得比較短；看破提早打出的停滿 3 秒', () => {
  const { w } = arena();
  drain(w);
  assert.ok(w.brk.down <= BREAK.autoStun && BREAK.autoStun < BREAK.stun);
});

test('中毒扣血也不會跳過題目；第三題答完後可以被毒死', () => {
  const { w, m } = arena();
  const venom = () => { w.applyStatus(m, 'poison'); m.poisonTick = 0; m.poisonLeft = Math.max(m.poisonLeft || 0, 1); };
  for (let k = 1; k <= 3; k++) {
    m.hp = Math.max(1, Math.floor((m.maxHp * (3 - k + BREAK.near)) / 3) + 1);
    venom();
    for (let n = 0; n < 400 && !w.brk.asking; n++) {
      if (n % 60 === 0) venom();
      run(w, DT);
    }
    assert.ok(w.brk.asking && w.brk.count === k && m.hp > 0, `第 ${k} 題`);
    answerBreak(w, false);
    run(w, DT);
  }
  m.hp = 1;
  venom();
  run(w, 3);
  assert.ok(w.bossDefeated);
});

test('進化 Boss：重新有三條血與三題，出過的題目不重複', () => {
  const ch = newCharacter('warrior', 'a');
  ch.clears = { 'easy-1': 9 };
  const w = new World(ch, { area: 'easy', depth: 1, seed: 3, floor: 3 }, () => 0);
  w.boss().stun = 999;
  w.brk.used = ['a', 'b'];
  for (let k = 0; k < 3; k++) {
    assert.ok(drain(w).includes('break'));
    answerBreak(w, true);
    run(w, DT);
  }
  assert.ok(w.boss().evolved && !w.bossDefeated);
  assert.deepEqual([w.brk.count, w.brk.total, w.brk.used, barIndex(w.boss())], [0, 3, ['a', 'b'], 0]);
  for (let k = 0; k < 3; k++) {
    w.boss().stun = 999;
    assert.ok(drain(w).includes('break'));
    answerBreak(w, true);
    run(w, DT);
  }
  assert.ok(w.bossDefeated && w.evolvedDefeated);
  assert.equal(w.brk.total, 6);
});

test('同一場 6 題都不重複：心算與英文單字都一樣', () => {
  for (const level of [1, 2, 3]) {
    const used = [];
    const rng = seededRng(level);
    for (let k = 0; k < 6; k++) used.push(makeQuestion({ level, used }, rng).key);
    assert.equal(new Set(used).size, 6);
  }
});

test('Boss 消失或回復中先不打出破綻，現身後才觸發', () => {
  const { w, m } = arena();
  m.intangible = true;
  assert.ok(!open(w).includes('break'));
  m.intangible = false;
  m.state = 'healing';
  assert.ok(!run(w, DT).includes('break'));
  m.state = 'move';
  assert.ok(run(w, DT).includes('break'));
});

test('不給額外獎勵：答對的重擊不增加金幣、經驗、掉落物與入場卷，只有打倒 Boss 照原本的掉落', () => {
  const { w, m } = arena();
  const before = JSON.stringify([w.ch, w.loot, w.pickups]);
  open(w);
  answerBreak(w, true);
  run(w, 0.2);
  assert.equal(JSON.stringify([w.ch, w.loot, w.pickups]), before);
  m.hp = 1;
  w.brk.count = 2;
  open(w);
  answerBreak(w, true);
  assert.ok(run(w, DT).includes('boss-defeated'));
});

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

test('作答途中重新整理：同一題還在、世界仍停住；作答後重新整理不會再問一次，重擊與破綻時間都保留', () => {
  const { w } = arena();
  open(w);
  w.brk.question = makeQuestion({ level: 2 }, seededRng(3));
  const again = reload(w);
  assert.ok(again.brk.asking);
  assert.deepEqual(again.brk.question, w.brk.question);
  assert.equal(again.brk.count, 1);
  run(again, 1);
  assert.equal(again.elapsed, w.elapsed);

  answerBreak(again, true);
  const done = reload(again);
  assert.equal(done.brk.asking, false);
  assert.equal(answerBreak(done, true), false);
  assert.ok(run(done, DT).includes('break-strike'), '還沒打出的重擊不會遺失');
  assert.ok(done.boss().stun > 2.5);
  const after = reload(done);
  assert.ok(!run(after, 0.5).includes('break-strike'), '重擊只有一次');
  assert.equal(after.brk.count, 1);
});

test('舊存檔（沒有看破資料）從 0 開始，Boss 血量沿用存檔；損毀的資料不會卡住', () => {
  const { w, m } = arena('sky');
  w.brk.gauge = 1;
  assert.equal(reload(w).brk.gauge, 1);
  const old = reload(w, (s) => {
    delete s.brk;
    for (const x of s.monsters) Object.assign(x, { hp: 500, maxHp: 1000 });
  });
  assert.deepEqual([old.brk.gauge, old.brk.count, old.brk.bar, old.brk.asking], [0, 1, 1, false]);
  assert.deepEqual([old.boss().hp, old.boss().maxHp], [500, 1000]);
  run(old, 1);
  assert.ok(old.elapsed > w.elapsed);
  for (const bad of ['x', 5, [], { gauge: 'a', count: -4, down: 1e9, asking: 'yes', question: 3, used: 7 }]) {
    const r = reload(w, (s) => { s.brk = bad; });
    run(r, 0.5);
    assert.ok(r.elapsed > w.elapsed, JSON.stringify(bad));
  }
  const noQuestion = reload(w, (s) => { s.brk = { asking: true, count: 1, question: { prompt: '1' } }; });
  assert.ok(noQuestion.brk.asking && noQuestion.brk.question === null, '題目損毀時重新出題');
  const noBoss = reload(w, (s) => { s.monsters = []; s.brk = { asking: true, count: 1 }; });
  assert.equal(noBoss.brk.asking, false, '沒有 Boss 時不等待作答');
  assert.ok(m.maxHp > 0);
});

/**
 * 改成「每場最多 2 次、血量一條」時的存檔：沒有 bars、total，Boss 血量為指定的比例。
 * @param {World} w 探險。
 * @param {number} ratio Boss 剩下的血量比例。
 * @param {object} brk 當時的看破資料。
 * @returns {World} 讀回的探險。
 */
function oldFight(w, ratio, brk) {
  return reload(w, (s) => {
    s.brk = { gauge: 0, count: 0, down: 0, asking: false, strike: false, question: null, used: [], safe: 0, ...brk };
    delete s.books;
    const b = s.monsters.find((x) => x.boss);
    b.hp = Math.round(b.maxHp * ratio);
  });
}

test('舊存檔打 Boss 打到一半：血量不變、進度不倒退，從目前這條血接著打，每一種剩餘血量都能打完', () => {
  for (const area of AREA_KEYS) {
    for (const ratio of [1, 0.9, 0.67, 0.5, 0.34, 0.2, 0.01]) {
      for (const count of [0, 1, 2]) {
        const { w } = arena(area);
        const r = oldFight(w, ratio, { count });
        const m = r.boss();
        m.stun = 999;
        assert.equal(m.hp, Math.round(m.maxHp * ratio), '血量不變');
        let asked = 0;
        for (let n = 0; n < 12 && !r.bossDefeated; n++) {
          drain(r);
          if (r.brk.asking) { asked++; answerBreak(r, false); run(r, DT); }
        }
        assert.ok(r.bossDefeated, `${area} ${ratio} ${count}`);
        assert.ok(asked <= 3 - barIndex({ hp: ratio, maxHp: 1 }), `${area} ${ratio} ${count}：打掉的血條不補題`);
      }
    }
  }
});

test('舊存檔的題目正開著：同一題還在，答對照樣重擊，答完接著打', () => {
  for (const ratio of [0.95, 0.5, 0.1]) {
    for (const count of [1, 2]) {
      const { w } = arena('hard');
      const question = makeQuestion({ level: 1 }, seededRng(5));
      const r = oldFight(w, ratio, { count, down: 3, asking: true, question, used: [question.key], safe: 0 });
      assert.deepEqual([r.brk.asking, r.brk.question], [true, question]);
      assert.equal(r.brk.count, r.brk.bar + 1);
      const { hp, maxHp } = r.boss();
      answerBreak(r, true);
      assert.ok(run(r, DT).includes('break-strike'));
      assert.ok(r.bossDefeated ? hp <= maxHp * BREAK.pct : r.boss().hp < hp);
      const again = reload(r);
      assert.equal(again.brk.asking, false, '不會再問同一題');
    }
  }
});

test('新存檔打到第 2、3 條血時讀回：條數、題數都相同', () => {
  const { w, m } = arena('desert');
  for (let k = 1; k <= 2; k++) {
    drain(w);
    answerBreak(w, true);
    run(w, DT);
    const r = reload(w);
    assert.deepEqual([r.brk.count, r.brk.bar, r.brk.total, r.boss().hp], [k, k, k, m.hp]);
  }
});

test('一般樓層的存檔也能照常讀取，進到 Boss 層才開始累積', () => {
  const w = new World(newCharacter('mage', 'a'), { area: 'grass', depth: 1, seed: 9 }, seededRng(1));
  run(w, 1);
  const r = reload(w, (s) => { delete s.brk; });
  run(r, 1);
  assert.deepEqual([r.floorIndex, r.brk.gauge, r.brk.asking], [0, 0, false]);
});

test('設定與單字紀錄：舊設定沒有題目等級時為未選；只取已學會的單字，壞資料視為沒有', () => {
  const data = new Map([['pocketdungeon.settings', '{"saver":true}']]);
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  assert.deepEqual([loadSettings().quizLevel, loadSettings().saver], [0, true]);
  data.set('pocketdungeon.settings', '{"quizLevel":3}');
  assert.equal(loadSettings().quizLevel, 3);
  data.set('pocketdungeon.settings', '{"quizLevel":9}');
  assert.equal(loadSettings().quizLevel, 0);
  assert.deepEqual(loadLearnedWords(), []);
  data.set('words.book', JSON.stringify({ hotel: { seen: 1, learned: true }, taxi: { seen: 2, learned: false }, x: null }));
  assert.deepEqual(loadLearnedWords(), ['hotel']);
  for (const bad of ['[1]', '"a"', '{', 'null']) {
    data.set('words.book', bad);
    assert.deepEqual(loadLearnedWords(), [], bad);
  }
  delete globalThis.localStorage;
});
