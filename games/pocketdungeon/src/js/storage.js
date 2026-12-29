// 本機儲存：角色、探險與設定存在 IndexedDB（資料庫 pocketdungeon）；大廳讀取用的摘要與統計存在 localStorage。
// IndexedDB 無法使用時改存記憶體（關閉後遺失）。所有讀寫都容錯，任何儲存錯誤不讓遊戲停止。

import { newHome, normalizeHome } from './pd/home.js';
import { AREAS, AREA_KEYS, CLASS_KEYS, CLASSES, SHARED_SLOTS, STATUS, MATERIALS, CRAFT, LIMITS, GIFT, MAX_DEPTH, TICKET, STONES } from './pd/data.js';
import { newSkills, SKILLS, SKILL_SLOTS, bookSkillIds } from './pd/skills.js';
import { parseDaily, dailyTickets, passCount } from './learnReward.js';
import { normalizeHint } from './pd/skillHint.js';
import { normalizeCodex } from './pd/codex.js';
import { STUDY_GAMES } from './pd/study.js';
import { noteTrip } from './pd/examReview.js';
import { levelCap, parseGem, socketCount, makeItem } from './pd/rules.js';

/** IndexedDB 資料庫名稱。 */
const DB_NAME = 'pocketdungeon';
/** IndexedDB 結構版本（新增資料表時遞增）。 */
const DB_VERSION = 1;
/** 存檔資料格式版本。 */
export const FORMAT = 1;

/** localStorage 鍵。 */
const KEYS = {
  save: 'pocketdungeon.save',
  stats: 'pocketdungeon.stats',
  areaStats: 'pocketdungeon.areaStats',
  settings: 'pocketdungeon.settings',
  tips: 'pocketdungeon.tips',
  altar: 'pocketdungeon.altar',
  books: 'pocketdungeon.books',
  exam: 'pocketdungeon.exam',
};

/** 記住最近幾題祭壇題目。 */
const ALTAR_RECENT = 20;

/** 最多記住幾本讀過的書。 */
const BOOKS_KEPT = 300;

/** IndexedDB 無法使用時的記憶體備援：{characters: Map, run: Map, meta: Map}。 */
const memoryDb = { characters: new Map(), run: new Map(), meta: new Map() };
/** localStorage 無法使用時的記憶體備援。 */
const memory = new Map();

/** 開啟中的資料庫（null 表示改用記憶體）。 */
let db = null;

/**
 * 開啟 IndexedDB；失敗時改用記憶體。
 * @returns {Promise<boolean>} IndexedDB 可用時為 true。
 */
export function openDb() {
  return new Promise((resolve) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(false);
      return;
    }
    /** 建立資料表（第一次開啟或版本升級時）。 */
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const name of ['characters', 'run', 'meta']) if (!d.objectStoreNames.contains(name)) d.createObjectStore(name);
    };
    /** 開啟成功。 */
    req.onsuccess = () => {
      db = req.result;
      resolve(true);
    };
    /** 開啟失敗（私密瀏覽、空間不足等）。 */
    req.onerror = () => resolve(false);
    /** 被其他分頁的舊版本阻擋時改用記憶體。 */
    req.onblocked = () => resolve(false);
  });
}

/**
 * 讀取某個資料表的全部內容。
 * @param {string} store 資料表名稱。
 * @returns {Promise<Map<string, any>>} 鍵值對。
 */
function readAll(store) {
  if (!db) return Promise.resolve(new Map(memoryDb[store]));
  return new Promise((resolve) => {
    const out = new Map();
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).openCursor();
      /** 逐筆讀取。 */
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) {
          resolve(out);
          return;
        }
        out.set(String(cur.key), cur.value);
        cur.continue();
      };
      /** 讀取失敗時回傳已讀到的部分。 */
      req.onerror = () => resolve(out);
    } catch {
      resolve(out);
    }
  });
}

/**
 * 在一個交易中寫入或刪除多筆資料（value 為 undefined 時刪除）。
 * @param {{store: string, key: string, value?: any}[]} ops 操作。
 * @returns {Promise<boolean>} 是否成功。
 */
