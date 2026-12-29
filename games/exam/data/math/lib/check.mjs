// 題庫規則：格式、提示不洩題、算式正確、附圖數值、重複題與獨立驗算（檢查指令與測試共用）。

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { FIGURES, figureSvg } from './figures.mjs';
import { eq, evaluate, gcd, num, toFrac } from './rational.mjs';
import { CONCEPT } from '../solvers/tools.mjs';

const ROOT = new URL('../', import.meta.url);
/** 題目深淺（`depth`）與顯示名稱；不叫 difficulty，因為遊戲以年級決定難度。 */
export const DEPTHS = { basic: '基本', apply: '應用', challenge: '較難' };
/** 題型代碼與顯示名稱。 */
export const TYPES = { choice: '選擇', number: '填數字', order: '排序', sort: '分類' };
/** 每個單元的最少題數，以及基本、應用、較難各自的最低比例。 */
export const MIN_PER_UNIT = 15;
const MIN_SHARE = { basic: 0.3, apply: 0.3, challenge: 0.15 };
/** 「正確選項字數嚴格最長」的比例上限（每個年級）。 */
const MAX_LONGEST_SHARE = 0.3;
/** 任兩題的文字相似度上限（數字換成 # 再比；排序與分類題連同項目一起比）。 */
const MAX_SIMILAR = 0.7;
/** 同一個知識重點（`card`）在一個單元最多幾題，避免同單元大多是同一種題目。 */
const MAX_SAME_CARD = 5;
/** 填數字題各種 `input` 的答案寫法，與 games/exam/spec.md「題目格式」相同。 */
const SHAPES = { integer: /^\d{1,9}$/, decimal: /^(?=[\d.]{1,10}$)\d+(\.\d+)?$/, fraction: /^(\d{1,4}|(\d{1,4} )?\d{1,4}\/\d{1,4})$/ };
/** 附圖允許的元素、屬性與樣式，與 games/exam/spec.md「題目附圖」相同。 */
const SVG_TAGS = new Set(['svg', 'g', 'path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse', 'text', 'tspan']);
const SVG_ATTRS = new Set(['xmlns', 'viewBox', 'class', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'transform', 'text-anchor', 'dy', 'font-size']);
const SVG_CLASSES = new Set(['f-line', 'f-thin', 'f-dash', 'f-fill', 'f-fill2', 'f-mark', 'f-dot', 'f-text']);
/** 320 CSS px 寬的手機上，附圖最窄的顯示寬度（CSS px；畫面與卡片兩側的留白合計 56）。 */
const PHONE_WIDTH = 264;
/** 附圖的字在這種手機上至少要有的大小（CSS px）。 */
const MIN_PHONE_TEXT = 12;
/** 不使用的字與應改用的寫法。 */
const WORDS = [['台灣', '臺灣'], ['台北', '臺北'], ['平方厘米', '平方公分'], ['厘米', '公分'], ['千克', '公斤'], ['質量', '重量'], ['視頻', '影片'], ['公里/', '每小時幾公里'], ['目前', '（不寫會變動的事實）']];
/** 換算與公式中本來就有的數，驗算式可以直接使用。 */
const CONSTANTS = new Set([1, 2, 7, 10, 12, 24, 60, 90, 100, 180, 360, 1000, 10000, 100000, 10000000, 1000000, 3.14, 0.1, 0.01, 0.001].map(String));

/** 等式中可以略去的單位。 */
const UNITS = / ?(平方公分|平方公尺|平方公里|立方公分|立方公尺|公分|公尺|公里|公升|公噸|公斤|公頃|公畝|毫升|小時|分鐘|元|人|度|個|張|顆|片|秒|分|本|瓶|公克|棵|塊|段|倍|天|歲|幾|點|排|盒|條|年|格|隻|種|瓶|臺|趟|頁|桶|根|層|組|包|次|週|天|幾)(?=[ ，。；、）]|$)/g;
/** 換算用的單位大小：每一種量各自以公尺、平方公尺、立方公分（毫升）、公斤、分鐘為 1。 */
const SIZE = { 平方公里: '1000000', 平方公尺: '1', 公頃: '10000', 公畝: '100', 立方公分: '1', 公升: '1000', 毫升: '1', 公噸: '1000', 公斤: '1', 公里: '1000', 公尺: '1', 公分: '1/100', 小時: '60', 分鐘: '1', 時: '60', 分: '1', 秒: '1/60' };
/** 一個或連續幾個帶單位的數，例如「3 公里 250 公尺」。 */
const SIZED = new RegExp(`\\d+(?:\\.\\d+)? (?:${Object.keys(SIZE).join('|')})(?: \\d+(?:\\.\\d+)? (?:${Object.keys(SIZE).join('|')}))*`, 'g');

