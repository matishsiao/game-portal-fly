// 地城生成：以隨機種子在格子地圖上放置房間、以最小生成樹加少量額外通道連接，並配置怪物、寶箱與陷阱。
// 相同的種子與參數一定產生相同的樓層（存檔只需記錄種子）。
//
// 地圖格子代碼：0 牆、1 地板、2 下樓樓梯、3 地刺陷阱。

import { AREAS, FLOORS, ALTAR, BOOK, ELEMENTS, FLOATING } from './data.js';
import { seededRng, pick } from './rules.js';

export const WALL = 0;
export const FLOOR = 1;
export const STAIRS = 2;
export const SPIKES = 3;

/** 一般樓層的地圖大小。 */
const W = 40;
const H = 30;

/**
 * 判斷格子是否可行走（地板、樓梯、陷阱）。
 * @param {number} t 格子代碼。
 * @returns {boolean} 可行走時為 true。
 */
export function walkable(t) {
  return t !== WALL;
}

/**
 * 在地圖上挖出矩形（設為地板）。
 * @param {Uint8Array} tiles 地圖。
 * @param {number} w 地圖寬度。
 * @param {number} x 左上角 x。
 * @param {number} y 左上角 y。
 * @param {number} rw 寬。
 * @param {number} rh 高。
 */
function carve(tiles, w, x, y, rw, rh) {
  for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) tiles[j * w + i] = FLOOR;
}

/**
 * 以寬 2 格的 L 形通道連接兩點。
 * @param {Uint8Array} tiles 地圖。
 * @param {number} w 地圖寬度。
 * @param {{cx: number, cy: number}} a 起點房間。
 * @param {{cx: number, cy: number}} b 終點房間。
 * @param {() => number} rng 亂數函式。
 */
function corridor(tiles, w, a, b, rng) {
  const horizontalFirst = rng() < 0.5;
  const [x1, y1, x2, y2] = [a.cx, a.cy, b.cx, b.cy];
  if (horizontalFirst) {
    carve(tiles, w, Math.min(x1, x2), y1, Math.abs(x2 - x1) + 2, 2);
    carve(tiles, w, x2, Math.min(y1, y2), 2, Math.abs(y2 - y1) + 2);
  } else {
    carve(tiles, w, x1, Math.min(y1, y2), 2, Math.abs(y2 - y1) + 2);
    carve(tiles, w, Math.min(x1, x2), y2, Math.abs(x2 - x1) + 2, 2);
  }
}

/**
 * 以廣度優先搜尋計算每個格子到起點的步數。
 * @param {Uint8Array} tiles 地圖。
 * @param {number} w 寬。
 * @param {number} h 高。
 * @param {number} sx 起點 x。
 * @param {number} sy 起點 y。
 * @returns {Int32Array} 步數，無法到達為 -1。
 */
