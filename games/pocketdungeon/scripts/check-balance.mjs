// 數值平衡檢查：以公式估算練到 Lv30 需要的探險次數、Boss 擊殺時間、Boss 與怪物的單次傷害；以自動玩家實際玩過，檢查新手第一趟與每個區域 Boss 的勝率，每趟的強化石產出，「看破與破綻」加入前後的勝率，求知祭壇的六種祝福與所有兩張組合，怪物研究冊的傷害加成，元素機關房，沒學技能與學好技能、有沒有盾牌的差別，以及天空之城的難度。
// 用法：node scripts/check-balance.mjs [--part <名稱>]（不符合規格時以非 0 結束）。省略 --part 時全部檢查；CI 用 --part 把 PARTS 的每一部分分到不同機器同時執行，內容與場數相同。

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { CLASSES, AREAS, MONSTER_POWER, AREA_KEYS, MONSTERS, BOSSES, FLOORS, MAX_LEVEL, MAX_DEPTH, CRIT_MULT, BLESSINGS, CODEX } from '../src/js/pd/data.js';
import {
  characterStats, speedProfile, damage, dungeonLevel, monsterStats, killReward, makeItem, xpToNext, defenceBase,
} from '../src/js/pd/rules.js';
import { CODEX_TYPES } from '../src/js/pd/codex.js';
import { gearedCharacter } from './bot.mjs';

/** 可以分開執行的部分：基本（第 1～7 項）、求知祭壇（第 8 項，祝福組合分成兩半）、怪物研究冊（第 9 項）、元素機關房（第 10 項）、沒學技能（第 11 項，區域分成兩半，盾牌在第一半）、天空之城的難度（第 12 項）。 */
const PARTS = ['base', 'altar-1', 'altar-2', 'codex', 'elements', 'skills-1', 'skills-2', 'sky'];
/** 這次只執行哪一部分；省略時為全部。 */
const PART = process.argv.includes('--part') ? process.argv[process.argv.indexOf('--part') + 1] : null;
if (PART !== null && !PARTS.includes(PART)) {
  console.error(`沒有「${PART}」這一部分，可用：${PARTS.join('、')}`);
  process.exit(1);
}

/**
 * 這次要不要執行某一部分。
 * @param {string} name 名稱。
 * @returns {boolean} 要執行時為 true。
 */
const wants = (name) => PART === null || PART === name;

const problems = [];

/**
 * 固定回傳 0.5 的亂數（取期望值）。
 * @returns {number} 0.5。
 */
const mid = () => 0.5;

/**
 * 顯示成百分比。
 * @param {number} v 比例。
 * @returns {string} 例如「12%」。
 */
const percent = (v) => `${Math.round(v * 100)}%`;

/**
 * 某等級穿戴精良的武器、頭盔、鎧甲與鞋子（裝備等級等於角色等級，不含飾品）時的屬性。
 * @param {string} cls 職業。
 * @param {number} level 等級。
 * @returns {object} 屬性。
 */
function geared(cls, level) {
  const eq = ['weapon', 'helmet', 'armor', 'boots'].map((slot) => makeItem({ slot, cls, level, rarity: 1 }, mid));
  return characterStats(cls, level, eq);
}

/**
 * 每秒傷害：普通攻擊對單一目標的期望值（法師法球與戰士扇形以單體計算；含盜賊的攻速與爆擊、武僧三連擊的平均）。
 * @param {string} cls 職業。
 * @param {object} s 屬性。
 * @param {number} def 目標防禦。
 * @returns {number} 每秒傷害。
 */
function dps(cls, s, def) {
  const a = CLASSES[cls].attack;
  // 武僧三連擊取三下的平均倍率；盜賊出手較快並計入基本爆擊率的期望值。
  const mult = a.kind === 'combo' ? (2 * a.mult + a.finisher) / 3 : a.mult;
  const crit = 1 + (a.crit || 0) * (CRIT_MULT - 1);
  return (damage(s.atk, def, mult) * crit) / (speedProfile(s.spd).interval * (a.rate || 1));
}

/**
 * 估算一趟探險（3 層加 Boss）的經驗值：每層怪物數取平均，菁英平均 1 隻。
 * @param {string} area 區域。
 * @param {number} depth 深度。
 * @returns {number} 經驗值。
 */
function runXp(area, depth) {
  let xp = 0;
  const avgMult = AREAS[area].monsters.reduce((a, t) => a + MONSTERS[t].xp, 0) / AREAS[area].monsters.length;
  for (let f = 0; f < FLOORS; f++) {
    const lv = dungeonLevel(area, depth, f);
    const count = 14 + f * 2;
    xp += killReward(lv, avgMult, mid).xp * (count - 1) + killReward(lv, avgMult * 3, mid).xp;
  }
  xp += killReward(dungeonLevel(area, depth, FLOORS), 20, mid).xp;
  return xp;
}

// 1. 練到 Lv30 的探險次數：每次選擇等級足夠的最難區域與深度。
if (wants('base')) {
  let level = 1;
  let xp = 0;
  let runs = 0;
  while (level < MAX_LEVEL && runs < 500) {
    let choice = ['easy', 1];
    for (const a of AREA_KEYS) {
      for (let d = 1; d <= MAX_DEPTH; d++) {
        if (dungeonLevel(a, d, FLOORS) <= level + 1) choice = [a, d];
      }
    }
    xp += runXp(...choice);
    runs++;
    while (level < MAX_LEVEL && xp >= xpToNext(level)) {
      xp -= xpToNext(level);
      level++;
    }
  }
  console.log(`練到 Lv30：約 ${runs} 趟`);
  if (runs < 40 || runs > 70) problems.push(`練到 Lv30 需要 ${runs} 趟（應為 40～70）`);
}

