// 遊戲資料表：職業、區域、怪物、Boss 與裝備的基礎數值。數值的合理性由 scripts/check-balance.mjs 驗證。
// 距離單位為「格」（1 格 = 16 像素），時間單位為秒。

/**
 * 職業：初始屬性、每級成長、普通攻擊與可用武器類型（單手或雙手見 WEAPON_HANDS）。
 * attack.kind：arc 前方扇形、arrow 直線箭矢、orb 法球（命中或飛完後爆炸）、combo 三連擊（第三擊為範圍重擊）。
 * attack.rate 為攻擊間隔倍率（盜賊出手較快）；attack.crit 為基本爆擊率（爆擊傷害 ×CRIT_MULT）。
 * 騎士為坦克職業：HP 與防禦最高、攻擊略低、速度較慢，普攻為攻擊距離較長、角度較窄的扇形。
 */
export const CLASSES = {
  warrior: {
    name: '戰士',
    base: { hp: 120, atk: 12, def: 8, spd: 100 },
    growth: { hp: 12, atk: 2, def: 1.5, spd: 0.5 },
    attack: { kind: 'arc', range: 1.5, angle: 120, mult: 1.0 },
    weapon: ['劍', '斧'],
  },
  archer: {
    name: '弓箭手',
    base: { hp: 90, atk: 10, def: 5, spd: 115 },
    growth: { hp: 8, atk: 2, def: 1, spd: 1 },
    attack: { kind: 'arrow', range: 7, speed: 12, mult: 1.0 },
    weapon: ['弓', '弩'],
  },
  mage: {
    name: '法師',
    base: { hp: 75, atk: 14, def: 4, spd: 100 },
    growth: { hp: 7, atk: 2.5, def: 0.8, spd: 0.5 },
    attack: { kind: 'orb', range: 5, speed: 7, radius: 1, mult: 1.0 },
    weapon: ['法杖', '魔杖'],
  },
  thief: {
    name: '盜賊',
    base: { hp: 105, atk: 11, def: 6, spd: 125 },
    growth: { hp: 8.5, atk: 2.1, def: 0.9, spd: 1.2 },
    attack: { kind: 'arc', range: 1.35, angle: 100, mult: 0.8, rate: 0.75, crit: 0.1 },
    weapon: ['匕首', '雙匕'],
  },
  monk: {
    name: '武僧',
    base: { hp: 110, atk: 11, def: 7, spd: 105 },
    growth: { hp: 11, atk: 2, def: 1.3, spd: 0.6 },
    attack: { kind: 'combo', range: 1.35, angle: 100, mult: 0.9, finisher: 1.6, finishR: 1.4 },
    weapon: ['拳套'],
  },
  knight: {
    name: '騎士',
    base: { hp: 135, atk: 11, def: 10, spd: 95 },
    growth: { hp: 13.5, atk: 1.9, def: 1.8, spd: 0.4 },
    attack: { kind: 'arc', range: 1.65, angle: 100, mult: 0.95 },
    weapon: ['騎士劍', '長槍'],
  },
};

/** 爆擊的傷害倍率。 */
export const CRIT_MULT = 1.8;

/**
 * 武器類型佔用的手數：單手武器可以再裝備副手（盾牌），雙手武器佔用兩隻手。
 * 單手武器的攻擊力為雙手的 ONE_HAND_ATK 倍，以盾牌的防禦與 HP 補足。
 */
export const WEAPON_HANDS = { 劍: 1, 斧: 2, 弓: 2, 弩: 1, 法杖: 2, 魔杖: 1, 匕首: 1, 雙匕: 2, 拳套: 2, 騎士劍: 1, 長槍: 2 };

/** 單手武器的攻擊力倍率（相對於雙手武器）。 */
export const ONE_HAND_ATK = 0.8;

/** 職業代碼（角色欄位順序）。 */
export const CLASS_KEYS = Object.keys(CLASSES);

/** 未轉職時的最高等級；每轉職一次上限 +10（見 REBIRTH.capStep），轉職 3 次後為 Lv.60。 */
export const MAX_LEVEL = 30;

/** 地城等級上限（深淵最深處）。 */
export const MAX_DUNGEON_LEVEL = 60;

/**
 * 轉職：達到目前的等級上限（Lv.30／40／50）才能轉職，最多 3 次；每轉職一次等級上限 +10（最高 Lv.60）。
 * 轉職後回到 Lv.1，HP、攻擊、防禦的起始值為轉職前滿級（不含裝備）的 1/2，速度維持職業初始值。
 * titles 為各職業依轉職次數（0～3）的職稱。
 */
export const REBIRTH = {
  max: 3,
  capStep: 10,
  halve: ['hp', 'atk', 'def'],
  /** 每轉職一次：怪物與 Boss 的 HP、攻擊 +15%；掉落裝備等級 +2；稀有度如同深度 +2；金幣與經驗值 +15%。 */
  monster: 0.15,
  dropLevel: 2,
  rarityDepth: 2,
  reward: 0.15,
  titles: {
    warrior: ['戰士', '劍士', '狂戰士', '英雄'],
    archer: ['弓箭手', '遊俠', '神射手', '風之射手'],
    mage: ['法師', '術士', '大法師', '賢者'],
    thief: ['盜賊', '刺客', '暗殺者', '夜之王'],
    monk: ['武僧', '拳師', '宗師', '武聖'],
    knight: ['騎士', '守護騎士', '聖騎士', '天騎士'],
  },
};

/**
 * 區域（依解鎖順序排列，鍵即區域代碼）：名稱、回報大廳用的難度代碼（code）、基礎地城等級（深度每 +1，地城等級 +2）、
 * 出現的怪物與 Boss、建議等級、地圖色調、可挑戰的最大深度（maxDepth，省略時為 MAX_DEPTH）。
 * 深淵的 Boss 從十一個 Boss 中隨機選一個強化版；深淵接在魔王城之後，給 Lv.52 以上挑戰（深度 5 的 Boss 層為地城等級上限 Lv.60）。
 * 死靈墓地之後的五個區域（黃沙神殿～魔王城）銜接 Lv.27～52，每個區域涵蓋約 5 級，深度 5 的地城等級比下一區的起點再高一些。
 * bossPower 為這一區 Boss 的強度，逐區提高：heavy 有預警招式的傷害倍率（站著不動會倒下，看到紅色範圍就閃開則不受影響；普攻與投射物不乘）、
 * pace 出招速度倍率、hp 血量倍率、potionCd Boss 層回復藥水的冷卻秒數（不能只靠喝藥水硬撐）。數值以 `npm run check:balance` 的模擬校正。
 * bossBasic（選用）調整這一區 Boss 的近身普攻：傷害倍率、蓄力秒數與間隔倍率（省略的沿用 BOSS_BASIC）；第一個 Boss 較弱，讓新手有時間反應。
 * 天空之城的普攻（沒有預警、躲不掉）較輕，讓沒拿盾牌的近戰職業不會突然過不了；有預警的招式仍比冰晶要塞重。
 * easy、medium、hard、expert 四個鍵沿用最初的區域代碼，以相容既有存檔。
 */
