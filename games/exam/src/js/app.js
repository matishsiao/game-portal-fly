// 主程式：畫面切換（首頁、選範圍、闖關地圖、作答、家長頁）、四種題型的作答、模擬考、訂正關、結果、休息提醒、計時、Service Worker 與離線狀態。

import {
  DIFFICULTIES, DIFFICULTY_KEYS, KEY_COUNT, canFix, canReveal, check, choose, createGame, currentItem, fixProgress, goTo, hintsLeft, inMock, isAnswered, isOver, isPerfect,
  nextQuestion, placeOrder, placeSort, reveal, scopeResults, setField, showKey, stageAt, stageItems, starsOf, startFix, submitMock, typeKey, typeSlash, unplace, wrongItems, firstTryScore,
} from './game.js';
import { GAME_TITLE, JUDGE_SIZE, MIN_SIZE, MOCK_TIME, MODE_LABEL, REVIEW_SIZE, SIZES } from './exam/config.js';
import { createBank, subjectOf } from './exam/bank.js';
import { entryText, judgeNumber, sameValue } from './exam/number.js';
import { dueQuestions, pickExam, pickReview } from './exam/pick.js';
import { dateKey, isDue } from './exam/srs.js';
import { esc, isPunctuation, passageHtml, plainText, richText } from './exam/text.js';
import * as rest from './rest.js';
import * as store from './storage.js';
import { trackPlay, guardFreeze } from './playlog.js';
import { watchUpdates } from './updater.js';
import { emptyState, setupLobbyHome, themeButton, uiIcon, winHead } from './ui.js';

/** 暫時訊息顯示時間（毫秒）。 */
const MESSAGE_MS = 3000;
/** 選項的顯示代號。 */
const LETTERS = ['A', 'B', 'C', 'D'];
/** 題型的顯示名稱。 */
const TYPE_LABEL = { choice: '選擇題', order: '排順序', sort: '分類', number: '填數字' };
/** 填數字題（分數）三個格子的名稱。 */
const FIELD_LABEL = ['整數', '分子', '分母'];
/** 某個範圍第一次答對達到這個比例，結果頁列為「這次答對的範圍」。 */
const CORRECT_RATE = 0.8;
/** 闖關地圖每一列的高度（px），與 style.css 的 `.path li` 相同。 */
const ROW_HEIGHT = 108;
/** 畫面代碼。 */
const SCREENS = ['home', 'setup', 'map', 'game', 'parent'];

/**
 * 依 id 取得元素。
 * @param {string} id 元素 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(id);

/** 所有用到的元素；鍵為 id 改成小駝峰，例如 `next-btn` → `nextBtn`。 */
const els = Object.fromEntries([...document.querySelectorAll('[id]')].map((el) => [el.id.replace(/-(\w)/g, (_, c) => c.toUpperCase()), el]));
els.modalDialog = document.querySelector('#modal .dialog');

/** 執行期狀態。 */
const app = {
  screen: 'home',
  state: null,
  bank: createBank([]),
  paused: false,
  running: false,
  segmentStart: 0,
  tickTimer: 0,
  message: '',
  messageTimer: 0,
  settings: store.loadSettings(),
  rest: rest.createRest(),
  registration: null,
  modalResolve: null,
  /** 分類題中目前選取的卡片顯示位置（-1 為未選取；不存檔）。 */
  selectedCard: -1,
  /** 玩家對各篇短文選擇的展開或收合（不存檔）。 */
  passageOpen: {},
  /** 作答區目前顯示的題目，換題時捲回最上面。 */
  shown: '',
  /** 模擬考時間到的對話框是否已經開啟。 */
  timeUp: false,
};

// ---------- 共用工具 ----------

/**
 * 將毫秒格式化為 mm:ss，超過 1 小時為 h:mm:ss。
 * @param {number} ms 毫秒。
 * @returns {string} 時間字串。
 */
function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * 由題目 id 取得題目。
 * @param {string} id 題目 id。
 * @returns {object | null} 題目。
 */
function lookup(id) {
  return app.bank.lookup(id);
}

/**
 * 依科目排版題目文字（直式分數、注音）。
 * @param {string} text 原文。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function rich(text, q) {
  return richText(text, app.bank.subject(q.subjectId).format);
}

/**
 * 題目文字的純文字版本（`aria-label` 用）。
 * @param {string} text 原文。
 * @param {object} q 題目。
 * @returns {string} 純文字。
 */
function plain(text, q) {
  return plainText(text, app.bank.subject(q.subjectId).format);
}

/**
 * 取得目前累計耗時（含進行中的這一段）。
 * @returns {number} 毫秒。
 */
function currentElapsed() {
  if (!app.state) return 0;
  return app.state.elapsedMs + (app.running ? performance.now() - app.segmentStart : 0);
}

/** 立即存檔（使用目前累計耗時，不修改記憶體中的狀態）；已完成的評量不存。 */
function persist() {
  if (!app.state || isOver(app.state)) return;
  store.writeSave({ ...app.state, elapsedMs: currentElapsed() }, lookup);
}

// ---------- 計時 ----------

/** 開始計時；只在作答畫面、未暫停且未完成時有效。 */
function startTimer() {
  if (app.running || app.screen !== 'game' || !app.state || isOver(app.state) || app.paused) return;
  app.running = true;
  app.segmentStart = performance.now();
  app.tickTimer = setInterval(tick, 1000);
  tick();
}

/** 每秒更新時間；計時的模擬考時間到時詢問是否交卷。 */
function tick() {
  renderTimer();
  const s = app.state;
  if (s.limitMs && inMock(s) && currentElapsed() >= s.limitMs && !app.timeUp) askTimeUp();
}

/**
 * 停止計時並把這一段時間加入累計值（也計入休息提醒的連續遊玩時間）。
 * @param {boolean} [save=true] 是否同時存檔。
 */
function stopTimer(save = true) {
  if (app.running) {
    const seg = performance.now() - app.segmentStart;
    app.state.elapsedMs += seg;
    rest.addPlay(app.rest, seg);
    app.running = false;
    clearInterval(app.tickTimer);
  }
  if (save) persist();
  renderTimer();
}

/** 更新畫面上的耗時；計時的模擬考顯示剩餘時間。 */
function renderTimer() {
  const s = app.state;
  const countdown = !!s && !!s.limitMs && inMock(s);
  els.timer.textContent = countdown ? `剩 ${formatTime(Math.max(0, s.limitMs - currentElapsed()))}` : formatTime(currentElapsed());
  els.timer.setAttribute('aria-label', countdown ? '剩餘時間' : '耗時');
}

/** 模擬考時間到：可以交卷，或延長時間，不自動交卷。 */
async function askTimeUp() {
  app.timeUp = true;
  const minutes = MOCK_TIME.extend / 60000;
  const choice = await openModal({
    title: '時間到了',
    html: `<p>可以現在交卷，也可以再寫 ${minutes} 分鐘。已經寫好的答案都還在。</p>`,
    actions: [
      { label: `再給我 ${minutes} 分鐘`, value: 'more' },
      { label: '交卷', value: 'submit', className: 'primary' },
    ],
    dismissValue: 'more',
  });
  app.timeUp = false;
  const s = app.state;
  if (!s || !inMock(s)) return;
  if (choice === 'submit') {
    submitNow();
    return;
  }
  s.limitMs = Math.ceil(currentElapsed()) + MOCK_TIME.extend;
  persist();
  renderTimer();
}

// ---------- 主題與設定 ----------

const THEME_LABEL = { system: '主題：跟隨系統', light: '主題：淺色', dark: '主題：深色' };

/** 套用目前主題設定。 */
function applyTheme() {
  const { theme } = app.settings;
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  themeButton(els.themeBtn, theme);
}

/** 依序切換 跟隨系統 → 淺色 → 深色。 */
function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  app.settings.theme = order[(order.indexOf(app.settings.theme) + 1) % order.length];
  store.saveSettings(app.settings);
  applyTheme();
}

/** 更新首頁的休息提醒開關文字。 */
function renderRestButton() {
  els.restLabel.textContent = `休息：${app.settings.rest ? '開' : '關'}`;
  els.restBtn.setAttribute('aria-pressed', String(app.settings.rest));
}

/** 切換休息提醒。 */
function toggleRest() {
  app.settings.rest = !app.settings.rest;
  store.saveSettings(app.settings);
  renderRestButton();
}

// ---------- 對話框 ----------

/**
 * 開啟對話框並等待使用者選擇。
 * @param {object} options 選項。
 * @param {string} options.title 標題。
 * @param {string} [options.html] 內容 HTML（文字須先以 esc() 跳脫）。
 * @param {{label: string, value: any, className?: string, icon?: string}[]} [options.menu] 直向選單項目；icon 為共用圖示名稱。
 * @param {{label: string, value: any, className?: string}[]} [options.actions] 底部按鈕。
 * @param {string} [options.className] 對話框另加的樣式（win 為結算畫面）。
 * @param {any} [options.dismissValue=null] 點背景或按 Esc 關閉時的回傳值。
 * @returns {Promise<any>} 使用者選擇的值。
 */
function openModal({ title, html = '', menu = [], actions = [], className = '', dismissValue = null }) {
  closeModal(dismissValue);
  els.modalDialog.className = `dialog ${className}`.trim();
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = html;
  els.modalActions.innerHTML = '';
  /**
   * 建立對話框按鈕。
   * @param {{label: string, value: any, className?: string, icon?: string}} item 按鈕設定。
   * @returns {HTMLButtonElement} 按鈕。
   */
  const makeButton = (item) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = item.label;
    if (item.icon) b.insertAdjacentHTML('afterbegin', uiIcon(item.icon));
    if (item.className) b.className = item.className;
    b.addEventListener('click', () => closeModal(item.value));
    return b;
  };
  if (menu.length) {
    const list = document.createElement('div');
    list.className = 'menu-list';
    menu.forEach((item) => list.appendChild(makeButton(item)));
    els.modalBody.appendChild(list);
  }
  actions.forEach((item) => els.modalActions.appendChild(makeButton(item)));
  els.modalActions.hidden = actions.length === 0;
  els.modal.hidden = false;
  els.modal.dataset.dismiss = JSON.stringify(dismissValue);
  els.modalBody.scrollTop = 0;
  const first = els.modal.querySelector('button.primary') || els.modal.querySelector('button');
  if (first) first.focus({ preventScroll: true });
  return new Promise((resolve) => {
    app.modalResolve = resolve;
  });
}

/**
 * 關閉對話框並回傳值給等待中的 Promise。
 * @param {any} value 回傳值。
 */
function closeModal(value) {
  if (els.modal.hidden) return;
  els.modal.hidden = true;
  const resolve = app.modalResolve;
  app.modalResolve = null;
  if (resolve) resolve(value);
}

/**
 * 顯示確認對話框。
 * @param {string} title 標題。
 * @param {string} text 說明文字。
 * @param {string} okLabel 確認按鈕文字。
 * @returns {Promise<boolean>} 是否確認。
 */
async function confirmDialog(title, text, okLabel) {
  const value = await openModal({
    title,
    html: `<p>${esc(text)}</p>`,
    actions: [
      { label: '取消', value: false },
      { label: okLabel, value: true, className: 'danger' },
    ],
    dismissValue: false,
  });
  return value === true;
}

// ---------- 畫面切換 ----------

