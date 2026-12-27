// 裝備推薦（純邏輯）：依職業算出「換上這件後實際會變多強」，倉庫、商店、鐵匠、共用倉庫、結算與戰力共用這一套。

import { CLASSES, EQUIP_SLOTS, REBIRTH, STATUS, STATUS_BOSS } from './data.js';
import { characterStats, defenceBase, itemStats, levelCap, powerScore, socketCount, speedProfile, weaponHands } from './rules.js';
import { passiveBonus } from './skills.js';

/**
 * 各職業看重什麼：數值以「攻擊提高 1%」為 1，表示同樣提高 1% 時對勝負的幫助。
 * 由 Boss 戰模擬（隨機調整各項能力後迴歸勝率）得到，再以 scripts/check-gear.mjs 比較推薦的裝備實際的勝率與擊殺時間。
 * hp 最大 HP、def 防禦減傷、rate 攻擊速度、move 移動速度；
 * leech 為每 10% 吸血、poison／stun／sleep 為 Boss 一直處於該異常狀態、shield／ward 為有守護鑽石／月光石時的幫助。
 * 異常狀態以「有 13% 機率的武器，攻擊低多少才會打平」校正；暈眩與睡眠會讓戰鬥變久，因此取勝率與擊殺時間之間的值。
 * 爆擊與技能的傷害都乘在攻擊上，沒有裝備會直接增加，因此算在攻擊裡；技能佔傷害的比例愈高，rate 愈低。
 */
export const GEAR_WEIGHTS = {
  warrior: { atk: 1, hp: 0.95, def: 1, rate: 0.57, move: 0.1, leech: 0.35, poison: 0.9, stun: 1, sleep: 0.4, shield: 0.08, ward: 0.03 },
  archer: { atk: 1, hp: 0.6, def: 0.6, rate: 0.55, move: 0.15, leech: 0.4, poison: 0.6, stun: 1.2, sleep: 0.45, shield: 0.09, ward: 0.03 },
  mage: { atk: 1, hp: 0.55, def: 0.55, rate: 0.55, move: 0.15, leech: 0.45, poison: 0.9, stun: 1, sleep: 0.35, shield: 0.09, ward: 0.03 },
  thief: { atk: 1, hp: 0.65, def: 0.65, rate: 0.58, move: 0.05, leech: 0.45, poison: 0.4, stun: 1.1, sleep: 0.35, shield: 0.1, ward: 0.03 },
  monk: { atk: 1, hp: 0.75, def: 0.95, rate: 0.7, move: 0.08, leech: 0.4, poison: 0.9, stun: 1.1, sleep: 0.4, shield: 0.1, ward: 0.03 },
  knight: { atk: 1, hp: 1.1, def: 1.2, rate: 0.6, move: 0.08, leech: 0.4, poison: 0.95, stun: 0.85, sleep: 0.3, shield: 0.09, ward: 0.03 },
};

/** 各職業最看重的能力與給孩子看的一句話；推薦的理由正好是這些能力時才說。 */
export const CLASS_FOCUS = {
  warrior: { keys: ['atk', 'hp', 'def'], text: '戰士攻擊和防守都要顧' },
  archer: { keys: ['atk'], text: '弓箭手最需要攻擊' },
  mage: { keys: ['atk'], text: '法師最需要攻擊' },
  thief: { keys: ['atk'], text: '盜賊最需要攻擊' },
  monk: { keys: ['atk', 'hp', 'def'], text: '武僧攻擊和防守都要顧' },
  knight: { keys: ['hp', 'def'], text: '騎士最需要 HP 和防禦' },
};

/** 換上後至少要變強多少才推薦（相當於攻擊提高的比例）；差距更小時視為差不多。 */
export const MIN_GAIN = 0.015;

/** 戰力隨裝備增加的幅度（次方）：讓戰力的大小與原本的公式（powerScore）相近，玩家看到的數字不會突然改變。 */
const POWER_CURVE = { warrior: 0.403, archer: 0.487, mage: 0.528, thief: 0.486, monk: 0.435, knight: 0.363 };

