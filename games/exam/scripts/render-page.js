// 在瀏覽器頁面裡執行的逐題畫面檢查（由 check-render.mjs 注入，不隨網站散布）：以真正的畫面作答每一題，量測文字、附圖、選項與短文有沒有超出或被擋住。

/** 各種可以放文字的框；文字不能超出最近的一個。 */
const BOXES = '.choice, .chip, .slot, .bin-head, .bin, .key, .num-field, .num-box, .tool-btn, .next-btn, .passage, .material, .hints, .explain, .sheet, .work, .result-item, .history, .screen';
/** 文字上下也不能超出的框。 */
const BUTTONS = '.choice, .chip, .slot, .bin-head, .key, .num-field, .num-box, .tool-btn, .next-btn';
/** 附圖的字至少多大（CSS px）。 */
const MIN_FIGURE_TEXT = 11.9;

// 手機的捲軸不佔寬度；測試用的 WebKit 會固定顯示捲軸，隱藏後才和手機相同。
document.head.insertAdjacentHTML('beforeend', '<style>::-webkit-scrollbar { display: none; }</style>');

/**
 * 依 id 取得元素。
 * @param {string} id 元素 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(id);

/**
 * 檢查一個區域的文字與附圖。
 * @param {HTMLElement} root 區域。
 * @returns {string[]} 問題。
 */
function overflow(root) {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push('整頁可以左右捲動');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    // 剩餘次數的小圓標本來就疊在按鈕的角落。
    if (!node.data.trim() || el.closest('svg, .tool-badge')) continue;
    // 只量看得到的字，行尾的空白可以超出。
    const words = [...node.data.matchAll(/[^\s\u3000]+/g)].map((m) => {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      return range.getBoundingClientRect();
    });
    const r = { left: Math.min(...words.map((w) => w.left)), right: Math.max(...words.map((w) => w.right)), top: Math.min(...words.map((w) => w.top)), bottom: Math.max(...words.map((w) => w.bottom)), width: Math.max(...words.map((w) => w.width)) };
    if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
    const box = el.closest(BOXES);
    const b = box.getBoundingClientRect();
    if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`文字超出 ${box.className || box.id}：${node.data.trim().slice(0, 16)}（${Math.round(r.left)}～${Math.round(r.right)}，框 ${Math.round(b.left)}～${Math.round(b.right)}）`);
    if (box.matches(BUTTONS) && (r.top < b.top - 2 || r.bottom > b.bottom + 2)) out.push(`文字上下超出 ${box.className}：${node.data.trim().slice(0, 16)}`);
  }
  for (const el of root.querySelectorAll('.sheet, .work, .passage, .material, .choice, .chip, .bin')) if (el.clientWidth && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1) out.push(`${el.className} 內容比框寬 ${el.scrollWidth - el.clientWidth}px`);
  for (const svg of root.querySelectorAll('.figure svg')) {
    const s = svg.getBoundingClientRect();
    if (!s.width) continue;
    const scale = s.width / svg.viewBox.baseVal.width;
    if (s.left < 0 || s.right > innerWidth) out.push('附圖超出畫面');
    for (const t of svg.querySelectorAll('text')) {
      const r = t.getBoundingClientRect();
      if (r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 3 || r.bottom > s.bottom + 3) out.push(`附圖文字超出：${t.textContent}`);
      const size = parseFloat(getComputedStyle(t).fontSize) * scale;
      if (size < MIN_FIGURE_TEXT) out.push(`附圖文字太小：${t.textContent} ${size.toFixed(1)}px`);
    }
  }
  return out;
}

/**
 * 作答畫面的直向配置：題目、短文與作答區都看得到，內容捲得到底。
 * @param {boolean} fresh 是否剛出現、還沒作答。
 * @returns {string[]} 問題。
 */
function layout(fresh) {
  const out = [];
  const [sheet, work, tools] = [$('sheet'), $('work'), document.querySelector('.tools')].map((el) => el.getBoundingClientRect());
  if (tools.bottom > innerHeight + 1) out.push('工具列超出畫面下方');
  if (work.top < sheet.bottom - 1 && work.left < sheet.right - 1) out.push('作答區蓋住題目');
  if (work.bottom > tools.top + 1) out.push('作答區蓋住工具列');
  if (fresh) {
    const q = $('question').getBoundingClientRect();
    // 只有資料表、沒有短文的題目（社會科學）本來就是先看資料再看題目。
    if (Math.min(q.bottom, q.top + 34) > sheet.bottom + 1 && ($('material').childElementCount === 0 || !$('passage').hidden)) out.push(`題目第一行要捲動才看得到（差 ${Math.round(Math.min(q.bottom, q.top + 34) - sheet.bottom)}px）`);
    const choices = [...document.querySelectorAll('#work .choice, #work .pool .chip')];
    const seen = choices.filter((c) => c.getBoundingClientRect().bottom <= work.bottom + 2).length;
    if (seen < Math.min(2, choices.length)) out.push(`只看得到 ${seen} / ${choices.length} 個選項`);
    else if (seen < choices.length) out.push(`（提醒）作答區要捲動：看得到 ${seen} / ${choices.length} 個，差 ${Math.round($('work').scrollHeight - $('work').clientHeight)}px`);
  }
  const passage = $('passage');
  if (!passage.hidden && passage.open) {
    if (passage.clientHeight < 110) out.push(`短文只有 ${passage.clientHeight}px 高`);
    passage.scrollTop = 1e6;
    const last = $('passage-text').lastElementChild.getBoundingClientRect();
    if (last.bottom > passage.getBoundingClientRect().bottom + 2) out.push('短文捲不到底');
    passage.scrollTop = 0;
  }
  return out;
}