/** 是否為非空字串。 */
const text = (s) => typeof s === 'string' && s.trim().length > 0;
/** 讀 JSON。 */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));

/** 答案字串（帶分數寫成 `1 3/4`）換成題目文字的寫法（`1又3/4`）。 */
export const written = (v) => v.replace(' ', '又');

/**
 * 讀入單元表、所有題目、附圖參數與驗算函式；題目的附圖加上 `spec`（該圖的參數），只供檢查使用。
 * @returns {Promise<{units: object[], questions: object[], specs: Record<string, object>, solvers: Record<string, any>}>} 題庫資料。
 */
export async function loadBank() {
  const { units } = json('units.json');
  const specs = json('figures/specs.json');
  const questions = readdirSync(ROOT).filter((f) => /^g\d(-[a-z0-9-]+)?\.json$/.test(f)).sort().flatMap((f) => json(f).questions);
  for (const q of questions) if (q.figure) q.figure.spec = specs[q.figure.svg];
  const solvers = {};
  for (const f of readdirSync(new URL('solvers/', ROOT)).filter((n) => /^g\d(-[a-z0-9-]+)?\.mjs$/.test(n))) Object.assign(solvers, (await import(new URL(`solvers/${f}`, ROOT))).default);
  return { units, questions, specs, solvers };
}

/**
 * 題目中給玩家看的提示文字（不含詳解）。
 * @param {object} q 題目。
 * @returns {string[]} 解題重點、錯誤選項、卡片與常見錯誤的提示。
 */
export const hintsOf = (q) => [...q.keys, ...(q.options || []).map((o) => o.hint), ...(q.cards || []).map((c) => c.hint), ...(q.wrong || []).map((m) => m.hint)].filter(Boolean);

/** 附圖中玩家看得到的參數：圓形圖寫成「？」的百分率不算題目給的數。 */
export const shownSpec = (f) => (f?.hide ? { ...f, parts: f.parts.map(([name, v], i) => [name, f.hide.includes(i) ? '？' : v]) } : f || '');

/** 題目所有文字。 */
const textsOf = (q) => [q.question, q.explain, ...hintsOf(q), ...(q.options || []).map((o) => o.text), ...(q.items || []), ...(q.bins || []), ...(q.cards || []).map((c) => c.text), q.suffix || '', q.prefix || '', q.figure?.alt || ''];
/** 文字中的數（分數、帶分數、小數、整數），以正規化文字表示。 */
const numbersIn = (s) => (s.match(/\d+又\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?/g) || []);
/** 數的正規化鍵值。 */
const keyOf = (v) => { const f = toFrac(v); return `${f.n}/${f.d}`; };

/**
 * 找出文字中每一段連續等式，並確認左右相等；含 □、？、…… 或文字單位的部分略過。
 * @param {string} s 文字。
 * @returns {{checked: number, errors: string[]}} 檢查了幾個等號，以及不相等的等式。
 */
