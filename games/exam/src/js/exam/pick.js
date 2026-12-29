// 組卷（純函式）：依勾選的範圍輪流挑題，避開今天答過的題目，再分成每關 5～8 題；閱讀題組整組放在同一關。

import { INTERACTIVE_SHARE, REVIEW_SIZE, STAGE } from './config.js';
import { isDue } from './srs.js';

/**
 * 以亂數打亂陣列（Fisher–Yates），回傳新陣列。
 * @template T
 * @param {T[]} list 原陣列。
 * @param {() => number} rng 亂數產生器。
 * @returns {T[]} 打亂後的新陣列。
 */
export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 把題目分成一起出的組：同一篇短文的題目一組，其他每題一組。
 * @param {object[]} questions 題目。
 * @returns {object[][]} 各組題目。
 */
function bundlesOf(questions) {
  const groups = new Map();
  for (const q of questions) {
    const key = q.passage ? `${q.subjectId}/${q.passage}` : q.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }
  return [...groups.values()];
}

/**
 * 各關的題數。
 * @param {number} total 總題數。
 * @returns {number[]} 每關題數，前面的關卡最多比後面多 1 題。
 */
export function stageSizes(total) {
  const count = total <= STAGE.max ? 1 : Math.max(Math.ceil(total / STAGE.max), Math.round(total / STAGE.about));
  return Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));
}

/** 題目深淺的先後（數學題庫的 `depth`）；沒有標的題目不影響順序。 */
const DEPTH = { basic: 0, apply: 1, challenge: 2 };

/**
 * 一組題目的深淺；閱讀題組取平均。
 * @param {object[]} bundle 一起出的題目。
 * @returns {number} 0 基本、1 應用、2 較難；沒有標深淺時為 0。
 */
const depthOf = (bundle) => bundle.reduce((sum, q) => sum + (DEPTH[q.depth] || 0), 0) / bundle.length;

/**
 * 把挑好的組排進各關：題組先放，由最後一關往前，一關一篇；單題由前往後補滿，有標深淺的由基本排到較難。
 * @param {object[][]} bundles 挑好的組。
 * @param {() => number} rng 亂數產生器。
 * @returns {{ids: string[], stages: number[]}} 依出題順序的題目 id 與各關題數。
 */
function arrange(bundles, rng) {
  const sizes = stageSizes(bundles.reduce((n, b) => n + b.length, 0));
  const stages = sizes.map((size) => ({ room: size, bundles: [] }));
  for (const bundle of shuffle(bundles, rng).sort((a, b) => b.length - a.length || depthOf(a) - depthOf(b))) {
    const free = stages.filter((s) => !s.bundles.length && s.room >= bundle.length);
    const spot = bundle.length > 1 ? free.at(-1) || stages.reduce((a, b) => (b.room > a.room ? b : a)) : stages.find((s) => s.room > 0) || stages[0];
    spot.bundles.push(bundle);
    spot.room -= bundle.length;
  }
  const filled = [];
  for (const stage of stages.filter((s) => s.bundles.length)) {
    const list = shuffle(stage.bundles, rng).sort((a, b) => depthOf(a) - depthOf(b)).flat();
    // 全是題組時可能剩下很短的關卡，和前一關合併。
    if (filled.length && list.length < STAGE.min && filled.at(-1).length + list.length <= STAGE.max) filled.at(-1).push(...list);
    else filled.push(list);
  }
  return { ids: filled.flat().map((q) => q.id), stages: filled.map((s) => s.length) };
}

/**
 * 組一份評量。
 * @param {object} options 選項。
 * @param {object[]} options.questions 勾選範圍內的題目。
 * @param {number} options.size 想要的題數。
 * @param {Record<string, object>} [options.record] 題目紀錄。
 * @param {string} options.today 今天 `YYYY-MM-DD`。
 * @param {Iterable<string>} [options.tried] 今天作答過的題目 id，題目足夠時不出。
 * @param {() => number} [options.rng] 亂數產生器。
 * @returns {{ids: string[], stages: number[]}} 題目 id（依出題順序）與各關題數；題目不足時有幾題出幾題。
 */