/**
 * 按下符合選擇器的按鈕。
 * @param {string} selector 選擇器。
 */
function press(selector) {
  document.querySelector(selector).click();
}

/**
 * 以畫面上的按鈕填入答案。
 * @param {object} q 題目。
 * @param {number[]} order 顯示順序。
 * @param {boolean} right 是否填正確答案。
 */
function fill(q, order, right) {
  if (q.type === 'choice') press(`[data-choice="${right ? order.indexOf(q.answer) : order.findIndex((i) => i !== q.answer)}"]`);
  else if (q.type === 'number') {
    const text = right ? q.answer : (q.wrong || [])[0]?.value || (q.answer === '7' ? '8' : '7');
    press('[data-key="clear"]');
    const parts = q.input === 'fraction' && text.includes('/') ? [text.includes(' ') ? text.split(' ')[0] : '', ...text.split(' ').at(-1).split('/')] : [text];
    parts.forEach((part, i) => {
      if (q.input === 'fraction') press(`[data-field="${i}"]`);
      for (const k of part) press(`[data-key="${k}"]`);
    });
  } else if (q.type === 'order') {
    const n = q.items.length;
    const locked = [...document.querySelectorAll('#work .slot')].map((s) => s.classList.contains('locked'));
    // 填錯時整個往後移一格。
    for (let i = 0; i < n; i++) if (!locked[i]) press(`[data-item="${order.indexOf(right ? i : (i + 1) % n)}"]`);
  } else {
    order.forEach((index, d) => {
      const card = document.querySelector(`[data-card="${d}"]`);
      if (card.classList.contains('locked')) return;
      card.click();
      press(`[data-bin="${(q.cards[index].bin + (right ? 0 : 1)) % q.bins.length}"]`);
    });
  }
}

/**
 * 依序檢查目前這份評量的每一題。
 * @param {Record<string, object>} questions 題目（id → 題目）。
 * @param {'mock' | 'quest'} mode 模擬考只看還沒作答的畫面；闖關另看答錯後的提示與答對後的詳解。
 * @returns {{id: string, state: string, problems: string[]}[]} 有問題的畫面。
 */
export function walk(questions, mode) {
  const out = [];
  const { items } = JSON.parse(localStorage.getItem('exam.save'));
  items.forEach(({ id, order }, i) => {
    const q = questions[id];
    /** 記下目前畫面的問題。 */
    const note = (state, fresh = false) => {
      const problems = [...overflow($('game')), ...layout(fresh)];
      if (mode === 'mock' && !($('explain').hidden && $('hints').hidden && !$('explain-text').textContent && !$('hints-list').textContent && !document.querySelector('#work .correct, #work .wrong, #work .locked'))) problems.push('模擬考出現提示、詳解或對錯');
      if (problems.length) out.push({ id, state, problems });
    };
    note('題目', true);
    if (mode === 'mock') {
      fill(q, order, false);
      note('模擬考作答後');
    } else {
      fill(q, order, false);
      if (q.type !== 'choice') press('#check-btn');
      if ($('hints').hidden) out.push({ id, state: '答錯', problems: ['答錯後沒有提示'] });
      note('答錯');
      fill(q, order, true);
      if (q.type !== 'choice') press('#check-btn');
      if ($('explain').hidden) out.push({ id, state: '答對', problems: ['填正確答案後沒有詳解'] });
      note('答對');
    }
    if (i < items.length - 1) press('#next-btn');
  });
  return out;
}

/**
 * 模擬考交卷，等結果的對話框出現。
 */
export function submit() {
  press('#next-btn');
  press('#modal-actions .danger');
}

/**
 * 檢查家長頁或交卷結果裡每一題的題目、答案與詳解，以及附圖放大。
 * @param {string} state 畫面名稱。
 * @param {string} selector 清單的位置。
 * @returns {{id: string, state: string, problems: string[]}[]} 有問題的題目。
 */
export function walkList(state, selector) {
  const out = [];
  for (const d of document.querySelectorAll(`${selector} details`)) d.open = true;
  const page = document.documentElement.scrollWidth > innerWidth ? ['整頁可以左右捲動'] : [];
  document.querySelectorAll(`${selector} .result-item`).forEach((item, i) => {
    const problems = [...page, ...overflow(item)];
    const zoom = item.querySelector('[data-zoom]');
    if (zoom) {
      zoom.click();
      const svg = document.querySelector('#zoom-box svg').getBoundingClientRect();
      const box = $('figure-zoom').getBoundingClientRect();
      if (svg.width < Math.min(500, zoom.getBoundingClientRect().width)) problems.push('放大後沒有比較大');
      if (box.right > innerWidth || box.bottom > innerHeight || $('zoom-close').getBoundingClientRect().bottom > innerHeight) problems.push('放大的附圖超出畫面');
      $('zoom-close').click();
    }
    if (problems.length) out.push({ id: `第 ${i + 1} 題`, state, problems: [...new Set(problems)] });
  });
  return out;
}