// 2. Boss：建議最低等級＋精良裝備，站樁輸出 120 秒內可打倒；單次傷害 ≤ 35% 最大 HP。
if (wants('base')) for (const area of AREA_KEYS) {
  const level = AREAS[area].recommend[0];
  const bl = dungeonLevel(area, 1, FLOORS);
  for (const type of AREAS[area].boss) {
    const b = monsterStats(type, bl, 1, { boss: true, abyss: area === 'expert' });
    for (const cls of Object.keys(CLASSES)) {
      const s = geared(cls, level);
      const { hp, heavy } = AREAS[area].bossPower;
      const ttk = (b.hp * hp) / dps(cls, s, b.def);
      const hit = Math.min(MONSTER_POWER.heavyCap, (damage(b.atk, s.def, 1.2, 1, defenceBase(bl)) * heavy) / s.hp);
      console.log(`${AREAS[area].name} ${BOSSES[type].name} vs ${CLASSES[cls].name} Lv${level}：擊殺 ${ttk.toFixed(0)} 秒，最大單擊 ${(hit * 100).toFixed(0)}%`);
      if (ttk > 120) problems.push(`${AREAS[area].name} ${BOSSES[type].name} ${CLASSES[cls].name} 擊殺 ${ttk.toFixed(0)} 秒 > 120`);
      if (hit > 0.35) problems.push(`${AREAS[area].name} ${BOSSES[type].name} 對 ${CLASSES[cls].name} 單擊 ${(hit * 100).toFixed(0)}% > 35%`);
    }
  }
}

// 3. 一般怪物（含菁英）在任何深度都不能 3 下打倒建議最低等級的角色。
if (wants('base')) for (const area of AREA_KEYS) {
  const level = AREAS[area].recommend[0];
  for (const type of AREAS[area].monsters) {
    for (const cls of Object.keys(CLASSES)) {
      const s = geared(cls, level);
      const m = monsterStats(type, dungeonLevel(area, 1, FLOORS - 1), 1, { elite: true });
      const hit = damage(m.atk, s.def, 1.3, 1, defenceBase(dungeonLevel(area, 1, FLOORS - 1)));
      if (hit * 3 >= s.hp) problems.push(`${AREAS[area].name} 菁英${MONSTERS[type].name} 3 下打倒 ${CLASSES[cls].name}（${hit}／${s.hp}）`);
    }
  }
}

/**
 * 用多個 Worker 平行執行模擬工作（結果與執行順序無關）。
 * @param {object[]} jobs 工作（見 balance-worker.mjs）。
 * @returns {Promise<object[]>} 每個工作的結果，順序與 jobs 相同。
 */
function simulateAll(jobs) {
  return new Promise((resolve, reject) => {
    const out = [];
    let next = 0;
    let left = jobs.length;
    const count = Math.max(1, Math.min(6, availableParallelism() - (process.env.CI ? 0 : 1), jobs.length));
    for (let k = 0; k < count; k++) {
      const worker = new Worker(new URL('./balance-worker.mjs', import.meta.url));
      let at = -1;
      /** 送出下一個工作；沒有了就結束這個 Worker。 */
      const feed = () => {
        if (next >= jobs.length) worker.terminate();
        else worker.postMessage(jobs[at = next++]);
      };
      worker.on('error', reject);
      worker.on('message', (r) => {
        out[at] = r;
        if (--left === 0) resolve(out);
        feed();
      });
      feed();
    }
  });
}

/** 所有職業。 */
const ALL = Object.keys(CLASSES);

// 4. 新手第一趟（翠綠草原深度 1）：新角色與沒有武器的裸裝角色都不能太容易倒下，每個職業都要好上手。
if (wants('base')) {
  /** 每個職業的模擬趟數。 */
  const runs = 40;
  /** 失敗率上限：每個職業、所有職業平均。 */
  const LIMIT = { start: { name: '初始武器', one: 0.25, all: 0.12 }, naked: { name: '裸裝', one: 0.35, all: 0.2 } };
  const list = await simulateAll(['start', 'naked'].flatMap((kind) => ALL.map((cls) => ({ kind, cls, area: 'grass', depth: 1, skill: 0.6, runs }))));
  for (const [kind, limit] of Object.entries(LIMIT)) {
    const rows = list.filter((r) => r.kind === kind);
    const label = `新手第一趟（${limit.name}）`;
    for (const r of rows) if (1 - r.won / runs > limit.one) problems.push(`${label}${CLASSES[r.cls].name} 失敗率 ${percent(1 - r.won / runs)} > ${percent(limit.one)}`);
    const rate = 1 - rows.reduce((a, r) => a + r.won, 0) / (runs * rows.length);
    console.log(`${label}失敗率：平均 ${percent(rate)}，${rows.map((r) => `${CLASSES[r.cls].name} ${percent(1 - r.won / runs)}`).join('、')}`);
    if (rate > limit.all) problems.push(`${label}平均失敗率 ${percent(rate)} > ${percent(limit.all)}`);
  }
}

// 5. 每個區域的 Boss（同等級、整套精良 +2、帶滿藥水）：會閃避就穩贏；從天空之城起，完全不閃避多半會輸；前三區不閃避也能過。
if (wants('base')) {
  /** 每個職業、每個區域的模擬場數。 */
  const runs = 8;
  /** 高手：九成的預警會閃開；完全不閃避。 */
  const [DODGE, STAND] = [0.9, 0];
  /** 不閃避也要能過的前幾區，以及不閃避應該輸掉的後段區域。 */
  const GENTLE = ['grass', 'easy', 'medium'];
  const HARSH = AREA_KEYS.slice(AREA_KEYS.indexOf('sky'));
  const list = await simulateAll(AREA_KEYS.flatMap((area) => [STAND, DODGE].flatMap((skill) => ALL.map((cls) => ({ kind: 'boss', cls, area, depth: 1, skill, runs })))));
  for (const area of AREA_KEYS) {
    const rows = (skill) => list.filter((r) => r.area === area && r.skill === skill);
    const rate = (skill) => rows(skill).reduce((a, r) => a + r.won, 0) / (runs * ALL.length);
    const hit = rows(STAND).reduce((a, r) => a + r.hit, 0) / ALL.length;
    const [stand, dodge] = [rate(STAND), rate(DODGE)];
    console.log(`${AREAS[area].name} Boss：不閃避勝率 ${percent(stand)}、會閃避勝率 ${percent(dodge)}、最重一擊 ${percent(hit)} HP（約 ${Math.ceil(1 / hit)} 下倒下）`);
    if (dodge < 0.9) problems.push(`${AREAS[area].name} Boss 會閃避的勝率 ${percent(dodge)} < 90%`);
    if (GENTLE.includes(area) && stand < 0.9) problems.push(`${AREAS[area].name} Boss 不閃避的勝率 ${percent(stand)} < 90%（前幾區要好上手）`);
    if (HARSH.includes(area) && stand > 0.7) problems.push(`${AREAS[area].name} Boss 不閃避的勝率 ${percent(stand)} > 70%（站著不動不該過關）`);
    if (HARSH.includes(area) && (hit < 0.17 || hit > 0.3)) problems.push(`${AREAS[area].name} Boss 最重一擊 ${percent(hit)} HP（應為 17%～30%，約 4～6 下倒下）`);
  }
}

