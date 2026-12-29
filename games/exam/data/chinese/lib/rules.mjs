// 國語題庫規則（題庫檢查與測試共用）：單元、題目與短文的格式，用語、注音、提示不洩題、閱讀依據、重複與正解分布。

/** 年級。 */
export const GRADES = [4, 5, 6];
/** 題型代碼。 */
export const TYPES = ['choice', 'order', 'sort'];
/** 難度：1 基礎、2 應用、3 挑戰。 */
export const LEVELS = [1, 2, 3];
/** 短文的文體代碼與名稱。 */
export const GENRES = { story: '記敘', info: '說明', argue: '議論', poem: '詩歌', chart: '圖表與應用文', tale: '童話與寓言', letter: '書信、日記與採訪', classic: '古文' };
/** 每個單元的題數下限。 */
export const UNIT_MIN = 15;
/** 每個年級的短文篇數下限。 */
export const PASSAGE_MIN = 10;
/** 各年級短文字數上限（含標點，不含附表），確保手機上讀得完。 */
export const PASSAGE_MAX = { 4: 450, 5: 550, 6: 650 };
/** 表格每格的字數上限。 */
export const CELL_MAX = 12;
/** 選項與排序項目的字數上限。 */
export const OPTION_MAX = 32;
/** 正解是「唯一最長選項」的比例上限（隨機約 25%）。 */
export const LONGEST_MAX = 0.35;
/** 正解在每個位置的比例範圍。 */
export const POSITION_RANGE = [0.2, 0.3];
/** 兩題題目文字（相鄰兩字的集合）相似度達到此值視為重複。 */
export const SIMILAR_MIN = 0.6;

/** 不使用的用語：中國大陸用語、不合課綱的寫法與會過期的說法。 */
export const BANNED = ['台灣', '台北', '視頻', '信息', '軟件', '網絡', '打印', '短信', '智能手機', '出租車', '公交', '地鐵', '酸奶', '土豆', '西紅柿', '方便麵', '漢語', '普通話', '拼音', '內地', '目前', '最新', '今年'];

/** 國語的聲母。 */
const INITIAL = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ';
/** 沒有介音的韻母可以搭配的聲母（空字串代表沒有聲母）。 */
const PLAIN = {
  ㄚ: 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄗㄘㄙ', ㄛ: 'ㄅㄆㄇㄈㄌ', ㄜ: 'ㄇㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄝ: '',
  ㄞ: 'ㄅㄆㄇㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄗㄘㄙ', ㄟ: 'ㄅㄆㄇㄈㄉㄋㄌㄍㄏㄓㄕㄗ', ㄠ: 'ㄅㄆㄇㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄡ: 'ㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ',
  ㄢ: 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄣ: 'ㄅㄆㄇㄈㄉㄋㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄤ: 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄥ: 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄦ: '',
  ㄧ: 'ㄅㄆㄇㄉㄊㄋㄌㄐㄑㄒ', ㄧㄚ: 'ㄌㄐㄑㄒ', ㄧㄛ: '', ㄧㄝ: 'ㄅㄆㄇㄉㄊㄋㄌㄐㄑㄒ', ㄧㄞ: '', ㄧㄠ: 'ㄅㄆㄇㄉㄊㄋㄌㄐㄑㄒ', ㄧㄡ: 'ㄇㄉㄋㄌㄐㄑㄒ',
  ㄧㄢ: 'ㄅㄆㄇㄉㄊㄋㄌㄐㄑㄒ', ㄧㄣ: 'ㄅㄆㄇㄋㄌㄐㄑㄒ', ㄧㄤ: 'ㄋㄌㄐㄑㄒ', ㄧㄥ: 'ㄅㄆㄇㄉㄊㄋㄌㄐㄑㄒ',
  ㄨ: 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄨㄚ: 'ㄍㄎㄏㄓㄔㄕ', ㄨㄛ: 'ㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄨㄞ: 'ㄍㄎㄏㄔㄕ', ㄨㄟ: 'ㄉㄊㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ',
  ㄨㄢ: 'ㄉㄊㄋㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄨㄣ: 'ㄉㄊㄌㄍㄎㄏㄓㄔㄕㄖㄗㄘㄙ', ㄨㄤ: 'ㄍㄎㄏㄓㄔㄕ', ㄨㄥ: 'ㄉㄊㄋㄌㄍㄎㄏㄓㄔㄖㄗㄘㄙ',
  ㄩ: 'ㄋㄌㄐㄑㄒ', ㄩㄝ: 'ㄋㄌㄐㄑㄒ', ㄩㄢ: 'ㄌㄐㄑㄒ', ㄩㄣ: 'ㄐㄑㄒ', ㄩㄥ: 'ㄐㄑㄒ',
};
/** 可以單獨成音節的聲母（空韻）。 */
const BARE = 'ㄓㄔㄕㄖㄗㄘㄙ';
/** 文章中單獨拿來討論的符號，例如「ㄣ和ㄥ」。 */
const SINGLE = /^[ㄅ-ㄩ]$/;
/** 誤讀選項用到、國語沒有的音節（刻意呈現常見的念錯方式）。 */
export const WRONG_SYLLABLES = ['ㄋㄨㄣ'];