export function distances(tiles, w, h, sx, sy) {
  const dist = new Int32Array(w * h).fill(-1);
  const queue = [sy * w + sx];
  dist[queue[0]] = 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (dist[j] < 0 && walkable(tiles[j])) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

/**
 * 在房間內找一個隨機的空地板格（避開已佔用的格子）。
 * @param {object} room 房間。
 * @param {Uint8Array} tiles 地圖。
 * @param {number} w 地圖寬度。
 * @param {Set<number>} used 已佔用的格子。
 * @param {() => number} rng 亂數函式。
 * @returns {{x: number, y: number} | null} 格子中心座標，找不到時為 null。
 */
function spotIn(room, tiles, w, used, rng) {
  for (let tries = 0; tries < 30; tries++) {
    const x = room.x + 1 + Math.floor(rng() * (room.w - 2));
    const y = room.y + 1 + Math.floor(rng() * (room.h - 2));
    const i = y * w + x;
    if (tiles[i] === FLOOR && !used.has(i)) {
      used.add(i);
      return { x: x + 0.5, y: y + 0.5 };
    }
  }
  return null;
}

/**
 * 產生 Boss 層：固定形狀的大房間（17 × 13），起點在下方，Boss 在中央偏上。
 * @param {{area: string, depth: number}} params 區域與深度。
 * @param {() => number} rng 亂數函式。
 * @returns {object} 樓層資料。
 */
function bossFloor({ area }, rng) {
  const w = 21;
  const h = 17;
  const tiles = new Uint8Array(w * h);
  carve(tiles, w, 2, 2, 17, 13);
  const room = { x: 2, y: 2, w: 17, h: 13, cx: 10, cy: 8 };
  const boss = pick(AREAS[area].boss, rng);
  return {
    w,
    h,
    tiles,
    rooms: [room],
    start: { x: 10.5, y: 13.5 },
    stairs: null,
    monsters: [],
    chests: [],
    boss: { type: boss, x: 10.5, y: 6.5 },
    portal: { x: 10.5, y: 8.5 },
    altar: null,
    book: null,
    elem: null,
  };
}

/**
 * 找祭壇的位置：房間最上排、背後是牆的地板，優先選離「起點到樓梯最短路線」較遠的房間，不擋路也不必經過。
 * 使用自己的亂數，不影響同一個種子原本的地圖、怪物與寶箱（舊存檔重建的樓層不變）。
 * @param {{tiles: Uint8Array, rooms: object[], start: {x: number, y: number}, stairs: {x: number, y: number}}} f 樓層。
 * @param {Set<number>} used 已放東西的格子。
 * @param {Int32Array} dist 各格到起點的步數。
 * @param {() => number} rng 亂數函式。
 * @returns {{x: number, y: number} | null} 格子中心座標；完全沒有空地板時為 null。
 */
function altarSpot(f, used, dist, rng) {
  const path = [];
  for (let i = Math.floor(f.stairs.y) * W + Math.floor(f.stairs.x); dist[i] > 0;) {
    path.push(i);
    i = [i - 1, i + 1, i - W, i + W].find((j) => dist[j] === dist[i] - 1);
  }
  let best = null;
  for (const wallOnly of [true, false]) {
    for (const r of f.rooms) {
      for (let j = r.y; j < r.y + (wallOnly ? 1 : r.h); j++) {
        for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
          const i = j * W + x;
          const free = [i, i - 1, i + 1].every((k) => f.tiles[k] === FLOOR) && !used.has(i) && dist[i] > 0;
          if (!free || (wallOnly && walkable(f.tiles[i - W]))) continue;
          // 離路線 4 格以上就算夠遠，在這些位置中隨機選。
          const away = path.reduce((m, k) => Math.min(m, Math.abs((k % W) - x) + Math.abs(Math.floor(k / W) - j)), 99);
          const score = Math.min(4, away) + rng() * 0.9;
          if (!best || score > best.score) best = { x: x + 0.5, y: j + 0.5, score };
        }
      }
    }
    if (best) return { x: best.x, y: best.y };
  }
  return null;
}

/**
 * 找樓層書本的位置：靠牆，離起點到樓梯的路線 BOOK.near～BOOK.far 格（不擋路，走過去時看得到），不和祭壇、怪物、寶箱、機關房重疊。
 * 找不到完全符合的位置時放寬距離，但不會佔用其他東西的格子。
 * @param {object} f 樓層（所有東西都已放好）。
 * @param {Int32Array | Int16Array} dist 起點到各格的步數。
 * @param {() => number} rng 亂數函式。
 * @returns {{x: number, y: number} | null} 位置；沒有任何空格時為 null。
 */