export function pickExam({ questions, size, record = {}, today, tried = [], rng = Math.random }) {
  const done = new Set(tried);
  /**
   * 一題的優先順序（數字小的先出）。
   * @param {object} q 題目。
   * @returns {[number, string | number]} 類別與次要排序值。
   */
  const rank = (q) => {
    const r = record[q.id] || {};
    if (isDue(r, today)) return [0, r.due];
    if (r.review) return [1, r.last || 0];
    return [r.seen ? 3 : 2, r.last || 0];
  };
  /** 各範圍依優先順序排好的組。 */
  const scopes = new Map();
  for (const bundle of shuffle(bundlesOf(questions), rng)) {
    const { scope } = bundle[0];
    if (!scopes.has(scope)) scopes.set(scope, { count: 0, list: [], reading: false });
    if (bundle.length > 1) scopes.get(scope).reading = true;
    const best = bundle.map(rank).sort((a, b) => a[0] - b[0])[0];
    scopes.get(scope).list.push({ bundle, rank: best, tried: bundle.some((q) => done.has(q.id)) });
  }
  for (const s of scopes.values()) s.list.sort((a, b) => a.rank[0] - b.rank[0] || (a.rank[1] < b.rank[1] ? -1 : a.rank[1] > b.rank[1] ? 1 : 0));
  // 勾選了閱讀題組的範圍時先放一篇，題數少（8 題）也一定讀得到短文，其餘的題數再分給其他範圍。
  const order = [...scopes.values()].sort((a, b) => b.reading - a.reading);
  const picked = [];
  /** 各知識重點已經出了幾題。 */
  const cards = new Map();
  let total = 0;
  let interactive = 0;
  const maxInteractive = Math.floor(size * INTERACTIVE_SHARE);
  // 先用今天沒答過的題目，全部用完才用答過的。
  for (const allowTried of [false, true]) {
    for (;;) {
      /** 目前可以放進去的組。 */
      const usable = (s) => s.list.filter((x) => (allowTried || !x.tried) && x.bundle.length <= size - total);
      // 題數最少的範圍先挑，讓各範圍的題數最多差 1。
      const scope = order.filter((s) => usable(s).length).sort((a, b) => a.count - b.count)[0];
      if (!scope || total >= size) break;
      const list = usable(scope);
      /** 放進這一組後，排序與分類題是否仍在上限內。 */
      const typeOk = ({ bundle }) => bundle.length > 1 || (bundle[0].type !== 'order' && bundle[0].type !== 'sort') || interactive < maxInteractive;
      /** 這一組的知識重點是否還沒出過；到期或答錯過的題目要優先練，不受此限。 */
      const cardOk = ({ bundle, rank: [kind] }) => bundle.length > 1 || kind <= 1 || !cards.has(bundle[0].card);
      /** 出得最少的知識重點；同樣少時維持優先順序。 */
      const rarest = (from) => from.reduce((a, b) => ((cards.get(b.bundle[0].card) || 0) < (cards.get(a.bundle[0].card) || 0) ? b : a), from[0]);
      // 題目不夠時先放寬「同一重點不重複」（改挑出得最少的重點），最後才放寬題型的上限。
      const chosen = list.find((x) => typeOk(x) && cardOk(x)) || rarest(list.filter(typeOk)) || rarest(list);
      scope.list.splice(scope.list.indexOf(chosen), 1);
      scope.count += chosen.bundle.length;
      total += chosen.bundle.length;
      picked.push(chosen.bundle);
      for (const q of chosen.bundle) {
        cards.set(q.card, (cards.get(q.card) || 0) + 1);
        if (q.type === 'order' || q.type === 'sort') interactive++;
      }
    }
  }
  return arrange(picked, rng);
}

/**
 * 到期的錯題，到期最久的在前。
 * @param {object[]} questions 所有題目。
 * @param {Record<string, object>} record 題目紀錄。
 * @param {string} today 今天 `YYYY-MM-DD`。
 * @returns {object[]} 題目。
 */
export function dueQuestions(questions, record, today) {
  return questions.filter((q) => isDue(record[q.id], today)).sort((a, b) => (record[a.id].due < record[b.id].due ? -1 : record[a.id].due > record[b.id].due ? 1 : 0));
}

/**
 * 組一份錯題複習：到期最久的優先，最多 REVIEW_SIZE.max 題。
 * @param {object} options 選項：`questions` 所有題目、`record`、`today`、`rng`。
 * @returns {{ids: string[], stages: number[], difficulty: string | null}} 題目 id、各關題數與最多題的難度；不足 REVIEW_SIZE.min 題時為空白。
 */
export function pickReview({ questions, record, today, rng = Math.random }) {
  const due = dueQuestions(questions, record, today).slice(0, REVIEW_SIZE.max);
  if (due.length < REVIEW_SIZE.min) return { ids: [], stages: [], difficulty: null };
  const counts = {};
  for (const q of due) counts[q.difficulty] = (counts[q.difficulty] || 0) + 1;
  return { ...arrange(bundlesOf(due), rng), difficulty: Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] };
}