/**
 * 切換畫面；離開作答畫面時停止計時並存檔。首頁以外的畫面共用一筆瀏覽紀錄，按瀏覽器的返回就回首頁。
 * @param {string} name 畫面代碼。
 */
function showScreen(name) {
  if (app.screen === 'game' && name !== 'game') {
    if (app.state) stopTimer();
    rest.leaveGame(app.rest, performance.now());
    app.paused = false;
  }
  app.screen = name;
  for (const s of SCREENS) $(s).hidden = s !== name;
  if (name !== 'home' && !history.state?.sub) history.pushState({ sub: true }, '');
  if (name !== 'game') window.scrollTo(0, 0);
}

/** 回首頁（經由瀏覽器歷史，讓返回鍵行為一致）。 */
function goHome() {
  if (history.state?.sub) history.back();
  else showHome();
}

/** 顯示首頁；進行中的評量會先停止計時並存檔。 */
function showHome() {
  showScreen('home');
  if (app.state && isOver(app.state)) app.state = null;
  renderHome();
}

/** 顯示闖關地圖。 */
function showMap() {
  if (!app.state) return;
  showScreen('map');
  renderMap();
  els.path.querySelector('[data-status="now"]')?.scrollIntoView({ block: 'center' });
  els.mapGo.focus({ preventScroll: true });
}

/** 顯示選範圍畫面。 */
function showSetup() {
  if (!app.bank.subjects.length) return;
  if (!app.bank.subject(app.settings.subject)) app.settings.subject = app.bank.subjects[0].id;
  showScreen('setup');
  renderSetup();
  // 畫面只需要索引；題目先在背景載入，按「開始」時就不必等。
  ensureBanks([app.settings.subject]);
}

/** 顯示家長頁；答錯的題目需要先載入那些科目的題庫。 */
async function showParent() {
  showScreen('parent');
  const loaded = await ensureBanks(store.loadHistory().flatMap((h) => h.wrong.map(subjectOf)));
  if (app.screen === 'parent') renderParent(loaded);
}

/**
 * 顯示作答畫面並開始計時。
 * @param {boolean} newGame 是否為新的評量（重設休息提醒次數）。
 */
function showGame(newGame) {
  showScreen('game');
  app.paused = false;
  app.selectedCard = -1;
  app.shown = '';
  rest.enterGame(app.rest, performance.now(), newGame);
  els.pauseCover.hidden = true;
  clearMessage();
  render();
  startTimer();
}

// ---------- 遊戲流程 ----------

/**
 * 判斷是否有已作答過、尚未完成的評量。
 * @returns {boolean} 有時為 true。
 */
function hasTouchedGame() {
  const s = app.state || store.loadSave(lookup).state;
  return !!(s && s.touched && !isOver(s));
}

/**
 * 目前選範圍畫面的選擇。
 * @returns {{subject: string, level: string, scopes: string[], size: number, mode: string, timed: boolean}} 選擇；沒有選過的年級預設勾選全部範圍。
 */
function currentSetup() {
  const { settings: d, bank } = app;
  const subject = bank.subject(d.subject) || bank.subjects[0];
  const level = subject.levels.some((l) => l.id === d.levels[subject.id]) ? d.levels[subject.id] : subject.levels[0].id;
  const all = bank.scopesOf(subject.id, level).map((s) => s.id);
  const saved = d.scopes[`${subject.id}/${level}`];
  return { subject: subject.id, level, scopes: saved ? all.filter((id) => saved.includes(id)) : all, size: d.size, mode: d.mode, timed: d.timed };
}

/**
 * 開始一份新的評量；目前有進度時先確認。
 * @param {object} options 選項。
 * @param {string} options.mode 模式代碼（quest、mock、review）。
 * @param {string | null} [options.subject] 科目代碼；錯題複習不用。
 * @param {string | null} [options.level] 學習階段或年級。
 * @param {string[]} [options.scopes] 範圍。
 * @param {number} [options.size] 題數。
 * @param {boolean} [options.timed] 模擬考是否計時。
 * @param {boolean} [options.skipConfirm] 是否略過「覆蓋目前進度」的確認。
 * @param {boolean} [options.restart] 是否為重開（換一組題目，不另計一次開局）。
 */
async function startNewGame({ mode, subject = null, level = null, scopes = [], size = REVIEW_SIZE.max, timed = false, skipConfirm = false, restart = false }) {
  // 進行中的存檔也要能讀出來，才知道要不要先確認；題庫載入失敗時不覆蓋存檔。
  const needed = [...savedSubjects(), ...(mode === 'review' ? dueSubjects() : [subject])];
  const from = app.screen;
  if (!banksReady(needed)) els.setupCount.textContent = '題庫載入中…';
  const loaded = await ensureBanks(needed);
  // 等待載入時已經換了畫面，或又按了一次。
  if (app.screen !== from) return;
  if (!loaded) {
    if (from === 'setup') renderSetupFoot();
    await openModal({ title: '題庫還沒載入', html: '<p>請連網後再試一次。進行中的評量和紀錄都還在。</p>', actions: [{ label: '知道了', value: null, className: 'primary' }] });
    return;
  }
  if (!skipConfirm && hasTouchedGame()) {
    const ok = await confirmDialog('換一份評量？', '目前這一份還沒完成，地圖上的進度會清除。已經作答的題目仍會留在錯題複習和寶箱的進度裡。', '換一份');
    if (!ok) return;
  }
  const options = { record: store.loadRecord(), today: dateKey() };
  const picked = mode === 'review' ? pickReview({ ...options, questions: app.bank.questions }) : pickExam({ ...options, questions: app.bank.inScopes(subject, scopes), size, tried: store.triedToday() });
  if (picked.ids.length < (mode === 'review' ? REVIEW_SIZE.min : MIN_SIZE)) return;
  if (app.running) stopTimer();
  const now = Date.now();
  const difficulty = picked.difficulty || lookup(picked.ids[0]).difficulty;
  app.state = createGame({ difficulty, mode, subject, level, scopes, size, timed, ids: picked.ids, stages: picked.stages, lookup, now });
  app.passageOpen = {};
  if (!restart) store.recordStart(difficulty);
  store.markSeen(picked.ids, now);
  persist();
  showMap();
}

/** 重開：同科目、同範圍換一組新題目（不另計一次開局）；有進度時先確認。 */
async function restartCurrent() {
  const s = app.state;
  if (!s || s.mode === 'review') return;
  if (s.touched) {
    const ok = await confirmDialog('重開這份評量？', '範圍相同，換一組新題目從第一關開始。題目不夠換時，今天答過的題目只算第一次作答，不會再加進寶箱。', '重開');
    if (!ok) return;
  }
  await startNewGame({ mode: s.mode, subject: s.subject, level: s.level, scopes: s.scopes, size: s.size, timed: s.limitMs !== null, skipConfirm: true, restart: true });
}

/** 從存檔繼續：一關做到一半時直接回到題目，否則先看地圖。 */
function continueGame() {
  if (!app.state) {
    const saved = store.loadSave(lookup);
    if (saved.status !== 'ok') {
      renderHome();
      return;
    }
    app.state = saved.state;
    app.passageOpen = {};
  }
  if (midStage(app.state)) showGame(true);
  else showMap();
}

/**
 * 是否正在一關的中間。
 * @param {object} s 遊戲狀態。
 * @returns {boolean} 是時為 true。
 */
function midStage(s) {
  if (s.phase === 'fix') return true;
  if (inMock(s)) return s.touched;
  if (s.index >= s.items.length) return false;
  const start = s.stages.slice(0, stageAt(s)).reduce((a, b) => a + b, 0);
  const item = s.items[s.index];
  return s.index > start || item.done || item.mistakes > 0 || item.hintUsed || item.place.some((p) => p >= 0) || item.entry.some(Boolean);
}

/** 進入目前這一關；關卡都完成時開始訂正關。 */
function enterStage() {
  const s = app.state;
  if (!s || isOver(s)) return;
  const fresh = !midStage(s);
  if (canFix(s)) startFix(s, lookup);
  persist();
  showGame(fresh);
}

/**
 * 暫停並遮住題目、提示與作答區。
 * @param {{restReminder?: boolean}} [options] restReminder 為 true 時顯示休息提醒的文字。
 */
function pauseGame({ restReminder = false } = {}) {
  if (!app.state || isOver(app.state) || app.paused || app.screen !== 'game') return;
  stopTimer();
  app.paused = true;
  els.pauseTitle.textContent = restReminder ? '休息一下吧！' : '已暫停';
  els.pauseSub.hidden = !restReminder;
  els.resumeBtn.textContent = restReminder ? '休息好了，繼續' : '繼續';
  els.pauseCover.hidden = false;
  render();
  els.resumeBtn.focus({ preventScroll: true });
}

/** 從暫停恢復。 */
function resumeGame() {
  if (!app.paused) return;
  app.paused = false;
  els.pauseCover.hidden = true;
  render();
  startTimer();
}

/**
 * 星星圖示；沒得到的以空心星表示，並附文字。
 * @param {number} n 顆數。
 * @param {number} [max=3] 最多幾顆。
 * @returns {string} HTML。
 */
function starsHtml(n, max = 3) {
  return `<span class="stars" role="img" aria-label="${n} 顆星，最多 ${max} 顆">${Array.from({ length: max }, (_, i) => (i < n ? uiIcon('star', '') : '<i>☆</i>')).join('')}</span>`;
}

/**
 * 寶箱（獎勵判定）的說明。
 * @param {{results: object[], waiting: Record<string, number>}} judged judgeRewards() 的結果。
 * @param {string} difficulty 目前評量的難度，用來顯示還差幾題。
 * @returns {string} HTML。
 */
function chestHtml({ results, waiting }, difficulty) {
  const opened = results.map((r) => {
    if (!r.pass) return `<p class="reward-got miss">寶箱打開了，這次沒有獎勵。下一個寶箱：${JUDGE_SIZE} 題裡第一次就答對 6 題以上就有。</p>`;
    if (r.rewards.length) return `<p class="reward-got">🎁 寶箱打開了！獲得口袋地城獎勵：${r.rewards.join('、')}</p>`;
    return `<p class="reward-got">寶箱打開了，達標！${r.today.rounds >= r.today.max ? '今天的入場卷都拿到了，明天再來。' : ''}</p>`;
  });
  return `${opened.join('')}<p class="chest-line">${uiIcon('gift')}<span>${chestText(waiting[difficulty])}</span></p>`;
}

/**
 * 寶箱進度的文字。
 * @param {number} n 已累計的題數。
 * @returns {string} 文字。
 */
function chestText(n) {
  return `下一個寶箱：${Math.min(n, JUDGE_SIZE)} / ${JUDGE_SIZE} 題`;
}

/**
 * 把目前的評量寫入家長頁的紀錄。
 * @param {boolean} fixed 是否已完成訂正。
 */
function saveToHistory(fixed) {
  const s = app.state;
  const { correct, total } = firstTryScore(s);
  const old = store.loadHistory().find((h) => h.id === s.id);
  store.saveHistory({
    id: s.id, at: old ? old.at : Date.now(), mode: s.mode, subject: s.subject, level: s.level, correct, total, ms: Math.round(s.elapsedMs),
    scopes: scopeResults(s, lookup), wrong: wrongItems(s).map((it) => it.id), fixed,
  });
}

