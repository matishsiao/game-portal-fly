// 題目文字排版（純函式）：跳脫 HTML、數學的直式分數與國語的注音。

/** 直式分數：分子、分母可以是數字，或題目要填的空格「□」「△」；前面可以有帶分數的整數。 */
const FRACTION = /(?:(\d+|[□△])又)?(?<![\d./□△])(\d+|[□△])\/(\d+|[□△])(?![\d./□△])/g;

/** 聲調符號（輕聲寫在最前面，其他寫在最後）。 */
const TONES = 'ˊˇˋ';

/**
 * 跳脫 HTML 特殊字元。
 * @param {string} text 文字。
 * @returns {string} 可安全放入 HTML 的文字。
 */
export function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * 直式分數的 HTML；螢幕閱讀器讀「幾分之幾」。
 * @param {string} whole 帶分數的整數部分（沒有時為空字串）。
 * @param {string} n 分子。
 * @param {string} d 分母。
 * @returns {string} HTML。
 */
export function fractionHtml(whole, n, d) {
  return `<span class="mixed" role="img" aria-label="${whole ? `${whole}又` : ''}${d}分之${n}">${whole ? `<span>${whole}</span>` : ''}<span class="frac"><span>${n}</span><span>${d}</span></span></span>`;
}

/**
 * 一個標了注音的字。
 * @param {string} char 國字。
 * @param {string} zhuyin 注音，例如 `ㄏㄨˊ`、`˙ㄉㄜ`。
 * @returns {string} HTML；注音直排在字的右側。
 */
function zhuyinHtml(char, zhuyin) {
  const light = zhuyin.startsWith('˙');
  const tone = TONES.includes(zhuyin.at(-1)) ? zhuyin.at(-1) : '';
  const symbols = [...zhuyin.slice(light ? 1 : 0, tone ? -1 : undefined)];
  return `<span class="zy">${char}<span class="zy-col">${light ? '<i class="zy-light">˙</i>' : ''}${symbols.map((s, i) => `<i>${s}${tone && i === symbols.length - 1 ? `<b>${tone}</b>` : ''}</i>`).join('')}</span></span>`;
}

/**
 * 依科目排版一段文字。
 * @param {string} text 原文。
 * @param {string} [format] 科目的排版方式：`math` 排直式分數、`zhuyin` 排注音，其他只跳脫。
 * @returns {string} HTML。
 */
export function richText(text, format) {
  const safe = esc(text);
  if (format === 'math') return safe.replace(FRACTION, (_, w, n, d) => fractionHtml(w || '', n, d));
  if (format === 'zhuyin') return safe.replace(/\{(.)\|([^{}|]+)\}/gu, (_, c, z) => zhuyinHtml(c, z));
  return safe;
}

/**
 * 去除排版標記的純文字（`aria-label` 用）。
 * @param {string} text 原文。
 * @param {string} [format] 排版方式。
 * @returns {string} 純文字。
 */
export function plainText(text, format) {
  if (format === 'zhuyin') return text.replace(/\{(.)\|[^{}|]+\}/gu, '$1');
  if (format === 'math') return text.replace(FRACTION, (_, w, n, d) => `${w ? `${w}又` : ''}${d}分之${n}`);
  return text;
}

/**
 * 短文內容的 HTML：詩歌（`genre` 為 `poem`）每行不縮排，空白行顯示成分節的間隔；其他文體一段一個段落。古詩先列出作者。
 * @param {{text: string, genre?: string, author?: string}} passage 短文。
 * @param {string} [format] 科目的排版方式。
 * @returns {string} HTML。
 */
export function passageHtml({ text, genre, author }, format) {
  const by = author ? `<p class="passage-author">${esc(author)}</p>` : '';
  if (genre === 'poem') return by + text.split(/\n\s*\n/).map((part) => `<p class="stanza">${part.split('\n').map((line) => richText(line, format)).join('<br>')}</p>`).join('');
  return by + text.split('\n').filter((t) => t.trim()).map((t) => `<p>${richText(t, format)}</p>`).join('');
}

/**
 * 選項是否都只有標點符號（例如「、」「；」「……」），這時要放大置中才看得清楚。
 * @param {{text: string}[]} options 選項。
 * @returns {boolean} 都是標點符號時為 true。
 */
export function isPunctuation(options) {
  return options.every((o) => /^\p{P}{1,2}$/u.test(o.text));
}
