// 學習獎勵共用模組（正本在大廳 src/，學習遊戲與口袋地城各放一份逐字相同的複本）：
// 達標判定、同一題只算第一次、累計幾盤再判定、每日入場卷、今日複習加給與首次過關禮包都在這裡計算，數值集中在 LEARN_REWARD。

/**
 * 學習獎勵的設定。要調整獎勵只改這裡，再複製到所有遊戲（根目錄 npm test 會檢查複本一致）。
 * passRate：第一次作答答對率達到這個比例才有獎勵；
 * dailyTickets：每天第 1、2、3… 個達標局各給幾張入場卷（所有學習遊戲合計，總和就是每日上限）；
 * reviewGold：每天第一次完成「今日複習」的金幣（乘上角色目前進度的入場卷等級 1～5），不給入場卷；
 * sets：一盤題數太少、亂猜也容易達標的難度，改為累計幾盤（boards）再判定一次，達標比例同樣是 passRate。
 *   by 為 `board` 時以盤為單位（一盤全部第一次就答對得 1 顆星），為 `item` 時把這幾盤的題目合計。
 */
export const LEARN_REWARD = {
  passRate: 0.6,
  dailyTickets: [1, 1, 1],
  reviewGold: 50,
  sets: { crossmath: { easy: { boards: 5, by: 'board' }, medium: { boards: 2, by: 'item' } } },
};

/** 每日入場卷上限（張）。 */
export const DAILY_TICKET_MAX = LEARN_REWARD.dailyTickets.reduce((a, b) => a + b, 0);

/** 改版前每日練習一筆（`daily:日期`）的入場卷張數；已寫入的紀錄照舊可以領。 */
const LEGACY_DAILY_TICKETS = 3;

/** 獲得紀錄的共用鍵（學習遊戲寫入，口袋地城讀取後發放）。 */
export const REWARD_KEY = 'games.rewards';

/** 獲得紀錄最多保留的筆數。 */
const REWARD_LIMIT = 1000;

/** 難度代碼對應的禮包等級與名稱。 */
const REWARD_TIER = { easy: [1, '簡單'], medium: [2, '中等'], hard: [3, '困難'], expert: [4, '專家'] };

/** 每日紀錄的代碼：`daily:日期`（改版前）、`daily:日期:n`（第 n 個達標局）、`daily:日期:review`（今日複習）。 */
const DAILY_ID = /^daily:(\d{4}-\d{2}-\d{2})(?::([1-9]\d?|review))?$/;

/**
 * 本機日期。
 * @param {Date} [now=new Date()] 時間。
 * @returns {string} 例如「2026-12-25」。
 */
export function rewardDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * 是否達標：第一次作答答對率達到 passRate。沒有題數（或沒有傳入）時一律不達標。
 * @param {{correct: number, total: number} | undefined} score 第一次就答對的題數與總題數。
 * @returns {boolean} 達標時為 true。
 */
export function isPass(score) {
  return !!score && score.total > 0 && score.correct / score.total >= LEARN_REWARD.passRate - 1e-9;
}

// ---------- 同一題只算第一次作答 ----------

/** 一題的作答結果等級：答錯或看過答案、看過解題重點後第一次就答對、第一次就答對。同一題多次作答以最低的一次計分。 */
export const TRY = { MISS: 0, HINT: 1, CLEAN: 2 };

/**
 * 某個遊戲「今天作答過的題目」的儲存鍵，內容為 `{ day, items: { 題目 id: 等級 } }`。
 * @param {string} game 遊戲目錄。
 * @returns {string} 儲存鍵。
 */
export const triesKey = (game) => `${game}.tries`;

/**
 * 題目取自其他學習遊戲的遊戲 → 來源遊戲。題目 id 為「<來源>:<原題 id>」；兩邊今天作答過的題目互相讀取，
 * 同一題不能在兩款遊戲各換一次獎勵。只讀取對方的紀錄，各遊戲仍只寫自己的鍵。
 */
export const SHARED_QUESTIONS = { exam: ['science', 'social'] };