/** 完成一關（還有下一關或訂正關）：開寶箱、顯示星星，選擇下一關或回地圖。 */
async function finishStage() {
  const s = app.state;
  stopTimer();
  const stage = stageAt(s) - 1;
  const items = stageItems(s, stage);
  const last = s.index >= s.items.length;
  if (last) saveToHistory(false);
  const judged = store.judgeRewards();
  const wrong = items.filter((it) => it.first === 'wrong').length;
  const next = last ? `關卡都完成了！接著到訂正關，把 ${wrongItems(s).length} 題弄懂。` : wrong ? '答錯的題目先放在訂正關，最後再一起弄懂。' : '這一關全部一次答對！';
  const choice = await openModal({
    title: `第 ${stage + 1} 關完成！`,
    className: 'win',
    html: `${winHead([starsHtml(starsOf(items))])}<p class="center">${next}</p>${chestHtml(judged, s.difficulty)}`,
    actions: [
      { label: '回地圖', value: 'map' },
      { label: last ? '進訂正關' : '下一關 ›', value: 'next', className: 'primary' },
    ],
    dismissValue: 'map',
  });
  if (app.state !== s || app.screen !== 'game') return;
  if (choice === 'next') enterStage();
  else showMap();
}

/** 確認後交卷；列出還沒作答的題數。 */
async function onSubmit() {
  const s = app.state;
  if (!s || !inMock(s)) return;
  const blank = s.items.filter((it) => !isAnswered(it, lookup(it.id))).length;
  const text = blank ? `還有 ${blank} 題沒有作答，交卷後算答錯。交卷後就不能改答案了。` : '每一題都作答了。交卷後就不能改答案了。';
  if (await confirmDialog('要交卷嗎？', text, '交卷')) submitNow();
}

/** 交卷：判定每一題，開寶箱，顯示結果；全對時直接完成。 */
async function submitNow() {
  const s = app.state;
  stopTimer(false);
  if (!submitMock(s, lookup)) return;
  if (isOver(s)) {
    finishGame();
    return;
  }
  saveToHistory(false);
  persist();
  const judged = store.judgeRewards();
  showMap();
  await openModal({
    title: '交卷了！',
    className: 'win',
    html: `${winHead([starsHtml(starsOf(s.items))])}<p class="center">看看每一題的詳解，再到訂正關把 ${wrongItems(s).length} 題弄懂。</p>${chestHtml(judged, s.difficulty)}
      <h3 class="result-head">每題結果（點開看詳解）</h3>${itemsHtml(s.items)}`,
    actions: [{ label: '知道了', value: null, className: 'primary' }],
  });
}

/** 完成整份評量：更新統計與獎勵、清除存檔，顯示結果。 */
async function finishGame() {
  const s = app.state;
  stopTimer(false);
  store.countItems(s, lookup);
  store.recordComplete(s);
  saveToHistory(true);
  const judged = store.judgeRewards();
  store.clearSave();
  render();
  const fixed = wrongItems(s).length;
  const groups = s.stages.map((_, i) => starsOf(stageItems(s, i)));
  const scopes = scopeResults(s, lookup);
  /** 列出範圍名稱。 */
  const names = (list) => `<ul class="scope-tags">${scopeNames(list).map((name) => `<li>${esc(name)}</li>`).join('')}</ul>`;
  const correct = scopes.filter((r) => r.correct / r.total >= CORRECT_RATE);
  const again = scopes.filter((r) => r.correct / r.total < CORRECT_RATE);
  const choice = await openModal({
    title: fixed ? '全部弄懂了！' : isPerfect(s) ? '太厲害了，全部一次答對！' : '全部答對了！',
    className: 'win',
    html: `${winHead([starsHtml(groups.reduce((a, b) => a + b, 0), groups.length * 3)])}
      ${fixed ? `<p class="stamp"><span>訂正完成</span></p><p class="center">你把 ${fixed} 題答錯的題目都弄懂了。</p>` : ''}
      ${chestHtml(judged, s.difficulty)}
      ${correct.length ? `<h3 class="result-head">${uiIcon('check')}這次答對的範圍</h3>${names(correct)}` : ''}
      ${again.length ? `<h3 class="result-head">${uiIcon('flag')}下次再練</h3>${names(again)}` : ''}
      <h3 class="result-head">每題結果（點開看詳解）</h3>${itemsHtml(s.items)}`,
    actions: [
      { label: '回遊戲首頁', value: 'home' },
      ...(s.mode === 'review' ? [] : [{ label: '再選一份評量', value: 'again', className: 'primary' }]),
    ],
    dismissValue: 'home',
  });
  if (app.state !== s || app.screen !== 'game') return;
  if (choice === 'again') {
    app.state = null;
    app.settings.subject = s.subject;
    showSetup();
  } else goHome();
}

// ---------- 題目內容 ----------

/**
 * 範圍的顯示名稱。
 * @param {{subject: string, scope: string}} r 科目與範圍。
 * @returns {string} 名稱；已不存在的範圍顯示「其他」。
 */
function scopeName(r) {
  return app.bank.scope(r.subject, r.scope)?.title || '其他';
}

/**
 * 一起列出的範圍名稱；同名的範圍（例如國二與國三的「法律與生活」）加上年級，才分得出來。
 * @param {{subject: string, scope: string}[]} list 科目與範圍。
 * @returns {string[]} 依原順序的名稱。
 */
function scopeNames(list) {
  const titles = list.map(scopeName);
  return list.map((r, i) => {
    const level = app.bank.level(r.subject, app.bank.scope(r.subject, r.scope)?.level);
    return level && titles.filter((t) => t === titles[i]).length > 1 ? `${titles[i]}（${level.label}）` : titles[i];
  });
}

/**
 * 範圍圖示的 HTML；只有黑色線條的運算符號加上樣式，深色模式才看得見。
 * @param {string} icon emoji。
 * @returns {string} HTML。
 */
function iconHtml(icon) {
  return /^[➕➖➗✖]/u.test(icon) ? `<span class="ink-icon">${esc(icon)}</span>` : esc(icon);
}

/**
 * 答案字串的 HTML；分數排成直式。
 * @param {string} text 例如 `3.75`、`1 3/4`。
 * @returns {string} HTML。
 */
function numberHtml(text) {
  return richText(text.replace(' ', '又'), 'math');
}

/**
 * 題目的正確答案。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function answerHtml(q) {
  if (q.type === 'choice') return rich(q.options[q.answer].text, q);
  if (q.type === 'order') return q.items.map((t) => rich(t, q)).join(' → ');
  if (q.type === 'number') return `${rich(q.prefix || '', q)} ${numberHtml(q.answer)} ${rich(q.suffix || '', q)}`;
  return q.bins.map((b, i) => `<b>${rich(b, q)}</b>：${q.cards.filter((c) => c.bin === i).map((c) => rich(c.text, q)).join('、')}`).join('<br>');
}

/**
 * 模擬考中玩家的答案；排序題與分類題只說明是否作答，正確答案列在下一行。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function givenHtml(item, q) {
  if (!isAnswered(item, q)) return '沒有作答';
  if (q.type === 'choice') return rich(q.options[item.order[item.picked[0]]].text, q);
  if (q.type === 'number') {
    const text = entryText(item.entry, q.input);
    return `${numberHtml(text)}${judgeNumber(q, text) === 'form' ? `（${formNote(text)}）` : ''}`;
  }
  if (q.type === 'order') return item.place.map((d) => rich(q.items[item.order[d]], q)).join(' → ');
  return q.bins.map((b, i) => `<b>${rich(b, q)}</b>：${item.place.flatMap((p, c) => (p === i ? [rich(q.cards[item.order[c]].text, q)] : [])).join('、') || '（沒有）'}`).join('<br>');
}

/**
 * 資料判讀材料（社會科學的題目）：表格或短文，附註「改寫」「虛構資料」或資料年份。
 * @param {object | undefined} m 材料。
 * @returns {string} HTML；沒有材料時為空字串。
 */
function materialHtml(m) {
  if (!m) return '';
  const note = m.note ? `<p class="material-note">（${esc(m.note)}）</p>` : '';
  if (m.kind === 'text') return `<div class="material"><p class="material-text">${esc(m.body)}</p>${note}</div>`;
  // 表格：手機直向時每列改成一張小卡（欄名：值），避免水平捲動。
  const head = `<tr>${m.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr>`;
  const rows = m.rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${esc(m.head[i])}">${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="material"><table class="material-table"><thead>${head}</thead><tbody>${rows}</tbody></table>${note}</div>`;
}

/**
 * 題目附圖：點一下放大；報讀文字是附圖說明（`alt`）。
 * @param {object} q 題目。
 * @returns {string} 內嵌的 SVG；沒有附圖時為空字串。
 */
function figureHtml(q) {
  // SVG 在建置時檢查過，只有允許的元素與屬性。
  return q.figure ? `<button type="button" class="figure-btn" data-zoom aria-label="附圖：${esc(q.figure.alt)}。點一下放大">${app.bank.subject(q.subjectId).figures[q.figure.svg]}<span class="figure-note" aria-hidden="true">點圖放大</span></button>` : '';
}

/**
 * 放大附圖：圖比畫面寬時可以左右拖動。用原生對話框，結果與家長頁的對話框裡也能打開。
 * @param {HTMLElement} button 附圖按鈕。
 */
function openZoom(button) {
  els.zoomBox.innerHTML = button.querySelector('svg').outerHTML;
  els.zoomBox.setAttribute('aria-label', button.getAttribute('aria-label').replace('。點一下放大', ''));
  els.figureZoom.showModal();
  const hidden = els.zoomBox.scrollWidth - els.zoomBox.clientWidth;
  els.zoomNote.hidden = hidden <= 0;
  // 從左邊開始看，統計圖的座標軸才會先出現。
  els.zoomBox.scrollLeft = 0;
}

/**
 * 題目、正確答案與詳解（結果與家長頁使用）。
 * @param {object} q 題目。
 * @param {object} [item] 作答紀錄；有的話在模擬考顯示玩家的答案。
 * @returns {string} HTML。
 */
function questionDetailHtml(q, item) {
  const p = app.bank.passage(q);
  return `${p ? `<details class="passage"><summary>短文：${rich(p.title, q)}</summary>${passageHtml(p, app.bank.subject(q.subjectId).format)}</details>` : ''}${materialHtml(q.material)}
    <p class="detail-q">${rich(q.question, q)}</p>${q.figure ? `<div class="figure">${figureHtml(q)}</div>` : ''}
    ${item ? `<p><b>你的答案：</b>${givenHtml(item, q)}</p>` : ''}<p><b>正確答案：</b>${answerHtml(q)}</p>
    <p class="detail-label">詳解</p><p>${rich(q.explain, q)}</p>`;
}

/**
 * 每題結果的清單，點開看詳解。
 * @param {object[]} items 作答紀錄。
 * @returns {string} HTML。
 */
function itemsHtml(items) {
  return items.map((it) => {
    const q = lookup(it.id);
    const no = app.state.items.indexOf(it) + 1;
    const tag = it.first === 'wrong' ? (isOver(app.state) ? '✕ 已弄懂' : '✕ 要訂正') : it.hintUsed ? '✓ 看重點後答對' : '✓ 一次答對';
    return `<details class="result-item"><summary><span>第 ${no} 題・${esc(scopeName({ subject: q.subjectId, scope: q.scope }))}</span><span class="result-tag${it.first === 'ok' ? ' clean' : ''}">${tag}</span></summary>${questionDetailHtml(q, app.state.mode === 'mock' ? it : undefined)}</details>`;
  }).join('');
}

// ---------- 操作 ----------

