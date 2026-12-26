// 盤面的靜態圖層：把相連的牆合成一整塊（圓角、頂邊覆蓋物、陰影），並繪製物件後方與前方的水。

import { T, terrainAt } from './engine.js';

/** 牆面材質一次涵蓋的格數。 */
const TEXTURE_CELLS = 4;
/** 牆的圓角半徑（格）。 */
const RADIUS = 0.24;
/** 水面比格子頂端低多少（格）；浮著的物件因此會露出一截。 */
export const WATER_TOP = 0.24;

/** 各章的外框色、牆的底色（圖片載入前使用）與牆頂覆蓋物的高度（格）。 */
const STYLE = {
  1: { line: '#4f2a12', base: '#b86f2c', cap: 0.44 },
  2: { line: '#0f3b45', base: '#2f7f86', cap: 0.48 },
  3: { line: '#2f2f5c', base: '#6a6b9c', cap: 0.46 },
  4: { line: '#4a1f2b', base: '#8a4a56', cap: 0.4 },
};

/**
 * 加入一個四角半徑可以不同的矩形。
 * @param {Path2D} p 路徑。
 * @param {number} x 左。
 * @param {number} y 上。
 * @param {number} s 邊長。
 * @param {number[]} r 左上、右上、右下、左下的半徑。
 */
function addCell(p, x, y, s, [tl, tr, br, bl]) {
  p.moveTo(x + tl, y);
  p.lineTo(x + s - tr, y);
  p.arcTo(x + s, y, x + s, y + tr, tr);
  p.lineTo(x + s, y + s - br);
  p.arcTo(x + s, y + s, x + s - br, y + s, br);
  p.lineTo(x + bl, y + s);
  p.arcTo(x, y + s, x, y + s - bl, bl);
  p.lineTo(x, y + tl);
  p.arcTo(x, y, x + tl, y, tl);
  p.closePath();
}

/**
 * 計算牆的範圍與外露的邊線：外露的凸角是圓角，相鄰的牆之間沒有邊線。
 * @param {object} s 狀態。
 * @param {number} c 一格的像素。
 * @returns {{region: Path2D, edges: Path2D, walls: object[]}} 範圍、邊線，以及每格牆外露的方向。
 */
function wallShape(s, c) {
  const region = new Path2D();
  const edges = new Path2D();
  const walls = [];
  const R = RADIUS * c;
  /**
   * 某格是否不是牆（盤面外視為牆）。
   * @param {number} x 橫座標。
   * @param {number} y 縱座標。
   * @returns {boolean} 不是牆時為 true。
   */
  const open = (x, y) => terrainAt(s, x, y) !== T.WALL;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (open(x, y)) continue;
      const u = open(x, y - 1);
      const d = open(x, y + 1);
      const l = open(x - 1, y);
      const r = open(x + 1, y);
      const [tl, tr, br, bl] = [u && l, u && r, d && r, d && l].map((v) => (v ? R : 0));
      const X = x * c;
      const Y = y * c;
      addCell(region, X, Y, c, [tl, tr, br, bl]);
      if (u) { edges.moveTo(X + tl, Y); edges.lineTo(X + c - tr, Y); }
      if (d) { edges.moveTo(X + bl, Y + c); edges.lineTo(X + c - br, Y + c); }
      if (l) { edges.moveTo(X, Y + tl); edges.lineTo(X, Y + c - bl); }
      if (r) { edges.moveTo(X + c, Y + tr); edges.lineTo(X + c, Y + c - br); }
      if (tl) { edges.moveTo(X, Y + R); edges.arcTo(X, Y, X + R, Y, R); }
      if (tr) { edges.moveTo(X + c - R, Y); edges.arcTo(X + c, Y, X + c, Y + R, R); }
      if (br) { edges.moveTo(X + c, Y + c - R); edges.arcTo(X + c, Y + c, X + c - R, Y + c, R); }
      if (bl) { edges.moveTo(X + R, Y + c); edges.arcTo(X, Y + c, X, Y + c - R, R); }
      walls.push({ x, y, u, d, l, r, grass: u && terrainAt(s, x, y - 1) !== T.WATER });
    }
  }
  return { region, edges, walls };
}

/**
 * 以鏡射相接的方式鋪滿材質，任何圖片都不會有接縫。
 * @param {CanvasRenderingContext2D} g 畫布。
 * @param {HTMLImageElement} image 圖片。
 * @param {number} tw 一塊的寬。
 * @param {number} th 一塊的高。
 * @param {number} w 鋪設寬度。
 * @param {number} h 鋪設高度。
 * @param {number} [offset=0] 起點往左移的距離。
 */