export const AREAS = {
  grass: { name: '翠綠草原', bossPower: { heavy: 1, pace: 1, hp: 1, potionCd: 3 }, bossBasic: { mult: 0.25, wind: 0.55, every: 1.5 }, code: 'easy', baseLevel: 1, monsters: ['slime', 'mushroom', 'boar', 'hornet', 'scarecrow', 'goblin'], boss: ['bullKing'], recommend: [1, 4], theme: 'grass' },
  easy: { name: '苔蘚遺跡', bossPower: { heavy: 1.6, pace: 1.1, hp: 1.1, potionCd: 3 }, code: 'easy', baseLevel: 5, monsters: ['slime', 'bat', 'skeleton', 'skelArcher', 'mushroom', 'vineflower'], boss: ['treant'], recommend: [5, 9], theme: 'moss' },
  medium: { name: '熔岩礦坑', bossPower: { heavy: 2.6, pace: 1.2, hp: 1.2, potionCd: 5 }, code: 'medium', baseLevel: 9, monsters: ['bat', 'goblin', 'lavaWorm', 'fireSpirit', 'spider', 'bomber', 'magmaSlime'], boss: ['golem'], recommend: [9, 14], theme: 'lava' },
  hard: { name: '冰晶要塞', bossPower: { heavy: 4, pace: 1.4, hp: 1.4, potionCd: 8 }, code: 'hard', baseLevel: 14, monsters: ['skeleton', 'iceWolf', 'wraith', 'crystal', 'yeti', 'frostSprite', 'gargoyle'], boss: ['lich'], recommend: [14, 19], theme: 'ice' },
  sky: { name: '天空之城', bossPower: { heavy: 4.75, pace: 1.5, hp: 1.4, potionCd: 8 }, bossBasic: { mult: 0.35 }, code: 'hard', baseLevel: 19, monsters: ['harpy', 'thunderSprite', 'skyKnight', 'gargoyle', 'frostSprite', 'skelArcher'], boss: ['thunderbird'], recommend: [19, 23], theme: 'sky' },
  necro: { name: '死靈墓地', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 23, monsters: ['zombie', 'boneMage', 'banshee', 'skeleton', 'wraith', 'shade'], boss: ['necromancer'], recommend: [23, 27], theme: 'necro' },
  desert: { name: '黃沙神殿', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 27, monsters: ['scorpion', 'mummy', 'sandWorm', 'skelArcher', 'fireSpirit', 'bomber'], boss: ['pharaoh'], recommend: [27, 32], theme: 'desert' },
  sea: { name: '沉沒神殿', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 32, monsters: ['crab', 'siren', 'jelly', 'frostSprite', 'wraith', 'skeleton'], boss: ['kraken'], recommend: [32, 37], theme: 'sea' },
  clock: { name: '機械工坊', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 37, monsters: ['clockSoldier', 'turretBot', 'drone', 'bomber', 'gargoyle', 'crystal'], boss: ['steamTitan'], recommend: [37, 42], theme: 'clock' },
  dragon: { name: '龍之峽谷', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 42, monsters: ['lizardman', 'drake', 'wyvern', 'lavaWorm', 'fireSpirit', 'magmaSlime'], boss: ['redDragon'], recommend: [42, 47], theme: 'dragon' },
  demon: { name: '魔王城', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 47, monsters: ['imp', 'demonKnight', 'succubus', 'voidEye', 'shade', 'banshee'], boss: ['demonLord'], recommend: [47, 52], theme: 'demon' },
  expert: { name: '深淵', bossPower: { heavy: 6, pace: 1.7, hp: 1.6, potionCd: 12 }, code: 'expert', baseLevel: 52, monsters: ['skelArcher', 'fireSpirit', 'wraith', 'crystal', 'shade', 'voidEye', 'gargoyle'], boss: ['treant', 'golem', 'lich', 'bullKing', 'thunderbird', 'necromancer', 'pharaoh', 'kraken', 'steamTitan', 'redDragon', 'demonLord'], recommend: [52, 60], theme: 'abyss' },
};

/** 區域代碼依解鎖順序排列。 */
export const AREA_KEYS = Object.keys(AREAS);

/** 每個區域可挑戰的最大深度（區域可用 maxDepth 另外指定）。 */
export const MAX_DEPTH = 5;

/** 每趟的一般樓層數（之後為 Boss 層）。 */
export const FLOORS = 3;

/**
 * 怪物（44 種）：名稱、地城等級 1 時的屬性、半徑、移動速度（格／秒）、行為與經驗值倍率；
 * deathPool 為死亡時留下熔岩；shot 為投射物外觀（省略時依行為預設）；status 為攻擊命中時附加的異常狀態與機率。
 * 行為細節在 world.js 依 ai 代碼實作。
 */
