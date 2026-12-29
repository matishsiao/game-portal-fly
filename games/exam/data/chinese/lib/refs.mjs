// 查證紀錄（refs.json）的檢查：字詞類題目都要有辭典依據，有事實內容的短文都要有來源。

/** 必須有辭典依據的單元種類。 */
export const DICT_UNITS = ['sound', 'form', 'word', 'idiom'];
/** 必須有事實來源的文體。 */
export const SOURCE_GENRES = ['info'];
/** 查證使用的教育部辭典。 */
export const DICTS = ['簡編本', '修訂本', '成語典'];

/**
 * 檢查查證紀錄是否完整。
 * @param {{questions: object[], passages: object[], refs: object}} bank 題庫。
 * @returns {string[]} 錯誤訊息。
 */
export function refErrors({ questions, passages, refs }) {
  const e = [];
  const ids = new Set([...questions, ...passages].map((x) => x.id));
  for (const id of [...Object.keys(refs.questions), ...Object.keys(refs.passages)]) if (!ids.has(id)) e.push(`查證紀錄的 ${id} 不存在`);
  for (const q of questions) {
    const list = refs.questions[q.id] || [];
    if (DICT_UNITS.includes(q.unit.split('-')[1]) && !list.length && !refs.notes[q.id]) e.push(`${q.id}：缺少辭典依據`);
    for (const w of list) if (!refs.words[w]) e.push(`${q.id}：查證紀錄沒有「${w}」`);
  }
  for (const [w, list] of Object.entries(refs.words)) {
    if (!list.length || !list.every((x) => DICTS.includes(x.dict) && x.no && x.zhuyin)) e.push(`查證紀錄「${w}」不完整`);
  }
  for (const p of passages) {
    if ((SOURCE_GENRES.includes(p.genre) || p.author) && !refs.passages[p.id]?.length) e.push(`${p.id}：缺少事實來源`);
  }
  return e;
}