// 6. 強化石產出：從第一層打完整趟，破關平均約 3～4 顆，不能多到用不完，也不能少到無法強化。
if (wants('base')) {
  /** 每個職業、每個區域的模擬趟數。 */
  const runs = 6;
  /** 每趟平均顆數的範圍。 */
  const [LOW, HIGH] = [2.5, 4.5];
  const list = await simulateAll(['medium', 'expert'].flatMap((area) => ALL.map((cls) => ({ kind: 'loot', cls, area, depth: 1, skill: 0.9, runs }))));
  for (const area of ['medium', 'expert']) {
    const rows = list.filter((r) => r.area === area && r.won);
    const won = rows.reduce((a, r) => a + r.won, 0);
    const mean = (key) => rows.reduce((a, r) => a + r[key] * r.won, 0) / Math.max(1, won);
    console.log(`${AREAS[area].name} 每趟掉落（破關 ${won} 趟平均）：強化石 ${mean('stones').toFixed(1)} 顆、金幣 ${Math.round(mean('gold'))}G`);
    if (mean('stones') < LOW || mean('stones') > HIGH) problems.push(`${AREAS[area].name} 每趟強化石 ${mean('stones').toFixed(1)} 顆（應為 ${LOW}～${HIGH}）`);
  }
}

// 7. 看破與破綻：和關閉這個機制（加入之前的規則與 Boss 血量）比較。不閃避的玩家不能因此更容易過關、前四區不能變難、會閃避仍然穩贏。
//    兩邊都取最不利的假設：不閃避的玩家題目全部答對，其他檢查全部答錯。
if (wants('base')) {
  /** 每個職業、每個區域的模擬場數。 */
  const runs = 30;
  /** 不閃避、閃開六成、閃開九成。 */
  const [STAND, SOME, DODGE] = [0, 0.6, 0.9];
  /** 不能變難的前幾區。 */
  const EARLY = AREA_KEYS.slice(0, 4);
  /** 抽樣誤差的下限（勝率接近 100% 時，公式算出的誤差會是 0）。 */
  const FLOOR = 0.03;
  /** 三種規則：加入之前、題目全部答對、題目全部答錯。 */
  const RULES = { old: { brk: false }, right: { quiz: 1 }, wrong: { quiz: 0 } };
  const jobs = [['old', STAND], ['old', SOME], ['old', DODGE], ['right', STAND], ['wrong', STAND], ['wrong', SOME], ['wrong', DODGE]]
    .flatMap(([rule, skill]) => AREA_KEYS.flatMap((area) => ALL.map((cls) => ({ kind: 'boss', rule, ...RULES[rule], cls, area, depth: 1, skill, runs, from: 100 }))));
  const list = await simulateAll(jobs);
  /**
   * 一組區域的平均結果。
   * @param {string} rule 規則。
   * @param {number} skill 閃避機率。
   * @param {string[]} areas 區域。
   * @returns {{rate: number, n: number, time: number, breaks: number}} 勝率、場數、平均耗時與破綻次數。
   */
  const sum = (rule, skill, areas) => {
    const rows = list.filter((r) => r.rule === rule && r.skill === skill && areas.includes(r.area));
    const mean = (key) => rows.reduce((a, r) => a + r[key], 0) / rows.length;
    return { rate: mean('won') / runs, n: runs * rows.length, time: mean('time'), breaks: mean('breaks') };
  };
  /**
   * 兩個勝率差的容許誤差（標準誤的倍數，有下限）。
   * @param {{rate: number, n: number}} a 結果。
   * @param {{rate: number, n: number}} b 結果。
   * @param {number} k 倍數。
   * @returns {number} 容許誤差。
   */
  const margin = (a, b, k) => Math.max(FLOOR, k * Math.sqrt((a.rate * (1 - a.rate)) / a.n + (b.rate * (1 - b.rate)) / b.n));
  for (const area of AREA_KEYS) {
    const [old, right, wrong] = [sum('old', STAND, [area]), sum('right', STAND, [area]), sum('wrong', DODGE, [area])];
    const before = sum('old', DODGE, [area]);
    console.log(`看破與破綻 ${AREAS[area].name}：不閃避 ${percent(old.rate)} → ${percent(right.rate)}；閃避九成 ${percent(before.rate)} → ${percent(wrong.rate)}（破綻 ${wrong.breaks.toFixed(1)} 次，${before.time.toFixed(0)} → ${wrong.time.toFixed(0)} 秒）`);
    if (right.rate > old.rate + margin(old, right, 3)) problems.push(`${AREAS[area].name} 加入看破與破綻後，不閃避的勝率 ${percent(old.rate)} → ${percent(right.rate)}`);
    if (wrong.rate < 0.9) problems.push(`${AREAS[area].name} 加入看破與破綻後，閃避九成的勝率 ${percent(wrong.rate)} < 90%`);
    if (!EARLY.includes(area)) continue;
    for (const skill of [STAND, SOME, DODGE]) {
      const [a, b] = [sum('old', skill, [area]), sum('wrong', skill, [area])];
      if (b.rate < a.rate - margin(a, b, 2)) problems.push(`${AREAS[area].name} 加入看破與破綻後變難（閃避 ${percent(skill)}）：${percent(a.rate)} → ${percent(b.rate)}`);
    }
  }
  for (const [name, areas] of [['前四區', EARLY], ['天空之城以後', AREA_KEYS.slice(4)]]) {
    const [a, b] = [sum('old', STAND, areas), sum('right', STAND, areas)];
    console.log(`看破與破綻 ${name}平均：不閃避 ${(a.rate * 100).toFixed(1)}% → ${(b.rate * 100).toFixed(1)}%；閃避六成 ${(sum('old', SOME, areas).rate * 100).toFixed(1)}% → ${(sum('wrong', SOME, areas).rate * 100).toFixed(1)}%（全部答錯）`);
    if (b.rate > a.rate + margin(a, b, 2)) problems.push(`${name}加入看破與破綻後，不閃避的平均勝率 ${percent(a.rate)} → ${percent(b.rate)}`);
  }
}