function tile(g, image, tw, th, w, h, offset = 0) {
  for (let j = 0; j * th < h; j++) {
    for (let i = Math.floor(offset / tw); i * tw < w + offset; i++) {
      g.save();
      g.translate(i * tw - offset + (i % 2 ? tw : 0), j * th + (j % 2 ? th : 0));
      g.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1);
      g.drawImage(image, 0, 0, tw, th);
      g.restore();
    }
  }
}

/**
 * 取得水的範圍：水面那一格從 WATER_TOP 開始，左右與下方稍微伸進牆裡，避免圓角旁露出空隙。
 * @param {object} s 狀態。
 * @param {number} c 一格的像素。
 * @returns {{body: Path2D, surfaces: number[][], top: number, bottom: number} | null} 範圍與各段水面 [x0, x1, y]；沒有水時為 null。
 */
function waterShape(s, c) {
  const body = new Path2D();
  const surfaces = [];
  const pad = RADIUS * c;
  let top = Infinity;
  let bottom = 0;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (terrainAt(s, x, y) !== T.WATER) continue;
      const surface = terrainAt(s, x, y - 1) !== T.WATER;
      const y0 = y * c + (surface ? WATER_TOP * c : 0);
      const x0 = x * c - (terrainAt(s, x - 1, y) === T.WALL ? pad : 0);
      const x1 = (x + 1) * c + (terrainAt(s, x + 1, y) === T.WALL ? pad : 0);
      const y1 = (y + 1) * c + (terrainAt(s, x, y + 1) === T.WALL ? pad : 0);
      body.rect(x0, y0, x1 - x0, y1 - y0);
      top = Math.min(top, y0);
      bottom = Math.max(bottom, y1);
      const last = surfaces[surfaces.length - 1];
      if (surface && last && last[2] === y0 && last[1] >= x * c) last[1] = x1;
      else if (surface) surfaces.push([x0, x1, y0]);
    }
  }
  return bottom ? { body, surfaces, top, bottom } : null;
}

/**
 * 設定畫布尺寸，讓一格剛好是整數像素。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {object} s 狀態。
 * @param {number} cell 一格的 CSS px。
 * @returns {{g: CanvasRenderingContext2D, c: number}} 繪圖環境與一格的像素。
 */
function prepare(canvas, s, cell) {
  const c = Math.round(cell * Math.min(3, window.devicePixelRatio || 1));
  canvas.width = c * s.w;
  canvas.height = c * s.h;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  return { g, c };
}

/**
 * 繪製後方圖層：水的深處、牆的投影、牆面、牆頂與外框。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {object} s 狀態。
 * @param {number} cell 一格的 CSS px。
 * @param {number} chapter 章節編號。
 * @param {{wall?: HTMLImageElement, cap?: HTMLImageElement, water?: HTMLImageElement}} images 圖片；尚未載入時以底色代替。
 */