/**
 * 角色大約會挑戰的地城等級（決定防禦能減多少傷害）：角色等級；剛轉職時能力約為前一階滿級的一半，以前一階等級上限的一半為下限。
 * @param {object} ch 角色。
 * @returns {number} 地城等級。
 */
function foeLevel(ch) {
  const n = Math.min(REBIRTH.max, ch.rebirth || 0);
  return Math.max(ch.level, n ? levelCap(n - 1) / 2 : 1);
}

/**
 * 普通攻擊附加某種異常狀態時，Boss 處於該狀態的時間比例（次數愈多愈接近 1）。
 * @param {number} chance 每次命中的機率（0～1）。
 * @param {number} interval 攻擊間隔（秒）。
 * @param {string} kind 狀態。
 * @returns {number} 0～1。
 */
function uptime(chance, interval, kind) {
  const n = (chance / interval) * (STATUS[kind].bossDur || STATUS[kind].dur * STATUS_BOSS);
  return n / (1 + n);
}

/**
 * 穿戴某一組裝備時的實際能力與各項幫助：以遊戲的屬性公式（等級、轉職、裝備、強化、寶石、被動技能）計算。
 * @param {object} ch 角色。
 * @param {Record<string, object | null>} eq 裝備欄。
 * @returns {{stats: object, terms: Record<string, number>, score: number}} 屬性、各項幫助（相當於攻擊提高的對數）與總和。
 */
export function gearProfile(ch, eq) {
  const pb = passiveBonus({ ...ch, equipped: eq });
  const s = characterStats(ch.cls, ch.level, Object.values(eq), ch.rebirth || 0, pb);
  const w = GEAR_WEIGHTS[ch.cls];
  const prof = speedProfile(s.spd);
  const interval = prof.interval * (1 - pb.interval / 100) * (CLASSES[ch.cls].attack.rate || 1);
  // 同一種異常的來源（武器附帶、附魔石、被動技能）各自判定，合成一次命中的機率。
  const miss = { poison: 1 - pb.poisonProc / 100, stun: 1 - pb.stunProc / 100, sleep: 1 };
  if (eq.weapon && eq.weapon.status) miss[eq.weapon.status[0]] *= 1 - eq.weapon.status[1];
  for (const [kind, pct] of Object.entries(s.enchant)) miss[kind] *= 1 - pct / 100;
  const terms = {
    atk: w.atk * Math.log(s.atk),
    hp: w.hp * Math.log(s.hp),
    def: w.def * Math.log(1 + s.def / defenceBase(foeLevel(ch))),
    spd: w.rate * Math.log(1 / interval) + w.move * Math.log(prof.move),
    leech: (w.leech * s.leech) / 10,
    shield: s.actives.includes('shield') ? w.shield : 0,
    ward: s.actives.includes('ward') ? w.ward : 0,
  };
  for (const kind of Object.keys(miss)) terms[kind] = w[kind] * uptime(1 - miss[kind], interval, kind);
  return { stats: s, terms, score: Object.values(terms).reduce((a, b) => a + b, 0) };
}

/**
 * 戰力：沒穿裝備時為 powerScore，再依裝備實際讓角色變強多少放大。
 * 與裝備推薦同一套計算，能力變強時不會反而下降。只用來顯示，不影響解鎖、難度與紀錄，也不存檔。
 * @param {object} ch 角色。
 * @param {Record<string, object | null>} [eq] 裝備欄；省略時為目前穿的。
 * @returns {number} 戰力。
 */
export function gearPower(ch, eq = ch.equipped) {
  const bare = gearProfile(ch, {});
  return Math.round(powerScore(bare.stats) * Math.exp(POWER_CURVE[ch.cls] * (gearProfile(ch, eq).score - bare.score)));
}

/**
 * 穿到某一欄之後的裝備欄：換上雙手武器時副手會卸下。
 * @param {Record<string, object | null>} equipped 目前的裝備欄。
 * @param {object} item 裝備。
 * @param {string} slot 欄位代碼。
 * @returns {Record<string, object | null>} 新的裝備欄（不修改原本的）。
 */