export function checkEquations(s) {
  const errors = [];
  let checked = 0;
  let rest = s;
  // 有餘數或除不盡的除法另外檢查，再從文字移除。
  rest = rest.replace(/(\d+) ÷ (\d+) ＝ (\d+) …… (\d+)/g, (m, a, b, q, r) => {
    checked++;
    if (Number(b) * Number(q) + Number(r) !== Number(a) || Number(r) >= Number(b)) errors.push(m);
    return '';
  }).replace(/(\d+) ÷ (\d+) ＝ (\d+\.\d+)……/g, (m, a, b, q) => {
    checked++;
    const cut = 10 ** q.split('.')[1].length;
    if (Math.floor((Number(a) / Number(b)) * cut) !== Math.round(Number(q) * cut)) errors.push(m);
    return '';
  });
  /** 換掉單位後，取出每一段算式並比較等號兩邊。 */
  const compare = (t) => (t.match(/[\d.又/＋－×÷（）＝：% ]+/g) || []).flatMap((run) => {
    const parts = run.split('＝').map((p) => p.trim().replace(/^[：.]+|[：.]+$/g, '').trim());
    return parts.slice(1).map((p, i) => {
      const [a, b] = [parts[i], p].map((x) => evaluate(x));
      // 「：」也用在「驗算：3 × 4」這種說明，兩邊不等時改用冒號後的算式。
      const tail = evaluate(parts[i].split('：').at(-1));
      return a && b ? { same: eq(a, b) || (tail !== null && eq(tail, b)), text: `${parts[i]} ＝ ${p}` } : null;
    });
  });
  const plain = compare(rest.replace(UNITS, ''));
  const sized = compare(rest.replace(SIZED, (m) => { const p = m.split(' '); return `（${p.flatMap((v, i) => (i % 2 ? [] : [`${v} × ${SIZE[p[i + 1]]}`])).join(' ＋ ')}）`; }).replace(UNITS, ''));
  plain.forEach((r, i) => {
    if (!r) return;
    checked++;
    if (!r.same && !sized[i]?.same) errors.push(r.text);
  });
  return { checked, errors };
}

/**
 * 檢查平面圖形的標示：各邊、圖內線段的長度與各角的度數，必須和座標算出來的一樣；直角記號必須是 90 度。
 * @param {object} fig `shapes` 附圖。
 * @returns {string[]} 不一致的說明。
 */
export function checkShapes(fig) {
  const errors = [];
  /** 比較標示與實際長度。 */
  const len = (label, a, b, where) => {
    const v = /^(\d+(?:\.\d+)?) ?(公分|公尺)$/.exec(label || '');
    if (v && Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - Number(v[1])) > 0.01) errors.push(`${where}標示 ${label}，實際 ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(2)}`);
  };
  for (const s of fig.shapes) {
    const n = s.points.length;
    s.points.forEach((p, i) => {
      const [prev, next] = [s.points[(i + n - 1) % n], s.points[(i + 1) % n]];
      len(s.sides?.[i], p, next, `第 ${i + 1} 邊`);
      const [u, v] = [[prev[0] - p[0], prev[1] - p[1]], [next[0] - p[0], next[1] - p[1]]];
      const deg = (Math.acos((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))) * 180) / Math.PI;
      const m = /^(\d+)°$/.exec(s.angles?.[i] || '');
      if (m && Math.abs(deg - Number(m[1])) > 0.1) errors.push(`第 ${i + 1} 角標示 ${m[0]}，實際 ${deg.toFixed(1)}`);
      if ((s.right || []).includes(i) && Math.abs(deg - 90) > 0.01) errors.push(`第 ${i + 1} 角畫了直角記號，實際 ${deg.toFixed(1)}`);
    });
  }
  for (const l of fig.lines || []) len(l.label, l.from, l.to, '圖內線段');
  return errors;
}

/**
 * 檢查 SVG 是否符合遊戲的附圖規定（尺寸、元素、屬性、樣式、字級），以及文字有沒有超出畫面。
 * @param {string} svg SVG 檔內容。
 * @returns {string[]} 錯誤。
 */