// 8. 求知祭壇：沒有祝福、六種祝福與所有兩張組合，都和看破與破綻一起開。天空之城以後每一區，不閃避的勝率不得超過 60%；
//    每一區閃避九成的勝率至少 90%；前四區不能比沒有祝福時難。題目同樣取最不利的假設（不閃避全對、閃避全錯）。
if (wants('altar-1') || wants('altar-2')) {
  /** 不閃避與閃開九成；每種組合在每個職業、每個區域的場數。 */
  const [STAND, DODGE] = [0, 0.9];
  const RUNS = { [STAND]: 16, [DODGE]: 8 };
  /** 勝率超出範圍或很接近上限（NEAR）時，用更多場數重打一次再判定，避免抽樣誤差誤判。 */
  const RETRY = 150;
  const NEAR = 0.56;
  /** 不閃避的勝率上限、閃避九成的下限。 */
  const LIMIT = { [STAND]: 0.6, [DODGE]: 0.9 };
  const EARLY = AREA_KEYS.slice(0, 4);
  const ids = Object.keys(BLESSINGS);
  const sets = [[], ...ids.map((id) => [id]), ...ids.flatMap((a, k) => ids.slice(k + 1).map((b) => [a, b]))];
  /**
   * 建立一個組合在一個區域的所有職業的工作。
   * @param {number} n 組合的編號。
   * @param {string} area 區域。
   * @param {number} skill 閃避機率。
   * @param {number} runs 每個職業的場數。
   * @returns {object[]} 工作。
   */
  const jobs = (n, area, skill, runs) => ALL.map((cls) => ({ kind: 'boss', set: n, blessings: sets[n], cls, area, depth: 1, skill, runs, quiz: skill === STAND ? 1 : 0, from: 100 }));
  // 分成兩半時各跑一半的組合；「沒有祝福」是比較的基準，兩邊都要。
  const half = PART === 'altar-1' ? 0 : PART === 'altar-2' ? 1 : -1;
  const mine = [...sets.keys()].filter((n) => n === 0 || half < 0 || n % 2 === half);
  const list = await simulateAll(mine.flatMap((n) => AREA_KEYS.flatMap((area) => [STAND, DODGE].flatMap((skill) => jobs(n, area, skill, RUNS[skill])))));
  /**
   * 工作結果的勝率。
   * @param {object[]} rows 結果。
   * @returns {number} 勝率。
   */
  const rate = (rows) => rows.reduce((a, r) => a + r.won, 0) / rows.reduce((a, r) => a + r.runs, 0);
  /**
   * 取出一個組合的結果。
   * @param {number} n 組合的編號。
   * @param {number} skill 閃避機率。
   * @param {string[]} areas 區域。
   * @returns {object[]} 結果。
   */
  const rows = (n, skill, areas) => list.filter((r) => r.set === n && r.skill === skill && areas.includes(r.area));
  const late = AREA_KEYS.slice(4);
  for (const n of mine) {
    const set = sets[n];
    const name = set.map((id) => BLESSINGS[id].name).join('＋') || '沒有祝福';
    const notes = [];
    for (const area of AREA_KEYS) {
      for (const skill of [STAND, DODGE]) {
        const bad = (v) => (skill === STAND ? !EARLY.includes(area) && v > LIMIT[skill] : v < LIMIT[skill]);
        const v = rate(rows(n, skill, [area]));
        if (!bad(v) && !(skill === STAND && !EARLY.includes(area) && v > NEAR)) continue;
        const again = rate(await simulateAll(jobs(n, area, skill, RETRY)));
        notes.push(`${AREAS[area].name}${skill === STAND ? '不閃避' : '閃避九成'} ${percent(v)}，重打 ${RETRY * ALL.length} 場為 ${(again * 100).toFixed(1)}%`);
        if (bad(again)) problems.push(`祝福「${name}」在${AREAS[area].name}，${skill === STAND ? '不閃避' : '閃避九成'}的勝率 ${(again * 100).toFixed(1)}%（應${skill === STAND ? '不超過 60%' : '至少 90%'}）`);
      }
    }
    for (const skill of [STAND, DODGE]) {
      const [a, b] = [rows(0, skill, EARLY), rows(n, skill, EARLY)];
      if (rate(b) < rate(a) - 0.03) problems.push(`祝福「${name}」讓前四區變難：${percent(rate(a))} → ${percent(rate(b))}`);
    }
    const top = late.map((area) => [rate(rows(n, STAND, [area])), area]).sort((a, b) => b[0] - a[0])[0];
    console.log(`祝福 ${name}：前四區不閃避 ${(rate(rows(n, STAND, EARLY)) * 100).toFixed(1)}%；天空之城以後不閃避 ${(rate(rows(n, STAND, late)) * 100).toFixed(1)}%（最高${AREAS[top[1]].name} ${percent(top[0])}）、閃避九成 ${(rate(rows(n, DODGE, late)) * 100).toFixed(1)}%${notes.length ? `；${notes.join('；')}` : ''}`);
  }
}

