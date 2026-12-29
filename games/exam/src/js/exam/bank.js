// 題庫查詢：科目、年級與範圍來自索引，題目、短文與附圖依科目另外載入（都在建置時由 scripts/bank.mjs 產生）。

/**
 * 題目 id 的科目代碼。
 * @param {string} id 題目 id，例如 `math:m4-001`。
 * @returns {string} 科目代碼。
 */
export const subjectOf = (id) => id.slice(0, id.indexOf(':'));

/**
 * 建立題庫查詢。
 * @param {object[]} subjects 依顯示順序的科目：索引的內容，或已含 `questions` 的完整題庫（`src/data/bank-<科目>.json`）。
 * @returns {{subjects: object[], questions: object[], add: (full: object) => void, has: (id: string) => boolean, subject: (id: string) => object | null, level: (subject: string, level: string) => object | null, scope: (subject: string, id: string) => object | null, scopesOf: (subject: string, level: string) => object[], inScopes: (subject: string, scopes: string[]) => object[], lookup: (id: string) => object | null, passage: (q: object) => object | null}} 查詢函式；`questions`、`inScopes`、`lookup` 與 `passage` 只查得到已載入的科目。
 */
export function createBank(subjects) {
  const byId = new Map();
  const bySubject = new Map(subjects.map((s) => [s.id, s]));
  /**
   * 由 id 取得科目。
   * @param {string} id 科目代碼。
   * @returns {object | null} 科目。
   */
  const subject = (id) => bySubject.get(id) || null;
  /**
   * 加入一個科目的完整題庫；已載入的科目不重複加入。
   * @param {object} full 科目題庫。
   */
  const add = (full) => {
    if (full.questions.some((q) => byId.has(q.id))) return;
    bySubject.set(full.id, full);
    for (const q of full.questions) byId.set(q.id, q);
  };
  for (const s of subjects) if (s.questions) add(s);
  return {
    subjects,
    /** 已載入的所有題目。 */
    get questions() {
      return [...byId.values()];
    },
    add,
    // 科目的題目是否已載入。
    has: (id) => !!subject(id)?.questions,
    subject,
    // 科目的學習階段或年級。
    level: (s, id) => subject(s)?.levels.find((l) => l.id === id) || null,
    // 科目的某個範圍（單元或主題）。
    scope: (s, id) => subject(s)?.scopes.find((x) => x.id === id) || null,
    // 某個學習階段或年級的所有範圍。
    scopesOf: (s, level) => (subject(s)?.scopes || []).filter((x) => x.level === level),
    // 屬於指定範圍的題目。
    inScopes: (s, scopes) => (subject(s)?.questions || []).filter((q) => scopes.includes(q.scope)),
    // 由 id 取得題目；不存在或還沒載入時為 null。
    lookup: (id) => byId.get(id) || null,
    // 題目共用的短文；沒有時為 null。
    passage: (q) => (q.passage && subject(q.subjectId)?.passages[q.passage]) || null,
  };
}