/**
 * 顯示暫時訊息。
 * @param {string} text 訊息。
 */
function showMessage(text) {
  app.message = text;
  clearTimeout(app.messageTimer);
  app.messageTimer = setTimeout(() => {
    clearMessage();
    renderMessage();
  }, MESSAGE_MS);
  renderMessage();
}

/** 清除暫時訊息。 */
function clearMessage() {
  clearTimeout(app.messageTimer);
  app.message = '';
}

/**
 * 判斷目前是否可以操作。
 * @returns {boolean} 可操作時為 true。
 */
function canPlay() {
  return app.screen === 'game' && !!app.state && !isOver(app.state) && !app.paused && els.modal.hidden;
}

/**
 * 把新出現的區塊捲進作答區的可見範圍（只捲動作答區，不捲動整頁）。
 * @param {HTMLElement} box 要顯示的區塊。
 */
function revealInSheet(box) {
  if (box.hidden) return;
  const sheet = els.sheet;
  const top = box.offsetTop - sheet.offsetTop;
  const bottom = top + box.offsetHeight;
  if (bottom > sheet.scrollTop + sheet.clientHeight) sheet.scrollTop = Math.max(0, Math.min(top, bottom - sheet.clientHeight + 4));
}

/** 操作後存檔並重繪。 */
function commit() {
  persist();
  render();
}

/** 一題完成後：存檔並把詳解捲進畫面。 */
function afterDone() {
  app.selectedCard = -1;
  clearMessage();
  commit();
  revealInSheet(els.explain);
  els.nextBtn.focus({ preventScroll: true });
}

/**
 * 選擇題：點選選項作答。
 * @param {number} slot 顯示位置（0～3）。
 */
function onChoose(slot) {
  if (!canPlay()) return;
  const item = currentItem(app.state);
  const { result } = choose(app.state, slot, lookup(item.id));
  if (result === 'ignored') return;
  if (result === 'correct') {
    afterDone();
    return;
  }
  if (result === 'wrong') showMessage(item.picked.length === item.order.length - 1 ? '再想一想！只剩下一個選項了' : '再想一想！看看上面的提示');
  commit();
  if (result === 'wrong') revealInSheet(els.hints);
}

/**
 * 排序題：點選項目放進第一個空格。
 * @param {number} display 項目的顯示位置。
 */
function onPlaceOrder(display) {
  if (!canPlay() || !placeOrder(app.state, display)) return;
  clearMessage();
  commit();
}

/**
 * 排序題：點選格子取回項目。
 * @param {number} slot 格子位置。
 */
function onUnplaceOrder(slot) {
  if (!canPlay()) return;
  if (currentItem(app.state).locked[slot]) showMessage('這一格已經確定是對的，不用再換');
  else if (unplace(app.state, slot)) commit();
}

/**
 * 分類題：點選卡片（選取或取回）。
 * @param {number} card 卡片的顯示位置。
 */
function onPickCard(card) {
  if (!canPlay()) return;
  const item = currentItem(app.state);
  if (item.done) return;
  if (item.locked[card]) {
    showMessage('這張卡已經確定放對了');
    return;
  }
  if (unplace(app.state, card)) {
    app.selectedCard = card;
    persist();
  } else app.selectedCard = app.selectedCard === card ? -1 : card;
  render();
}

/**
 * 分類題：點選類別，把選取的卡片放進去。
 * @param {number} bin 類別索引。
 */
function onPickBin(bin) {
  if (!canPlay()) return;
  const item = currentItem(app.state);
  if (item.done) return;
  if (app.selectedCard < 0) {
    showMessage('先點一張卡片，再點要放進的類別');
    return;
  }
  if (!placeSort(app.state, app.selectedCard, bin, lookup(item.id))) return;
  // 不自動選取下一張：孩子習慣「點卡片 → 點類別」，自動選取後再點同一張反而會取消選取。
  app.selectedCard = -1;
  clearMessage();
  commit();
}

/**
 * 填數字題：按數字鍵盤的一個鍵。
 * @param {string} key `0`～`9`、`.`、`back`、`clear`、`next`（換下一格）。
 */
function onKeypad(key) {
  if (!canPlay()) return;
  const item = currentItem(app.state);
  const q = lookup(item.id);
  const ok = key === 'next' ? setField(app.state, (item.field + 1) % 3, q) : typeKey(app.state, key, q);
  if (!ok) return;
  clearMessage();
  commit();
}

/** 分數題：實體鍵盤的「/」。 */
function onSlash() {
  if (!canPlay() || !typeSlash(app.state, lookup(currentItem(app.state).id))) return;
  clearMessage();
  commit();
}

/** 排序題、分類題與填數字題：檢查答案。 */
function onCheck() {
  if (!canPlay() || inMock(app.state)) return;
  const item = currentItem(app.state);
  const q = lookup(item.id);
  if (item.type === 'choice' || item.done) return;
  if (!isAnswered(item, q)) {
    showMessage({ order: '每一格都放好才能檢查', sort: '每張卡片都放進類別才能檢查', number: '先把答案填好再檢查' }[item.type]);
    return;
  }
  const r = check(app.state, q);
  if (r.result === 'correct') {
    afterDone();
    return;
  }
  app.selectedCard = -1;
  if (r.result === 'form') showMessage(formNote(entryText(item.entry, q.input)));
  else if (r.result === 'same') showMessage('這個答案剛剛試過了，換一個想法');
  else if (item.type === 'number') showMessage('再想一想！看看上面的提示');
  else showMessage(`有 ${r.wrong.length} 個${item.type === 'order' ? '位置' : '卡片'}不對，已經退回來了，再想一想`);
  commit();
  if (r.result === 'wrong') revealInSheet(els.hints);
}

/**
 * 數值正確、但不是最簡分數時的說明。
 * @param {string} text 玩家的答案字串。
 * @returns {string} 說明。
 */
function formNote(text) {
  const [whole, n, d] = [text.includes(' '), ...text.split(' ').at(-1).split('/').map(Number)];
  return whole && n >= d ? '數值對了，帶分數的分數部分要小於 1' : '數值對了，請約成最簡分數';
}

/** 填數字題：答錯夠多次後看答案。 */
function onReveal() {
  if (canPlay() && reveal(app.state)) afterDone();
}

/** 主動查看下一段解題重點。 */
function onHint() {
  if (!canPlay()) return;
  const r = showKey(app.state);
  if (r === 'no-quota') showMessage(`這份評量的解題重點用完了（共 ${app.state.hintLimit} 次）`);
  else if (r === 'all-shown') showMessage('這一題的解題重點都已經顯示了');
  else if (r === 'shown') {
    clearMessage();
    commit();
    revealInSheet(els.hints);
  }
}

/** 下一題；完成一關或整份時顯示結果。模擬考的最後一題為交卷。連續遊玩夠久時先提醒休息。 */
function onNext() {
  if (!canPlay()) return;
  const s = app.state;
  if (inMock(s)) {
    if (s.index === s.items.length - 1) onSubmit();
    else onGoTo(s.index + 1);
    return;
  }
  const r = nextQuestion(s, lookup);
  if (!r) return;
  if (r === 'done') finishGame();
  else if (r !== 'next') finishStage();
  else {
    app.selectedCard = -1;
    clearMessage();
    commit();
    remindRest();
  }
}

/** 連續遊玩夠久時提醒休息。 */
function remindRest() {
  const running = app.running ? performance.now() - app.segmentStart : 0;
  if (rest.shouldRemind(app.rest, running, app.settings.rest)) pauseGame({ restReminder: true });
}

/**
 * 模擬考：換到某一題。
 * @param {number} index 題號。
 */
function onGoTo(index) {
  if (!canPlay() || !goTo(app.state, index)) return;
  app.selectedCard = -1;
  clearMessage();
  commit();
  remindRest();
}

/** 模擬考：答案卡，列出每題是否作答，點題號跳過去。 */
async function openAnswerSheet() {
  const s = app.state;
  if (!canPlay() || !inMock(s)) return;
  const cells = s.items.map((it, i) => {
    const done = isAnswered(it, lookup(it.id));
    return `<button type="button" class="cell${done ? ' done' : ''}${i === s.index ? ' now' : ''}" data-go="${i}" aria-label="第 ${i + 1} 題，${done ? '已作答' : '還沒作答'}${i === s.index ? '，目前這一題' : ''}">${i + 1}<small>${done ? '✓' : '空白'}</small></button>`;
  }).join('');
  const choice = await openModal({
    title: '答案卡',
    html: `<p>點題號可以跳到那一題。「✓」是已經作答。</p><div class="answer-sheet">${cells}</div>`,
    actions: [
      { label: '繼續作答', value: null },
      { label: '交卷', value: 'submit', className: 'primary' },
    ],
  });
  if (choice === 'submit') onSubmit();
  else if (choice !== null) onGoTo(choice);
}

/**
 * 實體鍵盤操作。
 * @param {KeyboardEvent} e 鍵盤事件。
 */
function onKeyDown(e) {
  // 放大附圖時，Esc 與 Tab 由原生對話框處理。
  if (els.figureZoom.open) return;
  if (!els.modal.hidden) {
    if (e.key === 'Escape') closeModal(JSON.parse(els.modal.dataset.dismiss || 'null'));
    else if (e.key === 'Tab') keepFocusInModal(e);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (app.screen !== 'game') {
    if (e.key === 'Escape' && app.screen !== 'home') goHome();
    return;
  }
  if (app.paused) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      resumeGame();
    }
    return;
  }
  const item = app.state && currentItem(app.state);
  if (!item) return;
  const key = e.key.toLowerCase();
  const onButton = e.target.closest?.('button, a, summary');
  // 焦點在按鈕上時 Enter 就是按下它；填數字題的數字鍵盤除外，Enter 用來檢查。
  if (key === 'enter' && onButton && !(item.type === 'number' && !item.done && els.work.contains(onButton))) return;
  let handled = true;
  if (item.type === 'number' && /^[0-9.]$/.test(key)) onKeypad(key);
  else if (item.type === 'number' && key === '/') onSlash();
  else if (item.type === 'number' && key === ' ' && !onButton) onKeypad('next');
  else if (item.type === 'number' && key === 'backspace') onKeypad('back');
  else if (item.type === 'choice' && /^[1-4]$/.test(key)) onChoose(Number(key) - 1);
  else if (item.type === 'choice' && /^[a-d]$/.test(key)) onChoose(key.charCodeAt(0) - 97);
  else if (key === 'enter') {
    if (item.done || inMock(app.state)) onNext();
    else onCheck();
  } else if (key === 'arrowleft' && inMock(app.state)) onGoTo(app.state.index - 1);
  else if (key === 'arrowright' && inMock(app.state)) onGoTo(app.state.index + 1);
  else if (key === 'h') onHint();
  else if (key === 'p' || key === 'escape') pauseGame();
  else handled = false;
  if (handled) e.preventDefault();
}

/**
 * 對話框開啟時，Tab 只在對話框內循環。
 * @param {KeyboardEvent} e 鍵盤事件。
 */
function keepFocusInModal(e) {
  const list = [...els.modalDialog.querySelectorAll('button, summary, input')].filter((el) => el.offsetParent);
  const edge = e.shiftKey ? list[0] : list.at(-1);
  if (list.length && (document.activeElement === edge || !els.modalDialog.contains(document.activeElement))) {
    e.preventDefault();
    (e.shiftKey ? list.at(-1) : list[0]).focus();
  }
}