/**
 * 讀取某個遊戲自己的作答紀錄；不是今天的紀錄或資料損毀時視為空白。
 * @param {{read: (key: string) => any}} io 讀寫函式。
 * @param {string} game 遊戲目錄。
 * @param {Date} now 時間。
 * @returns {Record<string, number>} 題目 id → 等級（見 TRY）。
 */
function ownTries(io, game, now) {
  const data = io.read(triesKey(game));
  if (!data || data.day !== rewardDay(now) || !data.items || typeof data.items !== 'object') return {};
  return Object.fromEntries(Object.entries(data.items).filter(([, level]) => Object.values(TRY).includes(level)));
}

/**
 * 讀取今天作答過的題目，包含在共用題目的其他遊戲（見 SHARED_QUESTIONS）作答的；同一題取最低的等級。
 * @param {{read: (key: string) => any}} io 讀寫函式。
 * @param {string} game 遊戲目錄。
 * @param {Date} [now=new Date()] 時間。
 * @returns {Record<string, number>} 題目 id → 等級（見 TRY）。
 */
export function loadTries(io, game, now = new Date()) {
  const out = ownTries(io, game, now);
  // 併入一題；id 為這個遊戲使用的題目 id。
  const merge = (id, level) => {
    out[id] = Math.min(level, out[id] ?? level);
  };
  for (const [reader, sources] of Object.entries(SHARED_QUESTIONS)) {
    for (const source of sources) {
      const prefix = `${source}:`;
      if (game === reader) for (const [id, level] of Object.entries(ownTries(io, source, now))) merge(prefix + id, level);
      if (game === source) for (const [id, level] of Object.entries(ownTries(io, reader, now))) if (id.startsWith(prefix)) merge(id.slice(prefix.length), level);
    }
  }
  return out;
}

/**
 * 記下已經有結果的題目（每次存檔時呼叫），重開、離開或重新整理都不會消失。只會往低的等級改，隔天重新計算。
 * @param {{read: (key: string) => any, write: (key: string, value: any) => void}} io 讀寫函式。
 * @param {string} game 遊戲目錄。
 * @param {{id: string, level: number}[]} tries 這一局已有結果的題目（各遊戲 game.js 的 triesOf）。
 * @param {Date} [now=new Date()] 時間。
 */
export function noteTries(io, game, tries, now = new Date()) {
  const items = ownTries(io, game, now);
  const changed = tries.filter(({ id, level }) => !(items[id] <= level));
  if (!changed.length) return;
  for (const { id, level } of changed) items[id] = Math.min(level, items[id] ?? level);
  io.write(triesKey(game), { day: rewardDay(now), items });
}

/**
 * 一局的成績：每題以這一局與今天之前作答中最低的等級計算，今天答錯過、看過答案或已經換過獎勵的題目不算答對。
 * @param {{read: (key: string) => any}} io 讀寫函式。
 * @param {string} game 遊戲目錄。
 * @param {{id: string, level: number, skip?: boolean}[]} tries 這一局所有題目；skip 為不列入計算的題目（必然會對）。
 * @param {Date} [now=new Date()] 時間。
 * @returns {{correct: number, total: number, repeat: number, ids: string[]}} 答對數、總數、因為今天已作答過而降級的題數與所有題目 id。
 */
export function scoreTries(io, game, tries, now = new Date()) {
  const items = loadTries(io, game, now);
  const counted = tries.filter((t) => !t.skip).map((t) => ({ own: t.level, level: Math.min(t.level, items[t.id] ?? t.level) }));
  return {
    correct: counted.filter((t) => t.level > TRY.MISS).length,
    total: counted.length,
    repeat: counted.filter((t) => t.level < t.own).length,
    ids: tries.map((t) => t.id),
  };
}

// ---------- 累計幾盤再判定 ----------

/**
 * 某個遊戲「累計中的盤」的儲存鍵，內容為 `{ 難度代碼: [{ correct, total, clean, dropped? }] }`。
 * @param {string} game 遊戲目錄。
 * @returns {string} 儲存鍵。
 */
export const setKey = (game) => `${game}.set`;

