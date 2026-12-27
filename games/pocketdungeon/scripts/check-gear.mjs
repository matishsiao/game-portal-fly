// 裝備推薦檢查：每個職業在低、中、高等級隨機產生身上與背包的裝備，分別照舊推薦（四項屬性固定加權）與新推薦（gear.js）一路換到沒有「▲」，再打同樣的 Boss 比較勝率、擊殺時間與受到的傷害。
// 用法：node scripts/check-gear.mjs [--cases <每格角色數，預設 12>] [--runs <每個角色的場數，預設 40>] [--workers <平行數，預設 6>] [--seed <種子>] [--cls <只看一個職業>] [--plain] [--whole]
// --whole 時從第一層打完整趟（較慢，請減少 --cases 與 --runs），省略時直接打 Boss。--plain 時裝備沒有寶石與附帶的異常狀態，只看攻擊、防禦、HP 與速度的取捨。
// 新推薦有任何職業的勝率明顯變差（超過 2 個標準誤且達 1 個百分點）時以非 0 結束。

import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { BOSSES, CLASSES, CLASS_KEYS, EQUIP_SLOTS, FLOORS } from '../src/js/pd/data.js';
import { characterStats, makeItem, powerScore, rollGem, seededRng, socketCount } from '../src/js/pd/rules.js';
import { passiveBonus } from '../src/js/pd/skills.js';
import { gearAdvisor, wearBlock, wearing } from '../src/js/pd/gear.js';
import { equip } from '../src/js/pd/village.js';
import { gearedCharacter, playRun } from './bot.mjs';

/** 低、中、高等級：名稱、角色等級、區域與深度（Boss 的地城等級與角色相近）。 */
const BANDS = [
  { name: '低', level: 6, area: 'easy', depth: 1 },
  { name: '中', level: 24, area: 'necro', depth: 1 },
  { name: '高', level: 48, area: 'demon', depth: 1 },
];
/** Boss 依職業調整強度，讓舊推薦約有六成勝率，才看得出差別；倍率限制在這個範圍。 */
const POWER_RANGE = [0.7, 4];
/** 勝率相差不到 5 個百分點或不到 2 個標準誤時算差不多，改看擊殺時間；時間相差 5% 以內也算差不多。 */
const [WIN_SAME, TIME_SAME] = [0.05, 0.05];

/**
 * 讀取數字參數。
 * @param {string} name 參數名稱。
 * @param {number} fallback 沒有時的值。
 * @returns {number} 值。
 */
const arg = (name, fallback) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback);

/**
 * 隨機一件裝備：等級在角色附近，稀有度以精良為主，可能強化過、鑲著寶石。
 * @param {string} cls 職業。
 * @param {string} slot 部位。
 * @param {number} level 角色等級。
 * @param {() => number} rng 亂數。
 * @param {number} n 編號。
 * @param {boolean} plain 沒有寶石與附帶的異常狀態。
 * @returns {object} 裝備。
 */
function randomItem(cls, slot, level, rng, n, plain) {
  const it = makeItem({ slot, cls, level: Math.max(1, level - Math.floor(rng() * 6)), rarity: [0, 1, 1, 2][Math.floor(rng() * 4)] }, rng);
  it.id = `i${n}`;
  it.enhance = Math.floor(rng() * 4);
  if (plain) {
    delete it.status;
    return it;
  }
  for (let k = 0; k < socketCount(it); k++) if (rng() < 0.3) it.gems.push(rollGem(level, rng));
  // 附魔石只能鑲在武器上。
  if (slot !== 'weapon') it.gems = it.gems.filter((g) => !/^(venom|dream|thunder)/.test(g));
  return it;
}

/**
 * 舊的推薦：HP ÷ 4 ＋ 攻擊 × 3 ＋ 防禦 × 2 ＋ 速度 ÷ 2 提高就算。
 * @param {object} ch 角色。
 * @returns {(item: object) => {slot: string, gain: number, better: boolean}} 推薦。
 */
function oldAdvisor(ch) {
  /** 戰力。 */
  const score = (eq) => powerScore(characterStats(ch.cls, ch.level, Object.values(eq), ch.rebirth || 0, passiveBonus({ ...ch, equipped: eq })));
  const now = score(ch.equipped);
  return (item) => {
    let out = { slot: '', gain: -Infinity, better: false };
    if (wearBlock(ch, item)) return out;
    for (const { key } of EQUIP_SLOTS.filter((e) => e.slot === item.slot)) {
      const gain = score(wearing(ch.equipped, item, key)) - now;
      if (gain > out.gain) out = { slot: key, gain, better: gain > 0 };
    }
    return out;
  };
}

