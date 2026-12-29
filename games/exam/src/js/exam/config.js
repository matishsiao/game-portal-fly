// 評量闖關的設定：遊戲名稱、題數、分關與獎勵累計的數值都集中在這裡。

/** 遊戲名稱；建置時填入 index.html 與 manifest.webmanifest（大廳與口袋地城另外註冊，tests 檢查一致）。 */
export const GAME_TITLE = '評量闖關';

/** 可選的題數。 */
export const SIZES = [8, 16, 24, 32];

/** 至少幾題才能開始一份評量。 */
export const MIN_SIZE = 5;

/** 錯題複習至少幾題、最多幾題。 */
export const REVIEW_SIZE = { min: 3, max: 16 };

/** 每關最少、最多幾題，以及分關時每關大約幾題（範圍題目不足或全是閱讀題組時可能少於最少題數）。 */
export const STAGE = { min: 5, max: 8, about: 6 };

/** 排順序題與分類題合計最多佔幾分之幾。 */
export const INTERACTIVE_SHARE = 1 / 3;

/** 每 8 題可以主動看幾次解題重點。 */
export const HINTS_PER_8 = 4;

/** 填數字題答錯幾次後可以看答案。 */
export const REVEAL_AFTER = 3;

/** 模擬考計時：每題的時間與延長一次的時間（毫秒）。 */
export const MOCK_TIME = { perQuestion: 60 * 1000, extend: 5 * 60 * 1000 };

/** 獎勵累計幾題判定一次。 */
export const JUDGE_SIZE = 10;

/** 家長頁最多保留幾份評量。 */
export const HISTORY_LIMIT = 50;

/** 模式的顯示名稱。 */
export const MODE_LABEL = { quest: '闖關', mock: '模擬考', review: '錯題複習' };
