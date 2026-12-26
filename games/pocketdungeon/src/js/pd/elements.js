// 元素機關房（純邏輯）：火盆融化大冰塊變成水窪，雷水晶讓水窪導電，水裡的怪物受傷並停住；每趟第一次導電前請孩子預測一次。
// 房間的位置由 dungeon.js 決定；這裡只管機關的狀態、導電、預測與中途存檔。規則和房間樣板分開，之後可以增加其他房間。

import { ELEMENTS, FLOATING } from './data.js';

/**
 * 兩點距離。
 * @param {{x: number, y: number}} a 起點。
 * @param {{x: number, y: number}} b 終點。
 * @returns {number} 距離（格）。
 */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * 腳的位置：畫面上怪物與玩家的腳（影子中心）在身體中心的下方，判斷有沒有踩在水裡一律用這個位置。
 * @param {{x: number, y: number, r?: number}} o 玩家或怪物。
 * @returns {{x: number, y: number}} 腳的位置。
 */
export const feet = (o) => ({ x: o.x, y: o.y + (o.r || 0) * ELEMENTS.foot });

/**
 * 建立一趟探險的機關進度。
 * @returns {{asked: boolean, skip: number, ask: number[] | null, pred: '' | 'right' | 'wrong', why: '' | 'missed' | 'extra', fire: boolean, melt: number, water: boolean, charges: number, warn: number, total: number, struck: boolean, noteAt: number}}
 *   這趟是否已經問過預測、不放機關房的樓層（舊存檔停留的那一層，-1 為沒有）、等待預測的怪物 id（null 為沒有在問）、
 *   這次導電的預測結果與預測錯的原因；以及這一層的狀態：火盆是否用過、冰融化剩餘秒數、是否已有水窪、
 *   雷水晶剩餘次數、導電預警剩餘秒數與總秒數、這一步是否敲中雷水晶、上次顯示提示的時間。
 */
export function newElements() {
  return { asked: false, skip: -1, ask: null, pred: '', why: '', fire: false, melt: 0, water: false, charges: ELEMENTS.charges, warn: 0, total: ELEMENTS.warn, struck: false, noteAt: -9 };
}

/**
 * 進入新樓層：機關恢復成還沒用過，這趟的預測次數保留。
 * @param {object} w 探險（會被修改）。
 */
export function resetElements(w) {
  w.elem = { ...newElements(), asked: w.elem.asked, skip: w.elem.skip };
}

/**
 * 這一層的機關房（沒有、關閉，或舊存檔停留的樓層時為 null）。
 * @param {object} w 探險。
 * @returns {object | null} 機關房：fire、ice、bolt 的位置與水窪半徑 r、房間 room。
 */
export function elementRoom(w) {
  return (w.elem && w.elem.skip !== w.floorIndex && w.floor.elem) || null;
}

/**
 * 玩家是否在機關房裡（第一次進來時顯示玩法）。
 * @param {object} w 探險。
 * @returns {boolean} 在裡面時為 true。
 */
export function inElementRoom(w) {
  const e = elementRoom(w);
  const p = w.player;
  return !!e && p.x > e.room.x && p.x < e.room.x + e.room.w && p.y > e.room.y && p.y < e.room.y + e.room.h;
}

/**
 * 腳有沒有踩在水窪裡（以畫出來的腳判定，和畫出來的邊線一致）。
 * @param {object} w 探險。
 * @param {{x: number, y: number}} o 玩家或怪物。
 * @returns {boolean} 在水裡時為 true。
 */
export function inWater(w, o) {
  const e = elementRoom(w);
  return !!e && w.elem.water && dist(e.ice, feet(o)) <= e.r;
}

/**
 * 怪物會不會被電到：站在水窪裡就會；飄在空中的沒有碰到水，不會。
 * @param {object} w 探險。
 * @param {object} m 怪物。
 * @returns {boolean} 會時為 true。
 */
export function conducts(w, m) {
  return !m.intangible && !m.boss && !FLOATING.includes(m.type) && inWater(w, m);
}

/**
 * 預測後的預警期間：怪物不會被打退或互相推開，讓結果和題目看到的位置相同。
 * @param {object} w 探險。
 * @returns {boolean} 是時為 true。
 */
export function holdsMonsters(w) {
  return !!w.elem && w.elem.pred !== '' && w.elem.warn > 0;
}

/**
 * 現在打得動的機關：還沒翻倒的火盆；有水、水裡有怪物、還有電而且沒在放電的雷水晶。
 * @param {object} w 探險。
 * @returns {{kind: 'fire' | 'bolt', x: number, y: number}[]} 機關。
 */