function writeMany(ops) {
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  if (!db) {
    for (const op of ops) {
      if (op.value === undefined) memoryDb[op.store].delete(op.key);
      else memoryDb[op.store].set(op.key, clone(op.value));
    }
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    try {
      const stores = [...new Set(ops.map((o) => o.store))];
      const tx = db.transaction(stores, 'readwrite');
      for (const op of ops) {
        const s = tx.objectStore(op.store);
        if (op.value === undefined) s.delete(op.key);
        else s.put(clone(op.value), op.key);
      }
      /** 交易完成。 */
      tx.oncomplete = () => resolve(true);
      /** 交易失敗（空間不足等）。 */
      tx.onerror = () => resolve(false);
      /** 交易中止。 */
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * 判斷是否為合法的裝備資料。
 * @param {any} it 裝備。
 * @returns {boolean} 合法時為 true。
 */
function isValidItem(it) {
  return !!it && typeof it.id === 'string' && ['weapon', 'offhand', 'helmet', 'armor', 'boots', 'accessory'].includes(it.slot) && Number.isInteger(it.rarity) && it.rarity >= 0 && it.rarity <= 3
    && Number.isInteger(it.enhance) && it.enhance >= 0 && it.enhance <= 10 && it.stats && typeof it.stats === 'object' && typeof it.name === 'string'
    && (it.gems === undefined || (Array.isArray(it.gems) && it.gems.length <= socketCount(it) && it.gems.every((k) => parseGem(k))))
    && (it.status === undefined || (Array.isArray(it.status) && STATUS[it.status[0]] && Number.isFinite(it.status[1])));
}

/**
 * 判斷是否為合法的堆疊道具資料（材料或製作書）：鍵必須是已知種類，數量為 0～9999 的整數。
 * @param {any} obj 資料。
 * @param {string[]} keys 允許的種類。
 * @returns {boolean} 合法時為 true。
 */
function isStackMap(obj, keys) {
  return !!obj && typeof obj === 'object' && Object.entries(obj).every(([k, v]) => keys.includes(k) && Number.isInteger(v) && v >= 0 && v <= LIMITS.stack);
}

/**
 * 判斷是否為合法的角色資料。
 * @param {any} ch 角色。
 * @returns {boolean} 合法時為 true。
 */
export function isValidCharacter(ch) {
  const n = (v) => Number.isFinite(v) && v >= 0;
  return !!ch && CLASS_KEYS.includes(ch.cls) && ch.id === ch.cls && typeof ch.name === 'string' && Number.isInteger(ch.level) && ch.level >= 1 && ch.level <= levelCap(ch.rebirth || 0)
    && n(ch.xp) && n(ch.gold) && Array.isArray(ch.bag) && ch.bag.every(isValidItem) && ch.equipped && typeof ch.equipped === 'object'
    && Object.values(ch.equipped).every((it) => it === null || isValidItem(it)) && ch.unlocked && typeof ch.unlocked === 'object' && AREA_KEYS.some((k) => Number.isInteger(ch.unlocked[k]))
    && n(ch.potions) && n(ch.scroll) && ch.stats && typeof ch.stats === 'object' && (ch.rebirth === undefined || (Number.isInteger(ch.rebirth) && ch.rebirth >= 0 && ch.rebirth <= 3))
    && ch.skills && typeof ch.skills.lv === 'object' && (ch.skills.passive === undefined || typeof ch.skills.passive === 'object') && Array.isArray(ch.skills.slots) && ch.skills.slots.length === SKILL_SLOTS
    && (ch.skills.learned === undefined || (Array.isArray(ch.skills.learned) && ch.skills.learned.every((id) => SKILLS[id] && SKILLS[id].book)))
    && ch.skills.slots.every((id) => id === null || (SKILLS[id] && (SKILLS[id].cls === ch.cls || (SKILLS[id].book && (ch.skills.learned || []).includes(id)))))
    && (ch.skillBooks === undefined || isStackMap(ch.skillBooks, bookSkillIds()))
    && (ch.gifts === undefined || isStackMap(ch.gifts, ['1', '2', '3', '4', '5'])) && (ch.tickets === undefined || isStackMap(ch.tickets, ['1', '2', '3', '4', '5'])) && (ch.stones === undefined || isStackMap(ch.stones, ['enhance', 'upgrade'])) && (ch.shards === undefined || isStackMap(ch.shards, bookSkillIds()))
    && (ch.cures === undefined || n(ch.cures)) && (ch.home === undefined || (!!ch.home && typeof ch.home === 'object' && Array.isArray(ch.home.recipes)))
    && (ch.mats === undefined || isStackMap(ch.mats, MATERIALS.map((m) => m.key))) && (ch.books === undefined || isStackMap(ch.books, CRAFT.books)) && (ch.gems === undefined || (typeof ch.gems === 'object' && Object.entries(ch.gems).every(([k, v]) => parseGem(k) && Number.isInteger(v) && v >= 0)));
}

/**
 * 判斷探險資料是否合法且屬於某個現有角色。
 * @param {any} run 探險。
 * @param {Map<string, object>} characters 角色。
 * @returns {boolean} 合法時為 true。
 */
function isValidRun(run, characters) {
  const s = run && run.snap;
  return !!s && characters.has(run.charId) && AREA_KEYS.includes(s.area) && Number.isInteger(s.depth) && s.depth >= 1 && Number.isInteger(s.floor) && s.floor >= 0 && s.floor <= 3
    && Number.isFinite(s.seed) && Number.isFinite(s.elapsed) && s.player && Number.isFinite(s.player.x) && Number.isFinite(s.player.hp) && Array.isArray(s.monsters)
    && Array.isArray(s.pickups) && Array.isArray(s.chests) && typeof s.explored === 'string' && s.loot && Array.isArray(s.loot.items);
}

/**
 * 新角色的初始武器：該職業第一種武器的普通 Lv.1 經典款，數值固定（不浮動、不附帶異常狀態）。
 * @param {string} cls 職業。
 * @returns {object} 武器。
 */
export function starterWeapon(cls) {
  // 固定回傳中間值，讓每個新角色的武器數值都相同。
  const item = makeItem({ slot: 'weapon', cls, level: 1, rarity: 0, type: CLASSES[cls].weapon[0], variant: null }, () => 0.5);
  return { ...item, id: `start-${cls}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}` };
}

/**
 * 建立新角色。
 * @param {string} cls 職業代碼。
 * @param {string} name 名稱（最多 8 字）。
 * @returns {object} 角色。
 */
export function newCharacter(cls, name) {
  return {
    id: cls, cls, name: [...(name.trim() || CLASSES[cls].name)].slice(0, 8).join(''), level: 1, xp: 0, gold: 50,
    equipped: { weapon: starterWeapon(cls), offhand: null, helmet: null, armor: null, boots: null, acc1: null, acc2: null }, bag: [], bagSize: 20, bagExpand: 0, potions: 3, scroll: 1, cures: 1, gems: {}, mats: {}, books: {}, skillBooks: {}, gifts: {}, shards: {}, tickets: { 1: TICKET.start }, stones: { ...STONES.start },
    home: newHome(),
    unlocked: { grass: 1 }, clears: {}, rebirth: 0, shop: null, created: Date.now(), skills: newSkills(cls),
    stats: { playMs: 0, kills: 0, maxHit: 0, legends: 0, deaths: 0, runs: 0 },
  };
}

/**
 * 讀取全部資料並驗證。
 * @returns {Promise<{characters: Map<string, object>, run: object | null, meta: object, shared: {items: object[], gold: number, stacks: Record<string, Record<string, number>>}, claimed: string[], claimedAt: Object<string, number>, claimCleared: number, codex: object, problems: string[]}>} 角色、進行中的探險、設定、共用倉庫、怪物研究冊、已領取的獲得紀錄（含領取時間與清除顯示的時間）與資料損毀說明。
 */
export async function loadAll() {
  const problems = [];
  const rawChars = await readAll('characters');
  const characters = new Map();
  for (const [k, ch] of rawChars) {
    // 加入技能之前建立的角色沒有技能資料，補上預設值（技能點由等級計算，不會損失）。
    if (ch && !ch.skills && CLASS_KEYS.includes(ch.cls)) ch.skills = newSkills(ch.cls);
    // 副手欄加入之前的角色：補上空的副手欄；被動技能加入之前：補上空的被動技能。
    if (ch && ch.equipped && typeof ch.equipped === 'object' && !('offhand' in ch.equipped)) ch.equipped.offhand = null;
    if (ch && ch.skills && typeof ch.skills === 'object' && !ch.skills.passive) ch.skills.passive = {};
    // 技能欄擴充為 4 格之前（2 格）的角色：補上空的技能 3、4。
    if (ch && ch.skills && Array.isArray(ch.skills.slots)) while (ch.skills.slots.length < SKILL_SLOTS) ch.skills.slots.push(null);
    // 出發前的技能提醒紀錄：格式不對時清掉。
    if (ch && ch.skills && typeof ch.skills === 'object') normalizeHint(ch.skills);
    // 寶石與淨化藥水加入之前的角色：補上空的寶石袋與 0 瓶淨化藥水。
    if (ch && typeof ch === 'object') {
      if (!ch.gems || typeof ch.gems !== 'object') ch.gems = {};
      if (!Number.isFinite(ch.cures)) ch.cures = 0;
      // 分解與合成加入之前的角色：補上空的材料與製作書。
      if (!ch.mats || typeof ch.mats !== 'object') ch.mats = {};
      if (!ch.books || typeof ch.books !== 'object') ch.books = {};
      // 技能書加入之前的角色：補上空的技能書與已學會清單。
      if (!ch.skillBooks || typeof ch.skillBooks !== 'object') ch.skillBooks = {};
      if (ch.skills && !Array.isArray(ch.skills.learned)) ch.skills.learned = [];
      // 獎勵禮包加入之前的角色：補上空的禮包與技能書碎片。
      if (!ch.gifts || typeof ch.gifts !== 'object') ch.gifts = {};
      if (!ch.shards || typeof ch.shards !== 'object') ch.shards = {};
    }
    // 強化石與升級石加入之前的角色（強化原本只要金幣）：送一份起始的強化石與升級石。
    if (ch && typeof ch === 'object' && (!ch.stones || typeof ch.stones !== 'object')) ch.stones = { ...STONES.start };
    // 入場卷加入之前的角色：送 5 張銅入場卷，以及 5 張目前進度等級的入場卷。
    if (ch && ch.unlocked && !ch.tickets) {
      ch.tickets = { 1: TICKET.start };
      const top = AREA_KEYS.filter((k) => ch.unlocked[k] >= 1).reduce((t, k) => Math.max(t, TICKET.area[k] || 1), 1);
      if (top > 1) ch.tickets[top] = TICKET.start;
    }
    // 區域插入主線前的角色：已解鎖較後面的區域時，前面（含新加入）的區域也一併解鎖深度 1。
    if (ch && ch.unlocked && typeof ch.unlocked === 'object') {
      const last = AREA_KEYS.reduce((idx, k, i) => (Number.isInteger(ch.unlocked[k]) && ch.unlocked[k] >= 1 ? i : idx), -1);
      for (let i = 0; i < last; i++) if (!(ch.unlocked[AREA_KEYS[i]] >= 1)) ch.unlocked[AREA_KEYS[i]] = 1;
      // 深淵改為 Lv.52 以上、最深 5 之前的角色：已開放的深度超過上限時改為上限。
      for (const k of AREA_KEYS) {
        const cap = AREAS[k].maxDepth || MAX_DEPTH;
        if (Number.isInteger(ch.unlocked[k]) && ch.unlocked[k] > cap) ch.unlocked[k] = cap;
      }
    }
    // 家園加入之前的角色：建立等級 1 的空房子；已有家園時修復不合法的欄位（不讓角色因此無法讀取）。
    if (ch && typeof ch === 'object') {
      ch.home = normalizeHome(ch.home);
      // 家用寶箱與展示架上的裝備：格式不合法的移除（與背包相同的檢查）。
      ch.home.chest = ch.home.chest.filter(isValidItem);
      for (const p of ch.home.placed) if (p.show) p.show = p.show.filter(isValidItem);
    }
    // 裝備欄擴充前（武器、防具、飾品 3 格）的角色：飾品移到飾品 1，補上新欄位。
    if (ch && ch.equipped && 'accessory' in ch.equipped) {
      const { accessory, ...rest } = ch.equipped;
      ch.equipped = { weapon: null, helmet: null, armor: null, boots: null, acc1: accessory, acc2: null, ...rest };
    }
    if (isValidCharacter(ch)) characters.set(k, ch);
    else problems.push(`角色資料（${CLASSES[k] ? CLASSES[k].name : k}）損毀，已無法讀取`);
  }
  const metaMap = await readAll('meta');
  const meta = metaMap.get('meta') || { v: FORMAT, current: null };
  let shared = metaMap.get('shared') || { items: [], gold: 0 };
  if (!isValidShared(shared)) {
    problems.push('共用倉庫資料損毀，已重設為空（各角色的資料不受影響）');
    shared = { items: [], gold: 0 };
  }
  normalizeShared(shared);
  if (meta.v !== FORMAT) problems.push('存檔格式版本無法辨識');
  const runMap = await readAll('run');
  let run = runMap.get('run') || null;
  if (run && !isValidRun(run, characters)) {
    problems.push('進行中的探險資料損毀，已捨棄這一趟（角色資料保留）');
    run = null;
    await writeMany([{ store: 'run', key: 'run' }]);
    removeKey(KEYS.save);
  }
  if (!run) removeKey(KEYS.save);
  const giftMeta = metaMap.get('gifts');
  const claimed = giftMeta && Array.isArray(giftMeta.claimed) ? giftMeta.claimed.filter((id) => typeof id === 'string') : [];
  const claimedAt = {};
  if (giftMeta && giftMeta.claimedAt && typeof giftMeta.claimedAt === 'object') {
    for (const id of claimed) if (Number.isFinite(giftMeta.claimedAt[id])) claimedAt[id] = giftMeta.claimedAt[id];
  }
  const claimCleared = giftMeta && Number.isFinite(giftMeta.cleared) ? giftMeta.cleared : 0;
  return { characters, run, meta, shared, claimed, claimedAt, claimCleared, codex: normalizeCodex(metaMap.get('codex')), problems };
}

/**
 * 儲存角色（可同時儲存或刪除進行中的探險，並更新大廳摘要）。
 * @param {object} ch 角色。
 * @param {object | null | undefined} [run] 探險：物件時寫入、null 時刪除、undefined 時不變。
 * @param {object} [codex] 怪物研究冊：和探險在同一個交易寫入，怪物的打倒數與場上剩下的怪物永遠一致，重新整理或續玩不會重複計數。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveProgress(ch, run, codex) {
  const ops = [{ store: 'characters', key: ch.id, value: ch }];
  if (codex) ops.push({ store: 'meta', key: 'codex', value: codex });
  if (run) {
    ops.push({ store: 'run', key: 'run', value: run });
    writeJson(KEYS.save, {
      v: FORMAT, difficulty: AREAS[run.snap.area].code, area: run.snap.area, elapsedMs: Math.round(run.snap.elapsed * 1000), completed: false,
      name: ch.name, cls: ch.cls, level: ch.level, depth: run.snap.depth, floor: run.snap.floor,
    });
  } else if (run === null) {
    ops.push({ store: 'run', key: 'run' });
    removeKey(KEYS.save);
  }
  return writeMany(ops);
}

/**
 * 只儲存怪物研究冊（閱讀、作答與稍後）。
 * @param {object} codex 研究冊。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveCodex(codex) {
  return writeMany([{ store: 'meta', key: 'codex', value: codex }]);
}

/**
 * 判斷共用倉庫資料是否合法。
 * @param {any} sh 共用倉庫。
 * @returns {boolean} 合法時為 true。
 */
function isValidShared(sh) {
  if (!sh || !Array.isArray(sh.items) || !sh.items.every(isValidItem) || !Number.isFinite(sh.gold) || sh.gold < 0) return false;
  const st = sh.stacks;
  if (st !== undefined && (!st || typeof st !== 'object')) return false;
  // 堆疊類道具：每個欄位只能放該欄位合法的種類與數量。
  const keys = { mats: MATERIALS.map((m) => m.key), books: CRAFT.books, skillBooks: bookSkillIds(), gifts: ['1', '2', '3', '4', '5'], shards: bookSkillIds() };
  if (st && !Object.entries(st).every(([f, map]) => keys[f] && isStackMap(map, keys[f]))) return false;
  const kinds = st ? Object.values(st).reduce((n, map) => n + Object.values(map).filter((v) => v > 0).length, 0) : 0;
  return sh.items.length + kinds <= SHARED_SLOTS;
}

/**
 * 補齊共用倉庫的欄位（舊存檔沒有堆疊類道具的欄位）。
 * @param {object} sh 共用倉庫（會被修改）。
 * @returns {object} 共用倉庫。
 */
function normalizeShared(sh) {
  sh.stacks = sh.stacks || {};
  for (const f of ['mats', 'books', 'skillBooks', 'gifts', 'shards']) sh.stacks[f] = sh.stacks[f] || {};
  return sh;
}

/**
 * 在同一個交易中儲存角色與共用倉庫（存取共用倉庫時使用，避免只存到一半）。
 * @param {object} ch 角色。
 * @param {{items: object[], gold: number}} shared 共用倉庫。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveShared(ch, shared) {
  return writeMany([
    { store: 'characters', key: ch.id, value: ch },
    { store: 'meta', key: 'shared', value: shared },
  ]);
}

/**
 * 領取獲得紀錄：在同一個交易中儲存角色（放進背包的禮包）與已領取的紀錄（整個帳號共用，不會重複領）。
 * @param {object} ch 角色。
 * @param {{claimed: string[], claimedAt: Object<string, number>, cleared: number}} gifts 已領取的紀錄代碼、各紀錄的領取時間、清除顯示的時間。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveClaimed(ch, gifts) {
  return writeMany([
    { store: 'characters', key: ch.id, value: ch },
    { store: 'meta', key: 'gifts', value: gifts },
  ]);
}

/**
 * 只儲存已領取的紀錄（清除「已領取」顯示時使用；已領取的代碼仍保留，不會重複領）。
 * @param {{claimed: string[], claimedAt: Object<string, number>, cleared: number}} gifts 已領取的紀錄。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveGifts(gifts) {
  return writeMany([{ store: 'meta', key: 'gifts', value: gifts }]);
}

/** 難度代碼的名稱（獲得紀錄回補用）。 */
const DIFF_NAME = { easy: '簡單', medium: '中等', hard: '困難', expert: '專家' };

/**
 * 讀取其他遊戲的獲得紀錄（第一次過關、第一次全對）：
 * 1. 其他遊戲過關時寫入共用鍵 `games.rewards` 的紀錄；
 * 2. 回補：從學習遊戲（GIFT.learning）的 `<目錄>.stats`（每個難度達標過關／達標全對的次數；改版前的統計用 completed／noHint）補上更新前就達成的紀錄。
 * 益智遊戲（數獨等）不再寫入新紀錄，也不回補；之前已寫入 `games.rewards` 的紀錄仍可領取。
 * 兩者以相同的 id 合併，同一個 id 只算一次。只讀取，不寫入其他遊戲的鍵。
 * @returns {{id: string, game: string, type: 'clear' | 'perfect' | 'daily', tier: number, label: string, at: number, day?: string, review?: boolean, tickets?: number, gold?: number}[]} 紀錄（新的在前；每日紀錄附日期、入場卷張數與今日複習的金幣）。
 */
export function loadRewards() {
  const out = new Map();
  const raw = readJson('games.rewards');
  const rows = Array.isArray(raw) ? raw.filter((r) => r && typeof r.id === 'string') : [];
  const tickets = dailyTickets(rows);
  for (const r of rows) {
    if (!r || typeof r.id !== 'string' || !GIFT.games[r.game] || !Number.isInteger(r.tier) || r.tier < 1 || r.tier > 5 || typeof r.label !== 'string') continue;
    // 每日紀錄：每個達標局給入場卷、今日複習給金幣（改版前一天一筆、3 張，照舊可以領）；同一天合計不超過上限，沒有內容的不列出。
    if (r.type === 'daily') {
      const d = parseDaily(r.id);
      if (!d) continue;
      const n = tickets.get(r.id) || 0;
      const gold = d.kind === 'review' && Number.isFinite(r.gold) ? Math.max(0, Math.round(r.gold)) : 0;
      if (n || gold) out.set(r.id, { id: r.id, game: r.game, type: 'daily', tier: 1, label: r.label, at: Number(r.at) || 0, day: d.day, review: d.kind === 'review', tickets: n, gold });
      continue;
    }
    out.set(r.id, { id: r.id, game: r.game, type: r.type === 'perfect' ? 'perfect' : 'clear', tier: r.tier, label: r.label, at: Number(r.at) || 0 });
  }
  const tiers = { easy: 1, medium: 2, hard: 3, expert: 4 };
  for (const game of GIFT.learning) {
    const stats = readJson(`${game}.stats`);
    if (!stats || typeof stats !== 'object') continue;
    for (const diff of Object.keys(tiers)) {
      const s = stats[diff];
      if (!s) continue;
      // 只補發達標的過關，避免亂猜過關的局數從統計拿到禮包。
      const { passed, passedNoHint } = passCount(s);
      const clear = `${game}:${diff}:clear`;
      const perfect = `${game}:${diff}:perfect`;
      if (passed > 0 && !out.has(clear)) out.set(clear, { id: clear, game, type: 'clear', tier: tiers[diff], label: `${DIFF_NAME[diff]} 第一次過關`, at: 0 });
      if (passedNoHint > 0 && !out.has(perfect)) out.set(perfect, { id: perfect, game, type: 'perfect', tier: tiers[diff] + 1, label: `${DIFF_NAME[diff]} 第一次全對（沒用提示）`, at: 0 });
    }
  }
  return [...out.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/**
 * 刪除角色。
 * @param {string} id 角色 id。
 * @returns {Promise<boolean>} 是否成功。
 */
export function deleteCharacter(id) {
  return writeMany([{ store: 'characters', key: id }]);
}

/**
 * 儲存目前選取的角色。
 * @param {string | null} current 角色 id。
 * @returns {Promise<boolean>} 是否成功。
 */
export function saveMeta(current) {
  return writeMany([{ store: 'meta', key: 'meta', value: { v: FORMAT, current } }]);
}

/**
 * 判斷是否正在使用 IndexedDB（否則為記憶體）。
 * @returns {boolean} 使用 IndexedDB 時為 true。
 */
export function persistent() {
  return !!db;
}

// ---------- localStorage（大廳摘要、統計、設定） ----------

/**
 * 讀取自然探險與社會科學已收集的知識卡代碼（同一網站的 localStorage；家園學科連動用）。
 * @returns {{science: string[], social: string[]}} 知識卡代碼。
 */
export function loadLearnCards() {
  // 某個遊戲已收集的知識卡代碼。
  const ids = (key) => {
    const data = readJson(key);
    return data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : [];
  };
  return { science: ids('science.cards'), social: ids('social.cards') };
}

/**
 * 讀取並解析 JSON；不存在或解析失敗時回傳 null。
 * @param {string} key 儲存鍵。
 * @returns {any} 解析結果。
 */
function readJson(key) {
  let text;
  try {
    text = localStorage.getItem(key);
  } catch {
    text = memory.has(key) ? memory.get(key) : null;
  }
  if (text === null || text === undefined) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * 寫入 JSON；localStorage 失敗時改存記憶體。
 * @param {string} key 儲存鍵。
 * @param {any} value 要寫入的值。
 */
function writeJson(key, value) {
  const text = JSON.stringify(value);
  try {
    localStorage.setItem(key, text);
  } catch {
    memory.set(key, text);
  }
}

/**
 * 刪除 localStorage 項目。
 * @param {string} key 儲存鍵。
 */
function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 忽略：儲存空間不可用時只有記憶體備援。
  }
  memory.delete(key);
}

/** 大廳使用的難度代碼。 */
const CODES = ['easy', 'medium', 'hard', 'expert'];

/**
 * 建立空白統計。
 * @param {string[]} keys 鍵（區域代碼或難度代碼）。
 * @returns {Record<string, object>} 每個鍵的統計。
 */
function emptyStats(keys) {
  const stats = {};
  for (const key of keys) stats[key] = { started: 0, completed: 0, bestMs: null, totalMs: 0, noHint: 0, deaths: 0, kills: 0, bestDepth: 0 };
  return stats;
}

/**
 * 讀取並驗證一組統計；個別項目損毀時改為空白。
 * @param {any} data 原始資料。
 * @param {string[]} keys 鍵。
 * @returns {Record<string, object>} 統計。
 */
function parseStats(data, keys) {
  const stats = emptyStats(keys);
  if (!data || typeof data !== 'object') return stats;
  const num = (v) => Number.isFinite(v) && v >= 0;
  for (const key of keys) {
    const d = data[key];
    if (d && num(d.started) && num(d.completed) && num(d.totalMs) && num(d.noHint) && (d.bestMs === null || num(d.bestMs))) {
      // deaths、kills、bestDepth 為本遊戲額外的欄位，不完整時補預設值。
      stats[key] = { ...d, deaths: num(d.deaths) ? d.deaths : 0, kills: num(d.kills) ? d.kills : 0, bestDepth: num(d.bestDepth) ? d.bestDepth : 0 };
    }
  }
  return stats;
}

/**
 * 讀取各區域的統計（遊戲內顯示用）。
 * 區域插入主線前只有 `pocketdungeon.stats`（當時區域代碼與難度代碼相同），第一次讀取時以它為初始值。
 * @returns {Record<string, {started: number, completed: number, bestMs: number | null, totalMs: number, noHint: number, deaths: number, kills: number, bestDepth: number}>} 統計。
 */
export function loadStats() {
  const data = readJson(KEYS.areaStats);
  return parseStats(data || readJson(KEYS.stats), AREA_KEYS);
}

/**
 * 大廳用的統計（以難度代碼合併各區域：同一個難度代碼的區域加總，最佳時間取最短）。
 * @param {Record<string, object>} areaStats 各區域的統計。
 * @returns {Record<string, object>} 以 easy、medium、hard、expert 為鍵的統計。
 */
function portalStats(areaStats) {
  const out = emptyStats(CODES);
  for (const key of AREA_KEYS) {
    const a = areaStats[key];
    const o = out[AREAS[key].code];
    for (const f of ['started', 'completed', 'totalMs', 'noHint', 'deaths', 'kills']) o[f] += a[f];
    o.bestDepth = Math.max(o.bestDepth, a.bestDepth);
    if (a.bestMs !== null && (o.bestMs === null || a.bestMs < o.bestMs)) o.bestMs = a.bestMs;
  }
  return out;
}

/**
 * 寫入各區域統計，並同步更新大廳讀取的統計。
 * @param {Record<string, object>} stats 各區域的統計。
 */
function writeStats(stats) {
  writeJson(KEYS.areaStats, stats);
  writeJson(KEYS.stats, portalStats(stats));
}

/**
 * 記錄進入區域。
 * @param {string} area 區域代碼。
 * @param {number} depth 深度。
 */
export function recordStart(area, depth) {
  const stats = loadStats();
  stats[area].started++;
  stats[area].bestDepth = Math.max(stats[area].bestDepth, depth);
  writeStats(stats);
}

/**
 * 記錄探險結束。
 * @param {string} area 區域代碼。
 * @param {{result: 'victory' | 'dead' | 'recall', ms: number, kills: number, potionsUsed: number}} r 結果、耗時、擊倒數與用掉的藥水數。
 * @returns {{newRecord: boolean}} 擊敗 Boss 時是否刷新該區域的最短耗時。
 */
export function recordEnd(area, r) {
  const stats = loadStats();
  const s = stats[area];
  s.kills += r.kills;
  let newRecord = false;
  if (r.result === 'victory') {
    newRecord = s.bestMs === null || r.ms < s.bestMs;
    s.completed++;
    s.totalMs += r.ms;
    if (newRecord) s.bestMs = r.ms;
    if (r.potionsUsed === 0) s.noHint++;
  } else if (r.result === 'dead') {
    s.deaths++;
  }
  writeStats(stats);
  return { newRecord };
}

/** 重設統計。 */
export function resetStats() {
  writeStats(emptyStats(AREA_KEYS));
}

/** 預設設定（quizLevel 為破綻與祭壇題目的心算等級 1～3，0 表示還沒選過）。 */
const DEFAULT_SETTINGS = { theme: 'system', tapMove: false, aimAssist: true, saver: false, shake: true, minimap: true, refillPrompt: true, autoGem: true, quizLevel: 0 };

/**
 * 讀取設定。
 * @returns {{theme: string, tapMove: boolean, aimAssist: boolean, saver: boolean, shake: boolean, minimap: boolean, refillPrompt: boolean, autoGem: boolean, quizLevel: number}} 設定。
 */
export function loadSettings() {
  const data = readJson(KEYS.settings) || {};
  const out = { ...DEFAULT_SETTINGS };
  if (['system', 'light', 'dark'].includes(data.theme)) out.theme = data.theme;
  for (const k of ['tapMove', 'aimAssist', 'saver', 'shake', 'minimap', 'refillPrompt', 'autoGem']) if (typeof data[k] === 'boolean') out[k] = data[k];
  if ([1, 2, 3].includes(data.quizLevel)) out.quizLevel = data.quizLevel;
  return out;
}

/**
 * 讀取「英文單字連線」單字本中已學會的單字（唯讀，不寫回）；沒有紀錄或格式不對時為空陣列。
 * @returns {string[]} 單字 id。
 */
export function loadLearnedWords() {
  const book = readJson('words.book');
  if (!book || typeof book !== 'object' || Array.isArray(book)) return [];
  return Object.keys(book).filter((id) => book[id] && book[id].learned === true);
}

/**
 * 讀取學習遊戲的題目紀錄，供求知祭壇挑題（唯讀，不寫回；內容由 study.js 檢查）。
 * @returns {Record<string, any>} 以遊戲目錄為鍵的原始紀錄；沒有或無法解析時為 null。
 */
export function loadStudyRecords() {
  return Object.fromEntries(Object.keys(STUDY_GAMES).map((game) => [game, readJson(`${game}.record`)]));
}

/**
 * 讀取評量闖關的題目紀錄與進行中的評量，供挑錯題用（唯讀，不寫回；內容由 examReview.js 檢查）。
 * @returns {{record: any, save: any}} 原始紀錄；save 在沒有進行中的評量時為 undefined，讀不出內容時為 null。
 */
export function loadExamData() {
  const save = readJson('exam.save');
  let has = true;
  try {
    has = localStorage.getItem('exam.save') !== null;
  } catch {
    // 忽略：讀不到時視為損毀，不出評量錯題。
  }
  return { record: readJson('exam.record'), save: has ? save : undefined };
}

/**
 * 讀取最近幾趟出過的評量錯題。
 * @returns {{run: number, keys: string[]}[]} 各趟的種子與題目代碼，最舊的在前；格式不對的略過。
 */
export function loadExamTrips() {
  const data = readJson(KEYS.exam);
  return Array.isArray(data) ? data.filter((t) => t && Number.isFinite(t.run) && Array.isArray(t.keys) && t.keys.every((k) => typeof k === 'string')) : [];
}

/**
 * 記下這一趟出過的評量錯題（只留最近幾趟），避免同一題每趟都出現。
 * @param {number} run 這一趟的種子。
 * @param {string} [key] 題目代碼；這次沒有出題時省略。
 */
export function addExamTrip(run, key) {
  writeJson(KEYS.exam, noteTrip(loadExamTrips(), run, key));
}

/**
 * 讀取最近在祭壇出過的題目。
 * @returns {string[]} 題目代碼（「遊戲:題目 id」），最舊的在前。
 */
export function loadAltarRecent() {
  const data = readJson(KEYS.altar);
  return Array.isArray(data) ? data.filter((k) => typeof k === 'string') : [];
}

/**
 * 記下在祭壇出過的題目（只留最近 20 題），之後優先出別的錯題。
 * @param {string} key 題目代碼。
 */
export function addAltarRecent(key) {
  writeJson(KEYS.altar, [...loadAltarRecent().filter((k) => k !== key), key].slice(-ALTAR_RECENT));
}

/**
 * 讀取讀過的樓層書本（所有角色共用）。
 * @returns {string[]} 書的 id，最久以前讀的在前。
 */
export function loadBooksRead() {
  const data = readJson(KEYS.books);
  return Array.isArray(data) ? data.filter((k) => typeof k === 'string') : [];
}

/**
 * 記下翻開過的書（移到最後面，表示最近讀過）。
 * @param {string} id 書的 id。
 */
export function addBookRead(id) {
  writeJson(KEYS.books, [...loadBooksRead().filter((k) => k !== id), id].slice(-BOOKS_KEPT));
}

/**
 * 讀取已看過的新手提示（所有角色共用）。
 * @returns {string[]} 提示代碼。
 */
export function loadTips() {
  const data = readJson(KEYS.tips);
  return Array.isArray(data) ? data.filter((k) => typeof k === 'string') : [];
}

/**
 * 寫入已看過的新手提示。
 * @param {string[]} tips 提示代碼。
 */
export function saveTips(tips) {
  writeJson(KEYS.tips, tips);
}

/**
 * 寫入設定。
 * @param {object} settings 設定。
 */
export function saveSettings(settings) {
  writeJson(KEYS.settings, settings);
}
