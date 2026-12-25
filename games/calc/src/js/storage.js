// 計算機的本機儲存：設定與計算紀錄，鍵一律以 calc. 開頭。

const HISTORY_KEY = 'calc.history';
/** 計算紀錄最多保留的筆數。 */
export const HISTORY_LIMIT = 50;

/**
 * 讀取計算紀錄，略過格式不符的資料。
 * @returns {{expr: string, result: string}[]} 由新到舊的紀錄。
 */
export function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (!Array.isArray(list)) return [];
    return list.filter((r) => r && typeof r.expr === 'string' && typeof r.result === 'string').slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

/**
 * 儲存計算紀錄；無法儲存時忽略。
 * @param {{expr: string, result: string}[]} list 由新到舊的紀錄。
 */
export function saveHistory(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_LIMIT)));
  } catch {
    // 忽略：紀錄只保留到關閉頁面。
  }
}