export function wearing(equipped, item, slot) {
  const eq = { ...equipped, [slot]: item };
  if (weaponHands(item) === 2) eq.offhand = null;
  return eq;
}

/**
 * 這個角色現在為什麼不能穿這件裝備。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @returns {'' | 'class' | 'hands'} 可以穿時為空字串；class 為別的職業的武器、hands 為拿著雙手武器不能拿副手。
 */
export function wearBlock(ch, item) {
  if (item.slot === 'weapon' && !CLASSES[ch.cls].weapon.includes(item.type)) return 'class';
  return item.slot === 'offhand' && weaponHands(ch.equipped.weapon) === 2 ? 'hands' : '';
}

/**
 * 建立一個角色目前的推薦計算器：目前的能力與最好的盾牌只算一次，再逐件比較，滿背包也很快。
 * 比較武器時，單手武器會算上手邊最好的盾牌，雙手武器則不算，兩邊都以「搭配好之後」相比，不會換過去又推薦換回來。
 * @param {object} ch 角色（不會被修改）。
 * @returns {(item: object, slot?: string) => {slot: string, gain: number, better: boolean, block: string, shield: object | null, mate: object | null}}
 *   某件裝備的推薦：最適合的欄位（或指定的欄位）、變強多少、是否推薦、不能穿的原因；比較武器時，換上後（shield）與目前（mate）還可以從背包拿來搭配的盾牌。
 */
export function gearAdvisor(ch) {
  const now = gearProfile(ch, ch.equipped).score;
  /** 手邊（身上與背包）最好的盾牌：以同樣的防具、不拿武器時比較。 */
  let best = null;
  let top = -Infinity;
  for (const it of [ch.equipped.offhand, ...ch.bag]) {
    if (!it || it.slot !== 'offhand') continue;
    const v = gearProfile(ch, { ...ch.equipped, weapon: null, offhand: it }).score;
    if (v > top) [best, top] = [it, v];
  }
  /** 搭配好盾牌後的分數；雙手武器或沒有更好的盾牌時就是原本的分數。 */
  const paired = (eq, score) => {
    if (!best || eq.offhand === best || weaponHands(eq.weapon) === 2) return { score, shield: null };
    const v = gearProfile(ch, { ...eq, offhand: best }).score;
    return v > score ? { score: v, shield: best } : { score, shield: null };
  };
  let nowPaired = null;
  return (item, slot) => {
    const keys = slot ? [slot] : EQUIP_SLOTS.filter((e) => e.slot === item.slot).map((e) => e.key);
    const block = wearBlock(ch, item);
    let out = { slot: keys[0], gain: -Infinity, better: false, block, shield: null, mate: null };
    if (block) return out;
    for (const key of keys) {
      const eq = wearing(ch.equipped, item, key);
      let { score } = gearProfile(ch, eq);
      let from = now;
      let shield = null;
      let mate = null;
      if (key === 'weapon') {
        nowPaired ??= paired(ch.equipped, now);
        ({ score: from, shield: mate } = nowPaired);
        ({ score, shield } = paired(eq, score));
      }
      const gain = score - from;
      // 空的欄位只要不會變弱就值得穿（例如只加金幣或經驗的飾品）。
      if (gain > out.gain) out = { slot: key, gain, better: gain >= MIN_GAIN || (!ch.equipped[key] && gain >= 0), block, shield, mate };
    }
    return out;
  };
}

/**
 * 把目前這一格的寶石移到這件裝備上之後，會不會變成推薦（寶石可以免費拆下來）。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 欄位代碼。
 * @param {(item: object, slot: string) => {better: boolean}} [advise] 已經建立好的推薦計算器。
 * @returns {boolean} 移過去後比較好時為 true；目前的沒有寶石或這件沒有空孔時為 false。
 */
