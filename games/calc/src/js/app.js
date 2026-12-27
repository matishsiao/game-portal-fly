// 計算機畫面：按鍵、鍵盤輸入、即時結果與計算紀錄。

import { evaluate, press, display } from './calc.js';
import { loadHistory, saveHistory, HISTORY_LIMIT } from './storage.js';
import { trackPlay, guardFreeze } from './playlog.js';
import { ask, closeDialogs, setupShell } from './shell.js';

/**
 * 以 id 取得元素。
 * @param {string} id 元素 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(id);

/** 鍵盤按鍵對應的計算機按鍵（數字與運算子以外）。 */
const KEYBOARD = { Enter: '=', '=': '=', Backspace: 'back', Escape: 'clear', Delete: 'clear', x: '*', X: '*', '×': '*', '÷': '/', ',': '.' };

let state = { expr: '', done: false };
let entries = loadHistory();

/**
 * 更新算式與結果。
 * @param {string} [error] 錯誤說明。
 */
function render(error = '') {
  const expr = $('expr');
  const result = $('result');
  expr.textContent = display(state.expr) || '0';
  expr.classList.toggle('done', state.done);
  // 只看得到右邊；左邊還有內容時淡出，避免把截斷的數字看成完整的。
  expr.classList.toggle('more', expr.scrollWidth > expr.clientWidth);
  expr.scrollLeft = expr.scrollWidth;
  result.classList.toggle('error', !!error);
  if (error) {
    result.textContent = `✕ ${error}`;
    return;
  }
  const r = state.done ? { ok: false } : evaluate(state.expr.replace(/[-+*/(]+$/, ''));
  result.textContent = state.done && entries[0] ? `${display(entries[0].expr)} =` : r.ok ? `= ${display(String(r.value))}` : '';
}

/**
 * 處理一次按鍵。
 * @param {string} key 按鍵代碼。
 */
function onKey(key) {
  if (key !== '=') {
    state = press(state, key);
    render();
    return;
  }
  if (!state.expr || state.done) return;
  const r = evaluate(state.expr);
  if (!r.ok) {
    render(r.error);
    return;
  }
  entries = [{ expr: state.expr, result: String(r.value) }, ...entries].slice(0, HISTORY_LIMIT);
  saveHistory(entries);
  state = { expr: String(r.value), done: true };
  render();
}

/** 重建計算紀錄列表。 */
function renderHistory() {
  const list = $('history-list');
  list.textContent = '';
  for (const r of entries) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = '<small></small><b></b>';
    btn.firstChild.textContent = `${display(r.expr)} =`;
    btn.lastChild.textContent = display(r.result);
    btn.addEventListener('click', () => {
      state = { expr: r.result, done: false };
      render();
      $('history-dialog').close();
    });
    li.append(btn);
    list.append(li);
  }
  $('history-empty').hidden = entries.length > 0;
  $('history-clear').hidden = entries.length === 0;
}

/** 啟動程式。 */
function init() {
  const play = trackPlay('calc');
  guardFreeze({
    /** 凍結時記下使用時間並關閉對話框。 */
    onLock: () => {
      play.flush();
      closeDialogs();
    },
    onUnlock: play.resume,
  });
  setupShell('calc');
  $('keys').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn) onKey(btn.dataset.key);
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], .pf-lock')) return;
    // 焦點在鍵盤以外的按鈕或連結時，Enter 維持原本的作用。
    if (e.key === 'Enter' && e.target.closest('a, button') && !e.target.closest('#keys')) return;
    const key = KEYBOARD[e.key] || (/^[-0-9.+*/%()]$/.test(e.key) ? e.key : null);
    if (!key) return;
    e.preventDefault();
    onKey(key);
  });
  const dialog = $('history-dialog');
  $('history-btn').addEventListener('click', () => {
    renderHistory();
    dialog.showModal();
  });
  $('history-close').addEventListener('click', () => dialog.close());
  $('history-clear').addEventListener('click', async () => {
    if ((await ask({ title: '確定清除全部計算紀錄？', ok: '清除全部', danger: true })) === null) return;
    entries = [];
    saveHistory(entries);
    renderHistory();
    render();
  });
  render();
}

init();
