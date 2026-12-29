// 自己出題的科目（data/math/、data/chinese/）的格式檢查：欄位、提示不洩題、填數字題、附圖、閱讀題組與注音，規格見 spec.md「題庫」。

import { parseNumber, sameValue } from '../src/js/exam/number.js';
import { plainText } from '../src/js/exam/text.js';

/** 附圖允許的元素。 */
const SVG_TAGS = new Set(['svg', 'g', 'path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse', 'text', 'tspan']);
/** 附圖允許的屬性。 */
const SVG_ATTRS = new Set(['xmlns', 'viewBox', 'class', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'transform', 'fill', 'stroke', 'text-anchor', 'dy', 'dx', 'font-size']);
/** 附圖允許的樣式。 */
const SVG_CLASSES = new Set(['f-line', 'f-thin', 'f-dash', 'f-fill', 'f-fill2', 'f-mark', 'f-dot', 'f-text']);

/**
 * 條件不成立時丟出錯誤。
 * @param {any} ok 條件。
 * @param {string} message 說明。
 */
function need(ok, message) {
  if (!ok) throw new Error(message);
}

/**
 * 是否為非空白字串。
 * @param {any} v 值。
 * @returns {boolean} 是時為 true。
 */
const text = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * 檢查附圖並壓成一行。
 * @param {string} source SVG 原始碼。
 * @param {string} name 檔名（錯誤訊息用）。
 * @returns {string} 可直接內嵌的 SVG。
 */
