// 錯題複習（純邏輯）：複習盒的升降與下次複習日期，間隔與自然探險相同；只收答錯過或看過解題重點的題目。

/** 各複習盒的間隔（天）；第 0 盒為不在複習中。 */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30];

/** 最高的複習盒。 */
export const MAX_BOX = BOX_DAYS.length - 1;

/**
 * 把本機時間轉成 `YYYY-MM-DD`。
 * @param {Date} [d] 時間；預設為現在。
 * @returns {string} 日期字串。
 */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 日期加上天數。
 * @param {string} day `YYYY-MM-DD`。
 * @param {number} days 天數。
 * @returns {string} 新的日期字串。
 */
export function addDays(day, days) {
  const [y, m, d] = day.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + days));
}

/**
 * 題目是否到期要複習；到期日比最長間隔還遠（裝置時間被往回調）時也視為到期。
 * @param {{review?: boolean, due?: string | null} | undefined} r 題目紀錄。
 * @param {string} today 今天 `YYYY-MM-DD`。
 * @returns {boolean} 到期時為 true。
 */
export function isDue(r, today) {
  return !!r && r.review === true && typeof r.due === 'string' && (r.due <= today || r.due > addDays(today, BOX_DAYS[MAX_BOX]));
}

/**
 * 依第一次作答的結果更新複習狀態。
 * @param {{review: boolean, box: number, due: string | null}} r 原本的紀錄。
 * @param {boolean} clean 是否第一次就答對而且沒看解題重點。
 * @param {string} today 今天 `YYYY-MM-DD`。
 * @returns {{review: boolean, box: number, due: string | null}} 新的複習狀態。
 */
export function nextReview(r, clean, today) {
  if (!clean) return { review: true, box: 1, due: addDays(today, BOX_DAYS[1]) };
  // 沒有錯過的題目不進入複習；還沒到期就答對時維持原本的日期。
  if (!isDue(r, today)) return { review: r.review, box: r.box, due: r.due };
  if (r.box >= MAX_BOX) return { review: false, box: 0, due: null };
  return { review: true, box: r.box + 1, due: addDays(today, BOX_DAYS[r.box + 1]) };
}
