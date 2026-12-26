// 盤面的短效果：推動的灰塵、落地、入水、碎裂、彈起與過關。每個效果只播放一次，播完就移除，不影響操作。

import { T } from './engine.js';
import { img } from './sprites.js';

/** 同時存在的效果圖片上限，避免連續操作時累積。 */
const MAX_PARTICLES = 28;

/** 各種效果的組成：[圖片, 起點 x, 起點 y, 移動 x, 移動 y, 大小, 旋轉角度]，單位為格，以格子中心為原點。 */
const RECIPES = {
  dust: [['dust', -0.18, 0.36, -0.42, -0.1, 0.3, -30], ['dust', 0.18, 0.36, 0.42, -0.1, 0.3, 30]],
  land: [['dust', -0.3, 0.38, -0.42, -0.12, 0.4, -40], ['dust', 0.3, 0.38, 0.42, -0.12, 0.4, 40], ['dust', 0, 0.4, 0, -0.16, 0.26, 20]],
  splash: [['splash', 0, -0.32, 0, -0.18, 0.95, 0], ['drop', -0.2, -0.3, -0.45, -0.55, 0.22, -30], ['drop', 0.2, -0.3, 0.45, -0.5, 0.22, 30], ['drop', 0, -0.35, 0.08, -0.85, 0.18, 0]],
  crumble: [
    ['shard-1', -0.25, -0.2, -0.65, 0.35, 0.42, -160], ['shard-2', 0.25, -0.2, 0.7, 0.3, 0.44, 150], ['shard-3', -0.22, 0.22, -0.4, 0.75, 0.4, -110],
    ['shard-2', 0.22, 0.24, 0.42, 0.8, 0.34, 120], ['shard-1', 0, 0, 0.06, 0.9, 0.3, 200], ['dust', -0.1, 0.1, -0.35, -0.2, 0.6, -20], ['dust', 0.15, 0.1, 0.35, -0.25, 0.55, 30],
  ],
  spring: [['ring', 0, -0.4, 0, -0.35, 1.15, 0], ['sparkle', -0.35, -0.35, -0.35, -0.55, 0.26, 60], ['sparkle', 0.35, -0.35, 0.35, -0.5, 0.26, -60]],
  win: [
    ['sparkle', -0.2, -0.3, -0.95, -0.75, 0.42, 90], ['sparkle', 0.2, -0.3, 0.95, -0.7, 0.42, -90], ['yarn', 0, -0.4, -0.5, -1.15, 0.36, 200], ['yarn', 0, -0.4, 0.55, -1.1, 0.36, -200],
    ['sparkle', 0, -0.4, 0.05, -1.3, 0.34, 45], ['yarn', -0.2, 0, -1.1, 0.05, 0.3, 160], ['yarn', 0.2, 0, 1.1, 0.05, 0.3, -160],
  ],
};

/** 各種效果的長度（毫秒）。 */
const DURATION = { dust: 260, land: 320, splash: 460, crumble: 520, spring: 340, win: 760 };

/**
 * 在盤面的一格播放效果。
 * @param {HTMLElement} layer 效果圖層。
 * @param {keyof typeof RECIPES} kind 效果種類。
 * @param {number} x 橫座標（格）。
 * @param {number} y 縱座標（格）。
 * @param {number} cell 一格的 CSS px。
 */
export function playEffect(layer, kind, x, y, cell) {
  for (const [name, fx, fy, dx, dy, size, turn] of RECIPES[kind]) {
    if (layer.childElementCount >= MAX_PARTICLES) return;
    const px = size * cell;
    const holder = document.createElement('div');
    holder.innerHTML = img(`fx-${name}`);
    const el = holder.firstElementChild;
    el.style.width = el.style.height = `${px}px`;
    layer.appendChild(el);
    const left = (x + 0.5 + fx) * cell - px / 2;
    const top = (y + 0.5 + fy) * cell - px / 2;
    const animation = el.animate(
      [
        { transform: `translate(${left}px, ${top}px) scale(0.45)`, opacity: 1 },
        { transform: `translate(${left + dx * cell * 0.7}px, ${top + dy * cell * 0.7}px) rotate(${turn * 0.7}deg) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${left + dx * cell}px, ${top + dy * cell}px) rotate(${turn}deg) scale(0.75)`, opacity: 0 },
      ],
      { duration: DURATION[kind], easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' },
    );
    animation.finished.then(() => el.remove(), () => el.remove());
  }
}

/**
 * 比較一次操作的各個影格，列出該在何時、哪一格播放哪些效果。
 * @param {object} prev 操作前的狀態。
 * @param {object[]} frames 影格。
 * @param {object} final 最終狀態。
 * @returns {{frame: number, kind: string, x: number, y: number}[]} 效果；frame 為第幾個影格結束時播放（-1 為立即）。
 */
export function effectsFor(prev, frames, final) {
  const out = [];
  const seq = [prev, ...frames];
  if (!frames.length) return out;
  /**
   * 取得某個狀態中一格的地形。
   * @param {object} s 狀態。
   * @param {{x: number, y: number}} p 位置。
   * @returns {number} 地形代碼。
   */
  const at = (s, p) => s.terrain[p.y * s.w + p.x];
  if (prev.objects.some((o, i) => frames[0].objects[i].x !== o.x) && frames[0].player.x !== prev.player.x) out.push({ frame: -1, kind: 'dust', x: prev.player.x, y: prev.player.y });
  /**
   * 沿著一個角色或物件的路徑找出落地與入水。
   * @param {(s: object) => {x: number, y: number}} pick 從狀態取出位置。
   */
  const follow = (pick) => {
    for (let i = 1; i < seq.length; i++) {
      const a = pick(seq[i - 1]);
      const b = pick(seq[i]);
      if (b.y <= a.y) continue;
      if (at(seq[i], b) === T.WATER) {
        if (at(seq[i - 1], a) !== T.WATER) out.push({ frame: i - 1, kind: 'splash', x: b.x, y: b.y });
      } else if (i > 1 && at(seq[i], b) !== T.LADDER && (i === seq.length - 1 || pick(seq[i + 1]).y <= b.y)) {
        out.push({ frame: i - 1, kind: 'land', x: b.x, y: b.y });
      }
    }
  };
  prev.objects.forEach((_, i) => follow((s) => s.objects[i]));
  follow((s) => s.player);
  frames.forEach((f, i) => {
    f.terrain.forEach((t, k) => {
      if (seq[i].terrain[k] === T.CRUMBLE && t !== T.CRUMBLE) out.push({ frame: i, kind: 'crumble', x: k % f.w, y: Math.floor(k / f.w) });
    });
    const p = seq[i].player;
    const under = { x: p.x, y: p.y + 1 };
    if (f.player.y < p.y && under.y < f.h && at(seq[i], under) === T.SPRING) out.push({ frame: i - 1, kind: 'spring', x: under.x, y: under.y });
  });
  if (final.won) out.push({ frame: frames.length - 1, kind: 'win', x: final.player.x, y: final.player.y });
  return out;
}