// ---------- 選單、統計與說明 ----------

/** 作答中的選單。 */
async function openGameMenu() {
  const s = app.state;
  if (!s) return;
  const choice = await openModal({
    title: '選單',
    menu: [
      { label: '回闖關地圖', value: 'map', icon: 'flag' },
      ...(inMock(s) ? [{ label: '暫停', value: 'pause', icon: 'pause' }, { label: '交卷', value: 'submit', icon: 'check' }] : []),
      ...(s.mode === 'review' ? [] : [{ label: '重開（換一組新題目）', value: 'restart', className: 'danger-text', icon: 'restart' }]),
      { label: THEME_LABEL[app.settings.theme], value: 'theme', icon: 'theme' },
      { label: '玩法', value: 'rules', icon: 'rules' },
      { label: '回遊戲首頁', value: 'home', icon: 'start' },
    ],
    actions: [{ label: '關閉', value: null }],
  });
  const run = { map: showMap, pause: pauseGame, submit: onSubmit, restart: restartCurrent, theme: cycleTheme, rules: openRules, home: goHome }[choice];
  if (run) run();
}

/**
 * 一份評量的名稱。
 * @param {{mode: string, subject: string | null, level: string | null}} s 遊戲狀態或家長頁的紀錄。
 * @returns {string} 例如「自然・國中・闖關」「錯題複習」。
 */
function examName(s) {
  const subject = app.bank.subject(s.subject);
  if (!subject) return MODE_LABEL[s.mode];
  return [subject.title, app.bank.level(s.subject, s.level)?.label, MODE_LABEL[s.mode]].filter(Boolean).join('・');
}

/** 顯示統計。 */
async function openStats() {
  const stats = store.loadStats();
  const rows = DIFFICULTY_KEYS.map((key) => {
    const s = stats[key];
    return `<tr><td>${DIFFICULTIES[key]}</td><td>${s.started}</td><td>${s.completed}</td><td>${s.completed ? formatTime(s.totalMs / s.completed) : '—'}</td><td>${s.noHint}</td></tr>`;
  }).join('');
  const choice = await openModal({
    title: '統計',
    html: `<table class="stats-table">
      <thead><tr><th>難度</th><th>開始</th><th>完成</th><th>平均</th><th>全對</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="fine">難度由年級決定：低年級到小四是簡單，小五、小六是中等，國一、國二社會是困難，國三社會與國中自然是專家；中高年級自然是中等。「完成」要做完訂正；「全對」是沒答錯、也沒看解題重點。</p>
      <p class="fine">統計只存在這台裝置。重設統計不會清除錯題複習與家長頁。</p>`,
    actions: [
      { label: '重設統計', value: 'reset', className: 'danger' },
      { label: '關閉', value: null, className: 'primary' },
    ],
  });
  if (choice === 'reset' && (await confirmDialog('重設統計？', '所有難度的統計都會歸零，無法復原（錯題複習與家長頁會保留）。', '重設'))) {
    store.resetStats();
    openStats();
  }
}

/** 顯示玩法說明。 */
function openRules() {
  openModal({
    title: '玩法',
    html: `<ol>
        <li><b>選範圍</b>：選科目和年級，勾選這次要考的範圍，再選題數。</li>
        <li><b>闖關</b>：每關 5～8 題。答錯先看提示，可以再試一次。</li>
        <li><b>訂正關</b>：第一次答錯的題目會集合在這裡。又答錯的題目等一下會再出現，每一題都一次答對，就蓋上「訂正完成」。</li>
      </ol>
      <p><b>模擬考</b>：中間沒有提示，可以跳題、改答案，交卷後才看對錯和詳解，最後一樣有訂正關。</p>
      <p><b>錯題複習</b>：答錯或看過解題重點的題目，會隔 1、3、7、14、30 天再出現，滿 ${REVIEW_SIZE.min} 題就能開始。</p>
      <p><b>題型</b></p>
      <ul>
        <li><b>選擇題</b>：點你覺得對的答案。</li>
        <li><b>排順序</b>：依照順序點選項目；點格子可以拿回來。</li>
        <li><b>分類</b>：先點一張卡片，再點要放進的類別。</li>
        <li><b>填數字</b>：用畫面上的數字鍵盤輸入。分數有整數、分子、分母三格，點格子或按「換格」切換；沒有整數時留空。</li>
        <li><b>閱讀題</b>：同一篇短文有好幾題，點短文的標題可以展開或收合；附圖點一下可以放大。</li>
      </ul>
      <p>🎁 每作答 ${JUDGE_SIZE} 題開一次寶箱。第一次就答對 6 題以上就達標：每個難度第一次達標、第一次 ${JUDGE_SIZE} 題全對，可以到「口袋地城」領獎勵禮包；每天前 3 次達標（所有學習遊戲合計）各送 1 張入場卷。同一題當天只算第一次作答，在自然探險、社會科學答過的題目也一樣。</p>
      <p>👀 連續玩 20 分鐘會提醒你看看遠方休息一下（可在首頁關閉）。</p>
      <p><b>電腦鍵盤</b>：選擇題 1～4 或 A～D，填數字題直接輸入（分數用「/」，帶分數先按空白鍵換格），Enter 檢查或下一題，H 解題重點，P 或 Esc 暫停；模擬考用左右鍵換題。</p>`,
    actions: [{ label: '知道了', value: null, className: 'primary' }],
  });
}

// ---------- 繪製：首頁、選範圍、地圖與家長頁 ----------

/** 繪製首頁。 */
function renderHome() {
  const s = app.state || store.loadSave(lookup).state;
  els.continueBtn.hidden = !s;
  if (s) els.continueDetail.textContent = `${examName(s)} · ${progressText(s)}`;
  els.subjectList.innerHTML = app.bank.subjects.map((x) => `<button type="button" class="category-card" data-subject="${x.id}"><span class="subject-icon" aria-hidden="true">${esc(x.icon)}</span><span>${esc(x.title)}<small>${x.count} 題</small></span></button>`).join('');
  const due = dueQuestions(app.bank.questions, store.loadRecord(), dateKey()).length;
  els.reviewDetail.textContent = due >= REVIEW_SIZE.min ? `今天有 ${due} 題可以複習` : due ? `今天有 ${due} 題，滿 ${REVIEW_SIZE.min} 題就能開始` : '答錯的題目，過幾天會在這裡出現';
  els.reviewBtn.setAttribute('aria-disabled', String(due < REVIEW_SIZE.min));
  renderRestButton();
  // 放到隔天才回來時，新到期的題目可能屬於還沒載入的科目。
  const waiting = [...savedSubjects(), ...dueSubjects()];
  if (!banksReady(waiting)) ensureBanks(waiting).then((ok) => ok && app.screen === 'home' && renderHome());
}

/**
 * 進行到哪裡的文字。
 * @param {object} s 遊戲狀態。
 * @returns {string} 例如「第 2 關」。
 */
function progressText(s) {
  if (s.phase === 'fix' || canFix(s)) return '訂正關';
  if (inMock(s)) return `第 ${s.index + 1} / ${s.items.length} 題`;
  return `第 ${stageAt(s) + 1} / ${s.stages.length} 關`;
}

/**
 * 一組單選按鈕的 HTML（`.tab`）。
 * @param {{id: string | number, label: string, note?: string}[]} list 選項。
 * @param {string | number} selected 選中的代碼。
 * @returns {string} HTML。
 */
function tabsHtml(list, selected) {
  return list.map((x) => `<button type="button" class="tab" role="tab" data-id="${x.id}" aria-selected="${x.id === selected}">${esc(x.label)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</button>`).join('');
}

/** 繪製選範圍畫面。 */
function renderSetup() {
  const cur = currentSetup();
  const subject = app.bank.subject(cur.subject);
  els.setupTitle.textContent = `${subject.title}評量`;
  els.levelTitle.textContent = subject.levels.some((l) => l.note) ? '學習階段' : '年級';
  els.levelList.innerHTML = tabsHtml(subject.levels, cur.level);
  els.levelList.classList.toggle('wide', subject.levels.length <= 3);
  const scopes = app.bank.scopesOf(cur.subject, cur.level);
  /** 依分組列出範圍。 */
  const groupsHtml = (list) => [...new Set(list.map((s) => s.group))].map((g) => `<fieldset><legend>${esc(g)}</legend>${list.filter((s) => s.group === g).map((s) => `<label class="check-row"><input type="checkbox" value="${s.id}"${cur.scopes.includes(s.id) ? ' checked' : ''}><span><span>${iconHtml(s.icon)} ${esc(s.title)}</span><small>${s.count} 題</small></span></label>`).join('')}</fieldset>`).join('');
  // 只有標了學期的單元（數學）才分成「常見在上學期／下學期」，沒有標的排在最後。
  const semesters = ['上', '下'].filter((x) => scopes.some((s) => s.semester === x));
  els.scopeList.innerHTML = semesters.map((x) => `<section aria-labelledby="semester-${x}"><h3 id="semester-${x}" class="semester-title">常見在${x}學期</h3>${groupsHtml(scopes.filter((s) => s.semester === x))}</section>`).join('') + groupsHtml(scopes.filter((s) => !semesters.includes(s.semester)));
  els.semesterList.innerHTML = semesters.map((x) => `<button type="button" class="btn small-btn" data-id="${x}">只選${x}學期</button>`).join('');
  els.semesterRow.hidden = !els.semesterList.innerHTML;
  renderSetupFoot();
}

/** 更新選範圍畫面的題數、模式與開始按鈕（勾選範圍時只更新這裡，不重建清單）。 */
function renderSetupFoot() {
  const cur = currentSetup();
  const scopes = app.bank.scopesOf(cur.subject, cur.level);
  const count = scopes.filter((s) => cur.scopes.includes(s.id)).reduce((n, s) => n + s.count, 0);
  const size = Math.min(count, cur.size);
  for (const b of els.semesterList.children) b.setAttribute('aria-pressed', String(cur.scopes.length > 0 && scopes.every((s) => cur.scopes.includes(s.id) === (s.semester === b.dataset.id))));
  els.sizeList.innerHTML = tabsHtml(SIZES.map((n) => ({ id: n, label: `${n} 題` })), cur.size);
  els.modeList.innerHTML = tabsHtml([{ id: 'quest', label: '闖關', note: '有提示，可再試' }, { id: 'mock', label: '模擬考', note: '交卷才看對錯' }], cur.mode);
  els.timedRow.hidden = cur.mode !== 'mock';
  els.timed.checked = cur.timed;
  els.timedNote.textContent = `倒數 ${size} 分鐘，時間到可以延長`;
  els.setupCount.textContent = count < MIN_SIZE ? (cur.scopes.length ? `這個範圍只有 ${count} 題，至少要 ${MIN_SIZE} 題，請多勾幾個` : '請至少勾選一個範圍') : count < cur.size ? `這個範圍只有 ${count} 題，會出 ${count} 題` : `範圍內有 ${count} 題，會出 ${size} 題`;
  els.startBtn.setAttribute('aria-disabled', String(count < MIN_SIZE));
}

/**
 * 記住選範圍畫面的選擇並重繪。
 * @param {object} patch 要改的設定。
 * @param {boolean} [full=false] 是否連範圍清單一起重繪。
 */