export const MONSTERS = {
  slime: { name: '苔蘚史萊姆', hp: 34, atk: 7, def: 2, r: 0.4, speed: 1.3, ai: 'slime', xp: 1 },
  bat: { name: '洞穴蝙蝠', hp: 18, atk: 6, def: 1, r: 0.3, speed: 2.6, ai: 'bat', xp: 0.8 },
  skeleton: { name: '骷髏劍士', hp: 40, atk: 11, def: 4, r: 0.38, speed: 1.9, ai: 'melee', xp: 1.2 },
  skelArcher: { name: '骷髏弓手', hp: 28, atk: 9, def: 2, r: 0.36, speed: 1.8, ai: 'archer', xp: 1.2 },
  goblin: { name: '哥布林斥候', hp: 26, atk: 8, def: 3, r: 0.34, speed: 3.2, ai: 'goblin', xp: 1 },
  lavaWorm: { name: '熔岩蟲', hp: 36, atk: 12, def: 5, r: 0.42, speed: 2.4, ai: 'worm', xp: 1.3 },
  fireSpirit: { name: '火焰精靈', hp: 26, atk: 10, def: 2, r: 0.36, speed: 1.6, ai: 'caster', xp: 1.2 },
  iceWolf: { name: '冰原狼', hp: 38, atk: 12, def: 4, r: 0.4, speed: 2.8, ai: 'wolf', xp: 1.3 },
  wraith: { name: '寒霜幽魂', hp: 30, atk: 11, def: 3, r: 0.38, speed: 2.2, ai: 'wraith', xp: 1.3, status: ['sleep', 0.12] },
  crystal: { name: '水晶傀儡', hp: 62, atk: 14, def: 12, r: 0.48, speed: 1.0, ai: 'golemling', xp: 1.6, status: ['stun', 0.15] },
  mushroom: { name: '毒菇人', hp: 38, atk: 8, def: 3, r: 0.38, speed: 1.0, ai: 'spore', xp: 1.1, status: ['poison', 0.5] },
  vineflower: { name: '藤蔓食人花', hp: 30, atk: 9, def: 2, r: 0.4, speed: 0, ai: 'turret', xp: 1.1, status: ['poison', 0.35] },
  spider: { name: '礦坑蜘蛛', hp: 24, atk: 9, def: 2, r: 0.32, speed: 3.0, ai: 'leaper', xp: 1, status: ['poison', 0.4] },
  bomber: { name: '炸彈哥布林', hp: 26, atk: 11, def: 2, r: 0.34, speed: 2.2, ai: 'bomber', xp: 1.2, status: ['stun', 0.2] },
  magmaSlime: { name: '岩漿史萊姆', hp: 40, atk: 10, def: 4, r: 0.42, speed: 1.3, ai: 'slime', xp: 1.2, deathPool: true },
  yeti: { name: '雪怪', hp: 70, atk: 15, def: 8, r: 0.5, speed: 1.5, ai: 'brute', xp: 1.6, status: ['stun', 0.2] },
  frostSprite: { name: '冰霜妖精', hp: 28, atk: 11, def: 3, r: 0.34, speed: 1.6, ai: 'tri', xp: 1.3 },
  gargoyle: { name: '石像鬼', hp: 50, atk: 14, def: 10, r: 0.44, speed: 2.6, ai: 'gargoyle', xp: 1.5 },
  shade: { name: '暗影刺客', hp: 32, atk: 13, def: 3, r: 0.36, speed: 2.8, ai: 'assassin', xp: 1.4, status: ['poison', 0.3] },
  voidEye: { name: '虛空之眼', hp: 34, atk: 13, def: 4, r: 0.4, speed: 1.2, ai: 'beam', xp: 1.4, status: ['stun', 0.2] },
  boar: { name: '野豬', hp: 32, atk: 8, def: 3, r: 0.4, speed: 2.2, ai: 'leaper', xp: 1 },
  hornet: { name: '大黃蜂', hp: 16, atk: 6, def: 1, r: 0.28, speed: 2.8, ai: 'bat', xp: 0.8, status: ['poison', 0.4] },
  scarecrow: { name: '稻草人', hp: 36, atk: 9, def: 3, r: 0.4, speed: 1.5, ai: 'melee', xp: 1.1 },
  harpy: { name: '鷹身女妖', hp: 30, atk: 11, def: 3, r: 0.38, speed: 2.4, ai: 'tri', xp: 1.3, shot: 'feather', status: ['sleep', 0.12] },
  thunderSprite: { name: '雷霆精靈', hp: 28, atk: 12, def: 3, r: 0.34, speed: 1.6, ai: 'beam', xp: 1.3, status: ['stun', 0.2] },
  skyKnight: { name: '天空守衛', hp: 64, atk: 14, def: 10, r: 0.46, speed: 1.6, ai: 'brute', xp: 1.6, status: ['stun', 0.2] },
  zombie: { name: '殭屍', hp: 58, atk: 12, def: 5, r: 0.42, speed: 1.1, ai: 'melee', xp: 1.3, status: ['poison', 0.4] },
  boneMage: { name: '骷髏法師', hp: 30, atk: 13, def: 3, r: 0.36, speed: 1.5, ai: 'caster', xp: 1.4, shot: 'curse', status: ['sleep', 0.15] },
  banshee: { name: '怨靈', hp: 34, atk: 13, def: 3, r: 0.38, speed: 2.4, ai: 'wraith', xp: 1.4, status: ['sleep', 0.15] },
  scorpion: { name: '沙漠毒蠍', hp: 32, atk: 12, def: 5, r: 0.36, speed: 3.0, ai: 'leaper', xp: 1.3, status: ['poison', 0.45] },
  mummy: { name: '木乃伊', hp: 60, atk: 12, def: 5, r: 0.4, speed: 1.2, ai: 'melee', xp: 1.4, status: ['stun', 0.15] },
  sandWorm: { name: '沙蟲', hp: 44, atk: 13, def: 5, r: 0.44, speed: 2.4, ai: 'worm', xp: 1.4 },
  crab: { name: '巨鉗蟹', hp: 66, atk: 14, def: 12, r: 0.46, speed: 1.4, ai: 'brute', xp: 1.6, status: ['stun', 0.2] },
  siren: { name: '海妖', hp: 30, atk: 12, def: 3, r: 0.36, speed: 1.8, ai: 'tri', xp: 1.4, shot: 'bubble', status: ['sleep', 0.15] },
  jelly: { name: '電水母', hp: 22, atk: 10, def: 2, r: 0.32, speed: 2.4, ai: 'bat', xp: 1.1, status: ['stun', 0.15] },
  clockSoldier: { name: '發條士兵', hp: 52, atk: 13, def: 9, r: 0.4, speed: 2.0, ai: 'melee', xp: 1.4, status: ['stun', 0.12] },
  turretBot: { name: '砲台機關', hp: 40, atk: 12, def: 8, r: 0.42, speed: 0, ai: 'turret', xp: 1.3, shot: 'gear' },
  drone: { name: '偵察機', hp: 22, atk: 10, def: 3, r: 0.3, speed: 2.8, ai: 'bat', xp: 1.1 },
  lizardman: { name: '蜥蜴戰士', hp: 42, atk: 12, def: 6, r: 0.38, speed: 3.0, ai: 'goblin', xp: 1.4 },
  drake: { name: '幼龍', hp: 38, atk: 12, def: 5, r: 0.4, speed: 1.8, ai: 'caster', xp: 1.5, status: ['poison', 0.2] },
  wyvern: { name: '飛龍', hp: 52, atk: 14, def: 9, r: 0.46, speed: 2.8, ai: 'gargoyle', xp: 1.6 },
  imp: { name: '小惡魔', hp: 26, atk: 12, def: 3, r: 0.32, speed: 2.8, ai: 'bat', xp: 1.2, status: ['poison', 0.3] },
  demonKnight: { name: '魔族騎士', hp: 72, atk: 16, def: 11, r: 0.48, speed: 1.6, ai: 'brute', xp: 1.7, status: ['stun', 0.2] },
  succubus: { name: '魅魔', hp: 34, atk: 14, def: 4, r: 0.38, speed: 2.4, ai: 'wraith', xp: 1.5, status: ['sleep', 0.15] },
};

/**
 * Boss：名稱、地城等級 1 時的屬性與半徑。招式在 world.js 依 kind 實作。
 * 所有 Boss 在 HP 70% 以下時，換招時有 35% 機會開始回復（見 BOSS_HEAL）；status 為招式命中時附加的異常狀態與機率。
 */