export function compactSvg(source, name) {
  const svg = source.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim();
  need(!svg.includes('<!'), `附圖 ${name}：不可有 DOCTYPE 或 CDATA`);
  const box = /^<svg [^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  need(box && svg.endsWith('</svg>'), `附圖 ${name}：根元素須為 svg，且有以 0 0 開頭的 viewBox`);
  need(box[1] >= 160 && box[1] <= 360 && box[2] >= 80 && box[2] <= 260, `附圖 ${name}：viewBox 寬度須為 160～360、高度 80～260`);
  for (const [, tag, attrs] of svg.matchAll(/<\/?([^\s/>]+)([^>]*)>/g)) {
    need(SVG_TAGS.has(tag), `附圖 ${name}：不可使用 <${tag}>`);
    need(!attrs.replace(/\s[a-zA-Z0-9-]+="[^"<>]*"/g, '').replace('/', '').trim(), `附圖 ${name}：屬性須寫成 名稱="值"`);
    for (const [, key, value] of attrs.matchAll(/([a-zA-Z0-9-]+)="([^"]*)"/g)) {
      need(SVG_ATTRS.has(key), `附圖 ${name}：不可使用屬性 ${key}`);
      if (tag === 'svg') need(key !== 'width' && key !== 'height', `附圖 ${name}：根元素不寫 width、height`);
      if (key === 'fill' || key === 'stroke') need(value === 'none', `附圖 ${name}：${key} 只能是 none，顏色用 class 指定`);
      if (key === 'class') need(value.split(' ').every((c) => SVG_CLASSES.has(c)), `附圖 ${name}：不認得的 class「${value}」`);
    }
  }
  return svg;
}

/**
 * 檢查一段文字的注音標記：一次一個字，注音符號與聲調的位置正確。
 * @param {string} value 文字。
 * @param {string} at 位置（錯誤訊息用）。
 */
function assertZhuyin(value, at) {
  const rest = value.replace(/\{(\p{Script=Han})\|(?:˙[ㄅ-ㄩ]{1,3}|[ㄅ-ㄩ]{1,3}[ˊˇˋ]?)\}/gu, '');
  need(!/[{}|]/.test(rest), `${at}：注音標記須寫成 {字|注音}`);
}

/**
 * 題目中所有會顯示的文字。
 * @param {object} q 題目。
 * @returns {string[]} 文字。
 */
function allText(q) {
  return [q.question, q.explain, ...q.keys, ...(q.items || []), ...(q.bins || []), ...[...(q.options || []), ...(q.cards || []), ...(q.wrong || [])].flatMap((o) => [o.text, o.hint])].filter((t) => t !== undefined);
}

/**
 * 檢查填數字題。
 * @param {object} q 題目。
 * @param {string} at 位置。
 */
function assertNumber(q, at) {
  const shape = { integer: /^\d{1,9}$/, decimal: /^(?=[\d.]{1,10}$)\d+(\.\d+)?$/, fraction: /^(\d{1,4}|(\d{1,4} )?\d{1,4}\/\d{1,4})$/ }[q.input];
  need(shape, `${at}：input 須為 integer、decimal 或 fraction`);
  need(typeof q.answer === 'string' && shape.test(q.answer) && parseNumber(q.answer), `${at}：answer 格式不合「${q.answer}」`);
  need(q.accept === undefined || q.accept === 'value' || (q.accept === 'simplest' && q.input === 'fraction' && parseNumber(q.answer).simplest), `${at}：accept 為 simplest 時，須為 fraction 且 answer 是最簡分數`);
  for (const key of ['prefix', 'suffix']) need(q[key] === undefined || (text(q[key]) && q[key].length <= 8), `${at}：${key} 須為 1～8 個字`);
  for (const w of q.wrong || []) {
    need(typeof w.value === 'string' && shape.test(w.value) && parseNumber(w.value), `${at}：wrong 的 value 格式不合「${w.value}」`);
    need(!sameValue(w.value, q.answer), `${at}：wrong 的「${w.value}」等於答案`);
    need(text(w.hint), `${at}：wrong 缺少 hint`);
  }
}

/**
 * 檢查一題。
 * @param {object} q 題目。
 * @param {{prefix: string, format: string}} cfg 科目設定。
 * @param {Map<string, object>} units 單元。
 */
function assertQuestion(q, cfg, units) {
  const at = `題目 ${q.id}`;
  need(new RegExp(`^${cfg.prefix}${q.grade}-\\d{3,}$`).test(q.id), `${at}：id 須為 ${cfg.prefix}<年級>-<流水號>`);
  need(units.has(q.unit) && units.get(q.unit).grade === q.grade, `${at}：unit 不存在或年級不同`);
  need(text(q.question) && text(q.explain) && text(q.card), `${at}：缺少 question、explain 或 card`);
  need(Array.isArray(q.keys) && q.keys.length === 2 && q.keys.every(text) && q.keys[0] !== q.keys[1], `${at}：keys 須為 2 段不同的文字`);
  /** 不得出現在提示裡的答案文字。 */
  let secret = '';
  if (q.type === 'choice') {
    need(q.options?.length === 4 && q.options.every((o) => text(o.text)) && new Set(q.options.map((o) => o.text)).size === 4, `${at}：須有 4 個不同的選項`);
    need(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${at}：answer 須為 0～3`);
    need(q.options.every((o, i) => (i === q.answer ? o.hint === undefined : text(o.hint))), `${at}：錯誤選項都要有 hint，正確選項沒有`);
    secret = q.options[q.answer].text;
  } else if (q.type === 'order') {
    need(q.items?.length >= 3 && q.items.length <= 5 && q.items.every(text) && new Set(q.items).size === q.items.length, `${at}：items 須為 3～5 個不同的項目`);
  } else if (q.type === 'sort') {
    need(q.bins?.length >= 2 && q.bins.length <= 3 && new Set(q.bins).size === q.bins.length, `${at}：bins 須為 2～3 個不同的類別`);
    need(q.cards?.length >= 4 && q.cards.length <= 8 && q.cards.every((c) => text(c.text) && text(c.hint)) && new Set(q.cards.map((c) => c.text)).size === q.cards.length, `${at}：cards 須為 4～8 張不同的卡片，並都有 hint`);
    need(q.bins.every((_, i) => q.cards.some((c) => c.bin === i)) && q.cards.every((c) => Number.isInteger(c.bin) && c.bin >= 0 && c.bin < q.bins.length), `${at}：卡片的 bin 不合，或有類別沒有卡片`);
  } else if (q.type === 'number') {
    assertNumber(q, at);
  } else throw new Error(`${at}：不認得的題型 ${q.type}`);
  // 太短的答案（例如「3」「ㄅ」）在提示中出現不一定是洩題，留給審題判斷。
  if (secret.length >= 2 && !/^[\d./又 ]+$/.test(secret)) {
    const plain = plainText(secret, cfg.format);
    for (const t of [...q.keys, ...q.options.map((o) => o.hint || '')]) need(!plainText(t, cfg.format).includes(plain), `${at}：提示出現答案「${plain}」`);
  }
  if (q.figure) need(/^[a-z0-9-]+$/.test(q.figure.svg) && text(q.figure.alt), `${at}：figure 須有 svg 與 alt`);
  if (cfg.format === 'zhuyin') for (const t of allText(q)) assertZhuyin(t, at);
}

/**
 * 檢查整個科目；有錯時丟出錯誤，列出最多 20 項。
 * @param {{prefix: string, format: string}} cfg 科目設定。
 * @param {object[]} units 單元。
 * @param {object[]} questions 題目。
 * @param {object[]} passages 短文。
 */
export function assertExtra(cfg, units, questions, passages) {
  const errors = [];
  /** 執行一項檢查並收集錯誤。 */
  const run = (fn) => {
    try {
      fn();
    } catch (err) {
      errors.push(err.message);
    }
  };
  const unitById = new Map(units.map((u) => [u.id, u]));
  run(() => need(unitById.size === units.length, '單元 id 重複'));
  for (const u of units) run(() => need(new RegExp(`^${cfg.prefix}${u.grade}-[a-z0-9-]+$`).test(u.id) && text(u.title) && text(u.icon) && text(u.group), `單元 ${u.id}：id、title、icon 或 group 不合`));
  run(() => need(new Set(questions.map((q) => q.id)).size === questions.length, '題目 id 重複'));
  for (const q of questions) run(() => assertQuestion(q, cfg, unitById));
  const passageById = new Map(passages.map((p) => [p.id, p]));
  run(() => need(passageById.size === passages.length, '短文 id 重複'));
  for (const q of questions) if (q.passage) run(() => need(passageById.has(q.passage), `題目 ${q.id}：找不到短文 ${q.passage}`));
  for (const p of passages) {
    run(() => {
      const at = `短文 ${p.id}`;
      need(new RegExp(`^${cfg.prefix}${p.grade}-p\\d{3,}$`).test(p.id) && text(p.title) && text(p.text), `${at}：id、title 或 text 不合`);
      need([...plainText(p.text, cfg.format)].length <= 800, `${at}：超過 800 字`);
      if (cfg.format === 'zhuyin') for (const t of [p.title, p.text]) assertZhuyin(t, at);
      const own = questions.filter((q) => q.passage === p.id);
      need(own.length >= 2 && own.length <= 5, `${at}：須有 2～5 題（目前 ${own.length} 題）`);
      need(own.every((q) => q.grade === p.grade && q.unit === own[0].unit), `${at}：題組的年級與單元須相同`);
    });
  }
  if (errors.length) throw new Error(`題庫格式有 ${errors.length} 個錯誤：\n${errors.slice(0, 20).map((e) => `✕ ${e}`).join('\n')}`);
}