function bookSpot(f, dist, rng) {
  const path = [];
  for (let i = Math.floor(f.stairs.y) * W + Math.floor(f.stairs.x); dist[i] > 0;) {
    path.push(i);
    i = [i - 1, i + 1, i - W, i + W].find((j) => dist[j] === dist[i] - 1);
  }
  const taken = new Set([...f.monsters, ...f.chests].map((o) => Math.floor(o.y) * W + Math.floor(o.x)));
  const room = f.elem && f.elem.room;
  let best = null;
  for (const r of f.rooms) {
    if (room && r.x === room.x && r.y === room.y) continue;
    for (let j = r.y; j < r.y + r.h; j++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        const i = j * W + x;
        if (![i, i - 1, i + 1].every((k) => f.tiles[k] === FLOOR) || taken.has(i) || !(dist[i] > 0)) continue;
        if (Math.abs(x + 0.5 - f.start.x) <= 3.5 && Math.abs(j + 0.5 - f.start.y) <= 3.5) continue;
        const gap = f.altar ? Math.hypot(f.altar.x - x - 0.5, f.altar.y - j - 0.5) : 99;
        if (gap < 2) continue;
        const away = path.reduce((m, k) => Math.min(m, Math.abs((k % W) - x) + Math.abs(Math.floor(k / W) - j)), 99);
        // 依重要性計分：離路線的距離、靠上方的牆、離祭壇夠遠；同分時隨機。
        const score = (away >= BOOK.near && away <= BOOK.far ? 8 : away > BOOK.far ? 4 : 0) + (gap >= BOOK.apart ? 4 : 0) + (j === r.y && !walkable(f.tiles[i - W]) ? 2 : 0) + rng();
        if (!best || score > best.score) best = { x: x + 0.5, y: j + 0.5, score };
      }
    }
  }
  return best && { x: best.x, y: best.y };
}

/**
 * 放置元素機關房（一種樣板：中間大冰塊、左右各一個火盆與雷水晶）。只挪動這一層原有的怪物與一個寶箱，數量與種類不變；
 * 不改變地圖格子、樓梯與祭壇，機關不擋路，所以一定走得到。使用自己的亂數，其他區域與沒有機關房的樓層完全不變。
 * @param {{tiles: Uint8Array, rooms: object[], start: object, stairs: object, monsters: object[], chests: object[], altar: object | null}} f 樓層（怪物與寶箱的位置會被修改）。
 * @param {() => number} rng 亂數函式。
 * @returns {{room: {x: number, y: number, w: number, h: number}, ice: object, fire: object, bolt: object, r: number, chest: number} | null}
 *   房間、冰塊（水窪中心）、火盆、雷水晶、水窪半徑、移進來的寶箱編號（-1 為沒有）；不出現時為 null。
 */
function placeElements(f, rng) {
  if (rng() >= ELEMENTS.rate) return null;
  // 物件是否在房間裡。
  const inside = (r, o) => o.x > r.x && o.x < r.x + r.w && o.y > r.y && o.y < r.y + r.h;
  const ground = (m) => !FLOATING.includes(m.type);
  if (f.monsters.filter(ground).length < ELEMENTS.group) return null;
  let best = null;
  for (const r of f.rooms) {
    if (r.w < ELEMENTS.minW || r.h < ELEMENTS.minH || [f.start, f.stairs, f.altar].some((o) => o && inside(r, o))) continue;
    let flat = true;
    for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) if (f.tiles[j * W + i] !== FLOOR) flat = false;
    if (!flat) continue;
    // 優先選原本怪物就多的房間，盡量少挪動。
    const score = f.monsters.filter((m) => ground(m) && inside(r, m)).length + rng() * 0.9;
    if (!best || score > best.score) best = { r, score };
  }
  if (!best) return null;
  const { x, y, w, h } = best.r;
  const ice = { x: x + w / 2, y: y + h / 2 };
  const side = rng() < 0.5 ? -1 : 1;
  const fire = { x: ice.x - side * ELEMENTS.fireAt, y: ice.y };
  const bolt = { x: ice.x + side * ELEMENTS.boltAt, y: ice.y };
  // 房間裡離機關夠遠、不在起點旁邊的格子，打散後依序取用。
  const cells = [];
  const taken = new Set();
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      const c = { x: i + 0.5, y: j + 0.5 };
      if ([ice, fire, bolt].some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 1.2) || (Math.abs(c.x - f.start.x) <= 3.5 && Math.abs(c.y - f.start.y) <= 3.5)) continue;
      cells.push(c);
    }
  }
  for (let k = cells.length - 1; k > 0; k--) {
    const n = Math.floor(rng() * (k + 1));
    [cells[k], cells[n]] = [cells[n], cells[k]];
  }
  // 離機關房最近的先挪。
  const near = (a, b) => Math.hypot(a.x - ice.x, a.y - ice.y) - Math.hypot(b.x - ice.x, b.y - ice.y);
  // 沒有被用掉的格子。
  const open = (ok = () => true) => cells.find((c) => !taken.has(c) && ok(c));
  // 原本就在好位置上的東西留在原地。
  const keep = (o) => {
    const c = cells.find((k) => k.x === o.x && k.y === o.y && !taken.has(k));
    if (c) taken.add(c);
    return !!c;
  };
  const chest = f.chests.slice().sort(near)[0];
  // 寶箱放在水窪外面，拿的時候不用踩水。
  const dry = (c) => Math.hypot(c.x - ice.x, c.y - ice.y) > ELEMENTS.r + 0.3;
  const put = (o, c) => {
    taken.add(c);
    [o.x, o.y] = [c.x, c.y];
  };
  const spot = chest && !(dry(chest) && keep(chest)) && open(dry);
  if (spot) put(chest, spot);
  for (const c of f.chests) if (c !== chest && inside(best.r, c) && !keep(c) && open(dry)) put(c, open(dry));
  const here = f.monsters.filter((m) => inside(best.r, m));
  const lack = ELEMENTS.group - here.filter(ground).length;
  const moved = lack > 0 ? f.monsters.filter((m) => ground(m) && !here.includes(m)).sort(near).slice(0, lack) : [];
  for (const m of [...here.filter((o) => !keep(o)), ...moved]) if (open()) put(m, open());
  return { room: { x, y, w, h }, ice, fire, bolt, r: ELEMENTS.r, chest: chest ? f.chests.indexOf(chest) : -1 };
}