/**
 * 判斷一個注音是否合法：聲母與韻母可以相拼，聲調符號在最後，輕聲的點在最前。
 * @param {string} z 一個字的注音。
 * @returns {boolean} 合法時為 true。
 */
export function validZhuyin(z) {
  const m = /^(˙?)([ㄅ-ㄩ]+)([ˊˇˋ]?)$/.exec(z);
  if (!m || (m[1] && m[3])) return false;
  const s = m[2];
  if (s.length === 1 && BARE.includes(s)) return true;
  if (WRONG_SYLLABLES.includes(s)) return true;
  if (s in PLAIN) return true;
  return INITIAL.includes(s[0]) && PLAIN[s.slice(1)] !== undefined && PLAIN[s.slice(1)].includes(s[0]);
}

/**
 * 找出文字中不合法的注音；單一符號與「○ㄉ」這類討論用的寫法不算。
 * @param {string} s 文字。
 * @returns {string[]} 不合法的注音。
 */
export function badZhuyin(s) {
  return (s.match(/[˙ㄅ-ㄩˊˇˋ]+/g) || []).filter((z) => !SINGLE.test(z) && !validZhuyin(z));
}

/**
 * 判斷是否為非空字串。
 * @param {any} s 值。
 * @returns {boolean} 是非空字串時為 true。
 */
const text = (s) => typeof s === 'string' && s.trim().length > 0;

/**
 * 題目附表的所有文字。
 * @param {object} q 題目。
 * @returns {string[]} 文字；沒有附表時為空陣列。
 */
export const tableTexts = (q) => (q.material ? [...q.material.head, ...q.material.rows.flat()] : []);

/**
 * 一題所有會顯示的文字。
 * @param {object} q 題目。
 * @returns {string[]} 文字。
 */
export function questionTexts(q) {
  const out = [q.question, q.explain, ...(q.keys || [])];
  for (const o of q.options || []) out.push(o.text, o.hint || '');
  out.push(...(q.items || []), ...(q.bins || []), ...tableTexts(q));
  for (const c of q.cards || []) out.push(c.text, c.hint || '');
  return out.filter((s) => typeof s === 'string');
}

/**
 * 檢查一段文字的用語、標點與注音。
 * @param {string} s 文字。
 * @returns {string[]} 錯誤訊息。
 */
function textErrors(s) {
  const e = BANNED.filter((w) => s.includes(w)).map((w) => `不使用的用語「${w}」`);
  if (/[,;!?:]|\.(?!\d)/.test(s)) e.push(`標點須用全形：${s}`);
  const open = { '「': '」', '『': '』', '（': '）', '《': '》', '〈': '〉' };
  for (const [a, b] of Object.entries(open)) if (s.split(a).length !== s.split(b).length) e.push(`「${a}${b}」沒有成對：${s}`);
  for (const z of badZhuyin(s)) e.push(`注音不合法「${z}」：${s}`);
  return e;
}

/**
 * 檢查一篇短文。
 * @param {object} p 短文。
 * @returns {string[]} 錯誤訊息。
 */
export function passageErrors(p) {
  const e = [];
  /**
   * 條件不成立時記一個錯誤。
   * @param {boolean} ok 條件。
   * @param {string} msg 說明。
   */
  const need = (ok, msg) => {
    if (!ok) e.push(`${p.id}：${msg}`);
  };
  need(GRADES.includes(p.grade) && new RegExp(`^c${p.grade}-p\\d{3}$`).test(p.id), 'id 格式須為 c<年級>-p<三位數>');
  need(p.genre in GENRES, '文體代碼不合法');
  need(text(p.title) && text(p.text), '標題或內容為空');
  need(!/^[ 　]|\n[ 　]/.test(p.text), '每段開頭不用空格，由遊戲縮排');
  const length = p.text.replace(/\s/g, '').length;
  need(length <= PASSAGE_MAX[p.grade], `短文 ${length} 字，超過 ${PASSAGE_MAX[p.grade]} 字`);
  for (const s of [p.title, p.text]) for (const m of textErrors(s)) e.push(`${p.id}：${m}`);
  return e;
}