/**
 * 把一盤的成績加入累計，盤數足夠（或已經確定達標、確定無法達標）時結算並重新開始累計。
 * @param {{read: (key: string) => any, write: (key: string, value: any) => void}} io 讀寫函式。
 * @param {string} game 遊戲目錄。
 * @param {string} difficulty 難度代碼。
 * @param {{correct: number, total: number}} score 這一盤的成績。
 * @param {boolean} clean 這一盤是否沒用提示。
 * @param {boolean} [dropped=false] 是否為沒玩完就換掉的盤：以盤為單位時仍算一盤（得不到星），以題合計時只加入答錯的題數、不算一盤。
 * @returns {{done: boolean, by: string, boards: number, need: number, played: number, stars: number, clean: boolean, last: object, score: {correct: number, total: number}} | null}
 *   累計結果；score 為判定達標用的成績，clean 為累計的每一盤都沒用提示。這個難度不必累計時為 null。
 */
export function addToSet(io, game, difficulty, score, clean, dropped = false) {
  const cfg = (LEARN_REWARD.sets[game] || {})[difficulty];
  if (!cfg) return null;
  const raw = io.read(setKey(game));
  const all = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const ok = (b) => b && Number.isInteger(b.correct) && Number.isInteger(b.total) && b.correct >= 0 && b.total >= b.correct;
  const list = [...(Array.isArray(all[difficulty]) ? all[difficulty].filter(ok) : []), { correct: score.correct, total: score.total, clean, ...(dropped ? { dropped } : {}) }];
  const need = Math.ceil(cfg.boards * LEARN_REWARD.passRate - 1e-9);
  const stars = list.filter((b) => b.total > 0 && b.correct === b.total).length;
  const byBoard = cfg.by === 'board';
  const played = byBoard ? list.length : list.filter((b) => !b.dropped).length;
  const done = played >= cfg.boards || (byBoard && (stars >= need || stars + cfg.boards - played < need));
  io.write(setKey(game), { ...all, [difficulty]: done ? [] : list });
  // 加總某個欄位。
  const sum = (key) => list.reduce((n, b) => n + b[key], 0);
  const total = byBoard ? { correct: stars, total: cfg.boards } : { correct: sum('correct'), total: sum('total') };
  return { done, by: cfg.by, boards: cfg.boards, need, played, stars, clean: list.every((b) => b.clean === true), last: score, score: total };
}

/**
 * 更新某個難度的達標統計，並判斷是否第一次達標過關、第一次達標全對。必須在 completed、noHint 累加之前呼叫。
 * 改版前的統計沒有 passed、passedNoHint：把已完成的局數視為達標，之前拿過的獎勵不受影響。
 * @param {{completed: number, noHint: number, passed?: number, passedNoHint?: number}} entry 這個難度的統計（會被修改）。
 * @param {boolean} pass 這一局是否達標。
 * @param {boolean} perfect 這一局是否全對（或沒用提示）。
 * @returns {{firstClear: boolean, firstPerfect: boolean}} 是否第一次。
 */
export function countPass(entry, pass, perfect) {
  const before = passCount(entry);
  const firstClear = pass && before.passed === 0;
  const firstPerfect = pass && perfect && before.passedNoHint === 0;
  entry.passed = before.passed + (pass ? 1 : 0);
  entry.passedNoHint = before.passedNoHint + (pass && perfect ? 1 : 0);
  return { firstClear, firstPerfect };
}

/**
 * 某個難度達標過關與達標全對的次數；改版前的統計以完成次數代替。
 * @param {object} entry 這個難度的統計。
 * @returns {{passed: number, passedNoHint: number}} 次數。
 */
export function passCount(entry) {
  // 沒有欄位時用改版前的次數。
  const read = (value, fallback) => (Number.isFinite(value) && value >= 0 ? value : Math.max(0, Number(fallback) || 0));
  return { passed: read(entry.passed, entry.completed), passedNoHint: read(entry.passedNoHint, entry.noHint) };
}

/**
 * 解析每日紀錄的代碼。
 * @param {string} id 紀錄代碼。
 * @returns {{day: string, kind: 'legacy' | 'round' | 'review'} | null} 日期與種類；不是每日紀錄時為 null。
 */