export function betterWithGems(ch, item, slot, advise = gearAdvisor(ch)) {
  const own = item.gems || [];
  const more = ((ch.equipped[slot] && ch.equipped[slot].gems) || []).slice(0, socketCount(item) - own.length);
  return more.length > 0 && advise({ ...item, gems: [...own, ...more] }, slot).better;
}

/** 能力的顯示名稱。 */
const NAMES = { atk: '攻擊', hp: 'HP', def: '防禦', spd: '速度', leech: '吸血' };

/** 異常與主動寶石的說明：多了、少了。 */
const EXTRAS = {
  poison: ['更容易讓敵人中毒', '較少讓敵人中毒'],
  stun: ['更容易讓敵人暈眩', '較少讓敵人暈眩'],
  sleep: ['更容易讓敵人睡著', '較少讓敵人睡著'],
  shield: ['多了血量護盾', '少了血量護盾'],
  ward: ['多了抗異常護盾', '少了抗異常護盾'],
};

/**
 * 一件裝備在某項能力上寫的加成，例如「+12」「+5%」「+30 和 +6%」。
 * @param {object | null} item 裝備。
 * @param {string} key 能力（atk、hp、def、spd）。
 * @returns {{text: string, flat: number, pct: number}} 文字與數值；沒有加成時文字為空。
 */
function bonusOf(item, key) {
  const s = item ? itemStats(item) : {};
  const flat = s[key] || 0;
  const pct = s[`${key}Pct`] || 0;
  return { text: [flat ? `+${flat}` : '', pct ? `+${pct}%` : ''].filter(Boolean).join(' 和 '), flat, pct };
}

/**
 * 中文與「HP」之間補上半形空格。
 * @param {string} text 文字。
 * @returns {string} 補好的文字。
 */
const spaced = (text) => text.replace(/([\u4e00-\u9fff])(?=HP)/g, '$1 ');

/**
 * 換上這件後金幣或經驗加成會變少時的提醒，例如「金幣加成會少 13%。」。這兩項不影響強弱，所以不算進推薦，另外說明。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 欄位代碼。
 * @returns {string} 提醒；沒有變少時為空字串。
 */
function bonusLoss(ch, item, slot) {
  const [now, next] = [ch.equipped, wearing(ch.equipped, item, slot)].map((eq) => gearProfile(ch, eq).stats);
  const less = [['goldPct', '金幣'], ['xpPct', '經驗']].filter(([k]) => next[k] < now[k]).map(([k, name]) => `${name}加成會少 ${now[k] - next[k]}%`);
  return less.length ? `${less.join('，')}。` : '';
}

/**
 * 說明為什麼推薦（或不推薦），用孩子看得懂的短句；建議換上或差不多時，附上金幣與經驗加成變少的提醒。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 欄位代碼。
 * @param {{gain: number, better: boolean, block: string, shield: object | null, mate: object | null}} advice gearAdvisor 對這一欄的結果。
 * @returns {{tone: 'up' | 'same' | 'down', title: string, text: string, note: string}} 結論、理由與提醒（沒有時為空字串）。
 */
export function gearReason(ch, item, slot, advice) {
  const why = explain(ch, item, slot, advice);
  const note = advice.block || why.tone === 'down' ? '' : bonusLoss(ch, item, slot);
  // 「換了幾乎沒有差別」只說強弱，和加成變少的提醒放在一起時要說清楚。
  return { ...why, text: note ? why.text.replace('換了幾乎沒有差別', '強弱幾乎沒有差別') : why.text, note };
}

/**
 * 換裝的結論與理由（不含金幣與經驗的提醒）。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 欄位代碼。
 * @param {{gain: number, better: boolean, block: string, shield: object | null, mate: object | null}} advice gearAdvisor 對這一欄的結果。
 * @returns {{tone: 'up' | 'same' | 'down', title: string, text: string}} 結論與理由。
 */