export const BOSSES = {
  treant: { name: '古樹守衛', hp: 680, atk: 15, def: 6, r: 1.0, speed: 1.1, kind: 'treant', status: ['poison', 0.3] },
  golem: { name: '熔岩魔像', hp: 760, atk: 16, def: 9, r: 1.05, speed: 1.2, kind: 'golem', status: ['stun', 0.08] },
  lich: { name: '霜之巫妖', hp: 640, atk: 16, def: 6, r: 0.9, speed: 1.4, kind: 'lich', status: ['sleep', 0.1] },
  bullKing: { name: '巨角牛王', hp: 640, atk: 14, def: 6, r: 1.0, speed: 1.4, kind: 'bullKing' },
  thunderbird: { name: '雷鳥', hp: 620, atk: 16, def: 6, r: 0.95, speed: 1.6, kind: 'thunderbird', status: ['stun', 0.08] },
  necromancer: { name: '死靈法師', hp: 660, atk: 16, def: 6, r: 0.9, speed: 1.3, kind: 'necromancer', status: ['sleep', 0.1] },
  pharaoh: { name: '法老王', hp: 660, atk: 16, def: 7, r: 0.95, speed: 1.3, kind: 'pharaoh', status: ['sleep', 0.1] },
  kraken: { name: '深海巨妖', hp: 740, atk: 16, def: 7, r: 1.05, speed: 1.0, kind: 'kraken', status: ['stun', 0.08] },
  steamTitan: { name: '蒸汽巨像', hp: 760, atk: 16, def: 9, r: 1.05, speed: 1.2, kind: 'steamTitan', status: ['stun', 0.08] },
  redDragon: { name: '炎龍', hp: 720, atk: 17, def: 7, r: 1.05, speed: 1.4, kind: 'redDragon', status: ['poison', 0.25] },
  demonLord: { name: '魔王', hp: 700, atk: 17, def: 7, r: 1.0, speed: 1.4, kind: 'demonLord', status: ['sleep', 0.1] },
};

/**
 * 怪物攻擊的強度：defPer 為地城等級每 +1、玩家防禦折減常數（基礎 50）增加的量，讓高等區域的防禦不會把傷害壓到幾乎沒有；
 * heavyCap 為有預警的重擊單次最多造成的傷害（最大 HP 的比例），裝備再差也能撐 3 下以上。
 */
export const MONSTER_POWER = { defBase: 50, defPer: 4, heavyCap: 0.28 };

/** Boss 近身普攻：傷害倍率、蓄力秒數、出手間隔倍率（區域可用 bossBasic 調整）。 */
export const BOSS_BASIC = { mult: 0.45, wind: 0.35, every: 1 };

/** Boss 回復：觸發的 HP 比例、機率、蓄力秒數、回復量、每場次數（深淵強化版另計）、打斷所需傷害與打斷後的暈眩秒數。 */
export const BOSS_HEAL = { below: 0.7, chance: 0.35, channel: 2, pct: 0.15, abyssPct: 0.2, times: 2, abyssTimes: 3, breakPct: 0.08, stun: 1 };

/**
 * Boss 的三條血、看破與破綻：血量平均分成 bars 條，每條一次破綻題。在 Boss 有預警的招式命中前 window 秒內還站在範圍裡、最後沒被打到，算一次看破（每 every 秒最多一次）；
 * 看破累積 need 次（依區域順序，超出清單時用最後一個），Boss 停住 stun 秒露出破綻；這條血只剩 near（一條的比例）還沒打出破綻時自動露出，停住 autoStun 秒；
 * 答對時的重擊扣 Boss 最大 HP 的 pct；作答後玩家 grace 秒內不會受傷；從第 late 區起 Boss 血量再乘 hp，抵銷新增的傷害。
 */
export const BREAK = { bars: 3, near: 0.15, window: 0.5, every: 1, need: [1, 1, 2, 2, 2, 3], stun: 3, autoStun: 0.8, pct: 0.05, grace: 1, late: 4, hp: 1.22 };

/**
 * 求知祭壇：floors 有祭壇的樓層（0 起算）、reach 可以翻開書的距離（格）、答對與答錯各有幾張祝福可選（right、wrong）、
 * 每趟最多 max 個祝福、選完後玩家 grace 秒內不會受傷、dodgeMin 為疾風縮短後閃避冷卻的下限（秒）。
 */
export const ALTAR = { floors: [0, 2], reach: 1.6, right: 3, wrong: 2, max: 2, grace: 1, dodgeMin: 0.7 };

/**
 * 樓層的書（每個一般樓層一本）：reach 可以翻開的距離（格）、heal 每答對一題回復的最大 HP 比例、收起後玩家 grace 秒內不會受傷、
 * near 與 far 為離起點到樓梯路線的距離範圍（格；不擋路但看得到）、apart 離求知祭壇至少幾格。
 */
export const BOOK = { reach: 1.6, heal: 0.05, grace: 1, near: 2, far: 4, apart: 5 };

/** 祝福（只在這一趟有效）：名稱、說明與數值；window 為反擊的時間（秒）、boss 為甘露在 Boss 層的數值。 */
export const BLESSINGS = {
  blade: { name: '利刃', value: 0.05, text: '攻擊 +5%' },
  gale: { name: '疾風', value: 0.2, text: '閃避冷卻 −20%' },
  counter: { name: '反擊', value: 0.4, window: 2, text: '翻滾後 2 秒內第一擊 +40%' },
  guard: { name: '守護', value: 0.15, text: '每到新樓層得到 15% HP 的護盾' },
  nectar: { name: '甘露', value: 0.1, boss: 0.02, text: '回復藥水多補 10% HP（Boss 層 2%）' },
  scout: { name: '探路', value: 1, text: '小地圖顯示寶箱與樓梯' },
};

/**
 * 元素機關房：areas 會出現的區域、rate 找得到合適房間時的出現機率（校正後約六成的樓層會有）、minW 與 minH 房間最小尺寸、group 房裡至少幾隻站在地上的怪物、
 * r 水窪半徑、fireAt 與 boltAt 火盆與雷水晶離冰塊的距離、hitR 機關被打到的半徑（格）；melt 冰融化的時間、warn 導電預警、askWarn 預測後的預警（秒）；charges 雷水晶可用次數；
 * dmg、elite、self 為一般怪物、菁英、玩家受到的傷害（最大 HP 的比例）；stun、stunRight 為停住的時間與預測正確時的時間（秒）；
 * foot 腳在身體中心下方多遠（體型半徑的倍數）、look 列入預測的範圍（格）、edge 腳離水窪邊線多近時不列入預測（格）、maxAsk 最多列幾隻、grace 題目卡關閉後不會受傷的時間（秒）。
 */
export const ELEMENTS = {
  areas: ['hard'], rate: 0.81, minW: 7, minH: 5, group: 4, r: 2.2, fireAt: 2.6, boltAt: 1.95, hitR: 0.45, melt: 1.2, warn: 0.8, askWarn: 1.2, charges: 2,
  dmg: 0.25, elite: 0.12, self: 0.08, stun: 1.5, stunRight: 3, look: 5, foot: 0.54, edge: 0.3, maxAsk: 6, grace: 1,
};

