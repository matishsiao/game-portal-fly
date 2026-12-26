// 盤面的靜態圖層：把相連的牆合成一整塊積木（圓角、頂邊、明暗與投影），並繪製物件後方與前方的水。

import { T, terrainAt } from './engine.js';

/** 牆的圓角半徑（格）。 */
const RADIUS = 0.28;
/** 水面比格子頂端低多少（格）；浮著的物件因此會露出一截。 */
export const WATER_TOP = 0.24;
/** 牆頂覆蓋物的高度（格）。 */
const CAP = 0.42;

/** 各章牆的底色（圖片載入前使用）、暗面與投影的顏色；一律用同色系，不用深色外框。 */
const STYLE = {
  1: { base: '#4fabff', dark: '#1f78dc', shadow: 'rgba(20,80,180,.38)' },
  2: { base: '#ad87ff', dark: '#7a50de', shadow: 'rgba(80,40,180,.36)' },
  3: { base: '#1cbfa3', dark: '#0d8f7c', shadow: 'rgba(10,95,100,.36)' },
  4: { base: '#6474d6', dark: '#3f4db0', shadow: 'rgba(60,50,130,.38)' },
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

/** 沒有延伸的盤面。 */
const NO_PAD = { tops: [], bottom: 0 };
/** 積木塔的高度樣式：由兩側往中間，左右對稱。 */
const TOWERS = [3, 1, 0, 0, 2];

/**
 * 扁的關卡把積木外框往外延伸：上方是高低錯落的積木塔，下方是底座，減少上下留白；盤面的格子不變。
 * @param {number} w 盤面寬（格）。
 * @param {number} spare 上下剩餘的高度（格）。
 * @returns {{tops: number[], top: number, bottom: number}} 每一欄往上加的格數、其中最高的格數、往下加的列數。
 */
export function framePad(w, spare) {
  const bottom = spare >= 5 ? 2 : spare >= 2 ? 1 : 0;
  const most = Math.min(3, Math.max(0, spare - bottom));
  const tops = Array.from({ length: w }, (_, x) => Math.min(most, TOWERS[Math.min(x, w - 1 - x) % TOWERS.length]));
  return { tops, top: Math.max(...tops), bottom };
}

/**
 * 計算牆的範圍：外露的凸角是圓角，相鄰的牆合成一整塊。
 * @param {object} s 狀態。
 * @param {number} c 一格的像素。
 * @param {{tops: number[], bottom: number}} pad 外框延伸。
 * @returns {{region: Path2D, walls: object[]}} 範圍，以及每格牆的位置與上緣是否露出（要蓋上牆頂）。
 */
function wallShape(s, c, pad) {
  const region = new Path2D();
  const walls = [];
  const R = RADIUS * c;
  const top = Math.max(0, ...pad.tops);
  /**
   * 某格是否不是牆；盤面外只有延伸出去的積木算牆。
   * @param {number} x 橫座標。
   * @param {number} y 縱座標。
   * @returns {boolean} 不是牆時為 true。
   */
  const open = (x, y) => {
    if (x < 0 || x >= s.w || y >= s.h + pad.bottom) return true;
    if (y < 0) return -y > (pad.tops[x] || 0);
    return y < s.h && terrainAt(s, x, y) !== T.WALL;
  };
  for (let y = -top; y < s.h + pad.bottom; y++) {
    for (let x = 0; x < s.w; x++) {
      if (open(x, y)) continue;
      const u = open(x, y - 1);
      const d = open(x, y + 1);
      const l = open(x - 1, y);
      const r = open(x + 1, y);
      addCell(region, x * c, y * c, c, [u && l, u && r, d && r, d && l].map((v) => (v ? R : 0)));
      walls.push({ x, y, cap: u && (y < 1 || ![T.WATER, T.SPRING].includes(terrainAt(s, x, y - 1))) });
    }
  }
  return { region, walls };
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
      g.drawImage(image, -0.5, 0, tw + 1, th);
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
 * 繪製後方圖層：水的深處、牆的投影、積木牆面、明暗與牆頂。畫布比盤面大一圈，容納投影與延伸的外框。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {object} s 狀態。
 * @param {number} cell 一格的 CSS px。
 * @param {number} chapter 章節編號。
 * @param {{wall?: HTMLImageElement, cap?: HTMLImageElement}} images 圖片；尚未載入時以底色代替。
 * @param {{tops: number[], top: number, bottom: number}} pad 外框延伸。
 */
export function paintBack(canvas, s, cell, chapter, images, pad) {
  const c = Math.round(cell * Math.min(3, window.devicePixelRatio || 1));
  const margin = Math.round(c * 0.2);
  const top = pad.top * c + margin;
  const W = c * s.w + margin * 2;
  const H = c * (s.h + pad.bottom) + top + margin * 2;
  canvas.width = W;
  canvas.height = H;
  const unit = cell / c;
  canvas.style.cssText = `left:${-margin * unit}px;top:${-top * unit}px;width:${W * unit}px;height:${H * unit}px`;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const style = STYLE[chapter];
  const { region, walls } = wallShape(s, c, pad);
  const water = waterShape(s, c);
  g.translate(margin, top);
  if (water) {
    const depth = g.createLinearGradient(0, water.top, 0, water.bottom);
    depth.addColorStop(0, '#6fd0ff');
    depth.addColorStop(1, '#2487f2');
    g.fillStyle = depth;
    g.fill(water.body);
  }
  // 牆的柔和投影，讓平台從背景浮出來。
  g.save();
  g.shadowColor = style.shadow;
  g.shadowBlur = c * 0.24;
  g.shadowOffsetY = c * 0.1;
  g.fillStyle = style.base;
  g.fill(region);
  g.restore();
  g.save();
  g.clip(region);
  // 材質是 3 × 6 塊積木，剛好對齊格子。
  g.save();
  g.translate(0, -c * 6);
  if (images.wall) tile(g, images.wall, c * 3, c * 6, W, H + c * 6);
  g.restore();
  // 上下延伸的裝飾牆：挑幾塊積木換成較亮或較暗的同色，看起來像拼出來的底座。
  for (const { x, y } of walls) {
    if (y >= 0 && y < s.h) continue;
    const pick = (x * 7 + (y + 9) * 5) % 11;
    if (pick > 3) continue;
    g.fillStyle = pick < 2 ? 'rgba(255,255,255,.2)' : style.shadow.replace(/[\d.]+\)$/, '.2)');
    const tilePath = new Path2D();
    addCell(tilePath, (x + 0.05) * c, (y + 0.05) * c, c * 0.9, Array(4).fill(c * 0.2));
    g.fill(tilePath);
  }
  // 光源在左上方：左緣與上緣有亮邊，下緣與右緣有同色系的暗面。陰影由畫面外的遮罩投進來，轉角才會連續。
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const m = mask.getContext('2d');
  m.fillRect(0, 0, W, H);
  m.globalCompositeOperation = 'destination-out';
  m.translate(margin, top);
  m.fill(region);
  const away = W * 3;
  for (const [dx, dy, blur, color] of [[0.05, 0.07, 0.12, 'rgba(255,255,255,.7)'], [-0.07, -0.13, 0.16, style.dark]]) {
    g.save();
    g.shadowColor = color;
    g.shadowBlur = blur * c;
    g.shadowOffsetX = dx * c + away;
    g.shadowOffsetY = dy * c;
    g.drawImage(mask, -margin - away, -top);
    g.restore();
  }
  if (images.cap) {
    const h = CAP * c;
    const w = (images.cap.width / images.cap.height) * h;
    for (let i = 0; i < walls.length; i++) {
      if (!walls[i].cap) continue;
      const first = walls[i];
      let n = 1;
      while (walls[i + n] && walls[i + n].y === first.y && walls[i + n].x === first.x + n && walls[i + n].cap) n++;
      g.save();
      g.beginPath();
      g.rect(first.x * c, first.y * c, n * c, c);
      g.clip();
      g.translate(first.x * c, first.y * c);
      tile(g, images.cap, w, h, n * c, h, (first.x * 0.9 + first.y * 1.7) * c);
      g.restore();
      i += n - 1;
    }
  }
  g.restore();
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
  fill.addColorStop(0, 'rgba(130,230,255,.24)');
  fill.addColorStop(1, 'rgba(40,150,255,.4)');
  g.fillStyle = fill;
  g.fill(water.body);
  for (const [x0, x1, y] of water.surfaces) {
    const glow = g.createLinearGradient(0, y, 0, y + c * 0.3);
    glow.addColorStop(0, 'rgba(255,255,255,.5)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(x0, y, x1 - x0, c * 0.3);
    g.beginPath();
    g.moveTo(x0, y);
    const step = c / 4;
    for (let x = x0, k = 0; x < x1; x += step, k++) g.quadraticCurveTo(x + step / 2, y + (k % 2 ? -1 : 1) * c * 0.08, x + step, y);
    g.strokeStyle = '#ffffff';
    g.lineWidth = c * 0.09;
    g.stroke();
  }
  // 伸進牆裡的部分擦掉。
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  g.fill(wallShape(s, c, NO_PAD).region);
  g.globalCompositeOperation = 'source-over';
  return true;
}

/**
 * 載入一章的盤面圖片。
 * @param {(name: string) => Promise<HTMLImageElement | null>} load 圖片載入函式。
 * @param {number} chapter 章節編號。
 * @returns {Promise<{wall?: HTMLImageElement, cap?: HTMLImageElement}>} 圖片。
 */
export async function loadBoardArt(load, chapter) {
  const [wall, cap] = await Promise.all([load(`wall-${chapter}`), load(`cap-${chapter}`)]);
  return { wall, cap };
}
