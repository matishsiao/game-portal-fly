// 原創圖片素材的名稱與載入：圖片都在 img/（由 scripts/make-art.mjs 從 design/ 的設計圖產生）。

/** 滾滾在盤面上會用到的姿勢。 */
export const POSES = ['idle', 'step-a', 'step-b', 'push', 'fall', 'land', 'win', 'dizzy', 'climb'];

/** 各姿勢髮髻晃動時的轉軸（畫面框的百分比 [x, y]），由 make-art.mjs 印出的數值而來。 */
export const BUN_ORIGIN = {
  idle: [49, 37], 'step-a': [45, 40], 'step-b': [42, 41], push: [34, 52], fall: [45, 35],
  land: [48, 56], win: [46, 36], dizzy: [63, 53], climb: [51, 37],
};

/** 物件代碼對應的圖片。 */
export const OBJECT_IMAGE = { B: 'box', S: 'stone', I: 'ice', O: 'balloon' };

/** 盤面會用到、進入關卡前先解碼的圖片。 */
const BOARD_IMAGES = [
  ...POSES.flatMap((p) => [`body-${p}`, `bun-${p}`]),
  ...Object.values(OBJECT_IMAGE),
  'ladder', 'goal', 'crumble', 'spring',
  'fx-dust', 'fx-splash', 'fx-drop', 'fx-shard-1', 'fx-shard-2', 'fx-shard-3', 'fx-sparkle', 'fx-yarn', 'fx-ring',
];

const cache = new Map();

/**
 * 圖片標記。圖片只是裝飾或另有文字說明，所以 alt 一律留空。
 * @param {string} name 圖片名稱（不含副檔名）。
 * @param {string} [className=''] 樣式類別。
 * @returns {string} HTML。
 */
export function img(name, className = '') {
  return `<img src="img/${name}.webp" alt="" draggable="false" decoding="sync"${className ? ` class="${className}"` : ''}>`;
}

/**
 * 載入並解碼一張圖片；同一張只載入一次，失敗時回傳 null，讓畫面以底色繼續運作。
 * @param {string} name 圖片名稱。
 * @returns {Promise<HTMLImageElement | null>} 圖片。
 */
export function loadImage(name) {
  if (!cache.has(name)) {
    const el = new Image();
    el.src = `img/${name}.webp`;
    cache.set(name, el.decode().then(() => el, () => {
      cache.delete(name);
      return null;
    }));
  }
  return cache.get(name);
}

/** 先解碼盤面圖片，讓第一次換姿勢或播放效果時不會停頓。 */
export function preloadBoardImages() {
  BOARD_IMAGES.forEach(loadImage);
}