function explain(ch, item, slot, advice) {
  if (advice.block === 'hands') return { tone: 'same', title: '現在不能拿', text: '要先換成單手武器，才能拿盾牌。' };
  if (advice.block) return { tone: 'same', title: '不能裝備', text: '這是別的職業用的武器。' };
  const old = ch.equipped[slot];
  const eq = wearing(ch.equipped, item, slot);
  if (advice.shield) eq.offhand = advice.shield;
  const a = gearProfile(ch, advice.mate ? { ...ch.equipped, offhand: advice.mate } : ch.equipped);
  const b = gearProfile(ch, eq);
  const tone = advice.better ? 'up' : advice.gain > -MIN_GAIN ? 'same' : 'down';
  const title = { up: '建議換上', same: '差不多，不用換', down: '目前的比較好' }[tone];
  const diffs = Object.keys(b.terms).map((k) => ({ k, d: b.terms[k] - a.terms[k] })).filter((x) => Math.abs(x.d) > 1e-9).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const gain = diffs.find((x) => x.d > 0);
  const loss = diffs.find((x) => x.d < 0);
  /** 一項變化的短句，例如「攻擊多 12」「HP 少 30」。 */
  const say = ({ k, d }) => (EXTRAS[k] ? EXTRAS[k][d > 0 ? 0 : 1] : `${NAMES[k]}${k === 'hp' ? ' ' : ''}${d > 0 ? '多' : '少'} ${Math.abs(b.stats[k] - a.stats[k])}${k === 'leech' ? '%' : ''}`);
  if (tone === 'up' && !old && !gain) return { tone, title: '建議穿上', text: '這一格是空的，穿上就有加成。' };
  // 單手和雙手武器互換時，要連背包裡的盾牌一起比，理由也以搭配好之後來說。
  let pair = '';
  if (advice.shield && !advice.mate && weaponHands(ch.equipped.weapon) === 2) pair = tone === 'up' ? `再拿「${advice.shield.name}」一起用，` : `就算再拿「${advice.shield.name}」，`;
  else if (advice.mate && !advice.shield) pair = `換成雙手武器就不能拿「${advice.mate.name}」，`;
  // 鑲在目前裝備上的寶石讓它比較強時，提醒寶石可以移過去。
  const tip = tone !== 'up' && betterWithGems(ch, item, slot) ? '把寶石移過去的話，這件會更好。' : '';
  if (tone === 'same') return { tone, title, text: spaced(`${pair}${gain && loss ? `${say(gain)}，但${say(loss)}` : '換了幾乎沒有差別'}。${tip}`) };
  const [main, other] = tone === 'up' ? [gain, loss] : [loss, gain];
  if (!main) return { tone, title, text: '' };
  // 同一項能力一邊是固定數值、一邊有百分比時，直接說明哪一個實際加得多。
  const mine = bonusOf(item, main.k);
  const worn = bonusOf(old, main.k);
  if (!pair && mine.text && worn.text && (mine.pct || worn.pct) && (mine.flat || worn.flat)) {
    const bare = gearProfile(ch, { ...eq, [slot]: null }).stats[main.k];
    /** 換算成實際增加的數值，例如「+5%（實際 +4）」；與寫的數字相同時不重複。 */
    const real = (o, v) => (o.text === `+${v}` ? o.text : `${o.text}（實際 +${v}）`);
    return { tone, title, text: `${NAMES[main.k]} ${real(mine, b.stats[main.k] - bare)}，比原本的 ${real(worn, a.stats[main.k] - bare)}${tone === 'up' ? '更多' : '少'}。${tip}`.replace(/(\d)(?=更多|少。)/, '$1 ') };
  }
  const focus = CLASS_FOCUS[ch.cls];
  const why = other && focus.keys.includes(main.k) && !focus.keys.includes(other.k) ? `${focus.text}。` : '';
  // 沒有取捨時，把第二項變化也說出來。
  const also = other ? null : diffs.filter((x) => x.d * main.d > 0)[1];
  return { tone, title, text: spaced(`${pair}${other ? `雖然${say(other)}，但${say(main)}` : `${say(main)}${also ? `，${say(also)}` : ''}`}。${why}${tip}`) };
}