function changeSetup(patch, full = false) {
  Object.assign(app.settings, patch);
  store.saveSettings(app.settings);
  const { id, parentId } = { id: document.activeElement?.dataset?.id, parentId: document.activeElement?.parentElement?.id };
  if (full) renderSetup();
  else renderSetupFoot();
  // 重建按鈕後把焦點放回同一個選項，鍵盤操作不會中斷。
  if (id && parentId) $(parentId)?.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true });
}

/**
 * 設定目前年級勾選的範圍。
 * @param {string[]} scopes 範圍。
 */
function setScopes(scopes) {
  const cur = currentSetup();
  changeSetup({ scopes: { ...app.settings.scopes, [`${cur.subject}/${cur.level}`]: scopes } });
}

/**
 * 地圖上一個節點的 HTML；左右交錯，狀態以文字表示。
 * @param {object} n 節點。
 * @param {string} n.badge 圓形徽章的內容（HTML）。
 * @param {string} n.title 名稱。
 * @param {string} n.note 狀態文字（HTML）。
 * @param {string} n.status 狀態：done、now、locked。
 * @param {string} n.go 按下後的動作：`enter` 進入、數字為看那一關的結果。
 * @param {string} [n.art] 旁邊的插圖（HTML）。
 * @returns {string} HTML。
 */
function nodeHtml({ badge, title, note, status, go, art = '' }) {
  const inner = `<span class="node-badge">${badge}</span><span class="node-text"><b>${title}</b><span class="node-note">${note}</span></span>`;
  const button = go === null ? `<div class="stage-node goal" data-status="${status}">${inner}</div>` : `<button type="button" class="stage-node" data-status="${status}" data-go="${go}"${status === 'locked' ? ' aria-disabled="true"' : ''}>${inner}</button>`;
  return `<li>${button}${art}</li>`;
}

/** 繪製闖關地圖。 */
function renderMap() {
  const s = app.state;
  const fixing = s.phase === 'fix' || canFix(s);
  const now = stageAt(s);
  const mock = s.mode === 'mock';
  els.mapTitle.textContent = examName(s);
  els.mapNote.textContent = s.subject ? scopesText(s) : `${s.items.length} 題答錯過的題目`;
  /** 倉鼠站在目前的關卡旁。 */
  const hero = '<img class="node-art" src="img/map-hero.webp" alt="" width="240" height="240" draggable="false">';
  const nodes = s.stages.map((n, i) => {
    const status = i < now ? 'done' : i === now ? 'now' : 'locked';
    const note = status === 'done' ? starsHtml(starsOf(stageItems(s, i))) : `${n} 題・${status === 'now' ? (midStage(s) ? '進行中' : '可以開始') : '未開放'}`;
    return { badge: status === 'done' ? uiIcon('check', '') : status === 'locked' ? uiIcon('lock', '') : i + 1, title: mock ? '模擬考' : `第 ${i + 1} 關`, note, status, go: status === 'done' ? String(i) : 'enter', art: status === 'now' ? hero : '' };
  });
  const { done, total } = fixProgress(s);
  nodes.push({
    badge: fixing ? uiIcon('notes', '') : uiIcon('lock', ''), title: '訂正關', note: fixing ? `弄懂 ${done} / ${total} 題` : '全部關卡完成後開放', status: fixing ? 'now' : 'locked', go: 'enter',
    art: fixing ? hero : '<img class="node-art" src="img/map-tent.webp" alt="" width="240" height="240" draggable="false">',
  });
  nodes.push({ badge: uiIcon('star', ''), title: '星星城堡', note: '弄懂每一題就到了', status: 'locked', go: null, art: '<img class="node-art" src="img/map-castle.webp" alt="" width="240" height="240" draggable="false">' });
  // 步道：依序連接左右交錯的節點，座標與節點的位置相同。
  const points = nodes.map((_, i) => [i % 2 ? 68 : 32, i * ROW_HEIGHT + ROW_HEIGHT / 2]);
  const d = points.map(([x, y], i) => (i ? `C${points[i - 1][0]} ${y - ROW_HEIGHT / 2} ${x} ${y - ROW_HEIGHT / 2} ${x} ${y}` : `M${x} ${y}`)).join('');
  const height = nodes.length * ROW_HEIGHT;
  els.path.innerHTML = `${nodes.map(nodeHtml).join('')}<li class="trail" aria-hidden="true"><svg viewBox="0 0 100 ${height}" preserveAspectRatio="none"><path class="trail-edge" d="${d}"/><path class="trail-stone" d="${d}"/></svg></li>`;
  els.mapChest.innerHTML = `${uiIcon('gift')}<span>${chestText(store.loadSet()[s.difficulty].length)}</span>`;
  els.mapNew.hidden = s.mode === 'review';
  els.mapGo.textContent = fixing ? '進訂正關 ›' : `${midStage(s) ? '繼續' : '開始'}${mock ? '模擬考' : `第 ${now + 1} 關`} ›`;
}

/**
 * 評量範圍的文字。
 * @param {object} s 遊戲狀態。
 * @returns {string} 例如「24 題・範圍：力與運動、電路」。
 */
function scopesText(s) {
  const names = s.scopes.map((id) => scopeName({ subject: s.subject, scope: id }));
  return `${s.items.length} 題・範圍：${names.length > 4 ? `${names.slice(0, 3).join('、')}等 ${names.length} 個` : names.join('、')}`;
}

/**
 * 點選地圖上的節點。
 * @param {string} go 節點的動作。
 * @param {boolean} locked 是否未開放。
 */
function onNode(go, locked) {
  if (locked) els.mapNote.textContent = '先完成前面的關卡，這裡就會開放';
  else if (go === 'enter') enterStage();
  else {
    openModal({
      title: app.state.mode === 'mock' ? '模擬考的結果' : `第 ${Number(go) + 1} 關的結果`,
      html: itemsHtml(stageItems(app.state, Number(go))),
      actions: [{ label: '關閉', value: null, className: 'primary' }],
    });
  }
}

/**
 * 繪製家長頁的評量紀錄。
 * @param {boolean} [loaded=true] 答錯的題目所屬的題庫是否都已載入。
 */
function renderParent(loaded = true) {
  const list = store.loadHistory();
  if (!list.length) {
    els.history.innerHTML = emptyState('還沒有評量紀錄。完成一份評量的所有關卡後，會顯示在這裡。');
    return;
  }
  /** 百分比。 */
  const pct = (r) => Math.round((r.correct / r.total) * 100);
  els.history.innerHTML = list.map((h) => {
    const at = new Date(h.at);
    const titles = scopeNames(h.scopes);
    const scopes = h.scopes.map((r, i) => `<li><span>${esc(titles[i])}</span><span class="num">${r.correct} / ${r.total}</span><span class="progress-bar" aria-hidden="true"><span style="width:${pct(r)}%"></span></span></li>`).join('');
    const wrong = h.wrong.map(lookup).filter(Boolean).map((q) => `<details class="result-item"><summary><span>${rich(q.question.split('\n')[0], q)}</span></summary>${questionDetailHtml(q)}</details>`).join('');
    return `<details class="history card" data-id="${h.id}"><summary><span class="history-head"><b>${esc(examName(h))}</b><small><span class="nowrap">${dateKey(at).replace(/-/g, '/')}</span>・<span class="nowrap">${h.fixed ? '✓ 已訂正' : '還沒訂正完'}</span></small></span><span class="history-rate"><b>${pct(h)}%</b><small>${h.correct} / ${h.total} 題</small></span></summary>
      <p>第一次就答對 ${h.correct} / ${h.total} 題，花了 ${formatTime(h.ms)}。</p>
      <h3 class="result-head">各範圍答對題數</h3><ul class="scope-bars">${scopes}</ul>
      <h3 class="result-head">答錯的題目（${h.wrong.length} 題）</h3>${wrong || (h.wrong.length ? '' : '<p>沒有答錯的題目。</p>')}${loaded ? '' : '<p>有些題目無法載入，請連網後重新開啟。</p>'}
      <button type="button" class="btn danger" data-delete="${h.id}">刪除這份紀錄</button></details>`;
  }).join('');
}

/**
 * 確認後刪除一份評量的紀錄。
 * @param {number} id 紀錄代碼。
 */
async function onDeleteHistory(id) {
  const h = store.loadHistory().find((x) => x.id === id);
  if (!h) return;
  if (!(await confirmDialog('刪除這份紀錄？', `「${examName(h)}」的紀錄會從家長頁移除，無法復原。錯題複習、統計和已經得到的獎勵不受影響。`, '刪除'))) return;
  store.deleteHistory(id);
  renderParent();
  els.parentBack.focus({ preventScroll: true });
}

// ---------- 繪製：作答畫面 ----------

/**
 * 繪製「想一想」：選錯的選項、放錯的卡片與答錯的數字各自的提示，以及已顯示的解題重點。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 */
function renderHints(item, q) {
  const lines = [];
  if (!inMock(app.state)) {
    /** 加上一行針對錯誤答案的提示。 */
    const add = (label, hint) => lines.push(`<li class="hint-wrong"><b>${label}</b>：${rich(hint, q)}</li>`);
    if (q.type === 'choice') for (const o of item.picked.map((slot) => q.options[item.order[slot]])) if (o.hint) add(rich(o.text, q), o.hint);
    if (q.type === 'sort' && !item.done) for (const c of item.lastWrong.map((i) => q.cards[item.order[i]])) add(rich(c.text, q), c.hint);
    if (q.type === 'number') for (const p of item.picked) add(numberHtml(p), (q.wrong || []).find((w) => sameValue(w.value, p))?.hint || '這個答案不對，看看下面的解題重點。');
    for (const k of q.keys.slice(0, item.keysShown)) lines.push(`<li>${rich(k, q)}</li>`);
    if (q.type === 'choice' && !item.done && item.picked.length === q.options.length - 1) lines.push('<li><b>只剩下一個選項了，想一想它為什麼是對的，再點點看。</b></li>');
  }
  els.hintsList.innerHTML = lines.join('');
  els.hints.hidden = !lines.length;
}