/** 飄在空中、沒有腳踩著地面的怪物：在水窪上方也沒有碰到水，不會被電到。 */
export const FLOATING = ['wraith'];

/**
 * 怪物研究冊：areas 收錄前幾區的怪物、study 打倒幾隻開放頁面、bonus 理解後對該種怪物的傷害加成、maxKills 打倒數上限。
 */
export const CODEX = { areas: 3, study: 15, bonus: 0.05, maxKills: 99999 };

/**
 * 難度：菁英詞綴（迅捷：移動 +30%、出招間隔 −30%；爆裂：每 6 秒在身邊爆發；射手：每 5 秒朝玩家射出 3 發投射物）、
 * 怪物出招頻率（每深 1 層 +5%、每轉職 1 次 +10%，最多 +50%）、Boss 狂暴（HP 25% 以下出招間隔 −30%）。
 */
export const DIFFICULTY = {
  affixes: { frenzy: '迅捷', nova: '爆裂', volley: '射手' },
  depthPace: 0.05,
  rebirthPace: 0.1,
  maxPace: 1.5,
  enrageBelow: 0.25,
  enrageCd: 0.7,
};

/**
 * Boss 進化：同一角色同一關（區域＋深度）破關滿 5 次後，打倒 Boss 時有 25% 機率當場復活成進化 Boss（不會永久記錄，
 * 下一次挑戰又是原本的 Boss）；以及進化 Boss 的能力與獎勵倍率。
 */
export const EVOLVE = { clears: 5, chance: 0.25, hp: 1.6, atk: 1.25, cd: 0.85, scale: 1.15, gold: 2, xp: 1.5, items: 2, levelBonus: 3, pouch: 0.5 };

/** 稀有度：名稱、顏色（同時顯示名稱，不只靠顏色）、數值倍率與賣價倍率。 */
export const RARITIES = [
  { key: 'common', name: '普通', color: '#e8e8e8', mult: 1.0, value: 1 },
  { key: 'fine', name: '精良', color: '#5fd068', mult: 1.25, value: 2 },
  { key: 'rare', name: '稀有', color: '#5aa7ff', mult: 1.55, value: 4 },
  { key: 'legend', name: '傳說', color: '#f2b84b', mult: 1.9, value: 10 },
];

/** 飾品可能的屬性：名稱、每單位地城等級的數值與是否為百分比。 */
export const ACCESSORY_STATS = {
  spd: { name: '速度', base: 3, per: 0.35, pct: false },
  atkPct: { name: '攻擊', base: 4, per: 0.25, pct: true },
  defPct: { name: '防禦', base: 4, per: 0.25, pct: true },
  hpPct: { name: 'HP', base: 5, per: 0.3, pct: true },
  goldPct: { name: '金幣', base: 8, per: 0.4, pct: true },
  xpPct: { name: '經驗', base: 6, per: 0.3, pct: true },
};

/** 裝備名稱用字（依類型），與稀有度組合成名稱。 */
export const ITEM_NAMES = {
  劍: ['鐵劍', '精鋼劍', '月光劍', '王者之劍'],
  斧: ['手斧', '戰斧', '雙刃斧', '破城斧'],
  弓: ['短弓', '獵弓', '長弓', '星辰弓'],
  法杖: ['木杖', '水晶杖', '賢者杖', '星辰杖'],
  弩: ['輕弩', '獵弩', '連弩', '星辰弩'],
  魔杖: ['短杖', '水晶魔杖', '秘銀魔杖', '星辰魔杖'],
  盾牌: ['木盾', '鐵盾', '騎士盾', '龍鱗盾'],
  匕首: ['小刀', '鋼匕首', '影刃', '星辰匕首'],
  雙匕: ['雙小刀', '雙鋼匕', '雙影刃', '星辰雙刃'],
  拳套: ['布拳套', '鐵拳套', '龍爪拳套', '星辰拳套'],
  騎士劍: ['見習騎士劍', '守護之劍', '聖銀劍', '天空之劍'],
  長槍: ['木槍', '鐵槍', '聖騎長槍', '龍騎長槍'],
  鎧甲: ['皮甲', '鎖子甲', '板甲', '龍鱗甲'],
  頭盔: ['皮帽', '鐵盔', '騎士盔', '龍鱗盔'],
  鞋子: ['布鞋', '皮靴', '鐵靴', '疾風靴'],
  飾品: ['銅戒指', '銀項鍊', '紅寶石墜飾', '星辰護符'],
};

/**
 * 裝備款式的屬性特色（依部位分組）：mod 為主屬性倍率，extra 為額外屬性（ACCESSORY_STATS 的鍵）與其倍率（相對於飾品同屬性的數值）。
 * 每種特色的總強度大致相同，只是偏向不同。weapon：武器；armor：副手、頭盔、鎧甲；boots：鞋子；飾品的特色是保證出現某個屬性並提高 10%。
 */
export const VARIANT_STYLES = {
  weapon: {
    heavy: { mod: { atk: 1.12 } },
    swift: { mod: { atk: 0.9 }, extra: { spd: 0.8 } },
    sharp: { mod: { atk: 0.95 }, extra: { atkPct: 0.6 } },
    vital: { mod: { atk: 0.95 }, extra: { hpPct: 0.6 } },
    wise: { mod: { atk: 0.95 }, extra: { xpPct: 0.6 } },
    lucky: { mod: { atk: 0.95 }, extra: { goldPct: 0.6 } },
  },
  armor: {
    heavy: { mod: { def: 1.2, hp: 0.85 } },
    light: { mod: { def: 0.85, hp: 0.9 }, extra: { spd: 0.8 } },
    vital: { mod: { def: 0.85, hp: 1.25 } },
    guard: { mod: { def: 0.95, hp: 0.95 }, extra: { defPct: 0.6 } },
    sage: { mod: { def: 0.9, hp: 0.9 }, extra: { xpPct: 0.6 } },
    fierce: { mod: { def: 0.9, hp: 0.9 }, extra: { atkPct: 0.6 } },
  },
  boots: {
    heavy: { mod: { def: 1.25, spd: 0.8 } },
    swift: { mod: { def: 0.8, spd: 1.25 } },
    vital: { mod: { def: 0.9, spd: 0.9 }, extra: { hpPct: 0.6 } },
    lucky: { mod: { def: 0.9, spd: 0.9 }, extra: { goldPct: 0.7 } },
    guard: { mod: { def: 1, spd: 0.9 }, extra: { defPct: 0.5 } },
  },
  accessory: {
    atkPct: { extra: { atkPct: 1.1 } },
    defPct: { extra: { defPct: 1.1 } },
    hpPct: { extra: { hpPct: 1.1 } },
    goldPct: { extra: { goldPct: 1.1 } },
    xpPct: { extra: { xpPct: 1.1 } },
  },
};