/**
 * 檢查一題。
 * @param {object} q 題目。
 * @param {Map<string, object>} units 單元（以 id 為鍵）。
 * @param {Map<string, object>} passages 短文（以 id 為鍵）。
 * @returns {string[]} 錯誤訊息。
 */
export function questionErrors(q, units, passages) {
  const e = [];
  /**
   * 條件不成立時記一個錯誤。
   * @param {boolean} ok 條件。
   * @param {string} msg 說明。
   */
  const need = (ok, msg) => {
    if (!ok) e.push(`${q.id}：${msg}`);
  };
  need(new RegExp(`^c${q.grade}-\\d{3}$`).test(q.id), 'id 格式須為 c<年級>-<三位數>');
  need(units.get(q.unit)?.grade === q.grade, `單元 ${q.unit} 不存在或年級不符`);
  need(LEVELS.includes(q.level), '難度須為 1～3');
  need(TYPES.includes(q.type), '題型代碼不合法');
  need(text(q.question) && text(q.explain), '題目或詳解為空');
  need(Array.isArray(q.keys) && q.keys.length === 2 && q.keys.every(text), '提示須恰好 2 段');
  need(new RegExp(`^c${q.grade}-[a-z0-9-]+$`).test(q.card), 'card 格式不合法');
  for (const s of questionTexts(q)) for (const m of textErrors(s)) e.push(`${q.id}：${m}`);

  if (q.type === 'choice') {
    const o = q.options || [];
    need(o.length === 4 && new Set(o.map((x) => x.text)).size === 4, '須有 4 個不同的選項');
    need(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < o.length, 'answer 須為 0～3');
    const right = o[q.answer]?.text;
    o.forEach((x, i) => {
      need(text(x.text) && x.text.length <= OPTION_MAX, `選項須 1～${OPTION_MAX} 字：${x.text}`);
      need(i === q.answer ? x.hint === undefined : text(x.hint), i === q.answer ? '正確選項不應有 hint' : `錯誤選項「${x.text}」缺少 hint`);
    });
    // 標點題的正解是單一符號，提示裡的標點不算洩題。
    if (/[㐀-鿿ㄅ-ㄩ]/.test(right || '')) for (const h of [...q.keys, ...o.map((x) => x.hint || '')]) need(!h.includes(right), `提示含正確答案：${h}`);
  } else if (q.type === 'order') {
    const it = q.items || [];
    need(it.length >= 3 && it.length <= 5 && new Set(it).size === it.length, '排序須 3～5 個不同的項目');
    need(it.every((x) => text(x) && x.length <= OPTION_MAX), `排序項目須 1～${OPTION_MAX} 字`);
    for (const h of q.keys) need(!h.includes(it.join('')), '提示寫出完整順序');
  } else if (q.type === 'sort') {
    const { bins = [], cards = [] } = q;
    need(bins.length >= 2 && bins.length <= 3 && new Set(bins).size === bins.length, '類別須 2～3 個');
    need(cards.length >= 4 && cards.length <= 8 && new Set(cards.map((c) => c.text)).size === cards.length, '卡片須 4～8 張且不重複');
    bins.forEach((b, i) => need(cards.some((c) => c.bin === i), `類別「${b}」沒有卡片`));
    need(!/[前後][兩三四五][句項張個]/.test([...q.keys, q.explain].join('')), '卡片會打亂，提示與詳解不可寫「前三句、後三項」');
    for (const c of cards) {
      need(text(c.text) && c.text.length <= OPTION_MAX && text(c.hint) && Number.isInteger(c.bin) && c.bin >= 0 && c.bin < bins.length, `卡片「${c.text}」不完整`);
      need(!c.hint.includes(bins[c.bin]), `卡片「${c.text}」的 hint 寫出類別`);
    }
  }

  if (q.material) {
    const { kind, head = [], rows = [], note } = q.material;
    need(kind === 'table' && text(note), '附表須有 kind: table 與 note');
    need(head.length >= 2 && head.length <= 4 && rows.length >= 2 && rows.length <= 6 && rows.every((r) => r.length === head.length), '附表須 2～4 欄、2～6 列，每列格數相同');
    need(tableTexts(q).every((c) => text(c) && c.length <= CELL_MAX), `附表每格須 1～${CELL_MAX} 字`);
  }

  const reading = /-read$/.test(q.unit);
  need(reading === (q.passage !== undefined), '閱讀題須有 passage，其他題不可有');
  if (reading) {
    const p = passages.get(q.passage);
    need(p?.grade === q.grade, `短文 ${q.passage} 不存在或年級不符`);
    const ev = q.evidence || [];
    need(ev.length > 0 && ev.every(text), '閱讀題須有 evidence');
    if (p) for (const s of ev) need([p.text, ...tableTexts(q)].some((t) => t.includes(s)), `依據不在短文裡：${s}`);
    need(ev.some((s) => q.explain.includes(s)), '詳解須逐字引用至少一段依據');
  }
  return e;
}