export function parseDaily(id) {
  const m = DAILY_ID.exec(String(id));
  if (!m) return null;
  return { day: m[1], kind: m[2] === undefined ? 'legacy' : m[2] === 'review' ? 'review' : 'round' };
}

/**
 * 某一天每日入場卷的進度（大廳與完成畫面顯示用）。
 * @param {any} list `games.rewards` 的內容。
 * @param {string} [day=rewardDay()] 日期。
 * @returns {{rounds: number, max: number, review: boolean}} 已達標的局數、每天有獎勵的局數、是否已拿今日複習加給。
 */
export function dailyProgress(list, day = rewardDay()) {
  const max = LEARN_REWARD.dailyTickets.length;
  const kinds = (Array.isArray(list) ? list : []).map((r) => r && parseDaily(r.id)).filter((d) => d && d.day === day).map((d) => d.kind);
  // 改版前的一筆就是當天全部的入場卷，當天不再另外給。
  const rounds = kinds.includes('legacy') ? max : Math.min(max, kinds.filter((k) => k === 'round').length);
  return { rounds, max, review: kinds.includes('review') };
}

/**
 * 計算每日紀錄各可以領幾張入場卷：同一天合計不超過每日上限（新舊版本的遊戲同一天混用時也一樣）。
 * @param {{id: string, tickets?: number}[]} records 獲得紀錄（其他種類會被忽略）。
 * @returns {Map<string, number>} 紀錄代碼 → 入場卷張數（今日複習為 0）。
 */
export function dailyTickets(records) {
  const out = new Map();
  const used = {};
  const rows = records.map((r) => ({ r, d: parseDaily(r.id) })).filter((x) => x.d);
  // 先算逐局的紀錄，改版前的一筆補足剩下的張數。
  for (const { r, d } of [...rows.filter((x) => x.d.kind !== 'legacy'), ...rows.filter((x) => x.d.kind === 'legacy')]) {
    if (out.has(r.id)) continue;
    const cap = Math.max(DAILY_TICKET_MAX, LEGACY_DAILY_TICKETS) - (used[d.day] || 0);
    const want = d.kind === 'review' ? 0 : d.kind === 'legacy' ? LEGACY_DAILY_TICKETS : Number.isInteger(r.tickets) && r.tickets > 0 ? r.tickets : 1;
    const n = Math.max(0, Math.min(cap, want));
    used[d.day] = (used[d.day] || 0) + n;
    out.set(r.id, n);
  }
  return out;
}

/**
 * 發放一局的獎勵：第一次過關與第一次全對的禮包、每日入場卷、今日複習加給；沒達標時什麼都不給。
 * 只附加紀錄，同一個 id 只寫入一次，不修改既有紀錄。
 * 達標後把這一局的題目（score.ids）記為今天已換過獎勵，同一天再出現時不重複計分。
 * @param {{read: (key: string) => any, write: (key: string, value: any) => void}} io 讀寫共用鍵的函式。
 * @param {{game: string, difficulty: string, score?: {correct: number, total: number, repeat?: number, ids?: string[]}, set?: object | null, firstClear?: boolean, firstPerfect?: boolean, perfectNote?: string, round?: boolean, review?: boolean, now?: Date}} info
 *   遊戲、難度、第一次作答的成績、累計結果（addToSet，還沒結算時不發放）、是否第一次、全對的說明、是否計入每日入場卷（預設 true）、是否為今日複習、時間。
 * @returns {{pass: boolean, score: {correct: number, total: number}, rewards: string[], today: {rounds: number, max: number, review: boolean}, round: boolean}} 是否達標、這次新得到的獎勵說明與今天的進度。
 */