// 9. 怪物研究冊：15 種全部理解和完全沒有相比，和看破與破綻、求知祭壇（利刃＋守護）一起開。
//    Boss 戰（同一組種子）必須完全相同；從第一層打完整趟時，勝率不能變低，每趟的金幣與經驗值變化在 5% 以內。
if (wants('codex')) {
  const base = { blessings: ['blade', 'guard'], depth: 1, from: 100 };
  const pair = (job) => [false, true].map((studied) => ({ ...base, ...job, studied }));
  const boss = await simulateAll(AREA_KEYS.flatMap((area) => [0, 0.9].flatMap((skill) => ALL.flatMap((cls) => pair({ kind: 'boss', cls, area, skill, runs: 4 })))));
  let same = 0;
  for (let k = 0; k < boss.length; k += 2) {
    const [a, b] = [boss[k], boss[k + 1]];
    if (a.won === b.won && a.time === b.time && a.hit === b.hit) same++;
    else problems.push(`研究冊改變了${AREAS[a.area].name}的 Boss 戰（${CLASSES[a.cls].name}）：勝 ${a.won} → ${b.won}、${a.time.toFixed(1)} → ${b.time.toFixed(1)} 秒`);
  }
  console.log(`研究冊 Boss 戰：${same}／${boss.length / 2} 組完全相同`);
  /** 每個職業、每個區域的模擬趟數。 */
  const runs = 12;
  const early = AREA_KEYS.slice(0, 4);
  const late = AREA_KEYS.slice(4).filter((area) => AREAS[area].monsters.some((t) => CODEX_TYPES.includes(t)));
  for (const [name, areas] of [['前四區', early], ['後段區域', late]]) {
    const list = await simulateAll(areas.flatMap((area) => ALL.flatMap((cls) => pair({ kind: 'loot', cls, area, skill: 0.6, runs }))));
    /**
     * 有或沒有研究冊時的平均：勝率、前三層耗時，以及每趟所得（先求每區平均再合計，避免高等區域的權重受勝場影響）。
     * @param {boolean} studied 是否全部理解。
     * @returns {{rate: number, n: number, floorTime: number, gold: number, xp: number}} 平均。
     */
    const sum = (studied) => {
      const rows = list.filter((r) => r.studied === studied);
      const won = rows.reduce((a, r) => a + r.won, 0);
      const mean = (area, key) => rows.filter((r) => r.area === area).reduce((a, r) => a + r[key] * r.won, 0) / Math.max(1, rows.filter((r) => r.area === area).reduce((a, r) => a + r.won, 0));
      const each = (key) => areas.map((area) => mean(area, key));
      return { rate: won / (runs * rows.length), n: runs * rows.length, floorTime: each('floorTime').reduce((a, v) => a + v, 0) / areas.length, gold: each('gold'), xp: each('xp') };
    };
    const [a, b] = [sum(false), sum(true)];
    /** 各區所得變化的平均（比例）。 */
    const change = (key) => a[key].reduce((n, v, k) => n + b[key][k] / v - 1, 0) / areas.length;
    console.log(`研究冊 ${name}（全部 +${CODEX.bonus * 100}%）：勝率 ${(a.rate * 100).toFixed(1)}% → ${(b.rate * 100).toFixed(1)}%；前三層 ${a.floorTime.toFixed(0)} → ${b.floorTime.toFixed(0)} 秒；金幣 ${(change('gold') * 100).toFixed(1)}%、經驗值 ${(change('xp') * 100).toFixed(1)}%`);
    const margin = Math.max(0.03, 2 * Math.sqrt((a.rate * (1 - a.rate)) / a.n + (b.rate * (1 - b.rate)) / b.n));
    if (b.rate < a.rate - margin) problems.push(`研究冊讓${name}變難：${percent(a.rate)} → ${percent(b.rate)}`);
    for (const [key, label] of [['gold', '金幣'], ['xp', '經驗值']]) if (Math.abs(change(key)) > 0.05) problems.push(`研究冊讓${name}每趟的${label}變化 ${(change(key) * 100).toFixed(1)}%（應在 5% 以內）`);
  }
}

// 10. 元素機關房（冰晶要塞）：加入之前、不理機關、會用機關、站在水裡亂用，都和看破與破綻、求知祭壇（利刃＋守護）、怪物研究冊一起開。
//     Boss 戰必須完全相同；不理機關不能變難，會用的不能大幅提高勝率；每趟的金幣與經驗值變化在 5% 以內。
//     單看機關房：會用的明顯少受傷，但不能幾乎不受傷；亂用不會比不用好。
if (wants('elements')) {
  const base = { area: 'hard', depth: 1, blessings: ['blade', 'guard'], studied: true };
  const boss = await simulateAll([0, 0.9].flatMap((skill) => ALL.flatMap((cls) => [false, 'use'].map((elem) => ({ ...base, kind: 'boss', cls, skill, elem, runs: 6, from: 100 })))));
  let same = 0;
  for (let k = 0; k < boss.length; k += 2) {
    const [a, b] = [boss[k], boss[k + 1]];
    if (a.won === b.won && a.time === b.time && a.hit === b.hit) same++;
    else problems.push(`元素機關房改變了 Boss 戰（${CLASSES[a.cls].name}）`);
  }
  console.log(`元素機關房 Boss 戰：${same}／${boss.length / 2} 組完全相同`);
  /** 四種情況。 */
  const MODES = { off: ['加入之前', false], skip: ['不理機關', 'skip'], use: ['會用機關', 'use'], misuse: ['亂用機關', 'misuse'] };
  /** 每個職業、每種閃避機率分成幾批、每批幾趟。 */
  const [batches, runs] = [4, 20];
  /** 少閃避與閃開六成。 */
  const SKILLS = [0.2, 0.6];
  /** 會用機關的勝率最多比加入之前高多少。 */
  const EASY = 0.06;
  const full = await simulateAll(Object.values(MODES).flatMap(([, elem]) => SKILLS.flatMap((skill) => ALL.flatMap((cls) => Array.from({ length: batches }, (_, k) => ({ ...base, kind: 'loot', cls, skill, elem, runs, from: 1000 + k * runs }))))));
  /**
   * 一種情況的平均：勝率、趟數、破關時的金幣、經驗值、強化石與前三層耗時、每趟受到的傷害。
   * @param {false | string} elem 機關的用法。
   * @returns {{rate: number, n: number, gold: number, xp: number, stones: number, floorTime: number, taken: number}} 平均。
   */
  const sum = (elem) => {
    const rows = full.filter((r) => r.elem === elem);
    const won = rows.reduce((a, r) => a + r.won, 0);
    const mean = (key) => rows.reduce((a, r) => a + r[key] * r.won, 0) / Math.max(1, won);
    return { rate: won / (runs * rows.length), n: runs * rows.length, gold: mean('gold'), xp: mean('xp'), stones: mean('stones'), floorTime: mean('floorTime'), taken: rows.reduce((a, r) => a + r.taken, 0) / rows.length };
  };
  const off = sum(false);
  for (const [name, elem] of Object.values(MODES)) {
    const v = sum(elem);
    const [gold, xp] = [v.gold / off.gold - 1, v.xp / off.xp - 1];
    console.log(`元素機關房 ${name}：勝率 ${(v.rate * 100).toFixed(1)}%；前三層 ${v.floorTime.toFixed(0)} 秒；受到傷害 ${v.taken.toFixed(2)} 倍 HP；金幣 ${(gold * 100).toFixed(1)}%、經驗值 ${(xp * 100).toFixed(1)}%、強化石 ${v.stones.toFixed(2)} 顆`);
    const margin = Math.max(0.03, 2 * Math.sqrt((off.rate * (1 - off.rate)) / off.n + (v.rate * (1 - v.rate)) / v.n));
    if (elem === 'skip' && v.rate < off.rate - margin) problems.push(`元素機關房讓不用機關的玩家變難：${percent(off.rate)} → ${percent(v.rate)}`);
    if (elem && v.rate > off.rate + EASY) problems.push(`元素機關房讓${name}的玩家太容易過關：${percent(off.rate)} → ${percent(v.rate)}`);
    for (const [change, label] of [[gold, '金幣'], [xp, '經驗值']]) if (Math.abs(change) > 0.05) problems.push(`元素機關房（${name}）每趟的${label}變化 ${(change * 100).toFixed(1)}%（應在 5% 以內）`);
  }
  const rooms = await simulateAll(['skip', 'use', 'misuse'].flatMap((elem) => ALL.map((cls) => ({ ...base, kind: 'room', cls, skill: 0.6, elem, runs: 60, from: 3000 }))));
  // 單看一間機關房時，每間平均受到的傷害（最大 HP 的比例）、耗時與電到的怪物數。
  const room = (elem, key) => {
    const rows = rooms.filter((r) => r.elem === elem);
    return rows.reduce((a, r) => a + r[key] * r.n, 0) / rows.reduce((a, r) => a + r.n, 0);
  };
  console.log(`元素機關房 單看一間：受到傷害 不理 ${(room('skip', 'taken') * 100).toFixed(1)}%、會用 ${(room('use', 'taken') * 100).toFixed(1)}%、亂用 ${(room('misuse', 'taken') * 100).toFixed(1)}% HP；耗時 ${['skip', 'use', 'misuse'].map((e) => room(e, 'time').toFixed(1)).join('、')} 秒；會用時電到 ${room('use', 'shocks').toFixed(1)} 隻`);
  const ratio = room('use', 'taken') / room('skip', 'taken');
  if (ratio > 0.85 || ratio < 0.4) problems.push(`會用機關時，機關房裡受到的傷害是不用時的 ${percent(ratio)}（應為 40%～85%）`);
  if (room('misuse', 'taken') < room('skip', 'taken')) problems.push('亂用機關反而比不用機關少受傷');
}