export function readyDevices(w) {
  const e = elementRoom(w);
  if (!e) return [];
  const s = w.elem;
  const out = [];
  if (!s.fire) out.push({ kind: 'fire', ...e.fire });
  if (s.water && s.charges > 0 && s.warn <= 0 && w.monsters.some((m) => conducts(w, m))) out.push({ kind: 'bolt', ...e.bolt });
  return out;
}

/**
 * 瞄準輔助：玩家面向機關時選它（正朝著它走，或身邊沒有怪物時角度放寬）。
 * @param {object} w 探險。
 * @param {number} reach 射程（格）。
 * @param {{m: object, d: number} | null} foe 最近的怪物與距離。
 * @returns {object | null} 要瞄準的機關；沒有時為 null。
 */
export function aimDevice(w, reach, foe) {
  const p = w.player;
  let best = null;
  for (const o of readyDevices(w)) {
    const d = dist(p, o);
    if (d - ELEMENTS.hitR > reach || d < 0.01) continue;
    const cos = ((o.x - p.x) * p.facing.x + (o.y - p.y) * p.facing.y) / d;
    // 有怪物時要明確朝著機關（約 20 度內）；怪物擋在同一個方向、又比較近時先打怪物。
    if (foe) {
      const l = dist(p, foe.m) || 1;
      const same = ((o.x - p.x) * (foe.m.x - p.x) + (o.y - p.y) * (foe.m.y - p.y)) / (d * l) > 0.8;
      if (cos < 0.94 || (same && foe.d < d)) continue;
    }
    if (!foe && cos < 0.5 && d > 1.8) continue;
    if ((!best || cos > best.cos) && w.lineOfSight(p.x, p.y, o.x, o.y)) best = { ...o, cos };
  }
  return best;
}

/**
 * 普通攻擊打到的機關（近戰揮擊的扇形或武僧的重擊範圍，由 world.js 提供判定）。
 * @param {object} w 探險（會被修改）。
 * @param {(o: {x: number, y: number}, r: number) => boolean} hits 範圍判定。
 */
export function strikeDevices(w, hits) {
  const e = elementRoom(w);
  if (!e) return;
  for (const kind of ['fire', 'bolt']) if (hits(e[kind], ELEMENTS.hitR)) useDevice(w, kind);
}

/**
 * 投射物碰到的機關：打得動就啟動並擋下投射物，打不動就穿過去。
 * @param {object} w 探險（會被修改）。
 * @param {{x: number, y: number, r: number}} pr 投射物。
 * @returns {boolean} 有啟動時為 true。
 */
export function shootDevices(w, pr) {
  const e = elementRoom(w);
  if (!e) return false;
  for (const kind of ['fire', 'bolt']) if (dist(e[kind], pr) < ELEMENTS.hitR + pr.r && useDevice(w, kind)) return true;
  return false;
}

/**
 * 在機關上方飄出一句說明（附近有怪物在追時不顯示，避免打鬥中一直跳字）。
 * @param {object} w 探險。
 * @param {{x: number, y: number}} o 機關。
 * @param {string} text 說明。
 */
function note(w, o, text) {
  if (w.elapsed - w.elem.noteAt < 2 || w.monsters.some((m) => m.aggro && dist(m, w.player) < 4)) return;
  w.elem.noteAt = w.elapsed;
  w.effect('text', o.x, o.y - 1.4, { text, color: '#ffe9a8', life: 1.6 });
}

/**
 * 啟動機關。火盆翻倒後冰開始融化；雷水晶在有水、水裡有怪物時才會用掉一次，這趟第一次會先問預測。
 * @param {object} w 探險（會被修改）。
 * @param {'fire' | 'bolt'} kind 機關。
 * @returns {boolean} 有啟動時為 true。
 */
export function useDevice(w, kind) {
  const e = elementRoom(w);
  const s = w.elem;
  if (!e || s.ask) return false;
  if (!readyDevices(w).some((o) => o.kind === kind)) {
    if (kind === 'bolt' && s.warn <= 0) note(w, e.bolt, s.charges <= 0 ? '雷水晶的電用完了' : s.water ? '水窪裡還沒有怪物，再等一下' : '還沒有水窪，先讓冰塊融化吧');
    return false;
  }
  if (kind === 'fire') {
    s.fire = true;
    s.melt = ELEMENTS.melt;
    w.events.push({ type: 'elem-fire' });
    return true;
  }
  // 同一個時間步裡怪物還可能倒下或離開水窪，等這一步結束再放電（見 stepElements）。
  s.struck = true;
  return true;
}