export function checkSvg(svg) {
  const e = [];
  if (/NaN|undefined|Infinity/.test(svg)) e.push('有無法計算的數值');
  const box = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 ([\d.]+) ([\d.]+)">/.exec(svg);
  if (!box) return [...e, '根元素或 viewBox 不合'];
  const [w, h] = [Number(box[1]), Number(box[2])];
  if (w < 160 || w > 360 || h < 80 || h > 260) e.push(`尺寸 ${w} × ${h} 不在寬 160～360、高 80～260`);
  for (const [, tag, attrs] of svg.matchAll(/<([a-z]+)([^>]*)>/g)) {
    if (!SVG_TAGS.has(tag)) e.push(`不可使用 <${tag}>`);
    for (const [, key, value] of attrs.matchAll(/([a-zA-Z0-9-]+)="([^"]*)"/g)) {
      if (!SVG_ATTRS.has(key)) e.push(`不可使用屬性 ${key}`);
      if (key === 'class' && !SVG_CLASSES.has(value)) e.push(`不認得的 class「${value}」`);
    }
  }
  const shift = Number(/translate\(0 ([\d.]+)\)/.exec(svg)?.[1] || 0);
  for (const [, x, y, anchor, size, t] of svg.matchAll(/<text class="f-text" x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)" dy="0.35em" font-size="(\d+)">([^<]*)</g)) {
    if (size < 14 || size > 20) e.push(`「${t}」的字級 ${size} 不在 14～20`);
    if ((size * PHONE_WIDTH) / w < MIN_PHONE_TEXT) e.push(`「${t}」在 320 寬的手機上只有 ${((size * PHONE_WIDTH) / w).toFixed(1)} CSS px`);
    const width = [...t].reduce((sum, c) => sum + (/[\d. A-Za-z°]/.test(c) ? 0.6 : 1), 0) * size;
    const left = Number(x) - { start: 0, middle: width / 2, end: width }[anchor];
    if (left < -1 || left + width > w + 1 || Number(y) + shift < size * 0.4 || Number(y) + shift > h - size * 0.4) e.push(`文字「${t}」超出畫面`);
  }
  return e;
}

/**
 * 檢查附圖：種類存在、有文字說明、產生得出 SVG、數值合理。
 * @param {object} q 題目。
 * @returns {string[]} 錯誤。
 */
function checkFigure(q) {
  const { svg: file, alt, spec: f } = q.figure;
  if (!FIGURES[f?.name]) return [`附圖 ${file} 沒有參數或種類不對`];
  const errors = checkSvg(figureSvg(f)).map((m) => `附圖 ${file}：${m}`);
  if (!text(alt) || alt.length < 8) errors.push('附圖缺少文字說明');
  if (f.name === 'shapes') errors.push(...checkShapes(f));
  if (f.name === 'rays') f.labels?.forEach((s, i) => { const m = /^(\d+)°$/.exec(s); if (m && Number(m[1]) !== f.rays[i + 1] - f.rays[i]) errors.push(`角度標示 ${s} 與圖不同`); });
  if (f.name === 'sector') {
    if (/^\d+°$/.test(f.angle || '') && Number.parseInt(f.angle, 10) !== f.degree) errors.push('圓心角標示與圖不同');
    if (/^\d+°$/.test(f.rest || '') && Number.parseInt(f.rest, 10) !== 360 - f.degree) errors.push('扇形以外的角度標示與圖不同');
  }
  if (f.name === 'chart') {
    if (f.labels.length !== f.values.length) errors.push('統計圖的項目與數值個數不同');
    f.values.forEach((v, i) => {
      if (v === null) { if (!alt.includes('還沒畫')) errors.push('文字說明沒有寫出還沒畫的點'); return; }
      if (v > f.max || v < f.from) errors.push(`${f.labels[i]} 超出縱軸`);
      if (((v - (f.from || 0)) * 2) % f.step) errors.push(`${f.labels[i]} 不在刻度或刻度的一半上，讀不出來`);
      if (!alt.includes(String(v)) && !/正中間|到 /.test(alt)) errors.push(`文字說明沒有寫出 ${f.labels[i]} 的數值`);
    });
  }
  if (f.name === 'extrude') {
    // 正面的邊與往後的邊，標示要和座標、depth 相同。
    errors.push(...checkShapes({ shapes: [{ points: f.profile, sides: f.edges }] }));
    const d = /^(\d+(?:\.\d+)?) /.exec(f.depthLabel || '');
    if (d && Number(d[1]) !== f.depth) errors.push(`往後的邊標示 ${f.depthLabel}，實際 ${f.depth}`);
  }
  if (f.name === 'cubes' && f.heights.some((row, r) => row.some((n, c) => r > 0 && n > f.heights[r - 1][c]))) errors.push('前排比後排高，後排的積木會被擋住');
  if (f.name === 'pie') {
    if (f.parts.reduce((sum, p) => sum + p[1], 0) !== 100) errors.push('圓形圖合計不是 100%');
    f.parts.forEach(([name, v], i) => {
      if (f.hide?.includes(i) ? alt.includes(`${v}%`) && !f.parts.some((p, j) => j !== i && p[1] === v) : !alt.includes(`${name} ${v}%`)) errors.push(`圓形圖「${name}」與文字說明不一致`);
    });
  }
  return errors;
}