export function paintBack(canvas, s, cell, chapter, images) {
  const { g, c } = prepare(canvas, s, cell);
  const { width: W, height: H } = canvas;
  const style = STYLE[chapter];
  const { region, edges, walls } = wallShape(s, c);
  const water = waterShape(s, c);
  if (water) {
    g.save();
    g.clip(water.body);
    if (images.water) tile(g, images.water, c * 3, c * 3, W, H);
    const depth = g.createLinearGradient(0, water.top, 0, water.bottom);
    depth.addColorStop(0, images.water ? 'rgba(30,150,225,.35)' : '#35b0ee');
    depth.addColorStop(1, images.water ? 'rgba(8,72,150,.72)' : '#155fa8');
    g.fillStyle = depth;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
  // 牆的柔和投影，讓平台從背景浮出來。
  g.save();
  g.shadowColor = 'rgba(30,20,40,.42)';
  g.shadowBlur = c * 0.16;
  g.shadowOffsetY = c * 0.07;
  g.fillStyle = style.base;
  g.fill(region);
  g.restore();
  g.save();
  g.clip(region);
  if (images.wall) tile(g, images.wall, c * TEXTURE_CELLS, c * TEXTURE_CELLS, W, H);
  // 降低材質的對比，讓牆退到物件後面。
  g.globalAlpha = 0.3;
  g.fillStyle = style.base;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
  // 光源在左上方：左側較亮，右側與底部較暗。
  for (const { x, y, d, l, r, grass } of walls) {
    const X = x * c;
    const Y = y * c;
    /**
     * 沿著一條邊畫漸層。
     * @param {number[]} line 漸層起點與終點。
     * @param {string} color 起點顏色。
     */
    const shade = (line, color) => {
      const grad = g.createLinearGradient(...line);
      grad.addColorStop(0, color);
      grad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = grad;
      g.fillRect(X, Y, c, c);
    };
    if (d) shade([0, Y + c, 0, Y + c * 0.62], 'rgba(35,12,30,.5)');
    if (r) shade([X + c, 0, X + c * 0.76, 0], 'rgba(35,12,30,.36)');
    if (l) shade([X, 0, X + c * 0.2, 0], 'rgba(255,240,205,.34)');
    if (grass) shade([0, Y, 0, Y + c * 0.75], 'rgba(35,12,30,.34)');
  }
  if (images.cap) {
    const h = style.cap * c;
    const w = (images.cap.width / images.cap.height) * h;
    for (let i = 0; i < walls.length; i++) {
      if (!walls[i].grass) continue;
      const first = walls[i];
      let n = 1;
      while (walls[i + n] && walls[i + n].y === first.y && walls[i + n].x === first.x + n && walls[i + n].grass) n++;
      g.save();
      g.beginPath();
      g.rect(first.x * c, first.y * c, n * c, c);
      g.clip();
      g.translate(first.x * c, first.y * c - c * 0.02);
      tile(g, images.cap, w, h, n * c, h, (first.x * 0.9 + first.y * 1.7) * c);
      g.restore();
      // 牆頂接到較高的牆時，讓那面牆的邊線往下延伸到覆蓋物底部，看起來是草長到牆腳，而不是被切斷。
      const end = walls[i + n - 1];
      const foot = first.y * c + h * 0.6;
      if (!first.l) { edges.moveTo(first.x * c, first.y * c); edges.lineTo(first.x * c, foot); }
      if (!end.r) { edges.moveTo((end.x + 1) * c, first.y * c); edges.lineTo((end.x + 1) * c, foot); }
      i += n - 1;
    }
  }
  g.restore();
  g.strokeStyle = style.line;
  g.lineWidth = Math.max(2, c * 0.055);
  g.lineCap = 'round';
  g.stroke(edges);
}

/**
 * 繪製前方圖層：蓋在物件前面的半透明水與水面，讓浮著的物件看起來有一半在水裡。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {object} s 狀態。
 * @param {number} cell 一格的 CSS px。
 * @returns {boolean} 這一關有沒有水。
 */
export function paintWater(canvas, s, cell) {
  const { g, c } = prepare(canvas, s, cell);
  const water = waterShape(s, c);
  if (!water) return false;
  const fill = g.createLinearGradient(0, water.top, 0, water.bottom);
  fill.addColorStop(0, 'rgba(60,205,250,.2)');
  fill.addColorStop(1, 'rgba(20,130,220,.36)');
  g.fillStyle = fill;
  g.fill(water.body);
  for (const [x0, x1, y] of water.surfaces) {
    const glow = g.createLinearGradient(0, y, 0, y + c * 0.3);
    glow.addColorStop(0, 'rgba(225,250,255,.38)');
    glow.addColorStop(1, 'rgba(225,250,255,0)');
    g.fillStyle = glow;
    g.fillRect(x0, y, x1 - x0, c * 0.3);
    g.beginPath();
    g.moveTo(x0, y);
    const step = c / 4;
    for (let x = x0, k = 0; x < x1; x += step, k++) g.quadraticCurveTo(x + step / 2, y + (k % 2 ? -1 : 1) * c * 0.07, x + step, y);
    g.strokeStyle = '#1c7fc4';
    g.lineWidth = c * 0.12;
    g.stroke();
    g.strokeStyle = '#f2fdff';
    g.lineWidth = c * 0.065;
    g.stroke();
  }
  // 伸進牆裡的部分擦掉。
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  g.fill(wallShape(s, c).region);
  g.globalCompositeOperation = 'source-over';
  return true;
}

/**
 * 載入一章的盤面圖片並重畫後方圖層。
 * @param {(name: string) => Promise<HTMLImageElement | null>} load 圖片載入函式。
 * @param {number} chapter 章節編號。
 * @returns {Promise<{wall?: HTMLImageElement, cap?: HTMLImageElement, water?: HTMLImageElement}>} 圖片。
 */
export async function loadBoardArt(load, chapter) {
  const [wall, cap, water] = await Promise.all([load(`wall-${chapter}`), load(`cap-${chapter}`), load('water')]);
  return { wall, cap, water };
}