// 11. 沒學技能：六種職業在每一區同等級、同裝備（精良 +2，能拿盾牌的都拿），比較從沒打開過技能頁（none）與學好技能（good）的角色，從第一層打完整趟。
//     學好技能的每個職業在每一區都要過得去；前四區沒學技能也要過得去；學好技能不能比沒學差（「技能還沒用」的提醒說的是真的）。
//     天空之城以後沒學技能的勝率只列出、不設底線：現況多數近戰職業接近 0%，照實顯示。另外在冰晶要塞單獨看盾牌的影響。
if (wants('skills-1') || wants('skills-2')) {
  /** 每個職業、每個區域的趟數；低於底線時用更多趟數重打一次再判定，避免抽樣誤差誤判。 */
  const [RUNS, RETRY] = [20, 120];
  /** 閃開六成的預警；看盾牌時只閃開兩成（挨打較多，盾牌才有差別）。 */
  const [SOME, FEW] = [0.6, 0.2];
  /** 底線：每個職業、每一區六種職業的平均。 */
  const LIMIT = { good: { name: '學好技能', one: 0.65, all: 0.85 }, none: { name: '沒學技能', one: 0.75, all: 0.9 } };
  /** 自動玩家走位卡住、時間用完的趟數比例上限；這些不是打不過，不算進勝率，但太多就代表結果不可信。 */
  const MAX_STUCK = 0.05;
  /** 沒學技能也要過得去的前幾區。 */
  const EARLY = AREA_KEYS.slice(0, 4);
  /** 沒學技能時勝率低於這個值，列為「幾乎過不了」。 */
  const STUCK = 0.1;
  /**
   * 建立一個職業在一個區域的工作。
   * @param {string} learn 技能的學習程度。
   * @param {string} area 區域。
   * @param {string} cls 職業。
   * @param {number} runs 趟數。
   * @param {object} [more] 其他設定。
   * @returns {object[]} 工作（每 20 趟一批）。
   */
  const jobs = (learn, area, cls, runs, more = {}) => Array.from({ length: runs / 20 }, (_, k) => ({ kind: 'loot', learn, area, cls, depth: 1, skill: SOME, unstick: true, runs: 20, from: 5000 + k * 20, ...more }));
  /**
   * 工作結果的勝率：破關的趟數 ÷（破關＋倒下），不含卡住的趟。
   * @param {object[]} rows 結果。
   * @returns {number} 勝率。
   */
  const rate = (rows) => rows.reduce((a, r) => a + r.won, 0) / rows.reduce((a, r) => a + r.runs - r.stuck, 0);
  // 分成兩半時各跑一半的區域（交錯分配，兩邊耗時接近）；盾牌只在第一半跑一次。
  const half = PART === 'skills-1' ? 0 : PART === 'skills-2' ? 1 : -1;
  const mine = AREA_KEYS.filter((_, k) => half < 0 || k % 2 === half);
  const holders = ALL.filter((cls) => gearedCharacter(cls, 17, 1, 2).equipped.offhand);
  const shieldJobs = half === 1 ? [] : ['none', 'good'].flatMap((learn) => [false, true].flatMap((shield) => holders.flatMap((cls) => jobs(learn, 'hard', cls, 40, { skill: FEW, shield, part: 'shield' }))));
  const all = await simulateAll([...mine.flatMap((area) => ['none', 'good'].flatMap((learn) => ALL.flatMap((cls) => jobs(learn, area, cls, RUNS)))), ...shieldJobs]);
  const list = all.filter((r) => r.part !== 'shield');
  const lost = all.reduce((a, r) => a + r.stuck, 0) / all.reduce((a, r) => a + r.runs, 0);
  console.log(`沒學技能的比較：自動玩家卡住的趟數 ${(lost * 100).toFixed(1)}%（不計入勝率）`);
  if (lost > MAX_STUCK) problems.push(`沒學技能的比較有 ${percent(lost)} 的趟數卡住（應在 ${percent(MAX_STUCK)} 以內）`);
  const stuck = [];
  for (const area of mine) {
    const pick = (learn, cls) => list.filter((r) => r.area === area && r.learn === learn && (!cls || r.cls === cls));
    for (const [learn, limit] of Object.entries(LIMIT)) {
      if (learn === 'none' && !EARLY.includes(area)) continue;
      const label = `${AREAS[area].name} ${limit.name}`;
      const low = ALL.filter((cls) => rate(pick(learn, cls)) < limit.one);
      if (low.length) {
        const again = await simulateAll(low.flatMap((cls) => jobs(learn, area, cls, RETRY)));
        for (const cls of low) {
          const v = rate(again.filter((r) => r.cls === cls));
          console.log(`${label}的${CLASSES[cls].name} ${percent(rate(pick(learn, cls)))}，重打 ${RETRY} 趟為 ${percent(v)}`);
          if (v < limit.one) problems.push(`${label}的${CLASSES[cls].name}勝率 ${percent(v)} < ${percent(limit.one)}`);
        }
      }
      if (rate(pick(learn)) < limit.all) problems.push(`${label}的平均勝率 ${percent(rate(pick(learn)))} < ${percent(limit.all)}`);
    }
    const [none, good] = [rate(pick('none')), rate(pick('good'))];
    if (good < none - 0.1) problems.push(`${AREAS[area].name} 學好技能的平均勝率 ${percent(good)} 反而比沒學的 ${percent(none)} 低`);
    const bad = ALL.filter((cls) => rate(pick('none', cls)) <= STUCK);
    if (bad.length) stuck.push(`${AREAS[area].name}（${bad.map((cls) => CLASSES[cls].name).join('、')}）`);
    console.log(`沒學 → 學好技能 ${AREAS[area].name}：平均 ${percent(none)} → ${percent(good)}；${ALL.map((cls) => `${CLASSES[cls].name} ${percent(rate(pick('none', cls)))} → ${percent(rate(pick('good', cls)))}`).join('、')}`);
  }
  if (stuck.length) console.log(`沒學技能幾乎過不了（勝率 ${percent(STUCK)} 以下，只列出、不算不通過）：${stuck.join('、')}`);
  if (shieldJobs.length) {
    /** 盾牌比較的勝率：技能的學習程度、有沒有拿盾牌。 */
    const shield = (learn, on) => rate(all.filter((r) => r.part === 'shield' && r.learn === learn && r.shield === on));
    console.log(`盾牌 冰晶要塞（${holders.map((cls) => CLASSES[cls].name).join('、')}，只閃開兩成）：沒學技能 無盾 ${percent(shield('none', false))}、有盾 ${percent(shield('none', true))}；學好技能 無盾 ${percent(shield('good', false))}、有盾 ${percent(shield('good', true))}`);
    if (shield('good', false) < 0.7) problems.push(`冰晶要塞學好技能但沒有盾牌的勝率 ${percent(shield('good', false))} < 70%`);
    for (const learn of ['none', 'good']) if (shield(learn, true) < shield(learn, false) - 0.1) problems.push('冰晶要塞拿盾牌的勝率反而比沒拿低');
  }
}