/**
 * 敲中雷水晶：用掉一次；這趟第一次先問預測，之後直接開始預警。
 * @param {object} w 探險（會被修改）。
 */
function strikeBolt(w) {
  const s = w.elem;
  s.struck = false;
  if (!readyDevices(w).some((o) => o.kind === 'bolt')) return;
  s.charges--;
  s.pred = '';
  s.why = '';
  const list = s.asked ? [] : candidates(w);
  if (!list.length) {
    startWarn(w, ELEMENTS.warn);
    return;
  }
  // 每趟只問一次：現在就記下來，重新整理也不會再多一次。
  s.asked = true;
  s.ask = list;
  w.events.push({ type: 'elem-ask' });
}

/**
 * 可以預測的怪物：水窪附近看得到、站在地上的怪物，最多 6 隻；水裡的一定列入，並盡量各有一些。
 * 壓在邊線上、看不出腳在哪一側的不列入；水裡只剩這種時不出題，這趟的提問留到下次。
 * @param {object} w 探險。
 * @returns {number[]} 怪物 id，依畫面由左到右；不出題時為空陣列。
 */
function candidates(w) {
  const e = elementRoom(w);
  const near = w.monsters.filter((m) => !m.intangible && !m.invisible && !FLOATING.includes(m.type) && dist(m, e.ice) <= ELEMENTS.look)
    .sort((a, b) => dist(a, e.ice) - dist(b, e.ice));
  /** 腳離水窪邊線夠遠，看得出在哪一側。 */
  const clear = (m) => Math.abs(dist(feet(m), e.ice) - e.r) >= ELEMENTS.edge;
  const wet = near.filter((m) => conducts(w, m) && clear(m));
  if (!wet.length) return [];
  const dry = near.filter((m) => !conducts(w, m) && clear(m));
  const keepDry = Math.min(dry.length, 2);
  const list = [...wet.slice(0, ELEMENTS.maxAsk - keepDry), ...dry].slice(0, ELEMENTS.maxAsk);
  return list.sort((a, b) => a.x - b.x || a.y - b.y).map((m) => m.id);
}

/**
 * 回答預測或跳過。預測後怪物會停在原地等結果，讓看到的結果和題目相同；答對停住較久，答錯照常發動。
 * @param {object} w 探險（會被修改）。
 * @param {number[] | null} picked 選了哪幾個位置（從 0 起算）；null 為跳過。
 * @returns {boolean} 有接受時為 true。
 */
export function answerElement(w, picked) {
  const s = w.elem;
  if (!s.ask) return false;
  const list = s.ask.map((id) => w.monsters.find((m) => m.id === id));
  if (picked) {
    const wet = list.map((m) => !!m && conducts(w, m));
    const missed = wet.some((v, k) => v && !picked.includes(k));
    const extra = wet.some((v, k) => !v && picked.includes(k));
    s.pred = missed || extra ? 'wrong' : 'right';
    s.why = missed ? 'missed' : extra ? 'extra' : '';
    for (const m of list) if (m) m.stun = Math.max(m.stun || 0, ELEMENTS.askWarn);
  }
  s.ask = null;
  startWarn(w, ELEMENTS.askWarn);
  // 題目卡關閉後短暫不會被怪物打到（水裡的電是自己放的，另外判定）。
  w.player.invuln = Math.max(w.player.invuln, ELEMENTS.grace);
  return true;
}

/**
 * 開始導電預警。
 * @param {object} w 探險（會被修改）。
 * @param {number} sec 秒。
 */
function startWarn(w, sec) {
  w.elem.warn = sec;
  w.elem.total = sec;
  w.events.push({ type: 'elem-warn', wet: inWater(w, w.player) });
}

/**
 * 推進機關：冰融化成水、預警倒數結束時導電。
 * @param {object} w 探險（會被修改）。
 * @param {number} dt 秒。
 */
export function stepElements(w, dt) {
  const s = w.elem;
  if (!elementRoom(w)) return;
  if (s.melt > 0) {
    s.melt = Math.max(0, s.melt - dt);
    if (s.melt === 0) {
      s.water = true;
      w.events.push({ type: 'elem-water' });
    }
  }
  if (s.struck) strikeBolt(w);
  else if (s.warn > 0) {
    s.warn = Math.max(0, s.warn - dt);
    if (s.warn === 0) discharge(w);
  }
}

