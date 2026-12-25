// 聲波繪製：錄音與播放共用的即時捲動聲波，以及整段錄音的波形與播放位置。

/** 每條聲波的寬度與間距（CSS px）。 */
const BAR = 3;
const GAP = 1;

/**
 * 依裝置像素比調整畫布並清空。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @returns {{g: CanvasRenderingContext2D, w: number, h: number, css: CSSStyleDeclaration}} 繪圖環境與 CSS 尺寸。
 */
function prepare(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const width = Math.round(w * ratio);
  const height = Math.round(h * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h, css: getComputedStyle(canvas) };
}

/**
 * 振幅對應的線條高度；取平方根讓小聲的部分也看得見。
 * @param {number} level 振幅 0～1。
 * @param {number} h 畫布高度。
 * @returns {number} 高度（CSS px）。
 */
const barHeight = (level, h) => Math.max(2, Math.sqrt(Math.min(1, level)) * (h - 8));

/**
 * 繪製即時聲波：最新的在右邊。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {number[]} levels 逐段振幅，由舊到新。
 */
export function drawLive(canvas, levels) {
  const { g, w, h, css } = prepare(canvas);
  g.fillStyle = css.getPropertyValue('--line');
  g.fillRect(0, h / 2 - 0.5, w, 1);
  g.fillStyle = css.getPropertyValue('--wave');
  let x = w - BAR;
  for (let i = levels.length - 1; i >= 0 && x > -BAR; i--, x -= BAR + GAP) {
    const bar = barHeight(levels[i], h);
    g.fillRect(x, (h - bar) / 2, BAR, bar);
  }
}

/**
 * 繪製整段錄音的波形，已播放的部分以主色顯示。
 * @param {HTMLCanvasElement} canvas 畫布。
 * @param {number[]} peaks 波形。
 * @param {number} progress 播放進度 0～1。
 */
export function drawOverview(canvas, peaks, progress) {
  const { g, w, h, css } = prepare(canvas);
  const count = Math.max(1, Math.floor(w / (BAR + GAP)));
  const played = css.getPropertyValue('--wave');
  const rest = css.getPropertyValue('--wave-rest');
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * peaks.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / count));
    const bar = barHeight(Math.max(0, ...peaks.slice(from, to)), h);
    g.fillStyle = (i + 0.5) / count <= progress ? played : rest;
    g.fillRect(i * (BAR + GAP), (h - bar) / 2, BAR, bar);
  }
  g.fillStyle = css.getPropertyValue('--text');
  g.fillRect(Math.min(w - 2, progress * w), 0, 2, h);
}

/** 即時聲波最多保留的段數（超過畫面寬度的部分不需要）。 */
export const LIVE_LIMIT = 600;
