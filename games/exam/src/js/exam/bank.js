// 題庫查詢：把各科目的題庫（建置時由 scripts/bank.mjs 產生）合在一起，提供科目、年級、範圍、題目與短文的查詢。

/**
 * 建立題庫查詢。
 * @param {object[]} subjects 各科目的題庫（`src/data/bank-<科目>.json`），依顯示順序。
 * @returns {{subjects: object[], questions: object[], subject: (id: string) => object | null, level: (subject: string, level: string) => object | null, scope: (subject: string, id: string) => object | null, scopesOf: (subject: string, level: string) => object[], inScopes: (subject: string, scopes: string[]) => object[], lookup: (id: string) => object | null, passage: (q: object) => object | null}} 查詢函式。
 */
export function createBank(subjects) {
  const questions = subjects.flatMap((s) => s.questions);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const bySubject = new Map(subjects.map((s) => [s.id, s]));
  /**
   * 由 id 取得科目。
   * @param {string} id 科目代碼。
   * @returns {object | null} 科目題庫。
   */
  const subject = (id) => bySubject.get(id) || null;
  return {
    subjects,
    questions,
    subject,
    // 科目的學習階段或年級。
    level: (s, id) => subject(s)?.levels.find((l) => l.id === id) || null,
    // 科目的某個範圍（單元或主題）。
    scope: (s, id) => subject(s)?.scopes.find((x) => x.id === id) || null,
    // 某個學習階段或年級的所有範圍。
    scopesOf: (s, level) => (subject(s)?.scopes || []).filter((x) => x.level === level),
    // 屬於指定範圍的題目。
    inScopes: (s, scopes) => (subject(s)?.questions || []).filter((q) => scopes.includes(q.scope)),
    // 由 id 取得題目；不存在時為 null。
    lookup: (id) => byId.get(id) || null,
    // 題目共用的短文；沒有時為 null。
    passage: (q) => (q.passage && subject(q.subjectId)?.passages[q.passage]) || null,
  };
}