/**
 * 導電：水裡的怪物扣最大 HP 的比例並停住；玩家在水裡也會受少量傷害，但至少留下 1 HP。
 * 不經過爆擊、吸血、反擊與研究冊加成。
 * @param {object} w 探險（會被修改）。
 */
function discharge(w) {
  const s = w.elem;
  const e = elementRoom(w);
  const stop = s.pred === 'right' ? ELEMENTS.stunRight : ELEMENTS.stun;
  let hit = 0;
  w.effect('shock', e.ice.x, e.ice.y, { r: e.r, life: 0.5, from: e.bolt });
  for (const m of w.monsters.slice()) {
    if (!conducts(w, m)) {
      if (!m.intangible && FLOATING.includes(m.type) && inWater(w, m)) w.effect('text', m.x, m.y - m.r - 0.6, { text: '飄著，沒碰到水', color: '#dfe8ff' });
      continue;
    }
    hit++;
    const dmg = Math.max(1, Math.round(m.maxHp * (m.elite ? ELEMENTS.elite : ELEMENTS.dmg)));
    m.hp -= dmg;
    m.hurt = 0.15;
    m.aggro = true;
    m.stun = Math.max(m.stun || 0, stop);
    w.effect('text', m.x, m.y - m.r - 0.2, { text: String(dmg), color: '#ffe14d' });
    if (m.hp <= 0) w.killMonster(m);
  }
  const p = w.player;
  const self = inWater(w, p) && p.dodgeT <= 0 && p.hp > 0;
  if (self) {
    const safe = p.invuln;
    p.invuln = 0;
    const dmg = Math.min(p.hp - 1, Math.round(p.maxHp * ELEMENTS.self));
    if (dmg > 0) w.hurtPlayer(dmg);
    p.invuln = Math.max(p.invuln, safe);
  }
  w.events.push({ type: 'elem-shock', hit, self, pred: s.pred, why: s.why });
  s.pred = '';
  s.why = '';
}

/**
 * 存檔用的機關進度；等待預測的怪物改記在怪物清單中的位置（讀檔後 id 會重編）。
 * @param {object} w 探險。
 * @returns {object | null} 可存成 JSON 的資料；關閉時為 null。
 */
export function packElements(w) {
  if (!w.elem) return null;
  const { noteAt, struck, ...s } = w.elem;
  return { ...s, ask: s.ask && s.ask.map((id) => w.monsters.findIndex((m) => m.id === id)).filter((k) => k >= 0), safe: Math.min(ELEMENTS.grace, Math.max(0, w.player.invuln)) };
}

/**
 * 由存檔恢復機關進度。沒有資料的舊存檔：目前這一層的地圖已經產生過，不放機關房；下一層起才會出現。
 * @param {object} w 探險（會被修改，樓層與怪物須已恢復）。
 * @param {any} data packElements() 的結果。
 */
export function restoreElements(w, data) {
  w.elem = newElements();
  const s = w.elem;
  if (!data || typeof data !== 'object') {
    s.skip = w.floorIndex;
    return;
  }
  // 數字欄位：不是數字時用預設值，並限制範圍。
  const num = (v, max, def) => (Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : def);
  s.asked = data.asked === true;
  s.skip = Number.isInteger(data.skip) ? data.skip : -1;
  if (!elementRoom(w)) return;
  s.fire = data.fire === true;
  s.water = s.fire && data.water === true;
  // 火盆已翻倒但還沒有水：一定會繼續融化，不會卡在中間。
  s.melt = s.fire && !s.water ? Math.max(0.01, num(data.melt, ELEMENTS.melt, ELEMENTS.melt)) : 0;
  s.charges = Math.floor(num(data.charges, ELEMENTS.charges, 0));
  s.total = num(data.total, ELEMENTS.askWarn, ELEMENTS.warn) || ELEMENTS.warn;
  s.warn = s.water ? num(data.warn, s.total, 0) : 0;
  if (['right', 'wrong'].includes(data.pred)) s.pred = data.pred;
  if (['missed', 'extra'].includes(data.why)) s.why = data.why;
  if (Number.isFinite(data.safe)) w.player.invuln = Math.max(w.player.invuln, Math.min(ELEMENTS.grace, data.safe));
  if (!Array.isArray(data.ask)) return;
  const list = [...new Set(data.ask)].filter((k) => Number.isInteger(k) && w.monsters[k]).slice(0, ELEMENTS.maxAsk).map((k) => w.monsters[k].id);
  // 題目損毀：這次照常放電，不再問一次。
  if (s.water && list.length) s.ask = list;
  else if (s.water) startWarn(w, ELEMENTS.warn);
}