/** 特色的簡短說明（裝備資訊顯示用）。 */
export const VARIANT_STYLE_NAMES = {
  heavy: '重型', swift: '輕快', sharp: '銳利', vital: '堅韌', wise: '智慧', lucky: '幸運', light: '輕便', guard: '守護', sage: '賢者', fierce: '猛攻',
  atkPct: '力量', defPct: '守護', hpPct: '生命', goldPct: '幸運', xpPct: '智慧',
};

/**
 * 裝備款式：每種類型除了依稀有度命名的經典款（ITEM_NAMES，共用類型圖示），另有 5 種款式，各有自己的名稱、圖示（鍵同款式代碼）與屬性特色（VARIANT_STYLES）。
 * 掉落時有 VARIANT_CHANCE 的機率是這 5 種款式之一；每項為 [款式代碼, 名稱, 特色]。
 */
export const ITEM_VARIANTS = {
  劍: [['scimitar', '彎刀', 'swift'], ['broadsword', '闊劍', 'heavy'], ['rapier', '細劍', 'sharp'], ['runeblade', '符文劍', 'wise'], ['flamberge', '波紋劍', 'vital']],
  斧: [['warHammer', '戰鎚', 'heavy'], ['tomahawk', '飛斧', 'swift'], ['crescentAxe', '月刃斧', 'sharp'], ['frostAxe', '冰霜斧', 'vital'], ['goldAxe', '黃金斧', 'lucky']],
  弓: [['recurveBow', '反曲弓', 'sharp'], ['elvenBow', '精靈弓', 'swift'], ['warBow', '戰弓', 'heavy'], ['vineBow', '藤蔓弓', 'vital'], ['moonBow', '月牙弓', 'wise']],
  法杖: [['emberStaff', '火焰杖', 'heavy'], ['frostStaff', '冰霜杖', 'vital'], ['leafStaff', '樹精杖', 'wise'], ['skullStaff', '骷髏杖', 'sharp'], ['sunStaff', '太陽杖', 'swift']],
  弩: [['heavyXbow', '重弩', 'heavy'], ['handXbow', '手弩', 'swift'], ['repeaterXbow', '機關弩', 'sharp'], ['boneXbow', '骨弩', 'vital'], ['goldXbow', '黃金弩', 'lucky']],
  魔杖: [['starWand', '星星魔杖', 'wise'], ['boneWand', '骨魔杖', 'sharp'], ['flowerWand', '花朵魔杖', 'vital'], ['thunderWand', '雷電魔杖', 'heavy'], ['featherWand', '羽毛魔杖', 'swift']],
  盾牌: [['buckler', '小圓盾', 'light'], ['towerShield', '塔盾', 'heavy'], ['kiteShield', '鳶形盾', 'guard'], ['spikeShield', '尖刺盾', 'fierce'], ['lionShield', '獅紋盾', 'vital']],
  匕首: [['kunai', '苦無', 'swift'], ['stiletto', '錐刺', 'sharp'], ['kris', '波刃匕', 'heavy'], ['boneKnife', '骨刀', 'vital'], ['goldKnife', '黃金匕首', 'lucky']],
  雙匕: [['twinFangs', '雙牙刃', 'sharp'], ['twinSickles', '雙鐮', 'heavy'], ['twinKunai', '雙苦無', 'swift'], ['twinCrescent', '雙月刃', 'wise'], ['twinThorns', '雙棘刃', 'vital']],
  拳套: [['spikeKnuckle', '尖刺指虎', 'sharp'], ['ironClaw', '鐵爪', 'heavy'], ['tigerFist', '虎爪拳套', 'swift'], ['stoneFist', '岩石拳套', 'vital'], ['goldFist', '黃金拳套', 'lucky']],
  騎士劍: [['holyBlade', '聖光劍', 'vital'], ['templarSword', '聖殿劍', 'heavy'], ['saber', '軍刀', 'swift'], ['lionBlade', '獅心劍', 'sharp'], ['crownBlade', '王冠劍', 'wise']],
  長槍: [['trident', '三叉戟', 'sharp'], ['halberd', '方天戟', 'heavy'], ['lance', '騎槍', 'vital'], ['glaive', '偃月刀', 'swift'], ['sunSpear', '日輪槍', 'wise']],
  鎧甲: [['mageRobe', '法袍', 'sage'], ['leatherVest', '皮背心', 'light'], ['scaleMail', '鱗甲', 'heavy'], ['knightPlate', '騎士鎧', 'guard'], ['lifeMail', '生命鎧', 'vital']],
  頭盔: [['hood', '兜帽', 'light'], ['wizardHat', '法師帽', 'sage'], ['hornHelm', '角盔', 'fierce'], ['greatHelm', '大盔', 'heavy'], ['circlet', '頭環', 'vital']],
  鞋子: [['wingBoots', '羽翼靴', 'swift'], ['strawSandals', '草鞋', 'lucky'], ['greaves', '護脛', 'heavy'], ['furBoots', '毛皮靴', 'vital'], ['plateBoots', '戰靴', 'guard']],
  飾品: [['powerBand', '力量手環', 'atkPct'], ['guardBrooch', '守護胸針', 'defPct'], ['lifeNecklace', '生命項鍊', 'hpPct'], ['luckyEarring', '幸運耳環', 'goldPct'], ['sageBadge', '學者徽章', 'xpPct']],
};

/** 掉落的裝備是 5 種款式之一的機率（其餘為經典款）。 */
export const VARIANT_CHANCE = 0.6;

/**
 * 強化上限、每級主屬性加成、失敗機率與每次消耗的強化石（索引為目標強化值）。
 * 每次強化都要消耗強化石與金幣；失敗時強化值不變，強化石與金幣照樣消耗。
 */
export const ENHANCE = {
  max: 10,
  perLevel: 0.08,
  failRate: [0, 0, 0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0.5],
  stones: [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5],
};

/**
 * 裝備升級：用升級石把裝備等級往上提（一次 step 級，最高到角色目前的等級），基礎屬性依新等級重新換算，強化值與寶石保留。
 * 升級一定成功；每次消耗升級石 1 ＋ 裝備等級 ÷ stonePer 個與金幣 gold ＋ 裝備等級 × goldPer。
 */
export const UPGRADE = { step: 5, stonePer: 20, gold: 50, goldPer: 10 };

/**
 * 重鑄（長期消耗）：重新隨機一件裝備的款式、屬性浮動與武器附帶的異常狀態；等級、稀有度、強化值與寶石不變。
 * 每次消耗強化石 stones ＋ 稀有度 顆，與裝備等級 × goldPer ×（稀有度 ＋ 1）金幣；結果可以不採用，但材料不退。
 */
export const REFORGE = { stones: 1, goldPer: 40 };