/**
 * 檢查一題的格式、文字與提示。
 * @param {object} q 題目。
 * @param {Map<string, object>} units 單元 id 對應單元。
 * @returns {string[]} 錯誤；沒有問題時為空陣列。
 */
export function checkQuestion(q, units) {
  const e = [];
  const u = units.get(q.unit);
  if (!u) return [`單元 ${q.unit} 不存在`];
  if (!new RegExp(`^m${q.grade}-\\d{3,}$`).test(q.id)) e.push('id 格式應為 m<年級>-<三位數以上流水號>');
  if (!new RegExp(`^${q.unit}-[a-z-]+$`).test(q.card)) e.push('card 格式應為 <單元>-<知識重點>');
  if (q.grade !== u.grade) e.push('年級與單元不同');
  if (!DEPTHS[q.depth]) e.push('depth 代碼');
  if (!TYPES[q.type]) return [...e, '題型代碼'];
  if (!text(q.question) || !text(q.explain)) e.push('題目或詳解為空');
  if (!Array.isArray(q.keys) || q.keys.length !== 2 || !q.keys.every(text) || q.keys[0] === q.keys[1]) return [...e, '提示（keys）須為不同的 2 段'];
  const all = textsOf(q);
  /** 「錯在哪裡」的題目會故意寫出錯誤的算式。 */
  const wrongShown = /錯|改正/.test(q.question);
  for (const s of all) {
    for (const [bad, good] of WORDS) if (s.includes(bad)) e.push(`「${bad}」應寫「${good}」`);
    if (/[+*=<>≈()]|\d ?- ?\d| x \d/.test(s)) e.push(`算式須用全形符號：${s}`);
    if (/\//.test(s.replace(/([\d□△]+)\/([\d□]+)/g, ''))) e.push(`「/」只能用來寫分數：${s}`);
    if (/\d,\d{3}/.test(s)) e.push(`數字不加逗號：${s}`);
    if (/\d(公分|公尺|公里|平方|公斤|公升|元|度|個|人)/.test(s)) e.push(`數字和單位之間要空一格：${s}`);
    if (!(wrongShown && s === q.question)) for (const x of checkEquations(s).errors) e.push(`等式不成立：${x}`);
  }
  const hints = hintsOf(q);
  if (/下圖|上圖|看(長條|折線)圖|下表/.test(q.question) !== Boolean(q.figure) ) e.push('題目提到圖表，與有沒有附圖不一致');
  if (q.figure) e.push(...checkFigure(q));
  const given = new Set([...numbersIn(q.question), ...numbersIn(JSON.stringify(shownSpec(q.figure?.spec)))].map(keyOf));
  /** 提示寫出答案的數值（題目原本就有的數除外）。 */
  const leaks = (value, list) => { if (!given.has(keyOf(value))) for (const h of list) if (numbersIn(h).some((x) => keyOf(x) === keyOf(value))) e.push(`提示寫出答案 ${value}：${h}`); };

  if (q.type === 'choice') {
    if (q.options?.length !== 4) return [...e, '選項須 4 個'];
    if (new Set(q.options.map((o) => o.text)).size !== 4) e.push('選項重複');
    if (!(q.answer >= 0 && q.answer < 4)) return [...e, 'answer 不合法'];
    q.options.forEach((o, i) => { if (!text(o.text) || (i === q.answer ? o.hint !== undefined : !text(o.hint))) e.push(`選項「${o.text}」的文字或提示不完整`); });
    const right = q.options[q.answer].text;
    for (const h of hints) if (right.length > 1 && !/^\d/.test(right) && !q.question.includes(right) && h.includes(right)) e.push(`提示寫出正確選項：${h}`);
    // 遊戲建置時的規則：正確選項 2 個字以上且不是純數字時，提示不得出現同樣的文字。
    if (right.length >= 2 && !/^[\d./又 ]+$/.test(right)) for (const h of hints) if (h.includes(right)) e.push(`提示出現正確選項「${right}」：${h}`);
    const values = q.options.map((o) => evaluate(o.text.replace(/ ?[^\d又/.：＋－×÷（）]+$/, '')));
    if (values.every(Boolean) && q.options.every((o) => /^\d+(\.\d+|\/\d+|又\d+\/\d+)?( ?[^\d＋－×÷：]*)?$/.test(o.text))) {
      const units4 = q.options.map((o) => o.text.replace(/^[\d.又/]+ ?/, ''));
      if (!/最簡分數|約分|分子/.test(q.question) && new Set(values.map((v, i) => `${v.n}/${v.d}${units4[i]}`)).size !== 4) e.push('有兩個選項的數值相同');
      if (!(/\//.test(right) && values[q.answer].d === 1)) leaks(right.replace(/ ?[^\d又/.]+$/, ''), hints);
    }
    const others = q.options.filter((_, i) => i !== q.answer).map((o) => o.text.length);
    const avg = others.reduce((a, b) => a + b) / 3;
    if (right.length > avg * 1.5 && right.length - avg >= 5) e.push(`正確選項明顯較長（${right.length} 字，其他平均 ${avg.toFixed(1)} 字）`);
  } else if (q.type === 'number') {
    const shape = SHAPES[q.input];
    if (!shape) return [...e, `不認得的 input ${q.input}`];
    if (typeof q.answer !== 'string' || !shape.test(q.answer) || !toFrac(written(q.answer))) return [...e, `answer 格式不合「${q.answer}」`];
    const f = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(q.answer);
    if (/^0\d|\.\d*0$/.test(q.answer)) e.push('答案開頭或小數尾端有多餘的 0');
    // 答案是整數、常見錯誤是小數或分數時，用小數或分數鍵盤，才不會洩漏答案的形式。
    const whole = /^\d+$/.test(q.answer);
    if (q.input !== 'integer' && whole && !(q.wrong || []).some((w) => !/^\d+$/.test(w.value))) e.push('答案是整數時，input 應為 integer');
    if (q.input === 'fraction' && !whole) {
      if (!f || (f[1] && Number(f[2]) >= Number(f[3]))) e.push('fraction 的答案須為分數或帶分數');
      if (f && gcd(Number(f[2]), Number(f[3])) !== 1) e.push('答案沒有約成最簡分數');
      if (!['value', 'simplest'].includes(q.accept)) e.push('分數題須寫明 accept');
      if (q.accept === 'simplest' && !q.question.includes('最簡分數')) e.push('題目須寫明「最簡分數」');
      if (q.accept === 'value' && !q.question.includes('用分數回答')) e.push('題目須寫明「用分數回答」');
    } else if (q.accept !== undefined) e.push('accept 只用於分數題');
    if (/帶分數回答|假分數回答/.test(q.question)) e.push('遊戲不限制帶分數或假分數，題目不得要求');
    for (const k of ['prefix', 'suffix']) if (q[k] !== undefined && (!text(q[k]) || q[k].length > 8)) e.push(`${k} 須為 1～8 個字`);
    if (q.suffix && !(q.suffix === '%' && q.question.includes('百分之幾')) && !`${q.question}${JSON.stringify(q.figure?.spec || '')}`.includes(q.suffix)) e.push(`題目沒有寫出單位「${q.suffix}」`);
    leaks(written(q.answer), hints);
    for (const w of q.wrong || []) {
      if (typeof w.value !== 'string' || !shape.test(w.value) || !toFrac(written(w.value)) || !text(w.hint)) e.push(`常見錯誤「${w.value}」格式不合`);
      else if (eq(written(w.value), written(q.answer))) e.push('常見錯誤與正確答案相同');
    }
    if (new Set((q.wrong || []).map((w) => keyOf(written(w.value)))).size !== (q.wrong || []).length) e.push('常見錯誤重複');
  } else if (q.type === 'order') {
    if (!(q.items?.length >= 3 && q.items.length <= 5) || !q.items.every(text) || new Set(q.items).size !== q.items.length) e.push('排序項目須 3～5 個且不重複');
    if (!/由|順序/.test(q.question)) e.push('題目須寫明排序的方向');
  } else {
    if (!(q.bins?.length >= 2 && q.bins.length <= 3)) e.push('類別須 2～3 個');
    if (!(q.cards?.length >= 4 && q.cards.length <= 8) || new Set(q.cards.map((c) => c.text)).size !== q.cards.length) e.push('卡片須 4～8 張且不重複');
    if (!q.cards.every((c) => text(c.text) && text(c.hint) && c.bin >= 0 && c.bin < q.bins.length)) e.push('卡片內容不完整');
    if (!q.bins.every((_, i) => q.cards.some((c) => c.bin === i))) e.push('有類別沒有卡片');
  }
  return e;
}

/**
 * 以獨立的驗算函式算出答案，與題庫比對；選擇題同時確認其他選項都不成立。
 * @param {object} q 題目。
 * @param {string | Function | symbol | undefined} solve 驗算式或函式。
 * @returns {{status: 'ok' | 'concept' | 'fail', message?: string}} 結果。
 */
export function verify(q, solve) {
  if (solve === CONCEPT) return { status: 'concept' };
  if (solve === undefined) return { status: 'fail', message: '沒有驗算函式' };
  /** 失敗結果。 */
  const fail = (message) => ({ status: 'fail', message });
  /** 數值相等：先比分數，函式回傳的浮點數容許極小誤差。 */
  const same = (got, want) => (typeof got === 'object' && got ? eq(got, want) : typeof got === 'number' && Math.abs(got - num(want)) < 1e-9);
  let value = null;
  if (typeof solve === 'string') {
    value = evaluate(solve);
    if (!value) return fail(`驗算式無法計算：${solve}`);
    const known = new Set(numbersIn([q.question, JSON.stringify(q.figure?.spec || ''), ...(q.items || [])].join(' ')).flatMap((x) => [x, ...x.split(/又|\//)]));
    [...'零一二三四五六七八九'].forEach((c, i) => { if (q.question.includes(c)) known.add(String(i)); });
    if (q.question.includes('兩')) known.add('2');
    const odd = numbersIn(solve).flatMap((x) => (known.has(x) ? [] : x.split(/又|\//))).filter((x) => !known.has(x) && !CONSTANTS.has(x));
    if (odd.length) return fail(`驗算式用了題目沒有的數：${odd.join('、')}`);
  }
  if (q.type === 'number') {
    const got = value || solve(q, q.figure?.spec);
    return same(got, written(q.answer)) ? { status: 'ok' } : fail(`算出 ${JSON.stringify(got)}，題庫是 ${q.answer}`);
  }
  if (q.type === 'choice') {
    if (typeof solve === 'function' && solve.length === 0) value = solve();
    const texts = q.options.map((o) => o.text);
    /** 取選項開頭的數值。 */
    const lead = (t) => toFrac((/^\d+(?:又\d+\/\d+|\/\d+|\.\d+)?/.exec(t) || [''])[0]);
    const hit = texts.filter((t) => (value !== null ? lead(t) && same(value, lead(t)) : solve(t, texts, q.figure?.spec) === true));
    return hit.length === 1 && hit[0] === texts[q.answer] ? { status: 'ok' } : fail(`符合的選項是「${hit.join('」「')}」，題庫是「${texts[q.answer]}」`);
  }
  if (q.type === 'order') {
    const v = q.items.map((t) => solve(t));
    return v.every((x, i) => typeof x === 'number' && !Number.isNaN(x) && (!i || x > v[i - 1] + 1e-9)) ? { status: 'ok' } : fail(`順序不是遞增：${v}`);
  }
  const wrong = q.cards.filter((c) => solve(c.text) !== c.bin);
  return wrong.length ? fail(`分類不同：${wrong.map((c) => `${c.text}→${solve(c.text)}`)}`) : { status: 'ok' };
}

/** 題目文字的相鄰兩字集合；數字先換成 #，換數字的題目會變成一樣。 */
function grams(q) {
  const s = [q.question, ...(q.items || []), ...(q.cards || []).map((c) => c.text)].join('').replace(/[\d.]+/g, '#').replace(/[\s，。？！、：；「」（）]/g, '');
  return new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
}

/**
 * 找出文字太相似（只換數字）的題目。
 * @param {object[]} questions 題目。
 * @param {number} [limit] 相似度門檻（Jaccard）。
 * @returns {Array<[string, string, number]>} 兩題的 id 與相似度。
 */
export function findSimilar(questions, limit = MAX_SIMILAR) {
  const sets = questions.map(grams);
  const out = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    if (sets[i].size < 6 || sets[j].size < 6) continue;
    let both = 0;
    for (const g of sets[i]) if (sets[j].has(g)) both++;
    const s = both / (sets[i].size + sets[j].size - both);
    if (s >= limit) out.push([questions[i].id, questions[j].id, s]);
  }
  return out;
}

/**
 * 檢查整個題庫。
 * @param {Awaited<ReturnType<typeof loadBank>>} bank 題庫資料。
 * @returns {{errors: string[], concept: string[], verified: number, equations: number, similar: Array<[string, string, number]>}} 結果。
 */
export function checkBank({ units, questions, specs, solvers }) {
  const errors = [];
  const concept = [];
  const map = new Map(units.map((u) => [u.id, u]));
  let verified = 0;
  let equations = 0;
  if (new Set(questions.map((q) => q.id)).size !== questions.length) errors.push('題目 id 重複');
  for (const q of questions) {
    for (const m of checkQuestion(q, map)) errors.push(`${q.id}：${m}`);
    for (const s of textsOf(q)) equations += checkEquations(s).checked;
    const r = verify(q, solvers[q.id]);
    if (r.status === 'ok') verified++;
    else if (r.status === 'concept') concept.push(q.id);
    else errors.push(`${q.id}：驗算失敗，${r.message}`);
  }
  const used = new Set(questions.filter((q) => q.figure).map((q) => q.figure.svg));
  for (const [name, spec] of Object.entries(specs)) {
    const file = new URL(`figures/${name}.svg`, ROOT);
    if (!used.has(name)) errors.push(`附圖 ${name} 沒有題目使用`);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== figureSvg(spec)) errors.push(`附圖 ${name}.svg 與參數不同，請執行 figures.mjs`);
  }
  for (const f of readdirSync(new URL('figures/', ROOT))) if (f.endsWith('.svg') && !specs[f.slice(0, -4)]) errors.push(`${f} 沒有附圖參數`);
  const ids = new Set(questions.map((q) => q.id));
  for (const id of Object.keys(solvers)) if (!ids.has(id)) errors.push(`${id}：有驗算函式但沒有題目`);
  for (const u of units.filter((x) => questions.some((q) => q.unit === x.id))) {
    const qs = questions.filter((q) => q.unit === u.id);
    if (qs.length < MIN_PER_UNIT) errors.push(`${u.id}：只有 ${qs.length} 題`);
    for (const [d, min] of Object.entries(MIN_SHARE)) if (qs.filter((q) => q.depth === d).length < qs.length * min) errors.push(`${u.id}：${DEPTHS[d]}題太少`);
    for (const c of new Set(qs.map((q) => q.card))) if (qs.filter((q) => q.card === c).length > MAX_SAME_CARD) errors.push(`${u.id}：知識重點 ${c} 超過 ${MAX_SAME_CARD} 題`);
    if (new Set(qs.map((q) => q.type)).size < 3) errors.push(`${u.id}：題型少於 3 種`);
  }
  for (const g of new Set(questions.map((q) => q.grade))) {
    const c = questions.filter((q) => q.grade === g && q.type === 'choice');
    const long = c.filter((q) => q.options.every((o, i) => i === q.answer || o.text.length < q.options[q.answer].text.length)).length;
    if (long > c.length * MAX_LONGEST_SHARE) errors.push(`小${'四五六'[g - 4]}：正確選項最長的題目占 ${((long / c.length) * 100).toFixed(0)}%`);
    for (let i = 0; i < 4; i++) if (c.filter((q) => q.answer === i).length > c.length * 0.4) errors.push(`小${'四五六'[g - 4]}：正確答案太常在第 ${i + 1} 個`);
  }
  const similar = findSimilar(questions);
  for (const [a, b, s] of similar) errors.push(`${a} 與 ${b} 題目太相似（${(s * 100).toFixed(0)}%）`);
  return { errors, concept, verified, equations, similar };
}
