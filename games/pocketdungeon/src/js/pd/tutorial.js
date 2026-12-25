// 第一趟探險的三步教學（移動 → 攻擊 → 閃避）：純邏輯，只看探險的狀態判斷每一步是否做到，畫面由 app.js 顯示。

/** 看過紀錄的代碼（與新手提示共用 `pocketdungeon.tips`，「重新顯示新手提示」會一起清除）。 */
export const TUTORIAL_ID = 'tutorial';

/** 移動教學需要走的距離（格）。 */
const MOVE_GOAL = 2;

/**
 * 三個步驟：代碼、標題、觸控與鍵盤的說明，以及要標示的按鈕（元素 id）。
 * @type {{id: string, title: string, touch: string, tap?: string, keys: string, focus: string}[]}
 */
export const TUTORIAL_STEPS = [
  { id: 'move', title: '移動', touch: '按住左下角的搖桿拖曳，走幾步看看', tap: '點一下地面，角色就會走過去', keys: '用方向鍵或 WASD 走幾步看看', focus: 'stick' },
  { id: 'attack', title: '攻擊', touch: '靠近怪物，按住右下角的「攻擊」', keys: '靠近怪物，按住 J 或空白鍵攻擊', focus: 'attack-btn' },
  { id: 'dodge', title: '閃避', touch: '地上出現紅色範圍時要快閃開！按「閃避」翻滾一次', keys: '地上出現紅色範圍時要快閃開！按 K 翻滾一次', focus: 'dodge-btn' },
];

/**
 * 這個角色是否還在第一趟探險（還沒有完成過任何一趟）。
 * @param {object} ch 角色。
 * @returns {boolean} 第一趟時為 true。
 */
export function isFirstRun(ch) {
  return !(ch.stats && ch.stats.runs > 0);
}

/**
 * 是否要顯示教學：第一趟探險的第 1 層，而且還沒看過。
 * @param {object} world 探險。
 * @param {string[]} seen 已看過的提示代碼。
 * @returns {boolean} 要顯示時為 true。
 */
export function needTutorial(world, seen) {
  return isFirstRun(world.ch) && world.floorIndex === 0 && !world.evo && !seen.includes(TUTORIAL_ID);
}

/**
 * 建立教學進度。
 * @param {object} world 探險。
 * @returns {{step: number, x: number, y: number, walked: number}} 進度。
 */
export function createTutorial(world) {
  return { step: 0, x: world.player.x, y: world.player.y, walked: 0 };
}

/**
 * 依探險目前的狀態推進教學（每個時間步呼叫一次）。離開第 1 層就結束。
 * @param {{step: number, x: number, y: number, walked: number}} t 進度（會被修改）。
 * @param {object} world 探險。
 * @returns {boolean} 步驟有變化時為 true；`t.step` 等於步驟數時表示完成。
 */
export function updateTutorial(t, world) {
  if (t.step >= TUTORIAL_STEPS.length) return false;
  if (world.floorIndex > 0) {
    t.step = TUTORIAL_STEPS.length;
    return true;
  }
  const p = world.player;
  const id = TUTORIAL_STEPS[t.step].id;
  let done = false;
  if (id === 'move') {
    t.walked += Math.hypot(p.x - t.x, p.y - t.y);
    t.x = p.x;
    t.y = p.y;
    done = t.walked >= MOVE_GOAL;
  } else if (id === 'attack') done = world.loot.kills > 0 || world.monsters.some((m) => m.hp < m.maxHp);
  else done = p.dodgeT > 0;
  if (done) t.step++;
  return done;
}
