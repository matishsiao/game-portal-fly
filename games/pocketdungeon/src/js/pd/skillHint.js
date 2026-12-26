// 「技能還沒用」的判斷（純邏輯）：有沒有可用的技能點、有沒有學會卻沒裝進技能欄的技能，以及出發前是否已經提醒過這一批。畫面由 app.js 顯示。

import { SKILL_MAX, PASSIVE_MAX, classSkills, classPassives, learnedBooks, skillLevel, passiveLevel, passiveUnlocked, skillPoints, earnedPoints, skillSlotCount } from './skills.js';

/**
 * 已獲得但還沒裝進技能欄的主動技能。
 * @param {object} ch 角色。
 * @returns {string[]} 技能代碼。
 */
export function idleSkills(ch) {
  if (!ch.skills) return [];
  return [...classSkills(ch.cls), ...learnedBooks(ch)].filter((id) => skillLevel(ch, id) > 0 && !ch.skills.slots.includes(id));
}

/**
 * 角色目前有什麼技能還沒用。技能點只在真的有技能可以升級或學習時才算；沒裝備的技能只在技能欄還有空格時才算。
 * @param {object} ch 角色。
 * @returns {{points: number, idle: string[], tab: 'active' | 'passive'} | null} 可用的技能點、可以裝上的技能、技能頁應該先看哪個子頁；都用好了時為 null。
 */
export function skillHint(ch) {
  if (!ch.skills) return null;
  const active = [...classSkills(ch.cls), ...learnedBooks(ch)].some((id) => skillLevel(ch, id) > 0 && skillLevel(ch, id) < SKILL_MAX);
  const passive = classPassives(ch.cls).some((id) => passiveUnlocked(ch, id) && passiveLevel(ch, id) < PASSIVE_MAX);
  const points = active || passive ? skillPoints(ch) : 0;
  const empty = ch.skills.slots.slice(0, skillSlotCount(ch)).some((id) => !id || !skillLevel(ch, id));
  const idle = empty ? idleSkills(ch) : [];
  return points || idle.length ? { points, idle, tab: idle.length || active ? 'active' : 'passive' } : null;
}

/**
 * 這次出發前要不要提醒：和上次提醒時相比，得到了新的技能點，或有新的技能還沒裝備。
 * @param {object} ch 角色。
 * @returns {ReturnType<typeof skillHint>} 要提醒的內容；不用提醒時為 null。
 */
export function departHint(ch) {
  const hint = skillHint(ch);
  if (!hint) return null;
  const seen = ch.skills.hint || { earned: 0, idle: [] };
  const fresh = (hint.points > 0 && earnedPoints(ch) > seen.earned) || hint.idle.some((id) => !seen.idle.includes(id));
  return fresh ? hint : null;
}

/**
 * 記下目前這一批已經在出發前提醒過（存在角色資料的 `skills.hint`）。
 * @param {object} ch 角色（會被修改）。
 */
export function markHinted(ch) {
  ch.skills.hint = { earned: earnedPoints(ch), idle: idleSkills(ch) };
}

/**
 * 讀檔時檢查提醒紀錄；格式不對就清掉（只會多提醒一次，不影響角色）。
 * @param {object} skills 角色的技能資料（會被修改）。
 */
export function normalizeHint(skills) {
  const h = skills.hint;
  if (h === undefined) return;
  if (!h || !Number.isInteger(h.earned) || h.earned < 0 || !Array.isArray(h.idle) || !h.idle.every((id) => typeof id === 'string')) delete skills.hint;
}