/**
 * 照推薦一件一件換上（每次換變強最多的），直到沒有推薦。
 * @param {object} ch 角色（會被修改）。
 * @param {(ch: object) => (item: object) => object} advisor 推薦方式。
 * @returns {number} 換了幾次；超過 100 次視為來回推薦，回傳 Infinity。
 */
function follow(ch, advisor) {
  for (let n = 0; n < 100; n++) {
    const advise = advisor(ch);
    const best = ch.bag.map((it) => ({ it, a: advise(it) })).filter((x) => x.a.better).sort((x, y) => y.a.gain - x.a.gain)[0];
    if (!best) return n;
    if (!equip(ch, best.it.id, best.a.slot).ok) throw new Error('推薦了不能穿的裝備');
  }
  return Infinity;
}

/**
 * 一格（職業 × 等級）的比較。
 * @param {{cls: string, band: number, cases: number, runs: number, seed: number, plain: boolean, whole: boolean}} job 工作。
 * @returns {object} 統計。
 */
function compare({ cls, band, cases, runs, seed, plain, whole }) {
  const { level, area, depth } = BANDS[band];
  const rng = seededRng(seed * 7919 + band * 101 + CLASS_KEYS.indexOf(cls) + 1);
  const base = structuredClone(BOSSES);
  /** 調整 Boss 的強度。 */
  const setPower = (d) => {
    for (const k of Object.keys(BOSSES)) Object.assign(BOSSES[k], { hp: base[k].hp * d, atk: base[k].atk * d });
  };
  /** 用這組裝備打 n 場，兩邊用同樣的種子。 */
  const fight = (equipped, learn, n, from) => {
    const out = { win: 0, time: 0, taken: 0, wins: [] };
    for (let k = 0; k < n; k++) {
      const ch = gearedCharacter(cls, level, 0, 0, { learn });
      ch.equipped = structuredClone(equipped);
      const r = playRun(ch, { area, depth, skill: 0.3 + 0.1 * (k % 5), seed: from + k, rng: seededRng(from * 13 + k * 31 + 7), floor: whole ? 0 : FLOORS, unstick: true });
      const won = r.result === 'victory';
      out.wins.push(won ? 1 : 0);
      out.win += won ? 1 / n : 0;
      out.time += won ? r.time : 0;
      out.taken += r.taken / n;
    }
    out.time /= Math.max(1, out.win * n);
    return out;
  };
  const o = { cls, band, flags: 0, flagDiff: 0, setDiff: 0, better: 0, slower: 0, worse: 0, same: 0, loops: 0, n: 0, win: [0, 0], time: [0, 0], timed: 0, taken: [0, 0], d: 0, d2: 0 };
  const plans = [];
  for (let c = 0; c < cases; c++) {
    const learn = c % 2 ? 'good' : 'full';
    const make = () => {
      const ch = gearedCharacter(cls, level, 0, 0, { learn });
      ch.bagSize = 60;
      return ch;
    };
    const ch = make();
    let n = 0;
    for (const { key, slot } of EQUIP_SLOTS) ch.equipped[key] = randomItem(cls, slot, level, rng, n++, plain);
    if (wearBlock({ ...ch, cls }, ch.equipped.offhand)) ch.equipped.offhand = null;
    for (const { slot } of EQUIP_SLOTS) for (let k = 0; k < 2; k++) ch.bag.push(randomItem(cls, slot, level, rng, n++, plain));
    const [a, b] = [oldAdvisor(ch), gearAdvisor(ch)];
    for (const it of ch.bag) {
      o.flags++;
      if (a(it).better !== b(it).better) o.flagDiff++;
    }
    const after = [oldAdvisor, gearAdvisor].map((advisor) => {
      const x = structuredClone(ch);
      if (follow(x, advisor) === Infinity) o.loops++;
      return x.equipped;
    });
    /** 裝備欄的代碼（兩個飾品不分順序）。 */
    const ids = (eq) => Object.values(eq).map((it) => (it ? it.id : '-')).sort().join();
    if (ids(after[0]) !== ids(after[1])) plans.push({ learn, after, seed: 1000 * c + 1 });
    o.setDiff += ids(after[0]) !== ids(after[1]) ? 1 : 0;
  }
  // 調整 Boss 強度，讓舊推薦的平均勝率約六成。
  let [lo, hi] = POWER_RANGE;
  const pilot = plans.slice(0, 8);
  for (let k = 0; k < 6 && pilot.length; k++) {
    const d = Math.sqrt(lo * hi);
    setPower(d);
    if (pilot.reduce((s, p) => s + fight(p.after[0], p.learn, 6, 9e5 + k * 100).win, 0) / pilot.length > 0.6) lo = d;
    else hi = d;
  }
  o.power = Math.sqrt(lo * hi);
  setPower(o.power);
  for (const p of plans) {
    const [x, y] = p.after.map((eq) => fight(eq, p.learn, runs, p.seed));
    o.n += runs;
    [x, y].forEach((r, k) => {
      o.win[k] += r.win * runs;
      o.taken[k] += r.taken * runs;
    });
    // 每場同種子配對的勝負差，用來估計標準誤。
    const d2 = y.wins.reduce((s, v, k) => s + (v - x.wins[k]) ** 2, 0);
    o.d += (y.win - x.win) * runs;
    o.d2 += d2;
    const timed = x.win > 0 && y.win > 0;
    if (timed) {
      o.timed++;
      o.time[0] += x.time;
      o.time[1] += y.time;
    }
    const dw = y.win - x.win;
    const dt = timed ? y.time / x.time - 1 : 0;
    if (Math.abs(dw) > Math.max(WIN_SAME, (2 * Math.sqrt(d2)) / runs)) o[dw > 0 ? 'better' : 'worse']++;
    else if (Math.abs(dt) > TIME_SAME) o[dt < 0 ? 'better' : 'slower']++;
    else o.same++;
  }
  setPower(1);
  return o;
}

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(compare(job)));
else {
  const [cases, runs, seed] = [arg('--cases', 12), arg('--runs', 40), arg('--seed', 1)];
  const only = process.argv.includes('--cls') ? process.argv[process.argv.indexOf('--cls') + 1] : null;
  const classes = CLASS_KEYS.filter((k) => !only || k === only);
  const jobs = classes.flatMap((cls) => BANDS.map((_, band) => ({ cls, band, cases, runs, seed, plain: process.argv.includes('--plain'), whole: process.argv.includes('--whole') })));
  const done = [];
  await Promise.all(Array.from({ length: Math.min(arg('--workers', 6), Math.max(1, availableParallelism() - 2)) }, async () => {
    const worker = new Worker(new URL(import.meta.url));
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      done.push(await new Promise((ok, fail) => {
        worker.once('message', ok);
        worker.once('error', fail);
        worker.postMessage(job);
      }));
    }
    await worker.terminate();
  }));
  /** 百分比。 */
  const pc = (v) => `${(v * 100).toFixed(1)}%`;
  const problems = [];
  /** 印出一列（可合併多格）。 */
  const line = (name, list) => {
    /** 加總某一欄。 */
    const sum = (f) => list.reduce((s, o) => s + f(o), 0);
    const n = Math.max(1, sum((o) => o.n));
    const diff = sum((o) => o.d) / n;
    const se = Math.sqrt(Math.max(0, sum((o) => o.d2) / n - diff * diff) / n);
    const [t0, t1] = [0, 1].map((k) => sum((o) => o.time[k]) / Math.max(1, sum((o) => o.timed)));
    const plans = Math.max(1, sum((o) => o.setDiff));
    console.log(`${name}｜標示不同 ${pc(sum((o) => o.flagDiff) / sum((o) => o.flags))}｜最後穿的不同 ${sum((o) => o.setDiff)}／${list.length * cases}｜勝率 ${pc(sum((o) => o.win[0]) / n)} → ${pc(sum((o) => o.win[1]) / n)}（${diff >= 0 ? '+' : ''}${(diff * 100).toFixed(1)} ± ${(se * 100).toFixed(1)}）｜擊殺 ${t0.toFixed(1)} → ${t1.toFixed(1)} 秒｜受傷 ${(sum((o) => o.taken[0]) / n).toFixed(2)} → ${(sum((o) => o.taken[1]) / n).toFixed(2)} 倍 HP｜較好 ${pc(sum((o) => o.better) / plans)}、差不多 ${pc(sum((o) => o.same) / plans)}、只是打得較慢 ${pc(sum((o) => o.slower) / plans)}、勝率較差 ${pc(sum((o) => o.worse) / plans)}`);
    return { diff, se };
  };
  for (const cls of classes) {
    const mine = done.filter((o) => o.cls === cls).sort((a, b) => a.band - b.band);
    for (const o of mine) line(`${CLASSES[cls].name} ${BANDS[o.band].name}（Lv.${BANDS[o.band].level}，Boss ×${o.power.toFixed(2)}）`, [o]);
    const { diff, se } = line(`${CLASSES[cls].name} 合計`, mine);
    if (diff < -0.01 && diff < -2 * se) problems.push(`${CLASSES[cls].name}照新推薦換裝的勝率變差 ${pc(-diff)}`);
  }
  line('全部', done);
  if (done.some((o) => o.loops)) problems.push('有角色被來回推薦');
  for (const p of problems) console.log(`✗ ${p}`);
  if (problems.length) process.exit(1);
  console.log('✓ 裝備推薦檢查通過');
}