/**
 * 選擇題的選項（答對後只留下正確選項；模擬考只標示選了哪一個）。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function choicesHtml(item, q) {
  const mock = inMock(app.state);
  return `<div class="choices${isPunctuation(q.options) ? ' marks' : ''}">${item.order.map((index, slot) => {
    const picked = item.picked.includes(slot);
    const correct = !mock && picked && index === q.answer;
    const wrong = !mock && picked && !correct;
    if (item.done && !correct) return '';
    const state = mock && picked ? ' chosen' : wrong ? ' wrong' : correct ? ' correct' : '';
    const mark = mock && picked ? '●' : wrong ? '✕' : correct ? '✓' : '';
    const label = `${LETTERS[slot]}：${plain(q.options[index].text, q)}${mock && picked ? '，已選' : correct ? '，答對了' : wrong ? '，不對' : ''}`;
    return `<button type="button" class="choice${state}" data-k="slot${slot}" data-choice="${slot}"${wrong || item.done ? ' disabled' : ''} aria-label="${esc(label)}"><span class="choice-letter">${LETTERS[slot]}</span><span class="choice-text">${rich(q.options[index].text, q)}</span><span class="choice-mark" aria-hidden="true">${mark}</span></button>`;
  }).join('')}</div>`;
}

/**
 * 排序題：還沒放的項目與編號格子。待放的項目放在格子上方，檢查後退回的項目一定看得到。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function orderHtml(item, q) {
  const pool = item.order.map((index, d) => (item.place.includes(d) ? '' : `<button type="button" class="chip" data-k="item${d}" data-item="${d}">${rich(q.items[index], q)}</button>`)).join('');
  const slots = item.place.map((d, i) => {
    const text = d >= 0 ? q.items[item.order[d]] : '（空）';
    return `<button type="button" class="slot${d >= 0 ? ' filled' : ''}${item.locked[i] ? ' locked' : ''}" data-k="place${i}" data-place="${i}" aria-label="${esc(`第 ${i + 1} 格：${plain(text, q)}${item.locked[i] ? '，正確' : ''}`)}"><span class="slot-no">${i + 1}</span><span>${rich(text, q)}</span>${item.locked[i] ? '<span class="choice-mark" aria-hidden="true">✓</span>' : ''}</button>`;
  }).join('');
  return `${item.done ? '' : `<p class="work-note">依照順序點選項目，放進下面的格子；點格子可以拿回來。</p><div class="pool">${pool}</div>`}<div class="slots">${slots}</div>`;
}

/**
 * 分類題：還沒放的卡片與類別（含已放入的卡片）。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function sortHtml(item, q) {
  /** 一張卡片。 */
  const chip = (c) => {
    const [selected, locked, back] = [app.selectedCard === c, item.locked[c], item.lastWrong.includes(c) && item.place[c] < 0];
    return `<button type="button" class="chip${selected ? ' selected' : ''}${locked ? ' locked' : ''}${back ? ' wrong-back' : ''}" data-k="card${c}" data-card="${c}">${rich(q.cards[item.order[c]].text, q)}${selected ? '<span class="chip-state">已選</span>' : locked ? '<span class="chip-state">✓</span>' : back ? '<span class="chip-state">✕</span>' : ''}</button>`;
  };
  /** 放在某處的所有卡片。 */
  const chips = (where) => item.place.map((p, c) => (p === where ? chip(c) : '')).join('');
  const bins = q.bins.map((name, i) => `<div class="bin${app.selectedCard >= 0 ? ' target' : ''}"><button type="button" class="bin-head" data-k="bin${i}" data-bin="${i}" aria-label="${esc(`放進「${plain(name, q)}」`)}">${rich(name, q)}</button>${chips(i)}</div>`).join('');
  return `${item.done ? '' : `<p class="work-note">先點一張卡片，再點要放進的類別；點已放好的卡片可以拿回來。</p><div class="pool">${chips(-1)}</div>`}<div class="bins">${bins}</div>`;
}

/**
 * 填數字題：答案格與數字鍵盤。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @returns {string} HTML。
 */
function numberPadHtml(item, q) {
  const solved = item.done && judgeNumber(q, entryText(item.entry, q.input) || '') === 'correct';
  /** 分數的一格。 */
  const field = (i) => `<button type="button" class="num-field${item.field === i && !item.done ? ' active' : ''}" data-k="field${i}" data-field="${i}" aria-pressed="${item.field === i}"${item.done ? ' disabled' : ''} aria-label="${FIELD_LABEL[i]}：${item.entry[i] || '空白'}">${item.entry[i] || `<small>${FIELD_LABEL[i]}</small>`}</button>`;
  const box = item.done && !solved ? `<span class="num-box">${numberHtml(q.answer)}</span>`
    : q.input === 'fraction' ? `<span class="num-fraction">${field(0)}<span class="num-stack">${field(1)}<span class="num-bar"></span>${field(2)}</span></span>`
      : `<span class="num-box" role="status" aria-label="目前的答案：${item.entry[0] || '空白'}">${item.entry[0] || '<small>按下面的數字</small>'}</span>`;
  const line = `<div class="answer-line${solved ? ' correct' : ''}"><span>${item.done && !solved ? '答案：' : ''}${rich(q.prefix || '', q)}</span>${box}<span>${rich(q.suffix || '', q)}${solved ? ' ✓' : ''}</span></div>`;
  if (item.done) return line;
  /** 一個按鍵。 */
  const key = (k, label = k, name = '', cls = '') => `<button type="button" class="key${cls}" data-k="key${k}" data-key="${k}"${name ? ` aria-label="${name}"` : ''}>${label}</button>`;
  // 整數題和小數題的鍵盤相同，看鍵盤猜不出答案是不是整數。
  const extra = q.input === 'fraction' ? key('next', '換格', '換到下一格') : key('.', '．', '小數點');
  return `${line}<div class="keypad">${['1', '2', '3'].map((k) => key(k)).join('')}${key('back', '⌫', '刪除一個數字', ' side')}${['4', '5', '6'].map((k) => key(k)).join('')}${key('clear', '清除', '', ' side')}${['7', '8', '9'].map((k) => key(k)).join('')}${key('0')}${extra}</div>
    ${canReveal(item) ? '<button type="button" class="btn reveal-btn" data-k="reveal" data-reveal>看答案</button>' : ''}`;
}

/** 題型 → 作答區的內容。 */
const WORK = { choice: choicesHtml, order: orderHtml, sort: sortHtml, number: numberPadHtml };

/** 重繪作答畫面。 */
function render() {
  const s = app.state;
  if (!s) return;
  const item = currentItem(s);
  const mock = inMock(s);
  const fixing = s.phase === 'fix';
  renderTimer();
  els.playArea.classList.toggle('covered', app.paused);
  if (!item) {
    els.nextBtn.hidden = true;
    els.checkBtn.hidden = true;
    return;
  }
  const q = lookup(item.id);
  const stage = stageAt(s);
  if (fixing) {
    const { done, total } = fixProgress(s);
    els.gameStage.textContent = '訂正關';
    els.progress.textContent = `弄懂 ${done} / ${total}`;
  } else {
    const start = s.stages.slice(0, stage).reduce((a, b) => a + b, 0);
    els.gameStage.textContent = s.mode === 'mock' ? '模擬考' : `第 ${stage + 1} 關`;
    els.progress.textContent = `${s.index - start + 1} / ${s.stages[stage]}`;
  }
  els.gameExtra.textContent = mock ? `・已作答 ${s.items.filter((it) => isAnswered(it, lookup(it.id))).length} 題` : '';
  const scope = app.bank.scope(q.subjectId, q.scope);
  els.topic.innerHTML = `${iconHtml(scope.icon)} ${esc(`${app.bank.subject(q.subjectId).title}・${scope.title}・${TYPE_LABEL[q.type]}`)}`;
  renderPassage(q);
  els.material.innerHTML = materialHtml(q.material);
  els.question.innerHTML = rich(q.question, q);
  els.figure.innerHTML = figureHtml(q);
  els.figure.hidden = !q.figure;
  renderHints(item, q);
  renderExplain(item, q, fixing);
  renderWork(item, q);
  const left = hintsLeft(s);
  els.hintCount.hidden = left === Infinity;
  els.hintCount.textContent = String(left);
  els.hintBtn.setAttribute('aria-disabled', String(left === 0 || item.keysShown >= KEY_COUNT));
  els.hintBtn.setAttribute('aria-label', left === Infinity ? '解題重點' : `解題重點，剩餘 ${left} 次`);
  els.hintBtn.hidden = item.done || mock;
  els.pauseBtn.hidden = item.done || mock;
  els.prevBtn.hidden = !mock;
  els.prevBtn.setAttribute('aria-disabled', String(s.index === 0));
  els.sheetBtn.hidden = !mock;
  els.checkBtn.hidden = item.done || mock || q.type === 'choice';
  els.checkBtn.setAttribute('aria-disabled', String(!isAnswered(item, q)));
  els.nextBtn.hidden = !item.done && !mock;
  const lastOfStage = !fixing && (s.index === s.items.length - 1 || stageAt(s, s.index + 1) !== stage);
  els.nextBtn.textContent = mock ? (s.index === s.items.length - 1 ? '交卷' : '下一題 ›') : lastOfStage ? '完成這一關 ›' : '下一題 ›';
  renderMessage();
  const shown = `${s.phase}/${fixing ? s.fixIndex : s.index}`;
  if (app.shown !== shown) els.sheet.scrollTop = 0;
  app.shown = shown;
}

/**
 * 繪製作答區；重建按鈕後把焦點放回同一個按鈕，鍵盤操作不會中斷。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 */
function renderWork(item, q) {
  const active = els.work.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  els.work.dataset.type = q.type;
  els.work.innerHTML = WORK[q.type](item, q);
  if (!active) return;
  const target = els.work.querySelector(`[data-k="${active}"]:not(:disabled)`) || els.work.querySelector('button:not(:disabled)');
  if (target) target.focus({ preventScroll: true });
}

/**
 * 繪製閱讀題組的短文：預設展開，之後保留玩家的選擇。
 * @param {object} q 題目。
 */
function renderPassage(q) {
  const p = app.bank.passage(q);
  els.passage.hidden = !p;
  if (!p) return;
  if (els.passage.dataset.id !== p.id) {
    els.passage.dataset.id = p.id;
    els.passageTitle.innerHTML = `短文：${rich(p.title, q)}`;
    els.passageText.innerHTML = passageHtml(p, app.bank.subject(q.subjectId).format);
  }
  els.passage.open = app.passageOpen[p.id] !== false;
}

/**
 * 繪製詳解。
 * @param {object} item 作答紀錄。
 * @param {object} q 題目。
 * @param {boolean} fixing 是否在訂正關。
 */
function renderExplain(item, q, fixing) {
  els.explain.hidden = !item.done;
  // 沒有答完時清空，不留下前一題的詳解。
  if (!item.done) {
    els.explainText.innerHTML = '';
    return;
  }
  const revealed = q.type === 'number' && judgeNumber(q, entryText(item.entry, q.input) || '') !== 'correct';
  els.explainTitle.innerHTML = `${revealed ? uiIcon('info') : uiIcon('check')}${revealed ? '看看怎麼算' : '答對了！'}`;
  const again = fixing && item.first === 'wrong' ? '<p class="again">這一題等一下會再出現一次，記住怎麼想就能過關。</p>' : '';
  els.explainText.innerHTML = `${q.result ? `<p>🔬 實驗結果：${rich(q.result, q)}</p>` : ''}<p>${rich(q.explain, q)}</p>${again}`;
}

/** 更新訊息列：暫時訊息優先，否則顯示作答說明。 */
function renderMessage() {
  const s = app.state;
  let text = app.message;
  if (!text && s && !app.paused && !isOver(s)) {
    const item = currentItem(s);
    if (item && !item.done && item.type === 'choice' && !item.picked.length) text = '選一個你覺得對的答案';
  }
  els.gameMessage.textContent = text;
}

/**
 * 在首頁顯示提示訊息。
 * @param {string[]} paragraphs 段落文字（內建字串）。
 */
function showHomeNotice(paragraphs) {
  els.homeNotice.innerHTML = paragraphs.map((p) => `<p>${p}</p>`).join('');
  els.homeNotice.hidden = paragraphs.length === 0;
}

// ---------- Service Worker 與離線狀態 ----------

/**
 * 設定首頁的離線狀態文字。
 * @param {string} text 狀態文字。
 * @param {boolean} ready 是否已可離線使用。
 */
function setOfflineStatus(text, ready) {
  els.offlineStatus.textContent = text;
  els.offlineStatus.classList.toggle('ready', ready);
}

/**
 * 透過 MessageChannel 詢問 Service Worker。
 * @param {ServiceWorker} sw Service Worker。
 * @param {object} message 訊息。
 * @param {number} timeoutMs 逾時毫秒。
 * @returns {Promise<any>} 回覆內容。
 */