/**
 * 強化石與升級石：名稱、商店售價、持有上限，以及地城的掉落機率（一般怪物、菁英、Boss、寶箱；Boss 與寶箱每次掉 n 顆）。
 * 撿到時直接放進角色的石頭袋（不佔背包格）。
 */
export const STONES = {
  enhance: { name: '強化石', price: 150, drop: { monster: 0.015, elite: 0.12, boss: 1, chest: 0.12 }, n: { boss: 2, chest: 1 } },
  upgrade: { name: '升級石', price: 600, drop: { monster: 0.006, elite: 0.06, boss: 0.5, chest: 0.08 }, n: { boss: 1, chest: 1 } },
  hold: 9999,
  /** 新角色與舊存檔第一次讀取時贈送的數量。 */
  start: { enhance: 10, upgrade: 2 },
};

/**
 * 背包初始格數（裝備每件 1 格；每種材料、每種製作書各佔 1 格）、堆疊上限、道具價格，
 * 藥水的每趟攜帶上限（potions、cures）與村莊持有上限（potionHold、cureHold），以及淨化藥水在地城的掉落機率（一般怪物、寶箱）。
 */
export const LIMITS = { bag: 20, stack: 9999, potions: 10, potionPrice: 30, scrollPrice: 40, cures: 5, curePrice: 50, potionHold: 999, cureHold: 999, cureDrop: 0.03, cureChestDrop: 0.15 };

/**
 * 異常狀態：名稱、持續秒數與顏色。玩家與怪物共用同一套規則，Boss 承受的持續時間為 bossMult 倍。
 * 中毒：每 0.5 秒失去最大 HP 的 1%（每秒 2%），持續 5 秒共 10%，可以毒死；Boss 持續 2.5 秒共 5%（bossDur）；睡眠：無法行動，被攻擊 3 次就醒來；暈眩：不能移動、閃避、攻擊或施放技能（被攻擊也不會解除；玩家為 5 秒，見 playerDur）。
 * 重複中同一種狀態時重新計時；睡眠結束後 3 秒內不會再睡著（wakeGuard）。淨化藥水或抗異常護盾可以解除。
 */
export const STATUS = {
  poison: { name: '中毒', dur: 5, bossDur: 2.5, tick: 0.5, pct: 0.02, color: '#c07aff' },
  sleep: { name: '睡眠', dur: 10, wake: 3, wakeGuard: 3, color: '#9ab8ff' },
  stun: { name: '暈眩', dur: 10, playerDur: 5, color: '#ffe14d' },
};

/**
 * 怪物對玩家的異常狀態冷卻：同一種異常成功附加後 window 秒內，再次觸發的機率最多只有 chance（避免被連續暈眩）。
 * 距離上一次超過 window 秒才恢復原本的機率。
 */
export const STATUS_REPEAT = { window: 30, chance: 0.1 };

/** 自動使用護盾（設定開啟時）：HP 低於最大 HP 的這個比例且沒有護盾時自動展開血量護盾。 */
export const AUTO_SHIELD_HP = 0.5;

/** Boss 承受睡眠與暈眩的持續時間倍率（中毒另見 STATUS.poison.bossDur）。 */
export const STATUS_BOSS = 0.3;

/**
 * 寶石：鑲嵌在裝備的孔裡。持續型寶石（攻擊、HP、防禦、速度、吸血）依等級 1～5 提升 5%～15%；
 * 主動型寶石（血量護盾、抗異常護盾）在地城中以按鈕使用，只有一個等級，不能合成。
 * 附魔石（毒、眠、雷）只能鑲在武器上：普通攻擊命中時依等級有 6%～16% 機率使敵人中毒、睡眠或暈眩（同種相加，最多 GEM_RULES.enchantCap%）。
 */
export const GEMS = {
  atk: { name: '紅寶石', stat: '攻擊', values: [5, 7, 10, 12, 15], color: '#e04a5a' },
  hp: { name: '翡翠', stat: 'HP', values: [5, 7, 10, 12, 15], color: '#5fd068' },
  def: { name: '藍寶石', stat: '防禦', values: [5, 7, 10, 12, 15], color: '#5aa7ff' },
  spd: { name: '黃玉', stat: '速度', values: [5, 7, 10, 12, 15], color: '#f2d04b' },
  leech: { name: '血石', stat: '吸血', values: [5, 7, 10, 12, 15], color: '#a8243a' },
  shield: { name: '守護鑽石', active: true, label: '血量護盾', short: '護盾', pct: 0.25, dur: 10, cd: 60, color: '#e8f4ff' },
  ward: { name: '月光石', active: true, label: '抗異常護盾', short: '抗異常', dur: 30, cd: 60, color: '#c8a8ff' },
  venom: { name: '毒之附魔石', stat: '中毒', enchant: 'poison', values: [6, 8, 10, 13, 16], color: '#9a4ae0' },
  dream: { name: '眠之附魔石', stat: '睡眠', enchant: 'sleep', values: [6, 8, 10, 13, 16], color: '#6a8aff' },
  thunder: { name: '雷之附魔石', stat: '暈眩', enchant: 'stun', values: [6, 8, 10, 13, 16], color: '#f0c020' },
};

/**
 * 寶石規則：等級名稱、最高等級、合成數量與費用（索引為合成前的等級）、吸血上限（%）、升級贈送的間隔（每 5 級送 1 顆，商店不販售寶石）、
 * 主動按鈕上限，以及掉落機率（一般怪物、菁英、寶箱；Boss 必掉；平均每趟約 2.5 顆）。
 * 裝備的孔數：普通與精良 1 孔，稀有與傳說 2 孔。
 */
export const GEM_RULES = {
  tiers: ['碎裂', '普通', '無瑕', '完美', '璀璨'],
  max: 5,
  fuse: 3,
  fuseCost: [0, 100, 300, 800, 2000],
  leechCap: 15,
  /** 每秒吸血回復上限（最大 HP 的比例），嗜血技能生效中提高。 */
  leechPerSec: 0.02,
  leechPerSecSkill: 0.04,
  levelGift: 5,
  actives: 2,
  drop: { monster: 0.02, elite: 0.2, chest: 0.12 },
  activeChance: 0.06,
  /** 掉落的寶石是附魔石的機率，以及同種附魔石的觸發機率上限（%）。 */
  enchantChance: 0.15,
  enchantCap: 30,
};

/** 共用倉庫：所有角色共用的裝備格數（固定，不能擴充）。金幣另外共用，沒有上限。 */
export const SHARED_SLOTS = 20;

/**
 * 背包擴充袋：每次使用 +5 格，最多擴充到 100 格（16 個）。商店每個角色只賣 shopMax 個，售價倍增（200、400、800、1,600、3,200G）；
 * 之後只能打怪取得（Boss 寶箱 25%、進化 Boss 50%、菁英 eliteDrop）。
 */
export const BAG_EXPAND = { step: 5, max: 100, basePrice: 200, shopMax: 5, eliteDrop: 0.03 };