export function grantRewards(io, { game, difficulty, score = { correct: 0, total: 0 }, set = null, firstClear, firstPerfect, perfectNote = '沒用提示', round = true, review = false, now = new Date() }) {
  const pass = isPass(score) && (!set || set.done);
  const raw = io.read(REWARD_KEY);
  const list = Array.isArray(raw) ? raw : [];
  const day = rewardDay(now);
  const rewards = [];
  if (pass) {
    const [tier, name] = REWARD_TIER[difficulty] || [1, difficulty];
    const before = list.length;
    // 附加一筆紀錄（同一個 id 已存在時略過）。
    const add = (id, type, level, label, extra) => {
      if (list.some((r) => r && r.id === id)) return false;
      list.push({ id, game, type, tier: Math.min(5, level), label, at: now.getTime(), ...extra });
      return true;
    };
    if (firstClear && add(`${game}:${difficulty}:clear`, 'clear', tier, `${name} 第一次過關`)) rewards.push(`${name} 第一次過關禮包`);
    if (firstPerfect && add(`${game}:${difficulty}:perfect`, 'perfect', tier + 1, `${name} 第一次全對（${perfectNote}）`)) rewards.push(`${name} 第一次全對禮包`);
    const { rounds, max } = dailyProgress(list, day);
    if (round && rounds < max) {
      const tickets = LEARN_REWARD.dailyTickets[rounds];
      if (add(`daily:${day}:${rounds + 1}`, 'daily', 1, `今天第 ${rounds + 1} 局達標（${name}）`, { tickets })) rewards.push(`入場卷 ${tickets} 張（今天第 ${rounds + 1}／${max} 局）`);
    }
    if (review && add(`daily:${day}:review`, 'daily', 1, '完成今日複習', { gold: LEARN_REWARD.reviewGold })) rewards.push('今日複習金幣');
    if (list.length > before) io.write(REWARD_KEY, list.slice(-REWARD_LIMIT));
    noteTries(io, game, (score.ids || []).map((id) => ({ id, level: TRY.MISS })), now);
  }
  return { pass, score, set, rewards, today: dailyProgress(list, day), round };
}

/**
 * 完成畫面中累計幾盤的進度說明。
 * @param {ReturnType<typeof addToSet>} set 累計結果。
 * @returns {string} 固定文字與數字。
 */
function setLine(set) {
  const { last, played, boards, need, stars, score } = set;
  const now = `這一盤第一次就答對 ${last.correct}／${last.total}`;
  if (set.by === 'board') return `${now}${last.total > 0 && last.correct === last.total ? '，得到 1 顆星' : ''}。<br>第 ${played}／${boards} 盤：${'⭐'.repeat(stars)}${'☆'.repeat(Math.max(0, need - stars))}`;
  return `${now}。<br>第 ${played}／${boards} 盤，合計 ${score.correct}／${score.total}`;
}

/**
 * 完成畫面的獎勵說明：第一次作答答對率、這次得到的獎勵；沒達標時鼓勵再試一局。內容都是固定文字與數字，可直接放進 HTML。
 * @param {ReturnType<typeof grantRewards>} result 發放結果。
 * @returns {string} HTML。
 */
export function rewardHtml({ pass, score, set, rewards, today, round }) {
  const rate = score.total ? Math.floor((score.correct / score.total) * 100) : 0;
  const percent = Math.round(LEARN_REWARD.passRate * 100);
  const line = set ? setLine(set) : `第一次就答對 ${score.correct}／${score.total}（${rate}%）`;
  if (set && !set.done) {
    const goal = set.by === 'board' ? `${set.boards} 盤內集滿 ${set.need} 顆星就達標` : `${set.boards} 盤合計達到 ${percent}% 就達標`;
    return `<p class="reward-got miss">${line}<br>${goal}，再玩一盤吧！</p>`;
  }
  if (!pass) {
    const goal = set && set.by === 'board' ? `這次沒有集滿 ${set.need} 顆星，下一盤重新開始收集` : `達到 ${percent}% 就能拿口袋地城獎勵`;
    const repeat = score.repeat ? `有 ${score.repeat} 題今天已經作答過，不重複計分，換沒做過的題目` : '';
    return `<p class="reward-got miss">${line}。${goal}，${repeat}再試一局吧！</p>`;
  }
  if (rewards.length) return `<p class="reward-got">${line}，達標！<br>🎁 獲得口袋地城獎勵：${rewards.join('、')}</p>`;
  return `<p class="reward-got">${line}，達標！${round && today.rounds >= today.max ? '今天的入場卷都拿到了，明天再來。' : ''}</p>`;
}