/**
 * 取出文字中相鄰兩字的集合（只看漢字與注音），用來比較相似度。
 * @param {string} s 文字。
 * @returns {Set<string>} 相鄰兩字。
 */
export function bigrams(s) {
  const t = s.replace(/[^㐀-鿿ㄅ-ㄩ]/g, '');
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
}

/**
 * 兩個集合的相似度（交集除以聯集）。
 * @param {Set<string>} a 集合。
 * @param {Set<string>} b 集合。
 * @returns {number} 0～1。
 */
export function similarity(a, b) {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n || 1);
}

/**
 * 用來比對重複的文字：題目加上正解或項目，避免共用題型句（例如「哪一句……」）被誤判。
 * @param {object} q 題目。
 * @returns {string} 文字。
 */
export function signature(q) {
  const body = q.options ? q.options.map((o) => o.text) : q.items || q.cards.map((c) => c.text);
  return q.question + body.join('');
}

/**
 * 檢查整個題庫：格式、編號、每單元題數、短文題數、重複與正解分布。
 * @param {{units: object[], questions: object[], passages: object[]}} bank 題庫。
 * @returns {string[]} 錯誤訊息。
 */
export function bankErrors({ units, questions, passages }) {
  const e = [];
  const um = new Map(units.map((u) => [u.id, u]));
  const pm = new Map(passages.map((p) => [p.id, p]));
  for (const [name, list] of [['單元', units], ['題目', questions], ['短文', passages]]) {
    const ids = list.map((x) => x.id);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) e.push(`${name} id 重複：${id}`);
  }
  for (const u of units) if (!new RegExp(`^c${u.grade}-[a-z]+$`).test(u.id) || ![u.group, u.title, u.icon].every(text)) e.push(`單元格式不合法：${u.id}`);
  for (const p of passages) {
    e.push(...passageErrors(p));
    const own = questions.filter((q) => q.passage === p.id);
    if (own.length < 3 || own.length > 4) e.push(`${p.id}：須有 3～4 題，現有 ${own.length} 題`);
    if (new Set(own.map((q) => JSON.stringify(q.material))).size > 1) e.push(`${p.id}：同一篇的附表須相同`);
  }
  for (const q of questions) e.push(...questionErrors(q, um, pm));
  for (const u of units) {
    const n = questions.filter((q) => q.unit === u.id).length;
    if (n < UNIT_MIN) e.push(`單元 ${u.id} 只有 ${n} 題，至少 ${UNIT_MIN} 題`);
  }
  const sig = questions.map((q) => bigrams(signature(q)));
  for (let i = 0; i < questions.length; i++) {
    for (let j = i + 1; j < questions.length; j++) {
      const s = similarity(sig[i], sig[j]);
      if (s >= SIMILAR_MIN) e.push(`題目太相似（${s.toFixed(2)}）：${questions[i].id}、${questions[j].id}`);
    }
  }
  for (const g of GRADES) {
    const count = passages.filter((p) => p.grade === g).length;
    if (count < PASSAGE_MIN) e.push(`小${'四五六'[g - 4]}只有 ${count} 篇短文，至少 ${PASSAGE_MIN} 篇`);
    const d = distribution(questions.filter((q) => q.grade === g));
    if (!d.total) continue;
    d.position.forEach((n, i) => {
      if (n / d.total < POSITION_RANGE[0] || n / d.total > POSITION_RANGE[1]) e.push(`小${'四五六'[g - 4]}：正解在第 ${i + 1} 個位置的比例為 ${(n / d.total).toFixed(2)}`);
    });
    if (d.longest / d.total > LONGEST_MAX) e.push(`小${'四五六'[g - 4]}：正解是唯一最長選項的比例為 ${(d.longest / d.total).toFixed(2)}`);
  }
  return e;
}

/**
 * 統計選擇題正解的位置，以及正解是唯一最長選項的題數。
 * @param {object[]} questions 題目。
 * @returns {{total: number, position: number[], longest: number}} 統計。
 */
export function distribution(questions) {
  const qs = questions.filter((q) => q.type === 'choice');
  const position = [0, 0, 0, 0];
  let longest = 0;
  for (const q of qs) {
    position[q.answer]++;
    const len = q.options.map((o) => o.text.length);
    if (len.every((n, i) => i === q.answer || n < len[q.answer])) longest++;
  }
  return { total: qs.length, position, longest };
}