function askServiceWorker(sw, message, timeoutMs) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    /**
     * 接收回覆。
     * @param {MessageEvent} event 回覆事件。
     */
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    sw.postMessage(message, [channel.port2]);
  });
}

/**
 * 確認所有必要資源都在快取中，更新離線狀態。
 * 詢問本遊戲自己註冊的 Service Worker，而不是目前控制頁面的那一個：
 * 與遊戲大廳部署在同一網域時，首次開啟可能暫時由大廳的 Service Worker 控制。
 */
async function refreshOfflineStatus() {
  const own = app.registration && app.registration.active;
  if (!own) {
    setOfflineStatus('離線資源下載中…（請保持連線）', false);
    return;
  }
  try {
    const result = await askServiceWorker(own, { type: 'CHECK_CACHE' }, 5000);
    if (result && result.ok) setOfflineStatus(`✓ 已可離線使用${result.label ? `・版本 ${result.label}` : ''}`, true);
    else setOfflineStatus(`離線資源不完整（缺 ${result ? result.missing : '?'} 個檔案），請連網後重新開啟`, false);
  } catch {
    setOfflineStatus('無法確認離線狀態，請連網後重新開啟', false);
  }
}

/**
 * 是否正在作答（沒有暫停，也還沒完成）；這時先不顯示更新橫幅。
 * @returns {boolean} 作答中為 true。
 */
function isPlaying() {
  return app.screen === 'game' && !app.paused && !!app.state && !isOver(app.state);
}

/** 註冊 Service Worker 並監看更新與離線狀態。 */
async function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    setOfflineStatus('此瀏覽器不支援離線使用', false);
    return;
  }
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js');
  } catch {
    setOfflineStatus('開發模式：未啟用離線快取', false);
    return;
  }
  app.registration = reg;
  watchUpdates(reg, {
    banner: els.updateBanner,
    button: $('update-btn'),
    busy: isPlaying,
    beforeReload: persist,
    onChange: refreshOfflineStatus,
  });
  refreshOfflineStatus();
}

// ---------- 初始化 ----------

/**
 * 判斷是否為 iOS／iPadOS 的瀏覽器分頁（非主畫面 App）。
 * @returns {boolean} 是時為 true。
 */
function isIosBrowserTab() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  return ios && !standalone;
}

/** 綁定首頁、選範圍、地圖與家長頁的事件。 */
function bindPages() {
  els.themeBtn.addEventListener('click', cycleTheme);
  els.continueBtn.addEventListener('click', continueGame);
  els.subjectList.addEventListener('click', (e) => {
    const b = e.target.closest('.category-card');
    if (!b) return;
    app.settings.subject = b.dataset.subject;
    store.saveSettings(app.settings);
    showSetup();
  });
  els.reviewBtn.addEventListener('click', () => startNewGame({ mode: 'review' }));
  els.parentBtn.addEventListener('click', showParent);
  els.rulesBtn.addEventListener('click', openRules);
  els.statsBtn.addEventListener('click', openStats);
  els.restBtn.addEventListener('click', toggleRest);
  for (const id of ['setup-back', 'map-back', 'parent-back']) $(id).addEventListener('click', goHome);

  els.levelList.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b) changeSetup({ levels: { ...app.settings.levels, [currentSetup().subject]: b.dataset.id } }, true);
  });
  els.scopeList.addEventListener('change', () => setScopes([...els.scopeList.querySelectorAll('input:checked')].map((i) => i.value)));
  /** 勾選符合條件的範圍，其他取消。 */
  const selectScopes = (match) => {
    const { subject, level } = currentSetup();
    const ids = app.bank.scopesOf(subject, level).filter(match).map((s) => s.id);
    for (const input of els.scopeList.querySelectorAll('input')) input.checked = ids.includes(input.value);
    setScopes(ids);
  };
  els.scopeAll.addEventListener('click', () => selectScopes(() => true));
  els.scopeNone.addEventListener('click', () => selectScopes(() => false));
  els.semesterList.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) selectScopes((s) => s.semester === b.dataset.id);
  });
  els.sizeList.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b) changeSetup({ size: Number(b.dataset.id) });
  });
  els.modeList.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (b) changeSetup({ mode: b.dataset.id });
  });
  els.timed.addEventListener('change', () => changeSetup({ timed: els.timed.checked }));
  els.startBtn.addEventListener('click', () => {
    if (els.startBtn.getAttribute('aria-disabled') !== 'true') startNewGame(currentSetup());
  });

  els.path.addEventListener('click', (e) => {
    const b = e.target.closest('button.stage-node');
    if (b) onNode(b.dataset.go, b.dataset.status === 'locked');
  });
  els.mapGo.addEventListener('click', enterStage);
  els.mapNew.addEventListener('click', () => {
    app.settings.subject = app.state.subject;
    showSetup();
  });
  els.history.addEventListener('click', (e) => {
    const b = e.target.closest('[data-delete]');
    if (b) onDeleteHistory(Number(b.dataset.delete));
  });
}

/** 綁定作答畫面、對話框與整頁的事件。 */
function bindEvents() {
  bindPages();
  els.menuBtn.addEventListener('click', openGameMenu);
  els.work.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.choice !== undefined) onChoose(Number(d.choice));
    else if (d.item !== undefined) onPlaceOrder(Number(d.item));
    else if (d.place !== undefined) onUnplaceOrder(Number(d.place));
    else if (d.bin !== undefined) onPickBin(Number(d.bin));
    else if (d.card !== undefined) onPickCard(Number(d.card));
    else if (d.key !== undefined) onKeypad(d.key);
    else if (d.field !== undefined) {
      if (canPlay() && setField(app.state, Number(d.field), lookup(currentItem(app.state).id))) commit();
    } else if (d.reveal !== undefined) onReveal();
  });
  els.passageTitle.addEventListener('click', () => {
    // 點標題時還沒切換，記下切換後的狀態。
    app.passageOpen[els.passage.dataset.id] = !els.passage.open;
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-zoom]');
    if (b) openZoom(b);
  });
  els.zoomClose.addEventListener('click', () => els.figureZoom.close());
  els.hintBtn.addEventListener('click', onHint);
  els.pauseBtn.addEventListener('click', () => pauseGame());
  els.checkBtn.addEventListener('click', onCheck);
  els.nextBtn.addEventListener('click', onNext);
  els.prevBtn.addEventListener('click', () => onGoTo(app.state.index - 1));
  els.sheetBtn.addEventListener('click', openAnswerSheet);
  els.resumeBtn.addEventListener('click', resumeGame);
  els.modal.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-go]');
    if (cell) closeModal(Number(cell.dataset.go));
    else if (e.target === els.modal) closeModal(JSON.parse(els.modal.dataset.dismiss || 'null'));
  });
  document.addEventListener('keydown', onKeyDown);

  window.addEventListener('popstate', () => {
    els.figureZoom.close();
    if (app.screen === 'home') return;
    // 先切回首頁再關閉對話框，等待中的流程看到畫面已切換就不再繼續。
    showHome();
    closeModal(null);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (app.screen === 'game') pauseGame();
      persist();
    } else if (app.screen === 'home') renderHome();
  });
  window.addEventListener('pagehide', persist);

  // 防止誤觸：iOS 捏合縮放、長按選單。
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** 下載中或已下載的題庫檔（檔名 → Promise），同一個檔案不重複下載；失敗的移除，下次再試。 */
const downloads = new Map();

/**
 * 下載一個題庫檔（建置時產生，隨 Service Worker 離線快取）。
 * @param {string} name `index` 或 `bank-<科目>`。
 * @returns {Promise<object | null>} 內容；失敗時為 null。
 */
function download(name) {
  if (!downloads.has(name)) {
    downloads.set(name, fetch(`data/${name}.json`).then((res) => (res.ok ? res.json() : null)).catch(() => null).then((data) => {
      if (!data) downloads.delete(name);
      return data;
    }));
  }
  return downloads.get(name);
}

/**
 * 指定科目的題目是否都已載入；題庫中沒有的科目略過。
 * @param {string[]} ids 科目代碼。
 * @returns {boolean} 都已載入時為 true。
 */
function banksReady(ids) {
  return ids.every((id) => !app.bank.subject(id) || app.bank.has(id));
}

/**
 * 載入指定科目的題目；已載入的不重複載入，題庫中沒有的科目略過。
 * @param {string[]} ids 科目代碼。
 * @returns {Promise<boolean>} 是否都已載入；連索引都沒有時為 false。
 */
async function ensureBanks(ids) {
  if (!app.bank.subjects.length) return false;
  if (banksReady(ids)) return true;
  await Promise.all([...new Set(ids)].filter((id) => app.bank.subject(id) && !app.bank.has(id)).map(async (id) => {
    const full = await download(`bank-${id}`);
    if (full) app.bank.add(full);
  }));
  return banksReady(ids);
}

/**
 * 進行中的評量用到的科目。
 * @returns {string[]} 科目代碼。
 */
function savedSubjects() {
  return [...new Set((app.state ? app.state.items.map((it) => it.id) : store.savedIds()).map(subjectOf))];
}

/**
 * 今天到期的錯題所屬的科目。
 * @returns {string[]} 科目代碼。
 */
function dueSubjects() {
  const today = dateKey();
  return [...new Set(Object.entries(store.loadRecord()).filter(([, r]) => isDue(r, today)).map(([id]) => subjectOf(id)))];
}

/**
 * 啟動時載入索引，以及進行中的評量與到期錯題用到的科目；其他科目等選了才載入。
 * @returns {Promise<boolean>} 是否載入成功。
 */
async function loadBank() {
  const needed = [...savedSubjects(), ...dueSubjects()];
  // 需要的科目和索引同時下載，不必一個等一個。
  for (const id of new Set(needed)) if (/^[a-z]+$/.test(id)) download(`bank-${id}`);
  const index = await download('index');
  if (!index) return false;
  app.bank = createBank(index.subjects);
  return ensureBanks(needed);
}

/** 啟動程式。 */
async function init() {
  // 遊玩歷程與帳號凍結（與大廳共用，見 playlog.js）。
  const play = trackPlay('exam');
  guardFreeze({ onLock: play.flush, onUnlock: play.resume });
  document.title = `離線${GAME_TITLE}`;
  document.querySelector('.hero h1').textContent = GAME_TITLE;
  applyTheme();
  bindEvents();
  if (history.state?.sub) history.replaceState(null, '');
  setupLobbyHome(persist);
  setupServiceWorker();
  const notices = [];
  if (!store.storageAvailable()) notices.push('此瀏覽器無法儲存資料（可能是私密瀏覽模式），關閉後進度會遺失。');
  const loaded = await loadBank();
  if (!loaded) notices.push('題庫無法完整載入，請連網後重新開啟。進行中的評量和紀錄都還在。');
  // 存檔用到的題庫沒載入時無法驗證存檔，保留存檔不刪除。
  const saved = loaded ? store.loadSave(lookup) : { status: 'none' };
  if (saved.status === 'corrupt') {
    store.clearSave();
    notices.push('先前的評量進度資料損毀（或題庫已更新），已無法恢復，請重新選一份。');
  }
  if (isIosBrowserTab()) {
    notices.push('建議用 Safari 的「分享 → 加入主畫面」安裝，並從主畫面圖示開啟：主畫面 App 與 Safari 的進度互不相通，只在 Safari 中玩時，7 天未使用可能被清除資料。');
  }
  showHomeNotice(notices);
  showHome();
}

init();