/**
 * 產生一個樓層。
 * @param {{seed: number, area: string, depth: number, floor: number, elements?: boolean}} params 種子、區域、深度、樓層（0 起算，等於 FLOORS 時為 Boss 層）、是否放元素機關房（false 時怪物與寶箱維持原本的位置，只給平衡檢查與測試）。
 * @returns {{w: number, h: number, tiles: Uint8Array, rooms: object[], start: {x: number, y: number}, stairs: {x: number, y: number} | null,
 *   monsters: {type: string, x: number, y: number, elite: boolean}[], chests: {x: number, y: number}[], boss: object | null, portal: object | null, altar: {x: number, y: number} | null, elem: object | null, book: {x: number, y: number} | null}} 樓層資料（altar 為求知祭壇，只有部分樓層有；book 為樓層的書，每個一般樓層一本；elem 為元素機關房，見 placeElements）。
 */
export function generateFloor({ seed, area, depth, floor, elements = true }) {
  const rng = seededRng(seed);
  if (floor >= FLOORS) return bossFloor({ area, depth }, rng);
  const tiles = new Uint8Array(W * H);
  const rooms = [];
  const target = 6 + Math.floor(rng() * 4);
  for (let tries = 0; tries < 300 && rooms.length < target; tries++) {
    const rw = 5 + Math.floor(rng() * 5);
    const rh = 4 + Math.floor(rng() * 4);
    const x = 1 + Math.floor(rng() * (W - rw - 2));
    const y = 1 + Math.floor(rng() * (H - rh - 2));
    const overlap = rooms.some((r) => x < r.x + r.w + 2 && x + rw + 2 > r.x && y < r.y + r.h + 2 && y + rh + 2 > r.y);
    if (overlap) continue;
    rooms.push({ x, y, w: rw, h: rh, cx: x + Math.floor(rw / 2) - 1, cy: y + Math.floor(rh / 2) - 1 });
  }
  // 房間太少時（極少發生）換一個種子重來，確保有足夠的房間放起點、樓梯與怪物。
  if (rooms.length < 4) return generateFloor({ seed: seed + 7919, area, depth, floor, elements });
  for (const r of rooms) carve(tiles, W, r.x, r.y, r.w, r.h);
  // 最小生成樹（Prim）連接所有房間，再加 1～2 條額外通道形成迴圈。
  const inTree = [0];
  const edges = [];
  while (inTree.length < rooms.length) {
    let best = null;
    for (const a of inTree) {
      for (let b = 0; b < rooms.length; b++) {
        if (inTree.includes(b)) continue;
        const d = Math.abs(rooms[a].cx - rooms[b].cx) + Math.abs(rooms[a].cy - rooms[b].cy);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    inTree.push(best.b);
    edges.push([best.a, best.b]);
  }
  const extra = 1 + Math.floor(rng() * 2);
  for (let k = 0; k < extra && rooms.length > 3; k++) edges.push([Math.floor(rng() * rooms.length), Math.floor(rng() * rooms.length)]);
  for (const [a, b] of edges) if (a !== b) corridor(tiles, W, rooms[a], rooms[b], rng);

  // 起點在第一個房間；樓梯在距離最遠的房間中央。
  const startRoom = rooms[0];
  const start = { x: startRoom.cx + 0.5, y: startRoom.cy + 0.5 };
  const dist = distances(tiles, W, H, startRoom.cx, startRoom.cy);
  let far = rooms[1];
  for (const r of rooms) if (dist[r.cy * W + r.cx] > dist[far.cy * W + far.cx]) far = r;
  tiles[far.cy * W + far.cx] = STAIRS;
  const stairs = { x: far.cx + 0.5, y: far.cy + 0.5 };

  const used = new Set([far.cy * W + far.cx]);
  // 起點周圍 3 格內不放任何東西。
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) used.add((startRoom.cy + j) * W + startRoom.cx + i);
  const others = rooms.filter((r) => r !== startRoom);
  const types = AREAS[area].monsters.slice();
  // 每趟使用區域中的 3～4 種怪物。
  const keep = 3 + (rng() < 0.5 ? 1 : 0);
  while (types.length > keep) types.splice(Math.floor(rng() * types.length), 1);
  const count = 12 + Math.floor(rng() * 5) + floor * 2;
  const monsters = [];
  for (let k = 0; k < count; k++) {
    const p = spotIn(pick(others, rng), tiles, W, used, rng);
    if (p) monsters.push({ type: pick(types, rng), x: p.x, y: p.y, elite: false });
  }
  const elites = Math.floor(rng() * 3);
  for (let k = 0; k < elites && k < monsters.length; k++) monsters[Math.floor(rng() * monsters.length)].elite = true;
  const chests = [];
  const chestCount = 1 + Math.floor(rng() * 3);
  for (let k = 0; k < chestCount; k++) {
    const p = spotIn(pick(others, rng), tiles, W, used, rng);
    if (p) chests.push(p);
  }
  const traps = Math.floor(rng() * 5);
  for (let k = 0; k < traps; k++) {
    const p = spotIn(pick(others, rng), tiles, W, used, rng);
    if (p) tiles[Math.floor(p.y) * W + Math.floor(p.x)] = SPIKES;
  }
  const altar = ALTAR.floors.includes(floor) ? altarSpot({ tiles, rooms, start, stairs }, used, dist, seededRng((seed ^ 0x5a17a2) >>> 0)) : null;
  const elem = elements && ELEMENTS.areas.includes(area) ? placeElements({ tiles, rooms, start, stairs, monsters, chests, altar }, seededRng((seed ^ 0x3e1e07) >>> 0)) : null;
  // 書最後放，並使用自己的亂數：怪物、寶箱、祭壇與機關房和加入之前完全相同。
  const book = bookSpot({ tiles, rooms, start, stairs, monsters, chests, altar, elem }, dist, seededRng((seed ^ 0x2b00c5) >>> 0));
  return { w: W, h: H, tiles, rooms, start, stairs, monsters, chests, boss: null, portal: null, altar, elem, book };
}

/**
 * 驗證樓層：起點可到達樓梯與所有房間、所有可行走格彼此連通，怪物、寶箱與祭壇在地板上且不在起點周圍 3 格內，祭壇不和寶箱、怪物重疊；機關房不和起點、樓梯、祭壇同一間，機關走得到、打得到；一般樓層各有一本書，走得到，不和其他東西重疊。
 * @param {object} f 樓層資料。
 * @returns {string[]} 不符合的項目，空陣列表示通過。
 */
export function validateFloor(f) {
  const problems = [];
  const sx = Math.floor(f.start.x);
  const sy = Math.floor(f.start.y);
  const dist = distances(f.tiles, f.w, f.h, sx, sy);
  if (f.stairs && dist[Math.floor(f.stairs.y) * f.w + Math.floor(f.stairs.x)] < 0) problems.push('樓梯無法到達');
  for (const r of f.rooms) if (dist[r.cy * f.w + r.cx] < 0) problems.push('有房間無法到達');
  for (let i = 0; i < f.tiles.length; i++) if (walkable(f.tiles[i]) && dist[i] < 0) {
    problems.push('有地板無法到達');
    break;
  }
  const near = (p) => Math.abs(p.x - f.start.x) <= 3.5 && Math.abs(p.y - f.start.y) <= 3.5;
  const onFloor = (p) => f.tiles[Math.floor(p.y) * f.w + Math.floor(p.x)] === FLOOR;
  for (const m of f.monsters) if (near(m) || !onFloor(m)) problems.push('怪物位置');
  for (const c of f.chests) if (near(c) || !onFloor(c)) problems.push('寶箱位置');
  if (f.altar) {
    const same = (p) => p.x === f.altar.x && p.y === f.altar.y;
    if (near(f.altar) || !onFloor(f.altar) || f.monsters.some(same) || f.chests.some(same)) problems.push('祭壇位置');
  }
  if (f.boss ? f.book : !f.book) problems.push('書本數量');
  if (f.book) {
    const same = (p) => p && p.x === f.book.x && p.y === f.book.y;
    if (near(f.book) || !onFloor(f.book) || [...f.monsters, ...f.chests, f.altar].some(same)) problems.push('書本位置');
    if (!(dist[Math.floor(f.book.y) * f.w + Math.floor(f.book.x)] > 0)) problems.push('書本走不到');
    if (f.altar && Math.hypot(f.altar.x - f.book.x, f.altar.y - f.book.y) < 2) problems.push('書本和祭壇太近');
    if (f.elem && f.book.x > f.elem.room.x && f.book.x < f.elem.room.x + f.elem.room.w && f.book.y > f.elem.room.y && f.book.y < f.elem.room.y + f.elem.room.h) problems.push('書本在機關房裡');
  }
  if (f.elem) {
    const { room: r, ice, fire, bolt } = f.elem;
    const inside = (o) => o.x > r.x && o.x < r.x + r.w && o.y > r.y && o.y < r.y + r.h;
    if ([f.start, f.stairs, f.altar].some((o) => o && inside(o))) problems.push('機關房和起點、樓梯或祭壇重疊');
    for (const o of [ice, fire, bolt]) if (!inside(o) || !(dist[Math.floor(o.y) * f.w + Math.floor(o.x)] > 0)) problems.push('機關位置');
    for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) if (f.tiles[j * f.w + i] !== FLOOR) problems.push('機關房地板');
    // 整個水窪都在房裡，而且雷水晶外側有乾的地方可以站。
    if (ice.x - f.elem.r < r.x || ice.x + f.elem.r > r.x + r.w || ice.y - f.elem.r < r.y || ice.y + f.elem.r > r.y + r.h || r.w / 2 - f.elem.r < 1.2) problems.push('水窪位置');
    for (const o of [...f.chests, ...f.monsters]) if (inside(o) && [ice, fire, bolt].some((d) => Math.hypot(d.x - o.x, d.y - o.y) < 1.2)) problems.push('機關和怪物或寶箱重疊');
    if (f.chests.length && !(f.chests[f.elem.chest] && inside(f.chests[f.elem.chest]))) problems.push('機關房沒有寶箱');
    const spots = [...f.chests, ...f.monsters].map((o) => `${o.x},${o.y}`);
    if (new Set(spots).size !== spots.length) problems.push('怪物與寶箱重疊');
  }
  if (!f.stairs && !f.boss) problems.push('沒有樓梯也沒有 Boss');
  return [...new Set(problems)];
}