// 12. 天空之城的難度：介於冰晶要塞與死靈墓地之間。學好技能的近戰沒拿盾牌也過得去、拿了就穩；沒學技能的近戰有機會但明顯較難；
//     不閃避仍然多半會輸（祝福由第 8 項檢查）；進化 Boss 與最深的深度不能變得過於簡單；破關的所得和調整前相同。
if (wants('sky')) {
  /** 每一組每個職業的趟數（勝率 67% 時標準誤約 3.3 個百分點）；進化與深度、和冰晶要塞比較時的趟數。 */
  const [RUNS, SIDE] = [200, 60];
  /** 近戰職業與能拿盾牌的職業。 */
  const MELEE = ['warrior', 'thief', 'monk', 'knight'];
  const HOLDERS = ALL.filter((cls) => gearedCharacter(cls, 21, 1, 2).equipped.offhand);
  /** 學好技能但沒拿盾牌時，每個職業的勝率下限（盜賊為調整前的勝率）；拿了盾牌（或不能拿）時每個職業的下限。 */
  const BARE = { warrior: 0.6, thief: 0.79, knight: 0.7 };
  const FULL = 0.85;
  /** 沒學技能的近戰：平均勝率的範圍、每個職業的上限，以及平均至少要比學好技能低多少。 */
  const NONE = { low: 0.15, high: 0.45, gap: 0.3 };
  /** 完全不閃避的勝率上限（六種職業平均）；進化 Boss 與深度 5 學好技能的勝率，至少要比原本低多少；深度 5 沒學技能的近戰勝率上限。 */
  const [STAND, HARDER, DEEP_NONE] = [0.6, 0.1, 0.2];
  /** 調整前的天空之城，用來比較所得。 */
  const OLD = { bossPower: { heavy: 5, pace: 1.6, hp: 1.6, potionCd: 10 } };
  /** 所得比較的趟數，以及容許的變化。 */
  const [LOOT_RUNS, CHANGE] = [160, 0.05];
  /**
   * 建立一組的工作（每 20 趟一批）。
   * @param {string} part 組別。
   * @param {string[]} classes 職業。
   * @param {number} runs 每個職業的趟數。
   * @param {object} [more] 其他設定。
   * @returns {object[]} 工作。
   */
  const jobs = (part, classes, runs, more = {}) => classes.flatMap((cls) => Array.from({ length: runs / 20 }, (_, k) => ({ kind: 'loot', part, cls, area: 'sky', depth: 1, skill: 0.6, learn: 'good', unstick: true, runs: 20, from: 5000 + k * 20, ...more })));
  const list = await simulateAll([
    ...jobs('bare', HOLDERS, RUNS, { shield: false }),
    ...jobs('good', ALL, RUNS),
    ...jobs('none', MELEE, RUNS, { learn: 'none' }),
    ...jobs('stand', ALL, SIDE, { learn: 'full', skill: 0 }),
    ...jobs('tank', ALL, SIDE, { skill: 0 }),
    ...jobs('tankBless', ALL, SIDE, { skill: 0, blessings: ['blade', 'nectar'] }),
    ...jobs('evo', ALL, SIDE, { evo: true }),
    ...jobs('evoStand', ALL, SIDE, { evo: true, learn: 'full', skill: 0 }),
    ...jobs('deep', ALL, SIDE, { depth: MAX_DEPTH }),
    ...jobs('deepNone', MELEE, SIDE, { depth: MAX_DEPTH, learn: 'none' }),
    ...jobs('deepStand', ALL, SIDE, { depth: MAX_DEPTH, learn: 'full', skill: 0 }),
    ...['hard', 'sky'].flatMap((area) => jobs(`few-${area}`, HOLDERS, SIDE, { area, skill: 0.2, shield: false })),
    ...jobs('lootNew', ALL, LOOT_RUNS, { skill: 0.9 }),
    ...jobs('lootOld', ALL, LOOT_RUNS, { skill: 0.9, power: OLD }),
  ]);
  /**
   * 一組的勝率與標準誤：破關的趟數 ÷（破關＋倒下），不含卡住的趟。
   * @param {string} part 組別。
   * @param {string} [cls] 職業（省略時為全部）。
   * @returns {{rate: number, text: string}} 勝率與顯示文字（含標準誤）。
   */
  const result = (part, cls) => {
    const rows = list.filter((r) => r.part === part && (!cls || r.cls === cls));
    const n = rows.reduce((a, r) => a + r.runs - r.stuck, 0);
    const rate = rows.reduce((a, r) => a + r.won, 0) / n;
    return { rate, text: `${percent(rate)}（±${(100 * Math.sqrt((rate * (1 - rate)) / n)).toFixed(1)}）` };
  };
  /**
   * 列出一組每個職業的勝率。
   * @param {string} label 說明。
   * @param {string} part 組別。
   * @param {string[]} classes 職業。
   */
  const show = (label, part, classes) => console.log(`天空之城 ${label}：平均 ${result(part).text}；${classes.map((cls) => `${CLASSES[cls].name} ${result(part, cls).text}`).join('、')}`);
  show('學好技能、沒拿盾牌', 'bare', HOLDERS);
  show('學好技能、能拿盾牌的都拿', 'good', ALL);
  show('沒學技能的近戰', 'none', MELEE);
  show('完全不閃避', 'stand', ALL);
  // 帶滿補血與護盾技能又拿盾牌時，不閃避也比較容易過關；這兩組只列出、不設上限（上限以只帶攻擊技能的第 8 項與上面的 stand 為準）。
  show('完全不閃避、帶補血與護盾技能（只列出、不算不通過）', 'tank', ALL);
  show('完全不閃避、帶補血與護盾技能、祝福利刃＋甘露（只列出、不算不通過）', 'tankBless', ALL);
  show('進化 Boss、學好技能', 'evo', ALL);
  show('進化 Boss、完全不閃避', 'evoStand', ALL);
  show(`深度 ${MAX_DEPTH}、學好技能`, 'deep', ALL);
  show(`深度 ${MAX_DEPTH}、沒學技能的近戰`, 'deepNone', MELEE);
  show(`深度 ${MAX_DEPTH}、完全不閃避`, 'deepStand', ALL);
  const lost = list.reduce((a, r) => a + r.stuck, 0) / list.reduce((a, r) => a + r.runs, 0);
  if (lost > 0.05) problems.push(`天空之城有 ${percent(lost)} 的趟數卡住（應在 5% 以內）`);
  for (const cls of HOLDERS) if (result('bare', cls).rate < BARE[cls]) problems.push(`天空之城學好技能、沒拿盾牌的${CLASSES[cls].name}勝率 ${percent(result('bare', cls).rate)} < ${percent(BARE[cls])}`);
  for (const cls of ALL) if (result('good', cls).rate < FULL) problems.push(`天空之城學好技能的${CLASSES[cls].name}勝率 ${percent(result('good', cls).rate)} < ${percent(FULL)}`);
  const none = result('none').rate;
  if (none < NONE.low || none > NONE.high) problems.push(`天空之城沒學技能的近戰平均勝率 ${percent(none)}（應為 ${percent(NONE.low)}～${percent(NONE.high)}）`);
  for (const cls of MELEE) if (result('none', cls).rate > NONE.high) problems.push(`天空之城沒學技能的${CLASSES[cls].name}勝率 ${percent(result('none', cls).rate)} > ${percent(NONE.high)}`);
  const good = MELEE.reduce((a, cls) => a + result('good', cls).rate, 0) / MELEE.length;
  if (none > good - NONE.gap) problems.push(`天空之城沒學技能的近戰 ${percent(none)}，和學好技能的 ${percent(good)} 差不到 ${percent(NONE.gap)}`);
  for (const [part, label] of [['stand', ''], ['evoStand', '進化 Boss'], ['deepStand', `深度 ${MAX_DEPTH}`]]) if (result(part).rate > STAND) problems.push(`天空之城${label}完全不閃避的勝率 ${percent(result(part).rate)} > ${percent(STAND)}`);
  for (const [part, label] of [['evo', '進化 Boss'], ['deep', `深度 ${MAX_DEPTH}`]]) if (result(part).rate > result('good').rate - HARDER) problems.push(`天空之城${label}太簡單：學好技能 ${percent(result(part).rate)}，深度 1 為 ${percent(result('good').rate)}`);
  if (result('deepNone').rate > DEEP_NONE) problems.push(`天空之城深度 ${MAX_DEPTH} 沒學技能的近戰勝率 ${percent(result('deepNone').rate)} > ${percent(DEEP_NONE)}`);
  const [ice, sky] = [result('few-hard'), result('few-sky')];
  console.log(`只閃開兩成、學好技能、沒拿盾牌（${HOLDERS.map((cls) => CLASSES[cls].name).join('、')}）：冰晶要塞 ${ice.text} → 天空之城 ${sky.text}`);
  if (sky.rate > ice.rate - HARDER) problems.push(`天空之城沒有比冰晶要塞難：${percent(ice.rate)} → ${percent(sky.rate)}`);
  // 先求每個職業破關的平均再合計，避免某個職業勝場變多而改變比重。
  const mean = (part, key) => ALL.reduce((a, cls) => {
    const rows = list.filter((r) => r.part === part && r.cls === cls);
    return a + rows.reduce((n, r) => n + r[key] * r.won, 0) / Math.max(1, rows.reduce((n, r) => n + r.won, 0));
  }, 0) / ALL.length;
  const changes = Object.entries({ gold: '金幣', xp: '經驗值', stones: '強化石', items: '裝備與寶石' }).map(([key, label]) => [label, mean('lootOld', key), mean('lootNew', key)]);
  console.log(`天空之城破關一趟的所得（調整前 → 後，各 ${LOOT_RUNS * ALL.length} 趟）：${changes.map(([label, a, b]) => `${label} ${a.toFixed(1)} → ${b.toFixed(1)}（${((b / a - 1) * 100).toFixed(1)}%）`).join('、')}`);
  for (const [label, a, b] of changes) if (Math.abs(b / a - 1) > CHANGE) problems.push(`天空之城破關一趟的${label}變化 ${((b / a - 1) * 100).toFixed(1)}%（應在 5% 以內）`);
}

if (problems.length) {
  console.error(`\n不符合：\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\n平衡檢查通過');