/**
 * 技能書：只有打倒 Boss 會掉（一般 Boss 30%、進化 Boss 必掉），每種佔背包 1 格。
 * 掉落時先依稀有度權重（一般 Boss、進化 Boss）決定稀有度，再從該稀有度的技能書中隨機；賣價依稀有度。
 */
export const SKILL_BOOK = { bossDrop: 0.3, evolvedDrop: 1, weights: [50, 30, 15, 5], evolvedWeights: [20, 35, 30, 15], sellPrice: [100, 200, 400, 1000] };

/** 打怪掉落材料：機率與數量（一般怪物、菁英、Boss）；品質依裝備掉落的稀有度規則。背包滿時每個換成 matGold 金幣。 */
export const MAT_DROP = { monster: 0.08, elite: 0.4, boss: 1, count: { monster: [1, 1], elite: [1, 2], boss: [2, 4] }, matGold: 5 };

/**
 * 入場卷（等級 1～5：銅、銀、金、白金、鑽石）：每趟探險出發時用掉 1 張該區域等級的入場卷，愈難的區域等級愈高、價格愈貴。
 * 新角色送 start 張銅入場卷；商店販售（只賣已解鎖區域用得到的等級，每個角色每種等級每天限購 shopDaily 張）；每個獎勵禮包都會開出入場卷（gift 為各禮包等級的張數）。
 * 每日入場卷：在學習遊戲達標的局數給入場卷，張數與每日上限見 learnReward.js 的 LEARN_REWARD（等級依領取角色目前的進度），禮包拿完後也有入場卷可用。
 * 沒有免費入場：入場卷用完又沒有金幣時，要到其他遊戲過關取得獎勵禮包或每日練習的入場卷（鼓勵在其他遊戲學習）。
 */
export const TICKET = {
  names: ['銅入場卷', '銀入場卷', '金入場卷', '白金入場卷', '鑽石入場卷'],
  short: ['銅卷', '銀卷', '金卷', '白金卷', '鑽石卷'],
  price: [100, 200, 300, 500, 800],
  area: { grass: 1, easy: 1, medium: 2, hard: 2, sky: 3, necro: 3, desert: 4, sea: 4, clock: 4, dragon: 5, demon: 5, expert: 5 },
  start: 5,
  gift: [1, 2, 2, 3, 4],
  shopDaily: 1,
  max: 999,
};

/**
 * 獎勵禮包（等級 1～5：銅、銀、金、白金、鑽石）：只能從其他遊戲的「第一次過關」與「第一次全對（沒用提示／三顆星）」取得，
 * 重複過關不會再給。開啟後得到金幣、入場卷（張數見 TICKET.gift，等級依角色目前的進度）、裝備材料（數量與品質權重依等級）與技能書碎片（同一本技能書 3 片合成 1 本），
 * 並有機會得到回復藥水、淨化藥水（機率與瓶數）與背包擴充袋（機率）；藥水超過持有上限、背包已擴充到上限時改為金幣（商店價格）。
 * games 為會寫入獲得紀錄的遊戲（目錄 → 名稱）。
 */
export const GIFT = {
  names: ['銅禮包', '銀禮包', '金禮包', '白金禮包', '鑽石禮包'],
  gold: [150, 400, 900, 1800, 3500],
  mats: [3, 5, 7, 9, 12],
  matWeights: [[80, 20, 0, 0], [45, 40, 15, 0], [20, 40, 32, 8], [5, 30, 45, 20], [0, 15, 45, 40]],
  shards: [1, 2, 3, 4, 5],
  shardWeights: [[75, 22, 3, 0], [55, 32, 11, 2], [35, 38, 22, 5], [20, 35, 33, 12], [8, 27, 40, 25]],
  shardNeed: 3,
  potionChance: [0.5, 0.6, 0.7, 0.8, 0.9], potions: [1, 2, 2, 3, 4],
  cureChance: [0.2, 0.3, 0.4, 0.5, 0.6], cures: [1, 1, 1, 2, 2],
  pouchChance: [0.03, 0.06, 0.1, 0.15, 0.25],
  games: { sudoku: '數獨', crossmath: '數學填字', numberlink: '數字連線', idiom: '成語填字', roll: '滾滾解謎', words: '英文單字連線', spelling: '英文單字拼圖', codebreaker: '密碼偵探', olympiad: '奧數挑戰', science: '自然探險', social: '社會科學', writing: '作文工坊', exam: '評量闖關' },
  /** 學習遊戲：只有這些遊戲過關會寫入新的獲得紀錄，口袋地城也只從它們的 `<目錄>.stats` 回補；其他遊戲之前寫入的紀錄仍可領取。 */
  learning: ['crossmath', 'idiom', 'words', 'spelling', 'olympiad', 'science', 'social', 'writing', 'exam'],
};

/** 合成材料（依品質，索引與稀有度相同）：分解裝備取得，用來合成裝備。 */
export const MATERIALS = [
  { key: 'iron', name: '鐵屑' },
  { key: 'steel', name: '精鋼' },
  { key: 'mithril', name: '秘銀' },
  { key: 'star', name: '星辰結晶' },
];

/**
 * 分解與合成：分解得到與裝備同品質的材料（2 ＋ 裝備等級 ÷ 10 ＋ 強化值），bonus 機率多得 1 個高一階的材料；
 * 合成需要該部位的製作書 1 本、同品質材料 cost 個與金幣（gold ×（品質 ＋ 1）×（1 ＋ 角色等級 ÷ 20）），做出保證該品質的裝備。
 * 製作書：打怪與寶箱掉落（drop），商店每次刷新陳列 shopBooks 本、售價 bookPrice。
 */
export const CRAFT = {
  bonus: 0.25,
  cost: 12,
  gold: 100,
  bookPrice: 300,
  shopBooks: 2,
  drop: { monster: 0.01, elite: 0.1, boss: 0.3, chest: 0.08 },
  books: ['weapon', 'offhand', 'helmet', 'armor', 'boots', 'accessory'],
};

/**
 * 裝備欄：欄位代碼、名稱與可放入的裝備部位（兩個飾品欄都放飾品）。
 * 依畫面顯示順序排列。
 */
export const EQUIP_SLOTS = [
  { key: 'weapon', name: '武器', slot: 'weapon' },
  { key: 'offhand', name: '副手', slot: 'offhand' },
  { key: 'helmet', name: '頭盔', slot: 'helmet' },
  { key: 'armor', name: '鎧甲', slot: 'armor' },
  { key: 'boots', name: '鞋子', slot: 'boots' },
  { key: 'acc1', name: '飾品 1', slot: 'accessory' },
  { key: 'acc2', name: '飾品 2', slot: 'accessory' },
];

/** 裝備部位與名稱。 */
export const ITEM_SLOTS = { weapon: '武器', offhand: '副手', helmet: '頭盔', armor: '鎧甲', boots: '鞋子', accessory: '飾品' };
