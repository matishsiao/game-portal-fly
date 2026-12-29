// 主程式：首頁、村莊、地城畫面、遊戲迴圈、輸入、存檔與 Service Worker。

import * as store from './storage.js';
import { trackPlay, guardFreeze } from './playlog.js';
import { watchUpdates } from './updater.js';
import { CLASSES, CLASS_KEYS, AREAS, AREA_KEYS, RARITIES, LIMITS, EQUIP_SLOTS, ITEM_SLOTS, BAG_EXPAND, EVOLVE, SHARED_SLOTS, REBIRTH, STATUS, GEMS, GEM_RULES, MATERIALS, CRAFT, WEAPON_HANDS, BOSSES, GIFT, TICKET, FLOORS, STONES, BLESSINGS, CODEX, ELEMENTS, MONSTERS, ENHANCE, UPGRADE, VARIANT_STYLE_NAMES } from './pd/data.js';
import { seededRng, xpToNext, characterStats, speedProfile, describeStats, sellPrice, enhanceCost, enhanceStones, upgradeTarget, upgradeCost, reforgeCost, levelCap, gemName, gemEffect, parseGem, socketCount, statusText, gemBonus, itemStats, weaponHands, dungeonLevel, variantOf } from './pd/rules.js';
import { World } from './pd/world.js';
import { Renderer } from './pd/render.js';
import { heroDataUrl, monsterDataUrl, itemArt, itemIconName, pickupIconName, SLOT_ICONS } from './pd/sprites.js';
import * as village from './pd/village.js';
import { gearAdvisor, gearPower, gearReason, wearing } from './pd/gear.js';
import * as skills from './pd/skills.js';
import * as home from './pd/home.js';
import {
  HOME_ITEMS, HOME_ITEM_KEYS, HOME_MATS, HOME_RARITY, FURNITURE_CATS, DECOR_CATS, CROPS, CROP_KEYS, LAND, GOODS, GOOD_KEYS, MEALS, MEAL_KEYS, BREWS, ANIMALS, RANCH, LINKS, DIARY, DYE_KEYS, HOME_CHEST, SHELF_SLOTS, HOME_GIFT,
} from './pd/homeData.js';
import { homeArt, iconArt, cropArt, toDataUrl } from './pd/homeArt.js';
import { HouseView, HOUSE_HD } from './houseView.js';
import { LEARN_REWARD, DAILY_TICKET_MAX } from './learnReward.js';
import { TUTORIAL_ID, TUTORIAL_STEPS, isFirstRun, needTutorial, createTutorial, updateTutorial } from './pd/tutorial.js';
import { answerBreak } from './pd/break.js';
import { nearBook, openBook, bookView, startAsk, answerBook, nextAsk, closeBook, floorBook, reviewTitles } from './pd/books.js';
import { BOOK_SUBJECTS } from './pd/booksData.js';
import { makeQuestion, QUIZ_LEVELS } from './pd/quiz.js';
import { answerElement, inElementRoom } from './pd/elements.js';
import { nearAltar, openAltar, setAltarQuestion, answerAltar, chooseBlessing, altarRng } from './pd/altar.js';
import { CODEX_TYPES, codexAreas, canRead, stampCount, markRead, returnHome, codexQuestion, answerCodex, codexNews, newCodex } from './pd/codex.js';
import { CODEX_PAGES } from './pd/codexData.js';
import { sweptText } from './pd/sweep.js';
import { STUDY_GAMES, studyHistory, pickStudy } from './pd/study.js';
import { EXAM_SUBJECTS, examSubject, examWrongs, isBattleReady, isShortOptions, pickExamWrong, recentExam, runUsed } from './pd/examReview.js';
import { dateKey } from './exam/srs.js';
import { isPunctuation, richText } from './exam/text.js';
import { skillHint, departHint, markHinted } from './pd/skillHint.js';
import { pendingTips, tipText, BREAK_TIPS, ELEMENT_TIP, ELEMENT_TEXTS } from './pd/tips.js';
import { spritesReady } from './pd/spritePack.js';
import { ICONS, PASSIVE_ICONS, fillIcons, skillIcon } from './icons.js';
import { gi, iconUrl, gearFace, gearCell, gearButton, gearLabel, dollSlot } from './ui.js';

/** 固定時間步（秒）。 */
const STEP = 1 / 60;
/** 自動撿起的吸取效果：每個圖示飛行的時間（毫秒）與最多幾個圖示。 */
const SWEEP_MS = 380;
const SWEEP_MAX = 14;
/** 探險中自動存檔的間隔（秒）。 */
const AUTOSAVE = 10;
/** 短訊息顯示時間（毫秒）。 */
const TOAST_MS = 2200;
/** 新手提示類短訊息的顯示時間（毫秒）；這段時間內其他短訊息不會蓋掉它。 */
const HINT_MS = 4500;
/** 題目卡剛出現或換頁時不接受點按的時間（毫秒），避免連打攻擊時誤選。 */
const QUIZ_GUARD_MS = 600;
/** 題目卡的 picked：剛選完題目等級（還沒作答）。 */
const LEVEL_PICKED = -2;
/** 答對後停留多久再使出重擊（毫秒）。 */
const QUIZ_HIT_MS = 900;
/** 獲得紀錄的「已領取」只顯示最近這幾天領取的（毫秒）；已領取的代碼仍永久保留，不會重複領。 */
const CLAIM_LOG_MS = 3 * 24 * 3600 * 1000;

/**
 * 依 id 取得元素。
 * @param {string} id 元素 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(id);

/** 常用的畫面元素。 */
const els = {
  home: $('home'),
  village: $('village'),
  house: $('house'),
  game: $('game'),
  themeBtn: $('theme-btn'),
  offlineStatus: $('offline-status'),
  homeNotice: $('home-notice'),
  continueBtn: $('continue-btn'),
  continueDetail: $('continue-detail'),
  charList: $('char-list'),
  updateBanner: $('update-banner'),
  villageTabs: $('village-tabs'),
  villagePanel: $('village-panel'),
  villageMessage: $('village-message'),
  canvas: $('canvas'),
  minimap: $('minimap'),
  stage: $('stage'),
  pad: $('pad'),
  stickZone: $('stick-zone'),
  stick: $('stick'),
  stickKnob: $('stick-knob'),
  pauseCover: $('pause-cover'),
  toast: $('toast'),
  hurtFlash: $('hurt-flash'),
  fade: $('fade'),
  modal: $('modal'),
  modalTitle: $('modal-title'),
  modalBody: $('modal-body'),
  modalActions: $('modal-actions'),
};

/** 執行期狀態。 */
const app = {
  /** @type {Map<string, object>} */
  chars: new Map(),
  /** 已領取的獲得紀錄（其他遊戲的第一次過關與第一次全對，整個帳號共用）。 */
  claimed: [],
  /** 各獲得紀錄的領取時間（只保留最近 3 天，供「已領取」顯示）。 */
  claimedAt: {},
  /** 清除「已領取」顯示的時間；在這之前領取的不再列出。 */
  claimCleared: 0,
  /** 共用倉庫（所有角色共用的 20 格裝備與金幣）。 */
  shared: village.newShared(),
  /** 怪物研究冊（所有角色共用，見 codex.js）。 */
  codex: newCodex(),
  /** 研究冊的回村提問開著（這時不顯示更新提示）。 */
  codexAsking: false,
  /** 進行中的探險 {charId, snap}。 */
  run: null,
  current: null,
  settings: store.loadSettings(),
  /** 已看過的新手提示（所有角色共用）。 */
  tipsSeen: store.loadTips(),
  /** 新手提示正在顯示中（避免重複開啟）。 */
  tipBusy: false,
  screen: 'home',
  tab: 'gate',
  /** 鐵匠分頁目前的子頁面（craft 製作、enhance 強化）。 */
  smithTab: 'craft',
  /** 倉庫分頁目前的子頁面（mine 個人、shared 共用）。 */
  bagTab: 'mine',
  /** 背包目前的分類（見 BAG_CATS），只影響顯示。 */
  bagCat: 'gear',
  /** 剛剛穿上裝備的欄位，下一次重畫時播放很短的回饋。 */
  freshSlot: null,
  /** 技能分頁目前的子頁面（active 主動、passive 被動）。 */
  skillTab: 'active',
  /** 由「技能還沒用」的提醒來到技能分頁時，要回去出發的關卡（「區域:深度」，見 goSkills）；null 表示不是。 */
  skillTrip: null,
  /** 家園分頁目前的子頁面（mats 材料、book 圖鑑）與圖鑑分類（furniture 家具、decor 裝飾）。 */
  homeTab: 'mats',
  homeBook: 'furniture',
  world: null,
  renderer: null,
  raf: 0,
  running: false,
  lastTs: 0,
  acc: 0,
  saveTimer: 0,
  transition: false,
  ending: false,
  input: { keys: new Set(), stick: { x: 0, y: 0 }, attackHeld: false, dodge: false, potion: false, cure: false, skill: [false, false, false, false], gem: [false, false] },
  stickPointer: null,
  toastTimer: 0,
  /** 新手提示類短訊息顯示到什麼時候（performance.now()）。 */
  hintUntil: 0,
  /** 開啟中的題目卡 {phase, ready, picked}；null 表示沒有（見 openQuiz；altar 為 true 時是求知祭壇，見 openAltarCard；book 為 true 時是樓層的書，見 openBookCard；elem 為 true 時是元素機關房，見 openElementCard）。 */
  quiz: null,
  /** 已載入、適合戰鬥的評量題目（id → 題目）；題庫只在評量闖關保存一份，見 loadExamBanks。 */
  examBank: new Map(),
  hudCache: {},
  registration: null,
  modalResolve: null,
  /** 打開對話框前取得焦點的元素。 */
  modalOpener: null,
  /** 對話框的按鈕從什麼時候開始有效（performance.now()）。 */
  modalReady: 0,
};

// ---------- 共用工具 ----------

/**
 * 格式化毫秒為 mm:ss 或 h:mm:ss。
 * @param {number} ms 毫秒。
 * @returns {string} 時間字串。
 */
function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * 跳脫 HTML 特殊字元（玩家輸入的角色名稱用）。
 * @param {string} s 文字。
 * @returns {string} 跳脫後的文字。
 */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * 目前選取的角色。
 * @returns {object | null} 角色。
 */
function currentChar() {
  return app.current ? app.chars.get(app.current) || null : null;
}

/**
 * 裝備名稱的 HTML：稀有度文字＋顏色、名稱、強化值與等級。
 * @param {object} item 裝備。
 * @returns {string} HTML。
 */
function itemTitle(item) {
  const r = RARITIES[item.rarity];
  return `<span class="item-title"><span class="rarity r${item.rarity}">${r.name}</span> <b class="item-name r${item.rarity}">${esc(item.name)}${item.enhance ? ` +${item.enhance}` : ''}</b> <small class="muted">Lv.${item.level}</small></span>`;
}

/**
 * 清單中的裝備：可以點開詳情的格子、名稱與屬性。
 * @param {object} item 裝備。
 * @param {string} peek 點格子時的代碼（shop:序號、bag:裝備 id）。
 * @param {string} [extra=''] 屬性下方的內容（能力增減、裝備中的標示）。
 * @returns {string} HTML。
 */
function gearMain(item, peek, extra = '') {
  return `${gearButton(item, `data-peek="${peek}"`)}<div class="item-main">${itemTitle(item)}<span class="item-stats">${ITEM_SLOTS[item.slot]}・${describeStats(item)}${item.status ? `・${statusText(item.status)}` : ''}</span>${extra}</div>`;
}

/**
 * 商店清單的一列裝備。
 * @param {object} item 裝備。
 * @param {string} peek 點格子時的代碼。
 * @param {string} button 右側的按鈕。
 * @param {string} [extra=''] 屬性下方的內容。
 * @returns {string} HTML。
 */
function gearRow(item, peek, button, extra = '') {
  return `<div class="shop-row">${gearMain(item, peek, extra)}${button}</div>`;
}

/**
 * 裝備的寶石孔：已鑲的寶石（名稱與效果）與空孔。
 * @param {object} item 裝備。
 * @returns {string} HTML。
 */
function socketsHtml(item) {
  const gems = item.gems || [];
  const holes = [];
  for (let k = 0; k < socketCount(item); k++) {
    const key = gems[k];
    holes.push(key ? `<span class="socket on" style="--gem:${GEMS[parseGem(key).kind].color}">${gemName(key)}</span>` : '<span class="socket">空孔</span>');
  }
  return `<span class="sockets">${holes.join('')}</span>`;
}

/**
 * 「裝備中」標籤，註明裝在哪一格（例如「裝備中・飾品 1」）；沒有裝備時為空字串。
 * @param {object} ch 角色。
 * @param {object} it 裝備。
 * @returns {string} HTML。
 */
function wornTag(ch, it) {
  const slot = EQUIP_SLOTS.find((e) => ch.equipped[e.key] === it);
  return slot ? `<em class="worn">裝備中・${slot.name}</em>` : '';
}

// ---------- 主題 ----------

/** 主題按鈕的文字與圖示。 */
const THEME_LABEL = { system: ['跟隨系統', 'system'], light: ['淺色', 'light'], dark: ['深色', 'dark'] };

/** 套用目前主題設定。 */
function applyTheme() {
  const { theme } = app.settings;
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  const [label, icon] = THEME_LABEL[theme];
  els.themeBtn.innerHTML = `${gi(icon)}${label}`;
  els.themeBtn.setAttribute('aria-label', `切換主題，目前：${label}`);
}

/** 依序切換 跟隨系統 → 淺色 → 深色。 */
function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  app.settings.theme = order[(order.indexOf(app.settings.theme) + 1) % order.length];
  store.saveSettings(app.settings);
  applyTheme();
}

// ---------- 對話框 ----------

/** 對話框後面的四個畫面。 */
const SCREENS = () => [els.home, els.village, els.house, els.game];

/**
 * 開啟對話框並等待使用者選擇。
 * @param {object} options 選項。
 * @param {string} options.title 標題。
 * @param {string} [options.html] 內容 HTML（玩家輸入的文字須先跳脫）。
 * @param {{label: string, value: any, className?: string}[]} [options.menu] 直向選單項目。
 * @param {{label: string, value: any, className?: string}[]} [options.actions] 底部按鈕。
 * @param {any} [options.dismissValue=null] 點背景或按 Esc 關閉時的回傳值。
 * @param {string} [options.menuClass='menu-list'] 選單的版面（menu-list 直向清單、menu-grid 格子）。
 * @param {{label: string, value: any, className?: string}[]} [options.more] 選單下方的次要按鈕（一列排開）。
 * @param {string} [options.className=''] 對話框的外觀（sheet 由下方滑出、gear 裝備對照、win／lose 結算）。
 * @param {number} [options.guard=0] 剛出現的這段時間（毫秒）內點按不算，防止連點誤觸。
 * @returns {Promise<any>} 使用者選擇的值。
 */
function openModal({ title, html = '', menu = [], actions = [], dismissValue = null, menuClass = 'menu-list', more = [], className = '', guard = 0 }) {
  closeModal(dismissValue);
  app.modalReady = performance.now() + guard;
  els.modal.className = `overlay ${className}`;
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = html;
  els.modalActions.innerHTML = '';
  /**
   * 建立對話框按鈕。
   * @param {{label: string, value: any, className?: string, aria?: string, style?: string, disabled?: boolean}} item 按鈕設定。
   * @returns {HTMLButtonElement} 按鈕。
   */
  const makeButton = (item) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = item.label;
    if (item.className) b.className = item.className;
    if (item.aria) b.setAttribute('aria-label', item.aria);
    if (item.style) b.setAttribute('style', item.style);
    if (item.disabled) b.disabled = true;
    b.addEventListener('click', () => {
      if (performance.now() >= app.modalReady) closeModal(item.value);
    });
    return b;
  };
  for (const [items, cls] of [[menu, menuClass], [more, 'menu-row']]) {
    if (!items.length) continue;
    const list = document.createElement('div');
    list.className = cls;
    items.forEach((item) => list.appendChild(makeButton(item)));
    els.modalBody.appendChild(list);
  }
  actions.forEach((item) => els.modalActions.appendChild(makeButton(item)));
  els.modalActions.hidden = actions.length === 0;
  // 記住打開前的焦點，關閉後還給它；對話框開著時，後面的畫面不能用 Tab 選到。
  if (els.modal.hidden) app.modalOpener = document.activeElement;
  for (const el of SCREENS()) el.inert = true;
  els.modal.hidden = false;
  els.modal.dataset.dismiss = JSON.stringify(dismissValue);
  els.modalBody.scrollTop = 0;
  // 勾選框不搶焦點，優先聚焦文字輸入框或主要按鈕。
  const first = els.modal.querySelector('input:not([type="checkbox"])') || els.modal.querySelector('button.primary') || els.modal.querySelector('button');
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
  for (const el of SCREENS()) el.inert = false;
  if (app.modalOpener && app.modalOpener.isConnected) app.modalOpener.focus({ preventScroll: true });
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
    html: `<p>${text}</p>`,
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
 * 切換畫面（首頁、村莊、地城）。進入村莊或地城時加入一筆瀏覽紀錄，讓返回鍵先回首頁。
 * @param {'home' | 'village' | 'house' | 'game'} name 畫面。
 */
function showScreen(name) {
  if (name !== 'home' && app.screen === 'home') history.pushState({ screen: name }, '');
  else if (name !== 'home') history.replaceState({ screen: name }, '');
  app.screen = name;
  // 重新進入村莊時，地城地圖會再捲到目前進度的關卡。
  if (name === 'village') app.lastTab = null;
  els.home.hidden = name !== 'home';
  els.village.hidden = name !== 'village';
  els.house.hidden = name !== 'house';
  if (name !== 'house') stopHouse();
  els.game.hidden = name !== 'game';
  document.body.classList.toggle('in-game', name === 'game');
}

/** 回到首頁（探險中會先暫停並存檔）。 */
function goHome() {
  if (app.screen === 'game') {
    pauseGame();
    stopLoop();
  }
  closeModal(null);
  if (history.state && history.state.screen) {
    // 由返回鍵以外的方式回首頁時，退掉先前加入的瀏覽紀錄。
    app.ignorePop = true;
    history.back();
  }
  showScreen('home');
  renderHome();
}

// ---------- 首頁 ----------

/** 更新首頁：繼續探險、角色列表。 */
function renderHome() {
  const run = app.run;
  if (run && app.chars.has(run.charId)) {
    const ch = app.chars.get(run.charId);
    const s = run.snap;
    const floor = s.evo ? '進化 Boss 挑戰' : s.floor >= 3 ? `深度 ${s.depth}・Boss 層` : `深度 ${s.depth}・第 ${s.floor + 1} 層`;
    els.continueDetail.textContent = `${ch.name}（${village.classTitle(ch)} Lv.${ch.level}）・${AREAS[s.area].name} ${floor}・${formatTime(s.elapsed * 1000)}`;
    els.continueBtn.hidden = false;
  } else {
    els.continueBtn.hidden = true;
  }
  // 獎勵禮包：紀錄一直保留到在村莊領取，沒有角色時提示先建立角色。
  const pending = store.loadRewards().filter((r) => !app.claimed.includes(r.id)).length;
  $('home-gifts').hidden = !pending;
  $('home-gifts').innerHTML = pending
    ? `<img src="${iconUrl('gift')}" alt=""><span><b>有 ${pending} 個獎勵禮包等你領取</b><small>${app.chars.size ? '選擇角色進入村莊，點上方的寶箱領取到該角色的背包' : '禮包會一直保留，建立角色後到村莊點上方的寶箱領取'}</small></span>`
    : '';
  els.charList.innerHTML = CLASS_KEYS.map((cls) => {
    const ch = app.chars.get(cls);
    if (!ch) {
      return `<button type="button" class="char-card empty" data-create="${cls}"><span class="char-pic"><img src="${heroDataUrl(cls)}" alt="" class="ghost"></span><span class="char-text"><b>建立${CLASSES[cls].name}</b><small>${classBlurb(cls)}</small></span><i class="char-go" aria-hidden="true">＋</i></button>`;
    }
    const best = AREA_KEYS.filter((a) => village.areaUnlocked(ch, a)).pop();
    const busy = app.run && app.run.charId === cls ? '<em class="busy">探險中</em>' : '';
    return `<button type="button" class="char-card" data-char="${cls}" data-cls="${cls}"><span class="char-pic"><img src="${heroDataUrl(cls)}" alt=""></span><span class="char-text"><b>${esc(ch.name)} ${busy}</b><small>${village.classTitle(ch)}${ch.rebirth ? ` ${'★'.repeat(ch.rebirth)}` : ''}・Lv.${ch.level}<span class="gold-text">${ch.gold}G</span></small><small>${AREAS[best].name} 深度 ${village.maxDepth(ch, best)}</small></span><i class="char-go" aria-hidden="true">▶</i></button>`;
  }).join('');
}

/**
 * 職業簡介。
 * @param {string} cls 職業。
 * @returns {string} 文字。
 */
function classBlurb(cls) {
  return { warrior: '近戰・耐打・扇形揮砍', archer: '遠程・靈活・直線射箭', mage: '遠程・範圍・爆炸法球', thief: '近戰・快攻・爆擊與毒', monk: '近戰・三連擊・自我回復', knight: '近戰・坦克・護盾與長槍' }[cls];
}

/**
 * 建立角色：輸入名稱後建立並進入村莊。
 * @param {string} cls 職業。
 */
async function createCharacter(cls) {
  const ok = await openModal({
    title: `建立${CLASSES[cls].name}`,
    html: `<div class="create-head"><div class="doll-hero" aria-hidden="true"><img src="${heroDataUrl(cls, 8)}" alt=""></div><div><b>${classBlurb(cls)}</b><dl class="result-list">${[['HP', 'hp'], ['攻擊', 'atk'], ['防禦', 'def'], ['速度', 'spd']].map(([name, k]) => `<dt>初始${name}</dt><dd>${CLASSES[cls].base[k]}</dd>`).join('')}</dl></div></div>
      <label class="field">名稱（最多 8 字）<input id="name-input" type="text" maxlength="8" placeholder="${CLASSES[cls].name}" autocomplete="off"></label>`,
    actions: [
      { label: '取消', value: false },
      { label: '建立', value: true, className: 'primary' },
    ],
    dismissValue: false,
  });
  if (!ok) return;
  const name = $('name-input').value;
  const ch = store.newCharacter(cls, name);
  village.refreshShop(ch, Math.random);
  app.chars.set(cls, ch);
  await store.saveProgress(ch);
  selectCharacter(cls);
}

/**
 * 選擇角色並進入村莊；若有其他角色的探險進行中，先詢問要繼續那一趟或放棄。
 * @param {string} id 角色 id。
 */
async function selectCharacter(id) {
  let swept = '';
  if (app.run && app.run.charId === id) {
    continueRun();
    return;
  }
  if (app.run && app.run.charId !== id) {
    const other = app.chars.get(app.run.charId);
    const v = await openModal({
      title: '有進行中的探險',
      html: `<p>${esc(other.name)} 還在${AREAS[app.run.snap.area].name}探險中。同時只能進行一趟探險。</p>`,
      menu: [
        { label: `繼續 ${esc(other.name)} 的探險`, value: 'continue' },
        { label: `<span>放棄那一趟<small>失去一半本趟金幣</small></span>${gi('grave')}`, value: 'abandon' },
        { label: `先保留，只進入 ${esc(app.chars.get(id).name)} 的村莊`, value: 'keep' },
      ],
      actions: [{ label: '取消', value: null }],
    });
    if (v === 'continue') {
      continueRun();
      return;
    }
    if (v === 'abandon') {
      const w = World.restore(other, app.run.snap, Math.random, app.codex);
      swept = await finishRun(w, other, 'abandon', { silent: true });
      if (swept) swept = `${other.name}：${swept}`;
    } else if (v !== 'keep') return;
  }
  app.current = id;
  store.saveMeta(id);
  app.skillTrip = null;
  app.tab = 'gate';
  showScreen('village');
  renderVillage();
  if (swept) villageMessage(swept);
}

// ---------- 村莊 ----------

/**
 * 在村莊顯示短訊息。
 * @param {string} text 訊息。
 * @param {boolean} [error=false] 是否為錯誤。
 */
function villageMessage(text, error = false) {
  els.villageMessage.textContent = text;
  els.villageMessage.classList.toggle('error', error);
  clearTimeout(app.villageMsgTimer);
  app.villageMsgTimer = setTimeout(() => {
    els.villageMessage.textContent = '';
  }, 3000);
}

/**
 * 以 data 屬性組成找回同一個按鈕的選擇器。
 * @param {Element} el 目前取得焦點的元素。
 * @returns {string} CSS 選擇器；沒有 data 屬性時為空字串。
 */
function focusKey(el) {
  return [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
}

/** 重新繪製村莊（頂部資訊與目前分頁）。 */
function renderVillage() {
  const ch = currentChar();
  if (!ch) return;
  $('village-avatar').src = heroDataUrl(ch.cls, 3);
  $('village-name').textContent = ch.name;
  $('village-level').innerHTML = `<i>${village.classTitle(ch)}・</i>Lv.${ch.level}${ch.level >= levelCap(ch.rebirth || 0) ? ' MAX' : ''}`;
  $('village-gold').textContent = `${ch.gold}G`;
  // 獲得紀錄：還沒領取的數量。
  const pending = store.loadRewards().filter((r) => !app.claimed.includes(r.id)).length;
  $('gift-btn').hidden = false;
  $('gift-btn').classList.toggle('has', pending > 0);
  $('gift-count').textContent = pending ? pending : '';
  // 研究冊：可以讀的新頁與還能回答的題目數量。
  const news = codexNews(app.codex);
  $('codex-btn').classList.toggle('has', news > 0);
  $('codex-count').textContent = news || '';
  for (const b of els.villageTabs.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.tab === app.tab));
  // 倉庫裡有比目前穿的更好的裝備時，「倉庫」分頁加上提醒點。
  els.villageTabs.querySelector('[data-tab="bag"]').classList.toggle('has-up', village.upgradesIn(ch).size > 0);
  // 有技能點或沒裝備的技能時，「技能」分頁也加上提醒點。
  els.villageTabs.querySelector('[data-tab="skill"]').classList.toggle('has-up', !!skillHint(ch));
  // 家園學科連動：學習遊戲收集到新的知識卡時解鎖並提示。
  const linkNote = syncHomeLinks(ch);
  if (linkNote) villageMessage(linkNote);
  const panels = { gate: gatePanel, shop: shopPanel, smith: smithPanel, gem: gemPanel, bag: bagPanel, home: homePanel, skill: skillPanel, hero: heroPanel };
  // 重畫後把焦點還給同一個按鈕（鍵盤與螢幕閱讀器操作時才不會跳回頁首）。
  const focus = els.villagePanel.contains(document.activeElement) ? focusKey(document.activeElement) : '';
  els.villagePanel.innerHTML = panels[app.tab](ch);
  // 倉庫的「個人」自己有兩個視窗，其他分頁整頁是一張羊皮紙。
  els.villagePanel.className = `village-panel tab-${app.tab}${app.tab === 'bag' && app.bagTab === 'mine' ? '' : ' paper'}`;
  const again = focus && els.villagePanel.querySelector(focus);
  if (again) again.focus({ preventScroll: true });
  // 剛進入區域畫面時，地圖捲到目前進度的關卡。
  if (app.tab === 'gate' && app.gateArea && app.lastTab !== 'gate') {
    const node = els.villagePanel.querySelector('.map-node.current') || [...els.villagePanel.querySelectorAll('.map-node.cleared')].pop();
    if (node) requestAnimationFrame(() => node.scrollIntoView({ block: 'center' }));
  }
  app.lastTab = app.tab;
  // 從技能提醒來的：先讓玩家看技能，其他提示與研究冊的題目等離開技能分頁再說。
  if (app.skillTrip && app.tab === 'skill') return;
  // 新手提示：等畫面更新後，若沒有其他對話框才顯示。
  setTimeout(async () => {
    await showTips(ch);
    askCodex();
  }, 0);
}

/**
 * 依序顯示角色目前符合、但還沒看過的新手提示；每種只顯示一次。
 * 道具類提示只在倉庫的「個人」頁顯示，技能點與新技能提示在村莊任何分頁都會顯示。
 * 顯示時標示倉庫中對應的格子；玩家可以「略過全部提示」，或按前往按鈕切換到相關分頁。
 * @param {object} ch 角色。
 * @returns {Promise<void>}
 */
async function showTips(ch) {
  if (app.tipBusy || app.screen !== 'village' || !els.modal.hidden || currentChar() !== ch) return;
  const list = pendingTips(ch, app.tipsSeen, app.tab === 'bag' && app.bagTab === 'mine');
  if (!list.length) return;
  app.tipBusy = true;
  // 這次回村已經有新手提示：研究冊的題目不再跳出來，留在研究冊裡回答。
  laterCodex();
  try {
    for (const [k, tip] of list.entries()) {
      app.tipsSeen.push(tip.id);
      store.saveTips(app.tipsSeen);
      // 切到看得到那一格的背包分類。
      const cat = tip.cell && BAG_CAT_OF[tip.cell.split(':')[0]];
      if (cat && cat !== app.bagCat) {
        app.bagCat = cat;
        els.villagePanel.innerHTML = bagPanel(ch);
      }
      const cells = tip.cell ? [...els.villagePanel.querySelectorAll(`[data-cell^="${tip.cell}"]`)] : [];
      cells.forEach((c) => c.classList.add('tip-focus'));
      if (cells[0]) cells[0].scrollIntoView({ block: 'nearest' });
      const act = await openModal({
        title: `新手提示${list.length > 1 ? `（${k + 1}／${list.length}）` : ''}`,
        html: `<div class="tip-head"><span class="inv-cell stack static"><img src="${iconUrl(tip.icon)}" alt=""></span><b>${tip.title}</b></div><p>${tipText(tip, ch)}</p>`,
        actions: [
          ...(k < list.length - 1 ? [{ label: '略過全部提示', value: 'skip' }] : []),
          ...(tip.go && app.tab !== tip.go.tab ? [{ label: tip.go.label, value: 'go' }] : []),
          { label: k < list.length - 1 ? '下一個' : '知道了', value: 'ok', className: 'primary' },
        ],
        dismissValue: 'ok',
      });
      cells.forEach((c) => c.classList.remove('tip-focus'));
      if (act === 'skip') {
        for (const t of list) if (!app.tipsSeen.includes(t.id)) app.tipsSeen.push(t.id);
        store.saveTips(app.tipsSeen);
        return;
      }
      if (act === 'go') {
        app.tab = tip.go.tab;
        window.scrollTo(0, 0);
        els.villagePanel.scrollTop = 0;
        // 先結束這一輪，換分頁後的 renderVillage 會再接著顯示其他提示。
        app.tipBusy = false;
        renderVillage();
        return;
      }
    }
  } finally {
    app.tipBusy = false;
  }
}

/**
 * 地城入口分頁：區域、深度與攜帶物品。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function gatePanel(ch) {
  const busy = app.run ? `<p class="notice-inline">${esc(app.chars.get(app.run.charId).name)} 的探險尚未結束，開始新的探險前須先完成或放棄那一趟。</p>` : '';
  const rb = ch.rebirth || 0;
  const bonus = rb
    ? `<button type="button" class="rebirth-bonus" data-info="rebirthBonus">${'★'.repeat(rb)} 轉職加成：怪物 +${Math.round(REBIRTH.monster * rb * 100)}%・掉落 +${REBIRTH.dropLevel * rb} 級・獎勵 +${Math.round(REBIRTH.reward * rb * 100)}%</button>`
    : '';
  // 攜帶道具：這趟會帶的數量；持有比每趟上限多時，另外標示持有數量（例如「10／57」）。
  const carry = [['potion', ch.potions, LIMITS.potions, '回復藥水'], ['cure', ch.cures || 0, LIMITS.cures, '淨化藥水'], ['key', ch.scroll, 1, '回城卷軸']]
    .map(([icon, have, cap, name]) => {
      const n = Math.min(cap, have);
      const label = have > cap ? `${name}：這趟帶 ${n}，持有 ${have}` : `${name}：${n}`;
      return `<span class="carry-chip${n ? '' : ' none'}" title="${label}" aria-label="${label}"><img src="${iconUrl(icon)}" alt=""><b>${n}</b>${have > cap ? `<small class="carry-have">／${have}</small>` : ''}</span>`;
    }).join('');
  // 入場卷：五種等級全部列出（圖示、名稱與張數），沒有的變暗；點了說明哪些區域用得到。
  const tickets = TICKET.names.map((name, k) => {
    const n = village.ticketCount(ch, k + 1);
    return `<button type="button" class="ticket-chip t${k + 1}${n ? '' : ' none'}" data-info="ticket${k + 1}" aria-label="${name} ${n} 張"><img src="${iconUrl(`ticket${k + 1}`)}" alt=""><small>${TICKET.short[k]}</small><b>${n}</b></button>`;
  }).join('');
  const meal = ch.home && ch.home.meal ? `<span class="carry-chip meal-chip" title="料理加成"><img src="${homeSmallIcon(ch.home.meal)}" alt=""><small>${MEALS[ch.home.meal].name}・${home.mealText(ch.home.meal)}</small></span>` : '';
  const top = `${busy}<div class="gate-top"><div class="carry-chips">${carry}${meal}<small class="muted">在商店補充</small></div>${bonus}</div>
    <div class="ticket-row" aria-label="入場卷">${tickets}</div>
    ${codexBanner()}`;
  if (app.gateArea && village.areaUnlocked(ch, app.gateArea)) return top + areaView(ch, app.gateArea);
  app.gateArea = null;
  // 第一層：區域由上往下排成卡片（進度條、破關次數；目前進度所在的區域標示「進行中」）。
  const current = [...AREA_KEYS].reverse().find((a) => village.areaUnlocked(ch, a));
  const cards = AREA_KEYS.map((area, ai) => {
    const a = AREAS[area];
    const unlocked = village.areaUnlocked(ch, area);
    const total = a.maxDepth || 5;
    const open = village.maxDepth(ch, area);
    const cleared = Array.from({ length: total }, (_, k) => (ch.clears && ch.clears[`${area}-${k + 1}`]) || 0).filter(Boolean).length;
    const clears = Object.entries(ch.clears || {}).filter(([k]) => k.startsWith(`${area}-`)).reduce((n, [, v]) => n + v, 0);
    const prev = AREA_KEYS[ai - 1];
    const sub = unlocked
      ? `<span class="area-progress"><i style="width:${((cleared / total) * 100).toFixed(1)}%"></i></span><small>已破關 ${cleared}／${total} 深度・開放到深度 ${open}・累計破關 ${clears} 次</small>`
      : `<small class="area-lock"><img class="gi inline" src="img/guild/i-lock.webp" alt=""> 擊敗${AREAS[prev].name}的 Boss 後解鎖</small>`;
    return `<button type="button" class="area-banner area-card-btn theme-${a.theme}${unlocked ? '' : ' locked'}" data-gate-area="${area}"${unlocked ? '' : ' aria-disabled="true"'}>
      <div class="area-top"><img class="area-boss" src="${monsterDataUrl(a.boss[0], 2)}" alt=""><div class="area-title"><b>${ai + 1}・${a.name}${area === current ? ' <em class="now-tag">進行中</em>' : ''}</b><small>${a.boss.length > 1 ? '隨機強化 Boss' : `Boss：${BOSSES[a.boss[0]].name}`}</small></div><span class="rec-chip">Lv.${a.recommend[0]}～${a.recommend[1]}</span>${unlocked ? '<span class="area-go">›</span>' : ''}</div>
      ${sub}${ticketNeed(ch, area)}</button>`;
  }).join('');
  return `${top}<div class="area-list">${cards}</div>
    <p class="muted small">點區域選擇深度並出發。同一關破關滿 ${EVOLVE.clears} 次後，打倒 Boss 有 ${Math.round(EVOLVE.chance * 100)}% 機率復活成進化 Boss。</p>`;
}

/**
 * 區域需要的入場卷：等級圖示、名稱與持有張數（可用高階抵時註明，都沒有時標紅）。
 * @param {object} ch 角色。
 * @param {string} area 區域代碼。
 * @returns {string} HTML。
 */
function ticketNeed(ch, area) {
  const t = village.ticketTier(area);
  const n = village.ticketCount(ch, t);
  const use = village.usableTicket(ch, area);
  return `<span class="ticket-need${use ? '' : ' lack'}"><img src="${iconUrl(`ticket${t}`)}" alt="">每趟 1 張${TICKET.names[t - 1]}・持有 ${n} 張${use > t ? `（可用${TICKET.names[use - 1]}抵）` : ''}</span>`;
}

/** 地圖上各區域的主題色（區域周圍的暈染）。 */
const MAP_TINT = { grass: '#7fb050', moss: '#5f8a4a', lava: '#d0602a', ice: '#6fa8d8', sky: '#8cc4ec', necro: '#8a7a9a', desert: '#d8b070', sea: '#4fa0b0', clock: '#c8a050', dragon: '#d0602a', demon: '#c03a5a', abyss: '#7a4fa8' };

/**
 * 區域地圖的版面：這個區域的所有深度排成一條由上往下的蛇行小路（每行 3 關），Boss 頭像放在最後一關之後。
 * 座標為地圖的邏輯像素（寬 360），y 由上往下。
 * @param {string} area 區域代碼。
 * @returns {{nodes: {area: string, depth: number, x: number, y: number, ai: number}[], boss: {x: number, y: number}, width: number, height: number}} 版面。
 */
function mapLayout(area) {
  app.mapLayouts = app.mapLayouts || {};
  if (app.mapLayouts[area]) return app.mapLayouts[area];
  const perRow = 3;
  const rowH = 82;
  const cols = [62, 180, 298];
  const max = AREAS[area].maxDepth || 5;
  const ai = AREA_KEYS.indexOf(area);
  const nodes = [];
  for (let d = 1; d <= max; d++) {
    const row = Math.floor((d - 1) / perRow);
    const k = (d - 1) % perRow;
    const col = row % 2 ? perRow - 1 - k : k;
    // 固定的小幅偏移，讓小路看起來自然一點。
    const jx = ((d * 37) % 15) - 7;
    const jy = ((d * 53) % 15) - 7;
    nodes.push({ area, depth: d, ai, x: cols[col] + jx, y: 60 + row * rowH + jy });
  }
  // Boss 在最後一關的下一個位置（剛好排滿時放在下一行）。
  const next = max;
  const row = Math.floor(next / perRow);
  const k = next % perRow;
  const boss = { x: cols[row % 2 ? perRow - 1 - k : k], y: 60 + row * rowH };
  const height = boss.y + 70;
  app.mapLayouts[area] = { nodes, boss, width: 360, height };
  return app.mapLayouts[area];
}

/**
 * 區域畫面：返回按鈕、區域橫幅，以及這個區域的關卡地圖（羊皮紙底、由上往下的小路、最後是 Boss）。
 * 關卡圖釘：已破關（藍）、目前可挑戰（金色加紅框）、尚未開放（墓碑）；可能進化的關卡加上火焰標記。
 * @param {object} ch 角色。
 * @param {string} area 區域代碼。
 * @returns {string} HTML。
 */
function areaView(ch, area) {
  const a = AREAS[area];
  const ai = AREA_KEYS.indexOf(area);
  const { nodes, boss, width, height } = mapLayout(area);
  const pct = (x, y) => `left:${((x / width) * 100).toFixed(2)}%;top:${((y / height) * 100).toFixed(2)}%`;
  const pts = [...nodes, boss];
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const sameRow = Math.abs(p0.y - p1.y) < 30;
    const out = p0.x < 180 ? -46 : 46;
    d += sameRow ? ` C${(p0.x + p1.x) / 2},${p0.y} ${(p0.x + p1.x) / 2},${p1.y} ${p1.x},${p1.y}` : ` C${p0.x + out},${p0.y} ${p1.x + out},${p1.y} ${p1.x},${p1.y}`;
  }
  const tint = MAP_TINT[a.theme];
  const svg = `<svg class="map-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <defs><filter id="map-blur"><feGaussianBlur stdDeviation="14"/></filter></defs>
      <g filter="url(#map-blur)">${pts.map((n) => `<circle cx="${n.x}" cy="${n.y}" r="56" fill="${tint}" opacity="0.32"/>`).join('')}</g>
      <path d="${d}" fill="none" stroke="#6b4a2a" stroke-width="15" stroke-linecap="round" opacity="0.55"/>
      <path d="${d}" fill="none" stroke="#c9a46a" stroke-width="10" stroke-linecap="round"/>
      <path d="${d}" fill="none" stroke="#e8d0a0" stroke-width="2" stroke-dasharray="4 6" stroke-linecap="round"/>
    </svg>`;
  const max = village.maxDepth(ch, area);
  let current = null;
  const pins = nodes.map((n) => {
    const open = n.depth <= max;
    const clears = (ch.clears && ch.clears[`${area}-${n.depth}`]) || 0;
    if (open && !clears && !current) current = n;
    const cls = !open ? 'locked' : clears ? 'cleared' : 'open';
    const evo = clears >= EVOLVE.clears ? '<i class="pin-evo" aria-hidden="true"><img class="gi inline" src="img/guild/i-flame.webp" alt=""></i>' : '';
    return `<button type="button" class="map-node ${cls}${current === n ? ' current' : ''}" style="${pct(n.x, n.y)}" data-map-node="${area}:${n.depth}" aria-label="深度 ${n.depth}${open ? (clears ? `，破關 ${clears} 次` : '，可挑戰') : '，尚未開放'}">
      <span class="pin">${open ? '' : '✝'}</span>${evo}<small class="pin-label">${ai + 1}-${n.depth}${clears ? `<i>✓${clears}</i>` : ''}</small></button>`;
  });
  // 第 6 關：進化 Boss 挑戰（最後一個深度破關後開放，點 Boss 頭像進入）。
  const evoOpen = village.evoUnlocked(ch, area);
  const evoClears = (ch.clears && ch.clears[`${area}-evo`]) || 0;
  const evoNo = nodes.length + 1;
  const bossImg = `<button type="button" class="map-boss-btn${evoOpen ? '' : ' locked'}${evoOpen && !evoClears && !current ? ' current' : ''}" style="${pct(boss.x, boss.y)}" data-map-node="${area}:evo" aria-label="第 ${evoNo} 關：進化 Boss${evoOpen ? (evoClears ? `，打倒 ${evoClears} 次` : '，可挑戰') : '，尚未開放'}">
      <img class="map-boss big${evoOpen ? '' : ' locked'}" src="${monsterDataUrl(a.boss[0], 3, evoOpen)}" alt="">${evoOpen ? '<i class="pin-evo" aria-hidden="true"><img class="gi inline" src="img/guild/i-flame.webp" alt=""></i>' : '<i class="boss-lock" aria-hidden="true"><img class="gi inline" src="img/guild/i-lock.webp" alt=""></i>'}
      <span class="map-boss-tag">${ai + 1}-${evoNo} 進化 Boss${evoClears ? ` ✓${evoClears}` : ''}</span></button>`;
  return `<div class="area-head-bar"><button type="button" class="link-btn" data-gate-back="1">‹ 所有區域</button></div>
    <div class="area-banner theme-${a.theme}"><div class="area-top"><img class="area-boss" src="${monsterDataUrl(a.boss[0], 2)}" alt=""><div class="area-title"><b>${ai + 1}・${a.name}</b><small>${a.boss.length > 1 ? '隨機強化 Boss' : `Boss：${BOSSES[a.boss[0]].name}`}・每趟 3 層＋Boss</small></div><span class="rec-chip">Lv.${a.recommend[0]}～${a.recommend[1]}</span></div>${ticketNeed(ch, area)}</div>
    <div class="world-map" style="aspect-ratio:${width} / ${height}">${svg}${bossImg}${pins.join('')}</div>
    <p class="muted small">點關卡查看並出發：藍色為已破關、金色為目前可挑戰、墓碑為尚未開放。最後的 Boss 頭像是第 ${evoNo} 關「進化 Boss」：打過深度 ${nodes.length} 後開放，一進去就是進化 Boss。</p>`;
}

/**
 * 點地圖上的關卡：顯示區域、Boss、地城等級、破關次數與進化機率，並可出發；尚未開放時說明解鎖條件。
 * @param {object} ch 角色。
 * @param {string} key 「區域:深度」。
 * @returns {Promise<void>}
 */
async function openMapNode(ch, key) {
  const [area, depthText] = key.split(':');
  const evoStage = depthText === 'evo';
  const a = AREAS[area];
  const last = a.maxDepth || 5;
  const depth = evoStage ? last : Number(depthText);
  const max = village.maxDepth(ch, area);
  const ai = AREA_KEYS.indexOf(area);
  const bossName = a.boss.length > 1 ? '隨機強化 Boss' : `Boss：${BOSSES[a.boss[0]].name}`;
  const evoLevel = Math.round(dungeonLevel(area, depth, FLOORS));
  const title = evoStage ? `${ai + 1}-${last + 1}　${a.name} 進化 Boss` : `${ai + 1}-${depth}　${a.name} 深度 ${depth}`;
  const boss = evoStage
    ? `<div class="node-head"><img src="${monsterDataUrl(a.boss[0], 3, true)}" alt=""><div><b><img class="gi inline" src="img/guild/i-flame.webp" alt=""> 進化${a.boss.length > 1 ? 'Boss（隨機）' : BOSSES[a.boss[0]].name}</b><small class="muted">地城 Lv.${evoLevel}・比深度 ${last} 的 Boss 更強</small></div></div>`
    : `<div class="node-head"><img src="${monsterDataUrl(a.boss[0], 3)}" alt=""><div><b>${bossName}</b><small class="muted">${village.depthLabel(area, depth)}・建議 Lv.${a.recommend[0]}～${a.recommend[1]}</small></div></div>`;
  if (evoStage && !village.evoUnlocked(ch, area)) {
    await openModal({ title, html: `${boss}<p><img class="gi inline" src="img/guild/i-lock.webp" alt=""> 打倒深度 ${last} 的 Boss 後開放。</p><p class="muted small">進去就直接在 Boss 房間挑戰進化 Boss（血量 ×${EVOLVE.hp}、攻擊 ×${EVOLVE.atk}、招式更快），沒有一般樓層。</p>`, actions: [{ label: '知道了', value: null, className: 'primary' }] });
    return;
  }
  if (!evoStage && depth > max) {
    const prev = AREA_KEYS[ai - 1];
    const why = !village.areaUnlocked(ch, area) ? `擊敗${AREAS[prev].name}的 Boss 後解鎖。` : `擊敗深度 ${depth - 1} 的 Boss 後解鎖。`;
    await openModal({ title, html: `${boss}<p><img class="gi inline" src="img/guild/i-lock.webp" alt=""> ${why}</p>`, actions: [{ label: '知道了', value: null, className: 'primary' }] });
    return;
  }
  const clears = (ch.clears && ch.clears[`${area}-${evoStage ? 'evo' : depth}`]) || 0;
  const evo = evoStage
    ? `<p class="evo-note"><img class="gi inline" src="img/guild/i-flame.webp" alt=""> 直接在 Boss 房間挑戰進化 Boss：血量 ×${EVOLVE.hp}、攻擊 ×${EVOLVE.atk}。打倒後必掉 ${EVOLVE.items} 件等級 +${EVOLVE.levelBonus} 的裝備、2 顆寶石和技能書，金幣 ×${EVOLVE.gold}、經驗 ×${EVOLVE.xp}。</p>`
    : clears >= EVOLVE.clears ? `<p class="evo-note"><img class="gi inline" src="img/guild/i-flame.webp" alt=""> 打倒 Boss 時有 ${Math.round(EVOLVE.chance * 100)}% 機率復活成進化 Boss（獎勵更好）</p>` : `<p class="muted small">再破關 ${EVOLVE.clears - clears} 次後，Boss 有機會進化。</p>`;
  // 入場卷：有就出發（用掉 1 張）；沒有但有高階的就用高階的抵（買得到時也可以改用買的）；都沒有但金幣夠時可以「購買並出發」；都沒有時提示到其他遊戲過關拿禮包（禮包一定有入場卷）。
  const tier = village.ticketTier(area);
  const use = village.usableTicket(ch, area);
  const have = use > 0;
  const price = TICKET.price[tier - 1];
  const pending = store.loadRewards().filter((r) => !app.claimed.includes(r.id)).length;
  // 商店每種入場卷每天限購，今天賣完時不能「購買並出發」，改提示到學習遊戲拿禮包。
  const soldOut = village.ticketShopLeft(ch, tier) <= 0;
  const hint = `<p class="ticket-hint"><img class="gi inline" src="img/guild/i-chest.webp" alt=""> ${pending ? `你有 ${pending} 筆獲得紀錄還沒領取，裡面有入場卷！` : learnTicketHint()}</p>`;
  const ticketLine = have
    ? `<p class="ticket-line"><img src="${iconUrl(`ticket${use}`)}" alt="">${use > tier ? `沒有${TICKET.names[tier - 1]}，改用 1 張${TICKET.names[use - 1]}抵` : `出發時用掉 1 張${TICKET.names[tier - 1]}`}（持有 ${village.ticketCount(ch, use)} 張）</p>`
    : soldOut
      ? `<p class="ticket-line lack"><img src="${iconUrl(`ticket${tier}`)}" alt="">需要 1 張${TICKET.names[tier - 1]}（持有 0 張），商店今天的已經賣完</p>${hint}`
      : ch.gold >= price
        ? `<p class="ticket-line lack"><img src="${iconUrl(`ticket${tier}`)}" alt="">需要 1 張${TICKET.names[tier - 1]}（持有 0 張），可以花 ${price}G 購買並出發（商店每天限購 ${TICKET.shopDaily} 張）</p>`
        : `<p class="ticket-line lack"><img src="${iconUrl(`ticket${tier}`)}" alt="">需要 1 張${TICKET.names[tier - 1]}（持有 0 張），金幣也不足 ${price}G</p>${hint}`;
  const goLabel = have ? '出發' : `購買並出發（${price}G）`;
  const canBuy = !soldOut && ch.gold >= price;
  const canGo = have || canBuy;
  const stuck = pending ? { label: `領取禮包（${pending}）`, value: 'gift', className: 'primary' } : soldOut ? { label: '知道了', value: false, className: 'primary' } : { label: '前往商店', value: 'shop', className: 'primary' };
  const go = await openModal({
    title,
    html: `${boss}<div class="mini-tiles"><span class="mini-tile"><small>樓層</small><b>${evoStage ? '只有 Boss' : '3＋Boss'}</b></span><span class="mini-tile"><small>${evoStage ? '打倒' : '破關'}</small><b>${clears} 次</b></span><span class="mini-tile"><small>地城等級</small><b>${evoStage ? evoLevel : Math.round(dungeonLevel(area, depth, 0))}</b></span></div>${ticketLine}${evo}${app.run ? '<p class="notice-inline">有探險尚未結束，請先完成或放棄那一趟。</p>' : ''}`,
    actions: [{ label: '取消', value: false }, ...(use > tier && canBuy ? [{ label: `購買並出發（${price}G）`, value: 'buy' }] : []), canGo ? { label: goLabel, value: true, className: 'primary' } : stuck],
  });
  if (go === 'gift') {
    await openRewards(ch);
    return;
  }
  if (go === 'shop') {
    app.tab = 'shop';
    renderVillage();
    window.scrollTo(0, 0);
    return;
  }
  if (!go || app.run) return;
  // 技能提醒放在買入場卷之前：先去看技能時，什麼都還沒花掉。
  const buying = !have || go === 'buy';
  const ready = await remindSkills(ch, key, buying ? price : 0);
  if (!ready) return;
  if (buying) {
    const r = village.buyTicket(ch, tier);
    if (!r.ok) {
      villageMessage(r.message, true);
      return;
    }
  }
  startRun(area, depth, evoStage, ready);
}

/** 達標需要的第一次作答答對率（顯示用）。 */
const PASS_TEXT = `${Math.round(LEARN_REWARD.passRate * 100)}%`;

/**
 * 入場卷取得方式的提示：到學習遊戲過關，每天可以領入場卷，第一次過關或全對還能拿到獎勵禮包。
 * @returns {string} HTML。
 */
function learnTicketHint() {
  return `到學習遊戲（${GIFT.learning.map((g) => GIFT.games[g]).join('、')}）玩一局，第一次作答答對 ${PASS_TEXT} 以上就達標：<b>每天</b>前 ${LEARN_REWARD.dailyTickets.length} 局達標最多可以領 ${DAILY_TICKET_MAX} 張入場卷；<b>第一次過關</b>或<b>第一次全對</b>還能拿到獎勵禮包，禮包裡一定有入場卷！`;
}

/**
 * 商店分頁：藥水、卷軸、裝備與賣出。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function shopPanel(ch) {
  if (!ch.shop || !ch.shopBooks) village.refreshShop(ch, Math.random);
  const goods = `<div class="shop-row"><img src="${iconUrl('potion')}" alt="" class="icon"><div class="item-main"><b>回復藥水</b><span class="item-stats">回復 40% HP・持有 ${ch.potions}／${LIMITS.potionHold}・每趟帶 ${LIMITS.potions} 瓶</span></div><button type="button" class="buy-btn" data-buy="potion">${LIMITS.potionPrice}G</button></div>
    <div class="shop-row"><img src="${iconUrl('cure')}" alt="" class="icon"><div class="item-main"><b>淨化藥水</b><span class="item-stats">解除中毒、睡眠、暈眩（睡眠或暈眩中也能喝）・持有 ${ch.cures || 0}／${LIMITS.cureHold}・每趟帶 ${LIMITS.cures} 瓶</span></div><button type="button" class="buy-btn" data-buy="cure">${LIMITS.curePrice}G</button></div>
    ${['enhance', 'upgrade'].map((k) => `<div class="shop-row"><img src="${iconUrl(`${k}Stone`)}" alt="" class="icon"><div class="item-main"><b>${STONES[k].name}</b><span class="item-stats">${k === 'enhance' ? '在鐵匠強化裝備用（失敗時會消耗）' : '在鐵匠升級裝備等級用'}・持有 ${village.stoneCount(ch, k)} 顆</span></div><button type="button" class="buy-btn" data-buy="${k}Stone">${STONES[k].price}G</button></div>`).join('')}
    <div class="shop-row"><img src="${iconUrl('key')}" alt="" class="icon"><div class="item-main"><b>回城卷軸</b><span class="item-stats">帶著全部所得返回村莊・持有 ${ch.scroll}／1</span></div><button type="button" class="buy-btn" data-buy="scroll">${LIMITS.scrollPrice}G</button></div>
    <div class="shop-row"><img src="${iconUrl('pouch')}" alt="" class="icon"><div class="item-main"><b>背包擴充袋</b><span class="item-stats">背包上限 +${BAG_EXPAND.step} 格・目前 ${village.bagLimit(ch)}／${BAG_EXPAND.max} 格${ch.bagExpand ? `・持有 ${ch.bagExpand} 個` : ''}・商店剩 ${Math.max(0, BAG_EXPAND.shopMax - village.pouchesBought(ch))}／${BAG_EXPAND.shopMax} 個（賣完後打怪取得）</span></div><button type="button" class="buy-btn" data-buy="pouch"${village.bagExpandPrice(ch) === Infinity ? ' disabled' : ''}>${village.bagExpandPrice(ch) !== Infinity ? `${village.bagExpandPrice(ch)}G` : village.pouchesBought(ch) >= BAG_EXPAND.shopMax ? '已賣完' : '已達上限'}</button></div>`;
  // 入場卷：只賣已解鎖區域用得到的等級。
  // 入場卷每種等級每天限購；賣完時按鈕變成「已賣完」並提示到學習遊戲拿禮包。
  const ticketRows = Array.from({ length: village.progressTicketTier(ch) }, (_, k) => {
    const left = village.ticketShopLeft(ch, k + 1);
    return `<div class="shop-row"><img src="${iconUrl(`ticket${k + 1}`)}" alt="" class="icon"><div class="item-main"><b>${TICKET.names[k]}</b><span class="item-stats">${Object.keys(TICKET.area).filter((a) => TICKET.area[a] === k + 1 && village.areaUnlocked(ch, a)).map((a) => AREAS[a].name).join('、')}・持有 ${village.ticketCount(ch, k + 1)} 張・今天剩 ${left}／${TICKET.shopDaily} 張</span></div><button type="button" class="buy-btn" data-buy-ticket="${k + 1}"${left ? '' : ' disabled'}>${left ? `${TICKET.price[k]}G` : '已賣完'}</button></div>`;
  }).join('');
  const anySold = Array.from({ length: village.progressTicketTier(ch) }, (_, k) => village.ticketShopLeft(ch, k + 1) <= 0).some(Boolean);
  const ticketNote = anySold ? `<p class="ticket-hint"><img class="gi inline" src="img/guild/i-chest.webp" alt=""> 入場卷每天每種限購 ${TICKET.shopDaily} 張，明天再來補貨。${learnTicketHint()}</p>` : '';
  const items = ch.shop.length
    ? ch.shop.map((e, i) => gearRow(e.item, `shop:${i}`, `<button type="button" class="buy-btn" data-buy-item="${i}" aria-label="購買${esc(e.item.name)}，${e.price}G">${e.price}G</button>`, compareHtml(ch, e.item))).join('')
    : '<p class="muted">今天的裝備都賣完了，下次回村莊時會進新貨。</p>';
  // 賣出：背包中的裝備與技能書。
  const sbooks = Object.keys(ch.skillBooks || {}).filter((id) => ch.skillBooks[id] > 0)
    .map((id) => `<div class="shop-row"><img src="${iconUrl('skillbook')}" alt="" class="icon"><div class="item-main"><span class="item-title"><span class="rarity r${skills.SKILLS[id].rarity || 0}">${RARITIES[skills.SKILLS[id].rarity || 0].name}</span> <b class="item-name r${skills.SKILLS[id].rarity || 0}">技能書「${skills.SKILLS[id].name}」</b> <small class="muted">×${ch.skillBooks[id]}</small></span><span class="item-stats">適合：${skills.suitedName(id, CLASSES)}${skills.learnedBooks(ch).includes(id) ? '・已學會' : ''}</span></div><button type="button" class="sell-btn" data-sell-sbook="${id}">賣 ${village.skillBookPrice(id)}G</button></div>`).join('');
  const sell = ch.bag.length || sbooks
    ? ch.bag.map((it) => gearRow(it, `bag:${it.id}`, `<button type="button" class="sell-btn" data-sell="${it.id}" aria-label="賣出${esc(it.name)}，${sellPrice(it)}G">賣 ${sellPrice(it)}G</button>`)).join('') + sbooks
    : '<p class="muted">背包是空的。</p>';
  const books = ch.shopBooks.length
    ? ch.shopBooks.map((slot, i) => `<div class="shop-row"><img src="${iconUrl('book')}" alt="" class="icon"><div class="item-main"><b>${village.bookName(slot)}</b><span class="item-stats">在鐵匠用材料合成一件${ITEM_SLOTS[slot]}・持有 ${(ch.books && ch.books[slot]) || 0} 本</span></div><button type="button" class="buy-btn" data-buy-book="${i}">${CRAFT.bookPrice}G</button></div>`).join('')
    : '<p class="muted">今天的製作書都賣完了。</p>';
  return `<h3>入場卷 <small class="muted">（每趟出發用 1 張・每種每天限購 ${TICKET.shopDaily} 張）</small></h3>${ticketRows}${ticketNote}<h3>道具</h3>${goods}${homeShopHtml(ch)}<h3>製作書 <small class="muted">（每次返回村莊時刷新）</small></h3>${books}<h3>今日裝備 <small class="muted">（每次返回村莊時刷新）</small></h3>${items}<h3>賣出 <small class="muted">背包 ${village.bagUsed(ch)}／${village.bagLimit(ch)} 格</small></h3>${sell}`;
}

/**
 * 與目前穿戴的同部位裝備比較（攻擊、防禦、HP、速度的差值）。
 * 飾品有兩格，分別列出換掉飾品 1 與飾品 2 的差異，方便決定要替換哪一格。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @returns {string} HTML。
 */
function compareHtml(ch, item) {
  if (item.slot === 'accessory') {
    const rows = ['acc1', 'acc2'].map((k, n) => {
      const old = ch.equipped[k];
      const parts = statDiff(ch, item, k);
      return `<span class="compare-line"><small class="muted">飾品 ${n + 1}${old ? `（換下 ${esc(old.name)}）` : '（空）'}</small> ${parts.length ? parts.join(' ') : '<span class="muted">無變化</span>'}</span>`;
    });
    return `<span class="compare compare-acc">${rows.join('')}</span>`;
  }
  const parts = statDiff(ch, item, village.slotFor(ch, item));
  return parts.length ? `<span class="compare">${parts.join(' ')}</span>` : '';
}

/**
 * 計算把裝備穿到指定欄位後，攻擊、防禦、HP、速度的變化。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 裝備欄位（weapon、offhand、acc1、acc2 等）。
 * @returns {[string, number, number][]} 有變化的屬性：名稱、現在、穿上後。
 */
function statChange(ch, item, slot) {
  const now = characterStats(ch.cls, ch.level, Object.values(ch.equipped), ch.rebirth || 0, skills.passiveBonus(ch));
  const eq = wearing(ch.equipped, item, slot);
  const next = characterStats(ch.cls, ch.level, Object.values(eq), ch.rebirth || 0, skills.passiveBonus({ ...ch, equipped: eq }));
  return [['atk', '攻擊'], ['def', '防禦'], ['hp', 'HP'], ['spd', '速度']].filter(([k]) => next[k] !== now[k]).map(([k, name]) => [name, now[k], next[k]]);
}

/**
 * 能力變化的短標示（清單用）：上升為綠色 ▲、下降為紅色 ▼。
 * @param {object} ch 角色。
 * @param {object} item 裝備。
 * @param {string} slot 裝備欄位。
 * @returns {string[]} 每項有變化的屬性一段 HTML。
 */
function statDiff(ch, item, slot) {
  return statChange(ch, item, slot).map(([name, from, to]) => `<span class="${to > from ? 'up' : 'down'}">${name}${to > from ? '▲' : '▼'}${Math.abs(to - from)}</span>`);
}

/** 家園圖示的 data URL 快取（代碼與是否為剪影）。 */
const homeIconCache = new Map();

/**
 * 家具或裝飾的圖示 data URL：已完成美術的物件縮放到 64 × 64 的框內；
 * 尚未完成美術的物件改用家具製作書圖示；locked 時畫成灰色剪影（圖鑑中還沒學會的配方）。
 * @param {string} key 家具或裝飾代碼。
 * @param {boolean} [locked=false] 是否畫成剪影。
 * @returns {string} data URL。
 */
function homeIconUrl(key, locked = false) {
  const id = `${key}-${locked}`;
  if (!homeIconCache.has(id)) {
    const src = homeArt(key) || iconArt('blueprint');
    const box = 64;
    const scale = Math.max(1, Math.floor(box / Math.max(src.width, src.height)));
    const c = document.createElement('canvas');
    c.width = box;
    c.height = box;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const w = src.width * scale;
    const h = src.height * scale;
    const fit = Math.min(1, box / Math.max(w, h));
    g.drawImage(src, Math.round((box - w * fit) / 2), Math.round((box - h * fit) / 2), Math.round(w * fit), Math.round(h * fit));
    if (locked) {
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#7a7088';
      g.fillRect(0, 0, box, box);
    }
    homeIconCache.set(id, c.toDataURL());
  }
  return homeIconCache.get(id);
}

/**
 * 家園材料、種子、肥料、作物等 32 像素圖示的 data URL（放大 2 倍）。
 * @param {string} key 圖示代碼。
 * @returns {string} data URL。
 */
function homeSmallIcon(key) {
  const id = `icon-${key}`;
  if (!homeIconCache.has(id)) homeIconCache.set(id, toDataUrl(iconArt(key) || iconArt('seed'), 2));
  return homeIconCache.get(id);
}

/**
 * 時間長度的說明文字，例如「2 小時 15 分」。
 * @param {number} ms 毫秒。
 * @returns {string} 說明。
 */
function fmtLeft(ms) {
  const min = Math.ceil(ms / 60000);
  if (min <= 1) return '不到 1 分鐘';
  const h = Math.floor(min / 60);
  return h ? `${h} 小時${min % 60 ? ` ${min % 60} 分` : ''}` : `${min} 分鐘`;
}

/**
 * 一格物產或料理的靜態格子（圖示、數量與名稱）。
 * @param {string} key 圖示代碼。
 * @param {string} name 名稱。
 * @param {number} n 數量。
 * @param {string} [attrs=''] 額外屬性（可點擊時為按鈕）。
 * @returns {string} HTML。
 */
function goodCell(key, name, n, attrs = '') {
  const tag = attrs ? 'button' : 'span';
  return `<${tag} ${attrs ? `type="button" ${attrs} class="inv-cell stack"` : 'class="inv-cell stack static"'} title="${name}"><img src="${homeSmallIcon(key)}" alt="">${n !== null ? `<b class="cell-count">${n}</b>` : ''}<small class="cell-name">${name}</small></${tag}>`;
}

/**
 * 依學習遊戲已收集的知識卡更新家園學科連動；有新解鎖時存檔並回傳說明。
 * @param {object} ch 角色（會被修改）。
 * @returns {string} 新解鎖的說明（沒有時為空字串）。
 */
function syncHomeLinks(ch) {
  const fresh = home.syncLinks(ch, store.loadLearnCards());
  if (!fresh.length) return '';
  store.saveProgress(ch);
  return `學科連動解鎖：${fresh.map((k) => LINKS[k].name).join('、')}`;
}

/**
 * 家園分頁：子頁面「家園」（房子、擴建、材料、種子）、「物產」（作物、動物產物與料理）、「圖鑑」（配方收集與製作）、
 * 「連動」（學科連動與觀察日記）、「市集」（賣出物產）。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homePanel(ch) {
  const h = home.homeOf(ch);
  home.tickHome(ch, Date.now());
  const prog = home.recipeProgress(ch);
  const tabs = [['mats', '家園'], ['goods', '物產<br>料理'], ['book', `圖鑑<br>${prog.furniture + prog.decor}/${prog.furnitureTotal + prog.decorTotal}`], ['diary', '連動<br>日記'], ['market', '市集']]
    .map(([k, name]) => `<button type="button" role="tab" data-home-tab="${k}" aria-selected="${app.homeTab === k}">${name}</button>`).join('');
  const head = `<div class="sub-tabs home-tabs" role="tablist">${tabs}</div>`;
  if (app.homeTab === 'book') return head + homeBookHtml(ch);
  if (app.homeTab === 'goods') return head + homeGoodsHtml(ch);
  if (app.homeTab === 'diary') return head + homeDiaryHtml(ch);
  if (app.homeTab === 'market') return head + homeMarketHtml(ch);
  // 每種家園材料一格。
  const mats = HOME_MATS.map((m) => {
    const area = m.area ? AREAS[m.area].name : '商店、棉花、羊毛';
    return `<span class="inv-cell stack static home-mat" title="${m.name}（${area}）"><img src="${homeSmallIcon(m.key)}" alt="${m.name}"><b class="cell-count">${h.mats[m.key] || 0}</b><small class="cell-name">${m.name}</small></span>`;
  }).join('');
  const seeds = CROP_KEYS.filter((k) => h.seeds[k] > 0).map((k) => `<span class="inv-cell stack static" title="${CROPS[k].name}種子"><img src="${homeSmallIcon('seed')}" alt=""><b class="cell-count">${h.seeds[k]}</b><small class="cell-name">${CROPS[k].name}</small></span>`).join('');
  const fert = `<span class="inv-cell stack static" title="肥料"><img src="${homeSmallIcon('fertilizer')}" alt=""><b class="cell-count">${h.fertilizer}</b><small class="cell-name">肥料</small></span>`;
  const land = LAND[h.level - 1];
  const ready = h.plots.filter((p) => home.cropStage(p) === 2).length;
  const animals = h.placed.filter((p) => ANIMALS[p.id]);
  const status = [ready && `<img class="gi inline" src="img/guild/i-wheat.webp" alt=""> ${ready} 塊田可以收成`, animals.some((p) => p.stock) && '<img class="gi inline" src="img/guild/i-egg.webp" alt=""> 動物有產物可以收取', animals.some((p) => p.food <= 0) && `<img class="gi inline" src="${homeSmallIcon(RANCH.feed)}" alt=""> 有動物肚子餓了`].filter(Boolean).join('・');
  const need = home.expandNeed(ch);
  const expand = need.max
    ? '<span class="muted small">已經是最大的土地了。</span>'
    : `<div class="home-expand"><b>擴建到等級 ${h.level + 1}</b><span class="muted small">房子 ${need.next.house.join('×')} 格・田地 ${need.next.plots} 塊・可養 ${need.next.animals} 隻動物</span>
      <p class="home-needs">${Object.entries(need.next.mats).map(([m, n]) => `<span class="home-need${(h.mats[m] || 0) >= n ? '' : ' short'}"><img src="${homeSmallIcon(m)}" alt="">${home.homeMatName(m)} ${h.mats[m] || 0}／${n}</span>`).join('')}<span class="home-need${ch.gold >= need.next.price ? '' : ' short'}"><img class="gi inline" src="${iconUrl('coin')}" alt="金幣"> ${need.next.price}G</span></p>
      ${need.missing.length ? `<span class="muted small">${need.missing.join('、')}</span>` : ''}<button type="button" class="primary-btn" data-home-expand="1"${need.missing.length ? ' disabled' : ''}>擴建</button></div>`;
  return `${head}
    <div class="home-card"><b>我的房子・土地等級 ${h.level}</b><span class="muted small">房子 ${land.house[0]}×${land.house[1]} 格・庭院田地 ${land.plots} 塊・動物 ${animals.length}／${land.animals} 隻・已擺放 ${h.placed.length} 件・庫存 ${Object.values(h.inventory).reduce((a, b) => a + b, 0)} 件</span>${status ? `<span class="small home-status">${status}</span>` : ''}<button type="button" class="primary-btn go-house" data-go-house="1"><img class="gi inline" src="img/guild/i-garden.webp" alt=""> 回家</button><span class="muted small">在家裡走到工作台製作家具、到藥草台做藥水和料理、點田地種植與收成、點動物餵牧草與收取產物；按「佈置」擺放家具。</span></div>
    ${expand}
    <h3>家園材料 <small class="muted">（不佔背包・每種上限 999）</small></h3><div class="inv-grid home-grid">${mats}</div>
    <p class="muted small">每個地城會掉不同的材料：${HOME_MATS.filter((m) => m.area).map((m) => `${AREAS[m.area].name}→${m.name}`).join('、')}；深淵會掉各種材料。木材、石塊、布料也可以在商店買。</p>
    <h3>種子與肥料</h3><div class="inv-grid home-grid">${seeds}${fert}</div>
    <p class="muted small"><img class="gi inline" src="img/guild/i-chest.webp" alt=""> 肥料只能從學習遊戲的獎勵禮包取得，可以讓作物立刻長大一階。</p>`;
}

/**
 * 家園分頁的「圖鑑」：家具 50 種、裝飾 100 種與節慶裝飾的配方收集與製作。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homeBookHtml(ch) {
  const h = home.homeOf(ch);
  const prog = home.recipeProgress(ch);
  const type = app.homeBook;
  const cats = type === 'furniture' ? FURNITURE_CATS : type === 'decor' ? DECOR_CATS : { festival: '節慶裝飾' };
  const festival = HOME_ITEM_KEYS.filter((k) => HOME_ITEMS[k].type === 'festival');
  const kinds = [['furniture', `家具 ${prog.furniture}/${prog.furnitureTotal}`], ['decor', `裝飾 ${prog.decor}/${prog.decorTotal}`], ['festival', `節慶 ${festival.filter((k) => home.knowsRecipe(ch, k)).length}/${festival.length}`]]
    .map(([k, name]) => `<button type="button" class="chip-btn${type === k ? ' on' : ''}" data-home-book="${k}">${name}</button>`).join('');
  // 每個分類一組格子。
  const groups = Object.entries(cats).map(([cat, name]) => {
    const keys = HOME_ITEM_KEYS.filter((k) => HOME_ITEMS[k].type === type && HOME_ITEMS[k].cat === cat);
    // 每個配方一格（沒學會的畫成剪影）。
    const cells = keys.map((k) => {
      const it = HOME_ITEMS[k];
      const known = home.knowsRecipe(ch, k);
      const have = h.inventory[k] || 0;
      return `<button type="button" class="inv-cell home-cell r${it.rarity}${known ? '' : ' locked'}" data-home-item="${k}" aria-label="${it.name}${known ? '' : '（尚未學會）'}"><img src="${homeIconUrl(k, !known)}" alt="">${have ? `<b class="cell-count">${have}</b>` : ''}<small class="cell-name">${known ? it.name : '？？？'}</small></button>`;
    }).join('');
    return `<h3>${name} <small class="muted">${keys.filter((k) => home.knowsRecipe(ch, k)).length}／${keys.length}</small></h3><div class="inv-grid home-grid">${cells}</div>`;
  }).join('');
  const note = type === 'festival' ? `在社會科學收集「家鄉與文化」或「社會」主題的知識卡，就會學會節慶裝飾的做法。${home.linkOn(ch, 'festival') ? '' : '（尚未解鎖）'}` : '點圖示看材料與製作。灰色剪影是還沒學會的配方：打怪、開寶箱、商店或獎勵禮包可以取得家具製作書。';
  return `<div class="chip-row">${kinds}</div><p class="muted small">${note}</p>${groups}`;
}

/**
 * 家園分頁的「物產・料理」：目前吃的料理、料理庫存（點了吃）與物產。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homeGoodsHtml(ch) {
  const h = home.homeOf(ch);
  const meal = h.meal ? `<div class="home-card meal-now"><b><img class="gi inline" src="img/guild/i-stew.webp" alt=""> 已吃：${MEALS[h.meal].name}</b><span class="small">下一趟探險 ${home.mealText(h.meal)}（出發時生效，探險結束就失效）</span></div>` : '<p class="muted small">還沒吃料理。吃一道料理，下一趟探險就有小幅加成（一次只能吃一種）。</p>';
  const meals = MEAL_KEYS.filter((k) => h.meals[k] > 0).map((k) => goodCell(k, MEALS[k].name, h.meals[k], `data-eat="${k}" aria-label="${MEALS[k].name}：${home.mealText(k)}"`)).join('');
  const goods = GOOD_KEYS.filter((k) => h.produce[k] > 0).map((k) => goodCell(k, GOODS[k].name, h.produce[k])).join('');
  return `${meal}<h3>料理 <small class="muted">（點了吃）</small></h3><div class="inv-grid home-grid">${meals || '<span class="muted small">還沒有料理：在家裡的藥草台製作。</span>'}</div>
    <h3>物產</h3><div class="inv-grid home-grid">${goods || '<span class="muted small">還沒有物產：在庭院種作物、養動物，或在地城打倒野豬、冰原狼等野生動物取得獸肉。</span>'}</div>
    <p class="muted small">藥草台可以把物產做成回復藥水、淨化藥水、布料、染料與料理；開放市集後，多的物產可以賣掉。</p>`;
}

/**
 * 家園分頁的「連動・日記」：學科連動的解鎖狀態與說明、觀察日記。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homeDiaryHtml(ch) {
  const h = home.homeOf(ch);
  // 每個學科連動一列（已解鎖或解鎖方法）。
  const links = Object.entries(LINKS).map(([k, l]) => {
    const on = home.linkOn(ch, k);
    return `<li class="link-row${on ? ' on' : ''}"><b>${on ? '<img class="gi inline" src="img/guild/i-study.webp" alt="">' : '<img class="gi inline" src="img/guild/i-lock.webp" alt="">'} ${l.name}</b><small class="muted">${on ? '已解鎖' : `到${l.hint}收集任一張知識卡`}</small></li>`;
  }).join('');
  // 每篇觀察日記一列（沒看過的顯示問號）。
  const entries = Object.entries(DIARY).map(([k, d]) => {
    const name = ANIMALS[k] ? HOME_ITEMS[k].name : CROPS[k].name;
    const seen = h.diary.includes(k);
    return `<li class="diary-row${seen ? '' : ' locked'}"><img src="${homeSmallIcon(ANIMALS[k] ? ANIMALS[k].product : k)}" alt=""><div><b>${seen ? name : '？？？'}</b><p class="small">${seen ? `${d.text}<br><small class="muted"><img class="gi inline" src="img/guild/i-rules.webp" alt=""> 想知道更多：${d.more}</small>` : `第一次${ANIMALS[k] ? '收取產物' : '收成'}時記錄`}</p></div></li>`;
  }).join('');
  return `<p class="muted small">在自然探險與社會科學收集知識卡，家園就會解鎖新的動植物與內容。</p><ul class="link-list">${links}</ul>
    <h3>觀察日記 <small class="muted">${h.diary.length}／${Object.keys(DIARY).length}</small></h3><ul class="diary-list">${entries}</ul>`;
}

/**
 * 家園分頁的「市集」：今天每種物產的收購價（依需求與今天已賣出的數量浮動）與賣出按鈕。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homeMarketHtml(ch) {
  if (!home.linkOn(ch, 'market')) return `<div class="home-card"><b><img class="gi inline" src="img/guild/i-lock.webp" alt=""> 村莊市集還沒開張</b><span class="small">到${LINKS.market.hint}收集任一張知識卡，就能在市集賣出多的作物與動物產物。</span></div>`;
  const h = home.homeOf(ch);
  const day = village.localDay();
  // 每種持有的物產一列（今天的價格與需求）。
  const rows = GOOD_KEYS.filter((k) => h.produce[k] > 0).map((k) => {
    const price = home.marketPrice(ch, k, day);
    const demand = home.marketDemand(k, day);
    const tag = demand >= 1.1 ? '<em class="up">需求高 ▲</em>' : demand <= 0.9 ? '<em class="down">需求低 ▼</em>' : '<em>需求普通</em>';
    const n = h.produce[k];
    return `<div class="shop-row"><img src="${homeSmallIcon(k)}" alt="" class="icon"><div class="item-main"><b>${GOODS[k].name}</b><span class="item-stats">今天 ${price}G／份・${tag}・持有 ${n}</span></div><button type="button" class="buy-btn" data-sell-good="${k}" data-n="1">賣 1</button>${n > 1 ? `<button type="button" class="buy-btn" data-sell-good="${k}" data-n="${n}">全部</button>` : ''}</div>`;
  }).join('');
  return `<p class="muted small"><img class="gi inline" src="img/guild/i-market.webp" alt=""> 價格由「供給」和「需求」決定：今天想買某種東西的人多（需求高），價格就上漲；同一天賣出越多，市集上的貨越多（供給增加），價格就慢慢下降。隔天價格會重新變動。</p>${rows || '<p class="muted">沒有可以賣的物產。</p>'}`;
}

/**
 * 商店的家園區：基本家園材料、今天的家具製作書、種子、牧草與牧場動物。
 * 需要學科連動的作物與動物在解鎖前顯示鎖定說明；臺灣特產的種子解鎖後才販售。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function homeShopHtml(ch) {
  const h = home.homeOf(ch);
  const shop = home.homeShop(ch, village.localDay(), Math.random);
  const mats = HOME_MATS.filter((m) => m.shop).map((m) => `<div class="shop-row"><img src="${homeSmallIcon(m.key)}" alt="" class="icon"><div class="item-main"><b>${m.name}</b><span class="item-stats">家園材料・持有 ${h.mats[m.key] || 0}</span></div><button type="button" class="buy-btn" data-buy-home-mat="${m.key}" data-n="1">${m.shop}G</button><button type="button" class="buy-btn" data-buy-home-mat="${m.key}" data-n="10">×10<small>${m.shop * 10}G</small></button></div>`).join('');
  const recipes = shop.recipes.length
    ? shop.recipes.map((k, i) => `<div class="shop-row"><img src="${homeIconUrl(k)}" alt="" class="icon"><div class="item-main"><span class="item-title"><span class="rarity r${HOME_ITEMS[k].rarity}">${HOME_RARITY[HOME_ITEMS[k].rarity]}</span> <b>${home.recipeName(k)}</b></span><span class="item-stats">買下後直接學會・${HOME_ITEMS[k].type === 'furniture' ? '家具' : '裝飾'}</span></div><button type="button" class="buy-btn" data-buy-recipe="${i}">${home.recipePrice(k)}G</button></div>`).join('')
    : '<p class="muted">今天的家具製作書都賣完了，明天再來。</p>';
  // 每種種子一列（未解鎖的顯示鎖定說明）。
  const seeds = CROP_KEYS.filter((k) => !CROPS[k].special || home.linkOn(ch, CROPS[k].link)).map((k) => {
    const c = CROPS[k];
    const lock = !home.linkOn(ch, c.link);
    return `<div class="shop-row${lock ? ' locked' : ''}"><img src="${homeSmallIcon('seed')}" alt="" class="icon"><div class="item-main"><b>${c.special ? '🇹🇼 ' : ''}${c.name}種子</b><span class="item-stats">${lock ? `<img class="gi inline" src="img/guild/i-lock.webp" alt=""> 到${LINKS[c.link].hint}收集知識卡就能種` : `${c.tree ? '果樹・可以重複收成' : '收成一次'}・約 ${c.hours} 小時成熟`}・持有 ${h.seeds[k] || 0}</span></div><button type="button" class="buy-btn" data-buy-seed="${k}"${lock ? ' disabled' : ''}>${c.seedPrice}G</button></div>`;
  }).join('');
  const feed = `<div class="shop-row"><img src="${homeSmallIcon(RANCH.feed)}" alt="" class="icon"><div class="item-main"><b>牧草</b><span class="item-stats">動物的飼料，一份吃 ${RANCH.feedHours} 小時・持有 ${h.produce[RANCH.feed] || 0}</span></div><button type="button" class="buy-btn" data-buy-feed="1">${RANCH.feedPrice}G</button><button type="button" class="buy-btn" data-buy-feed="10">×10<small>${RANCH.feedPrice * 10}G</small></button></div>`;
  // 每種動物一列（未解鎖或土地等級不足時不能買）。
  const animals = Object.entries(ANIMALS).map(([k, a]) => {
    const lock = !home.linkOn(ch, a.link);
    const why = lock ? `<img class="gi inline" src="img/guild/i-lock.webp" alt=""> 到${LINKS[a.link].hint}收集知識卡就能養` : h.level < a.land ? `需要土地等級 ${a.land}` : `每 ${a.hours} 小時產出${GOODS[a.product].name}（要餵牧草）`;
    return `<div class="shop-row${lock ? ' locked' : ''}"><img src="${homeIconUrl(k)}" alt="" class="icon"><div class="item-main"><b>${HOME_ITEMS[k].name}</b><span class="item-stats">${why}</span></div><button type="button" class="buy-btn" data-buy-animal="${k}"${lock || h.level < a.land ? ' disabled' : ''}>${a.price}G</button></div>`;
  }).join('');
  return `<h3>家園材料</h3>${mats}<h3>家具製作書 <small class="muted">（每天刷新）</small></h3>${recipes}<h3>種子</h3>${seeds}<h3>牧場 <small class="muted">（土地等級 ${h.level} 可養 ${LAND[h.level - 1].animals} 隻）</small></h3>${feed}${animals}`;
}

/**
 * 圖鑑中的一件家具或裝飾：顯示大圖、稀有度、擺放方式、需要的材料與金幣，已學會時可以製作。
 * @param {object} ch 角色。
 * @param {string} key 家具或裝飾代碼。
 * @returns {Promise<{ok: boolean, message: string} | null>} 製作結果；關閉時為 null。
 */
async function openHomeItem(ch, key) {
  const it = HOME_ITEMS[key];
  const known = home.knowsRecipe(ch, key);
  const h = home.homeOf(ch);
  const place = { floor: '擺在地上（會擋路）', small: '小擺設（可以放在桌上）', rug: '鋪在地上（可以在上面擺家具）', wall: '掛在牆上', floorTile: '地板樣式（整間房子）', wallTile: '牆面樣式（整間房子）' }[it.place];
  const src = it.src === 'default' ? '一開始就會做' : it.src === 'any' ? '打怪、寶箱、商店、獎勵禮包' : AREAS[it.src] ? `只在「${AREAS[it.src].name}」掉落` : `只有 Boss「${BOSSES[it.src].name}」會掉`;
  const mats = Object.entries(it.mats).map(([m, n]) => {
    const have = h.mats[m] || 0;
    return `<span class="home-need${have >= n ? '' : ' short'}"><img src="${homeSmallIcon(m)}" alt="">${home.homeMatName(m)} ${have}／${n}</span>`;
  }).join('');
  const miss = known ? home.craftMissing(ch, key) : [];
  const act = await openModal({
    title: known ? it.name : `${it.name}（尚未學會）`,
    html: `<div class="home-detail"><img src="${homeIconUrl(key, !known)}" alt=""><div><span class="rarity r${it.rarity}">${HOME_RARITY[it.rarity]}</span> ${it.type === 'furniture' ? '家具' : '裝飾'}・${it.size.join('×')} 格${it.yard ? '・庭院' : ''}<br><small class="muted">${place}<br>製作書來源：${src}</small></div></div>
      <p class="home-needs">${mats}<span class="home-need${ch.gold >= it.gold ? '' : ' short'}"><img class="gi inline" src="${iconUrl('coin')}" alt="金幣"> ${it.gold}G</span></p>${h.inventory[key] ? `<p class="muted small">庫存 ${h.inventory[key]} 件</p>` : ''}${known && miss.length ? `<p class="muted small">${miss.join('、')}</p>` : ''}`,
    actions: [{ label: '關閉', value: null }, ...(known ? [{ label: '製作', value: 'craft', className: 'primary', disabled: miss.length > 0 }] : [])],
  });
  return act === 'craft' ? home.craftHomeItem(ch, key) : null;
}

// ---------- 家裡場景 ----------

/**
 * 走進家裡：切換到家裡畫面並啟動場景。
 * @param {object} ch 角色。
 */
function enterHouse(ch) {
  showScreen('house');
  window.scrollTo(0, 0);
  $('house-title').textContent = `${ch.name} 的家`;
  $('house-message').textContent = '';
  home.tickHome(ch, Date.now());
  const linkNote = syncHomeLinks(ch);
  app.house = new HouseView($('house-canvas'), ch, {
    // 與物件或田地互動。
    interact: (t) => houseInteract(ch, t),
    // 擺放中的虛影位置改變（更新資訊卡與 ✓ 按鈕）。
    pending: () => renderHouseEditUI(ch),
    // 選取物件後更新操作列。
    select: () => renderHouseEditUI(ch),
    // 顯示警告訊息。
    message: (text) => houseMessage(text, true),
    // 對話框開著時不處理輸入。
    busy: () => !els.modal.hidden,
    // 展示架上裝備的圖。
    itemArt: (item) => itemArt(itemIconName(item)),
  }, { stage: $('house-stage'), mini: $('house-mini-canvas'), float: $('house-float') });
  app.houseTab = app.houseTab || 'furniture';
  app.house.start();
  // 依實際時間推進作物與動物（每秒）。
  app.houseTick = setInterval(
    // 推進一次。
    () => home.tickHome(ch, Date.now()),
    1000,
  );
  if (linkNote) houseMessage(linkNote);
  fitHouse();
  setHouseMini(!$('house-mini').classList.contains('closed'));
  renderHouseBar(ch);
}

/** 停止家裡場景（離開家裡畫面時）。 */
function stopHouse() {
  clearInterval(app.houseTick);
  if (!app.house) return;
  app.house.stop();
  app.house = null;
}

/** 離開家裡，回到村莊的家園分頁。 */
async function leaveHouse() {
  const ch = currentChar();
  stopHouse();
  if (ch) await store.saveProgress(ch);
  app.tab = 'home';
  showScreen('village');
  renderVillage();
}

/** 記住小地圖開關的 localStorage 鍵。 */
const HOUSE_MINI_KEY = 'pd.houseMini';

/**
 * 讀取小地圖是否展開（讀不到時預設展開）。
 * @returns {boolean} 展開時為 true。
 */
function loadHouseMini() {
  try {
    return localStorage.getItem(HOUSE_MINI_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * 展開或收起家裡的小地圖。
 * @param {boolean} open 是否展開。
 */
function setHouseMini(open) {
  $('house-mini').classList.toggle('closed', !open);
  $('house-mini-toggle').setAttribute('aria-expanded', String(open));
  const ch = currentChar();
  const lv = ch && ch.home ? ch.home.level : 1;
  const max = LAND.length;
  $('house-mini-toggle').textContent = `地圖・土地 ${lv}/${max} ${open ? '▴' : '▾'}`;
  $('house-mini-toggle').title = lv < max ? '虛線框是土地擴建到最大時的範圍，點小地圖可以移動視角' : '土地已擴建到最大，點小地圖可以移動視角';
}

/** 切換小地圖展開或收起，並記住選擇。 */
function toggleHouseMini() {
  const open = $('house-mini').classList.contains('closed');
  setHouseMini(open);
  try {
    localStorage.setItem(HOUSE_MINI_KEY, open ? 'on' : 'off');
  } catch {
    // 無法儲存時只影響這次。
  }
}

/** 家裡畫面每格最小的顯示大小（CSS 像素）；整張地圖放不下時改成放大並讓鏡頭跟著角色。 */
const HOUSE_MIN_TILE = 40;

/** 依畫面大小縮放家裡的畫布：整張放得下而且每格夠大時整張顯示，否則固定放大、由鏡頭跟隨角色（小地圖看全貌）。 */
function fitHouse() {
  if (!app.house) return;
  const c = $('house-canvas');
  const stage = $('house-stage');
  const maxW = stage.clientWidth || window.innerWidth - 32;
  const editing = app.house.mode === 'edit';
  const maxH = editing ? stage.clientHeight || window.innerHeight * 0.5 : window.innerHeight * 0.62;
  // 畫布是 HOUSE_HD 倍解析度，以家園像素（每格 32）計算顯示大小。
  const w = c.width / HOUSE_HD;
  const h = c.height / HOUSE_HD;
  const scale = Math.max(Math.min(maxW / w, maxH / h), HOUSE_MIN_TILE / 32);
  c.style.width = `${Math.floor(w * scale)}px`;
  c.style.height = `${Math.floor(h * scale)}px`;
}

/**
 * 家裡畫面的訊息。
 * @param {string} text 訊息。
 * @param {boolean} [warn=false] 是否為警告。
 */
function houseMessage(text, warn = false) {
  const el = $('house-message');
  el.textContent = text;
  el.classList.toggle('warn', warn);
}

/**
 * 與家裡的物件互動：工作台製作家具、藥草台合成、家用寶箱、展示架、動物與田地。
 * @param {object} ch 角色。
 * @param {{kind: 'item' | 'plot', index: number}} t 互動目標。
 */
async function houseInteract(ch, t) {
  home.tickHome(ch, Date.now());
  if (t.kind === 'plot') {
    await openPlot(ch, t.index);
    return;
  }
  const p = ch.home.placed[t.index];
  if (!p) return;
  const it = HOME_ITEMS[p.id];
  if (it.func === 'craft') await openWorkbench(ch);
  else if (it.func === 'brew') await openHerbTable(ch);
  else if (it.func === 'chest') await openHomeChest(ch);
  else if (it.func === 'display') await openShelf(ch, t.index);
  else if (ANIMALS[p.id]) await openAnimal(ch, t.index);
  else houseMessage(`這是「${it.name}」。`);
  renderHouseBar(ch);
}

/**
 * 顯示結果訊息並在成功時存檔。
 * @param {object} ch 角色。
 * @param {{ok: boolean, message: string} | null} r 結果。
 */
async function houseResult(ch, r) {
  if (!r) return;
  houseMessage(r.message, !r.ok);
  if (r.ok) await store.saveProgress(ch);
}

/**
 * 第一次收成或收取產物時顯示觀察日記。
 * @param {string | null | undefined} key 作物或動物代碼。
 */
async function showDiary(key) {
  if (!key) return;
  const name = ANIMALS[key] ? HOME_ITEMS[key].name : CROPS[key].name;
  await openModal({
    title: `觀察日記：${name}`,
    html: `<div class="home-detail"><img src="${homeSmallIcon(ANIMALS[key] ? ANIMALS[key].product : key)}" alt=""><p>${DIARY[key].text}</p></div><p class="muted small"><img class="gi inline" src="img/guild/i-rules.webp" alt=""> 想知道更多，到${DIARY[key].more}練習看看！</p>`,
    actions: [{ label: '記下來了', value: null, className: 'primary' }],
  });
}

/**
 * 田地：空地選種子種下；成長中可以施肥或剷除；成熟時收成。
 * @param {object} ch 角色。
 * @param {number} index 田地索引。
 */
async function openPlot(ch, index) {
  const h = ch.home;
  const p = h.plots[index];
  const stage = home.cropStage(p);
  if (stage < 0) {
    // 持有的種子（未解鎖的變暗）。
    const menu = CROP_KEYS.filter((k) => h.seeds[k] > 0).map((k) => {
      const lock = !home.linkOn(ch, CROPS[k].link);
      return { label: `<img src="${homeSmallIcon('seed')}" alt=""><small class="cell-name">${CROPS[k].name}</small><b class="cell-count">${h.seeds[k]}</b>`, value: k, className: `inv-cell stack${lock ? ' none' : ''}` };
    });
    const crop = await openModal({
      title: '種什麼呢？',
      html: menu.length ? `<p class="muted small">點種子種下。果樹收成後會再結果，其他作物收成一次。${menu.some((m) => m.className.includes('none')) ? '暗的種子要先在學習遊戲解鎖。' : ''}</p>` : '<p>沒有種子：打怪、獎勵禮包或商店可以取得。</p>',
      menu, menuClass: 'menu-grid home-grid', actions: [{ label: '關閉', value: null }],
    });
    if (crop) await houseResult(ch, home.plant(ch, index, crop));
    return;
  }
  const c = CROPS[p.crop];
  if (stage === 2) {
    const r = home.harvest(ch, index, Math.random);
    await houseResult(ch, r);
    if (r.ok) await showDiary(r.diary);
    return;
  }
  const act = await openModal({
    title: c.name,
    html: `<div class="home-detail"><img src="${toDataUrl(cropArtFor(p.crop, stage), 2)}" alt=""><p>${stage === 0 ? '剛種下' : '成長中'}・大約還要 ${fmtLeft(home.cropLeftMs(p))} 成熟<br><small class="muted">肥料 ${h.fertilizer} 包：施肥可以立刻長大一階。</small></p></div>`,
    actions: [{ label: '關閉', value: null }, { label: '剷除', value: 'clear' }, { label: '施肥', value: 'fert', className: 'primary', disabled: h.fertilizer < 1 }],
  });
  if (act === 'fert') await houseResult(ch, home.fertilize(ch, index));
  else if (act === 'clear' && (await confirmDialog('剷除作物', `確定要剷除${c.name}嗎？種子不會退回。`, '剷除'))) await houseResult(ch, home.clearPlot(ch, index));
}

/**
 * 作物某個階段的圖（沒有美術時改用種子袋圖示）。
 * @param {string} key 作物代碼。
 * @param {number} stage 階段。
 * @returns {HTMLCanvasElement} 畫布。
 */
function cropArtFor(key, stage) {
  return cropArt(key, stage) || iconArt('seed');
}

/**
 * 牧場動物：顯示飼料與產出狀態，可以餵牧草、收取產物。
 * @param {object} ch 角色。
 * @param {number} index 擺放索引。
 */
async function openAnimal(ch, index) {
  const p = ch.home.placed[index];
  const a = ANIMALS[p.id];
  if (p.stock) {
    const r = home.collectAnimal(ch, index);
    await houseResult(ch, r);
    if (r.ok) await showDiary(r.diary);
    if (p.food > 0) return;
  }
  const st = home.animalState(p);
  const hay = ch.home.produce[RANCH.feed] || 0;
  const info = st.hungry ? '肚子餓了，餵牧草才會繼續產出。' : `還可以吃 ${fmtLeft(p.food)}・下一份${GOODS[a.product].name}大約 ${fmtLeft(st.leftMs)} 後`;
  const act = await openModal({
    title: HOME_ITEMS[p.id].name,
    html: `<div class="home-detail"><img src="${homeIconUrl(p.id)}" alt=""><p>${info}<br><small class="muted">每 ${a.hours} 小時產出 1 份${GOODS[a.product].name}（最多累積 ${RANCH.maxStock} 份）。牧草 ${hay} 份。</small></p></div>`,
    actions: [{ label: '關閉', value: null }, { label: '餵牧草', value: 'feed', className: 'primary', disabled: !hay }],
  });
  if (act === 'feed') await houseResult(ch, home.feedAnimal(ch, index));
}

/**
 * 物產材料表的說明（含持有數量，不足的標紅）。
 * @param {object} ch 角色。
 * @param {Record<string, number>} need 物產與數量。
 * @returns {string} HTML。
 */
function goodsNeedHtml(ch, need) {
  // 每種材料一個標籤。
  return Object.entries(need).map(([k, n]) => {
    const have = ch.home.produce[k] || 0;
    return `<span class="home-need${have >= n ? '' : ' short'}"><img src="${homeSmallIcon(k)}" alt="">${GOODS[k].name} ${have}／${n}</span>`;
  }).join('');
}

/**
 * 藥草台：藥水、布料、染料與料理，點了看材料並製作（可以連續製作）。
 * @param {object} ch 角色。
 */
async function openHerbTable(ch) {
  for (;;) {
    // 一個配方的按鈕。
    const cell = (key, r, icon) => ({
      label: `<img src="${icon}" alt=""><small class="cell-name">${r.name}</small>`,
      value: key,
      className: `inv-cell stack${home.brewMissing(ch, key).length ? ' none' : ''}`,
    });
    const icons = { potion: iconUrl('potion'), cure: iconUrl('cure'), clothCotton: homeSmallIcon('cloth'), clothWool: homeSmallIcon('cloth') };
    const menu = [
      ...Object.entries(BREWS).map(([k, r]) => cell(k, r, icons[k] || homeSmallIcon(k))),
      ...MEAL_KEYS.map((k) => cell(k, MEALS[k], homeSmallIcon(k))),
    ];
    const key = await openModal({
      title: '藥草台',
      html: '<p class="muted small">用庭院的作物和動物產物製作藥水、布料、染料與料理；亮的是材料足夠的。</p>',
      menu, menuClass: 'menu-grid home-grid', actions: [{ label: '關閉', value: null }],
    });
    if (!key) return;
    const r = BREWS[key] || MEALS[key];
    const miss = home.brewMissing(ch, key);
    const effect = MEALS[key] ? `料理：吃了以後下一趟探險${home.mealText(key)}` : r.out.kind === 'potion' ? '回復藥水 +1（與商店的相同）' : r.out.kind === 'cure' ? '淨化藥水 +1（與商店的相同）' : r.out.kind === 'mat' ? `家園材料：布料 +${r.out.n}` : '染料：佈置時可以替家具與裝飾改色';
    const act = await openModal({
      title: r.name,
      html: `<p>${effect}</p><p class="home-needs">${goodsNeedHtml(ch, r.in)}</p>${miss.length ? `<p class="muted small">${miss.join('、')}</p>` : ''}`,
      actions: [{ label: '返回', value: null }, { label: '製作', value: 'make', className: 'primary', disabled: miss.length > 0 }],
    });
    if (act === 'make') await houseResult(ch, home.brew(ch, key));
  }
}

/**
 * 家用寶箱：背包與寶箱之間移動裝備。
 * @param {object} ch 角色。
 */
async function openHomeChest(ch) {
  for (;;) {
    const h = ch.home;
    const cap = home.chestCapacity(h);
    const menu = [
      ...h.chest.map((it) => gearMenuCell(it, 'out')),
    ];
    const bag = ch.bag.map((it) => gearMenuCell(it, 'in'));
    const pick = await openModal({
      title: `家用寶箱 ${h.chest.length}／${cap}`,
      html: `<p class="muted small">點寶箱裡的裝備拿出來，點背包的裝備放進去。每擺一個家用寶箱多 ${HOME_CHEST.slots} 格（最多 ${HOME_CHEST.maxChests} 個）。</p><h3>寶箱</h3>`,
      menu: [...menu, ...(bag.length ? [{ label: '背包', value: null, className: 'menu-sep', disabled: true }] : []), ...bag],
      menuClass: 'menu-grid', actions: [{ label: '關閉', value: null }],
    });
    if (!pick) return;
    const [dir, id] = [pick.slice(0, pick.indexOf(':')), pick.slice(pick.indexOf(':') + 1)];
    const r = dir === 'in' ? home.chestDeposit(ch, id) : home.chestWithdraw(ch, id, village.bagUsed(ch) < village.bagLimit(ch));
    await houseResult(ch, r);
  }
}

/**
 * 對話框選單中的一格裝備（家用寶箱與展示架），圖下方顯示名稱。
 * @param {object} it 裝備。
 * @param {string} dir 點了要做的事：in 放進去、out 拿出來。
 * @returns {object} 選單項目。
 */
function gearMenuCell(it, dir) {
  return { label: `${gearFace(it)}<small class="cell-name">${esc(it.name)}</small>`, value: `${dir}:${it.id}`, className: `inv-cell r${it.rarity}`, aria: gearLabel(it) };
}

/**
 * 展示架：把背包的裝備擺上去展示，或拿下來。
 * @param {object} ch 角色。
 * @param {number} index 擺放索引。
 */
async function openShelf(ch, index) {
  for (;;) {
    const p = ch.home.placed[index];
    if (!p) return;
    const shown = p.show.map((it) => gearMenuCell(it, 'out'));
    const bag = p.show.length < SHELF_SLOTS ? ch.bag.map((it) => gearMenuCell(it, 'in')) : [];
    const pick = await openModal({
      title: `展示架 ${p.show.length}／${SHELF_SLOTS}`,
      html: '<p class="muted small">把最得意的裝備擺出來展示（傳說裝備最有面子）！點架上的裝備拿下來，點背包的裝備擺上去。</p>',
      menu: [...shown, ...(bag.length ? [{ label: '背包', value: null, className: 'menu-sep', disabled: true }] : []), ...bag],
      menuClass: 'menu-grid', actions: [{ label: '關閉', value: null }],
    });
    if (!pick) return;
    const id = pick.slice(pick.indexOf(':') + 1);
    const r = pick.startsWith('in:') ? home.shelfPut(ch, index, id) : home.shelfTake(ch, index, id, village.bagUsed(ch) < village.bagLimit(ch));
    await houseResult(ch, r);
  }
}

/**
 * 佈置模式：替選取的物件染色（或改回原色）。
 * @param {object} ch 角色。
 * @param {number} index 擺放索引。
 * @returns {Promise<{ok: boolean, message: string} | null>} 結果。
 */
async function openDye(ch, index) {
  const h = ch.home;
  const menu = [
    { label: '<span class="dye-dot" style="--dye:#ccc"></span><small class="cell-name">原色</small>', value: 'none', className: 'inv-cell stack' },
    ...DYE_KEYS.map((k) => ({ label: `<img src="${homeSmallIcon(k)}" alt=""><small class="cell-name">${GOODS[k].name}</small><b class="cell-count">${h.produce[k] || 0}</b>`, value: k, className: `inv-cell stack${h.produce[k] ? '' : ' none'}` })),
  ];
  const pick = await openModal({
    title: `替「${HOME_ITEMS[h.placed[index].id].name}」染色`,
    html: '<p class="muted small">每次染色用掉 1 份染料（在藥草台用星光花製作）；改回原色不用染料。</p>',
    menu, menuClass: 'menu-grid home-grid', actions: [{ label: '關閉', value: null }],
  });
  if (!pick) return null;
  return home.dyeItem(ch, index, pick === 'none' ? null : pick);
}

/**
 * 工作台：列出已學會的配方（可以製作的排前面），點了開啟材料與製作。
 * @param {object} ch 角色。
 */
async function openWorkbench(ch) {
  for (;;) {
    const keys = ch.home.recipes.slice().sort((a, b) => (home.craftMissing(ch, a).length ? 1 : 0) - (home.craftMissing(ch, b).length ? 1 : 0));
    const menu = keys.map((k) => ({
      label: `<img src="${homeIconUrl(k)}" alt=""><small class="cell-name">${HOME_ITEMS[k].name}</small>${ch.home.inventory[k] ? `<b class="cell-count">${ch.home.inventory[k]}</b>` : ''}`,
      value: k,
      className: `inv-cell home-cell r${HOME_ITEMS[k].rarity}${home.craftMissing(ch, k).length ? ' none' : ''}`,
    }));
    const key = await openModal({
      title: '工作台',
      html: '<p class="muted small">點配方看材料與製作；亮的是材料足夠、可以馬上做的。做好的家具放進庫存，按「佈置」擺出來。</p>',
      menu,
      menuClass: 'menu-grid home-grid',
      actions: [{ label: '關閉', value: null }],
    });
    if (!key) return;
    const r = await openHomeItem(ch, key);
    if (r) {
      houseMessage(r.message, !r.ok);
      if (r.ok) await store.saveProgress(ch);
    }
  }
}

/**
 * 確認擺放（按 ✓）：把虛影的位置真的擺上去或移過去；不能擺時只顯示原因。
 * @param {object} ch 角色。
 */
async function houseConfirmPlace(ch) {
  const v = app.house;
  const pv = v && v.preview;
  if (!pv) return;
  if (!pv.ok) {
    houseMessage(pv.reason, true);
    return;
  }
  const moving = v.moving;
  const r = moving >= 0 ? home.moveItem(ch, moving, pv.at, pv.x, pv.y) : home.placeItem(ch, v.pick, pv.at, pv.x, pv.y);
  houseMessage(r.message, !r.ok);
  if (!r.ok) return;
  v.pick = null;
  v.moving = -1;
  v.preview = null;
  v.selected = moving >= 0 ? moving : -1;
  await store.saveProgress(ch);
  renderHouseBar(ch);
}

/**
 * 物件可以擺的區域（資訊卡用）。
 * @param {object} it 家具或裝飾資料。
 * @returns {string} 區域說明。
 */
function homeAreaText(it) {
  if (it.place === 'wall') return '牆面';
  if (it.yard) return '庭院';
  if (it.place === 'small' || it.place === 'rug') return '室內或庭院';
  return '室內';
}

/**
 * 佈置模式的畫面上資訊：左上角的資訊卡（擺放中或選取中的物件圖示、名稱、大小、區域、庫存，不能擺時的原因），
 * 以及跟著物件的浮動按鈕（擺放中是 ✕／✓；選取已擺好的物件時是移動、翻轉、染色、收回）。
 * @param {object} ch 角色。
 */
function renderHouseEditUI(ch) {
  const v = app.house;
  const info = $('house-pick-info');
  const fl = $('house-float');
  if (!v || v.mode !== 'edit') {
    info.hidden = true;
    fl.hidden = true;
    fl.innerHTML = '';
    return;
  }
  const h = ch.home;
  const id = v.placingId();
  const sel = !id && v.selected >= 0 ? h.placed[v.selected] : null;
  const key = id || (sel && sel.id);
  if (!key) {
    info.hidden = true;
    fl.innerHTML = '';
    return;
  }
  const it = HOME_ITEMS[key];
  const pv = v.preview;
  const state = id
    ? (pv ? (pv.ok ? '<small class="ok">可以擺在這裡</small>' : `<small class="bad">${esc(pv.reason || '不能擺在這裡')}</small>`) : '<small class="bad">沒有可以擺的位置</small>')
    : '<small class="muted">已選取</small>';
  const stock = v.pick ? `・庫存 ${h.inventory[v.pick] || 0}` : v.moving >= 0 ? '・移動中' : '';
  info.innerHTML = `<img src="${homeIconUrl(key)}" alt=""><span><b>${esc(it.name)}</b><small>大小 ${it.size[0]}×${it.place === 'wall' ? 1 : it.size[1]} 格・${homeAreaText(it)}${stock}</small>${state}</span>`;
  info.hidden = false;
  if (id) {
    fl.innerHTML = `<button type="button" class="float-btn no" data-float="cancel" aria-label="取消">✕</button><button type="button" class="float-btn yes${pv && pv.ok ? '' : ' off'}" data-float="ok" aria-label="放在這裡">✓</button>`;
  } else {
    const dye = ANIMALS[sel.id] ? '' : '<button type="button" class="float-btn act" data-float="dye"><i><img class="gi inline" src="img/guild/i-dye.webp" alt=""></i><small>染色</small></button>';
    fl.innerHTML = `<button type="button" class="float-btn act" data-float="move"><i>✥</i><small>移動</small></button><button type="button" class="float-btn act" data-float="flip"><i>⇋</i><small>翻轉</small></button>${dye}<button type="button" class="float-btn act" data-float="store"><i><img class="gi inline" src="img/guild/i-crate.webp" alt=""></i><small>收回</small></button><button type="button" class="float-btn no" data-float="done" aria-label="取消選取">✕</button>`;
  }
}

/**
 * 浮動按鈕的點擊：✓ 確認擺放、✕ 取消；選取物件時移動、翻轉、染色、收回、取消選取。
 * @param {MouseEvent} e 點擊事件。
 */
async function onHouseFloatClick(e) {
  const b = e.target.closest('button');
  const ch = currentChar();
  const v = app.house;
  if (!b || !ch || !v) return;
  const act = b.dataset.float;
  let r = null;
  if (act === 'ok') {
    await houseConfirmPlace(ch);
    return;
  }
  if (act === 'cancel') {
    v.cancelPlace();
    houseMessage('');
  } else if (act === 'move') {
    v.beginPlace({ moving: v.selected });
    v.selected = -1;
    houseMessage('拖曳或點地圖移動，按 ✓ 放下');
  } else if (act === 'flip') r = home.flipItem(ch, v.selected);
  else if (act === 'dye') r = await openDye(ch, v.selected);
  else if (act === 'store') {
    r = home.storeItem(ch, v.selected);
    if (r.ok) v.selected = -1;
  } else if (act === 'done') v.selected = -1;
  if (r) {
    houseMessage(r.message, !r.ok);
    if (r.ok) await store.saveProgress(ch);
  }
  renderHouseBar(ch);
}

/**
 * 家裡畫面下方：走動時顯示說明；佈置模式是獨立的佈置面板（分類、庫存格子，格子上標示大小與數量）。
 * @param {object} ch 角色。
 */
function renderHouseBar(ch) {
  const v = app.house;
  const bar = $('house-bar');
  if (!v) return;
  const editing = v.mode === 'edit';
  $('house').classList.toggle('editing', editing);
  $('house-edit-btn').classList.toggle('on', editing);
  $('house-edit-btn').textContent = editing ? '完成' : '佈置';
  $('house-back-btn').hidden = editing;
  $('house').querySelector('a.portal').classList.toggle('away', editing);
  $('house-title').textContent = editing ? '佈置模式' : `${ch.name} 的家`;
  renderHouseEditUI(ch);
  if (!editing) {
    bar.innerHTML = '<p class="muted small">點地板走過去；點工作台製作家具、藥草台做藥水與料理、田地種植與收成、動物餵牧草與收取產物。鍵盤：方向鍵或 WASD 移動，空白鍵與旁邊的物件互動。</p>';
    return;
  }
  const h = ch.home;
  const tabs = [['furniture', '家具'], ['decor', '裝飾'], ['tile', '地板牆面']].map(([k, name]) => `<button type="button" role="tab" data-house-tab="${k}" aria-selected="${app.houseTab === k}">${name}</button>`).join('');
  let cells;
  if (app.houseTab === 'tile') {
    cells = [...home.ownedTiles(ch, 'floorTile'), ...home.ownedTiles(ch, 'wallTile')].map((k) => {
      const on = h.tiles.floor === k || h.tiles.wall === k;
      return `<button type="button" class="inv-cell home-cell r${HOME_ITEMS[k].rarity}${on ? ' on' : ''}" data-house-tile="${k}"><img src="${homeIconUrl(k)}" alt=""><small class="cell-name">${HOME_ITEMS[k].name}</small></button>`;
    }).join('');
  } else {
    // 「裝飾」頁也列出節慶裝飾；「家具」頁也列出牧場動物。
    const types = app.houseTab === 'decor' ? ['decor', 'festival'] : ['furniture', 'animal'];
    cells = Object.keys(h.inventory).filter((k) => h.inventory[k] > 0 && types.includes(HOME_ITEMS[k].type) && !['floorTile', 'wallTile'].includes(HOME_ITEMS[k].place))
      .map((k) => {
        const it = HOME_ITEMS[k];
        return `<button type="button" class="inv-cell home-cell r${it.rarity}${v.pick === k ? ' on' : ''}" data-house-pick="${k}"><img src="${homeIconUrl(k)}" alt=""><b class="cell-count">${h.inventory[k]}</b><b class="cell-size">${it.size[0]}×${it.place === 'wall' ? 1 : it.size[1]}</b><small class="cell-name">${it.name}</small></button>`;
      }).join('');
  }
  const hint = v.placingId() ? '拖曳虛影或點地圖調整位置，按 ✓ 放下、✕ 取消。' : app.houseTab === 'tile' ? '點樣式套用到整間房子。' : '選一件物品，它會出現在畫面上；點已擺好的物件可以移動、翻轉、染色或收回。';
  const open = app.houseSheet !== false;
  const pop = app.houseSheetPop ? ' pop' : '';
  app.houseSheetPop = false;
  bar.innerHTML = `<div class="build-panel${open ? '' : ' closed'}${pop}"><div class="build-head"><div class="sub-tabs" role="tablist">${tabs}</div><button type="button" class="sheet-toggle" data-house-sheet="1" aria-expanded="${open}" aria-label="${open ? '收起佈置面板' : '展開佈置面板'}">${open ? '▾' : '▴'}</button></div><div class="build-body"><p class="muted small">${hint}</p><div class="palette">${cells || '<span class="muted small">庫存是空的：到工作台製作。</span>'}</div></div></div>`;
}

/**
 * 佈置面板的點擊：收起或展開面板、切換分類、選擇庫存物品（虛影出現在畫面上）、套用地板牆面樣式。
 * @param {MouseEvent} e 點擊事件。
 */
async function onHouseBarClick(e) {
  const b = e.target.closest('button');
  const ch = currentChar();
  const v = app.house;
  if (!b || !ch || !v) return;
  const d = b.dataset;
  let r = null;
  if (d.houseSheet) {
    app.houseSheet = app.houseSheet === false;
    app.houseSheetPop = app.houseSheet;
    renderHouseBar(ch);
    fitHouse();
    return;
  }
  if (d.houseTab) {
    app.houseTab = d.houseTab;
    app.houseSheet = true;
  } else if (d.housePick) {
    v.selected = -1;
    if (v.pick === d.housePick) v.cancelPlace();
    else {
      v.beginPlace({ pick: d.housePick });
      if (!v.preview) houseMessage('目前沒有地方可以擺這件物品', true);
      else houseMessage('');
    }
  } else if (d.houseTile) r = home.applyTile(ch, d.houseTile);
  if (r) {
    houseMessage(r.message, !r.ok);
    if (r.ok) await store.saveProgress(ch);
  }
  renderHouseBar(ch);
}

/** 切換走動與佈置模式。 */
function toggleHouseEdit() {
  const ch = currentChar();
  if (!app.house || !ch) return;
  app.house.setMode(app.house.mode === 'edit' ? 'walk' : 'edit');
  app.houseSheet = true;
  app.houseSheetPop = true;
  houseMessage('');
  renderHouseBar(ch);
  fitHouse();
  window.scrollTo(0, 0);
}

/**
 * 鐵匠分頁：強化裝備欄與背包中的裝備。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function smithPanel(ch) {
  // 材料：每種一格（品質色外框與數量）；製作書：每個部位一格（部位圖示、書本標記與持有數量）。
  const mats = MATERIALS.map((m, t) => `<span class="inv-cell stack static r${t}" title="${m.name}"><img src="${iconUrl(m.key)}" alt="${m.name}"><b class="cell-count">${(ch.mats && ch.mats[m.key]) || 0}</b><small class="cell-name">${m.name}</small></span>`).join('');
  const craft = CRAFT.books.map((slot) => {
    const have = (ch.books && ch.books[slot]) || 0;
    return `<button type="button" class="inv-cell book-cell${have ? '' : ' none'}" data-craft-book="${slot}" aria-label="${village.bookName(slot)} ×${have}"><img src="${iconUrl(SLOT_ICONS[slot])}" alt=""><img class="book-badge" src="${iconUrl('book')}" alt=""><b class="cell-count">${have}</b><small class="cell-name">${ITEM_SLOTS[slot]}</small></button>`;
  }).join('');
  const list = [...Object.values(ch.equipped).filter(Boolean), ...ch.bag];
  const stoneE = village.stoneCount(ch, 'enhance');
  const stoneU = village.stoneCount(ch, 'upgrade');
  const rows = list.length ? list.map((it) => {
    const worn = wornTag(ch, it);
    if (app.smithTab === 'reforge') {
      const c = reforgeCost(it);
      return `<div class="shop-row smith-row" data-row="${it.id}">${gearMain(it, `bag:${it.id}`, worn)}<div class="smith-btns"><button type="button" class="buy-btn${stoneE < c.stones || ch.gold < c.gold ? ' short' : ''}" data-reforge="${it.id}">重鑄<small>強化石 ${c.stones}・${c.gold}G</small></button></div></div>`;
    }
    // 強化：強化石與金幣、成功率；升級：升級石與金幣、升級後的等級（已達角色等級時不能升級）。
    let enh;
    if (it.enhance >= ENHANCE.max) enh = `<span class="muted small">已達 +${ENHANCE.max}</span>`;
    else {
      const need = enhanceStones(it);
      const chance = Math.round(village.enhanceChance(it) * 100);
      enh = `<button type="button" class="buy-btn${stoneE < need ? ' short' : ''}" data-enhance="${it.id}">強化 +${it.enhance + 1}<small>強化石 ${need}・${enhanceCost(it)}G・${chance}%</small></button>`;
    }
    const to = upgradeTarget(it, ch.level);
    let up;
    if (to <= it.level) up = `<span class="muted small">Lv.${it.level}（已達角色等級）</span>`;
    else {
      const c = upgradeCost(it);
      up = `<button type="button" class="buy-btn${stoneU < c.stones ? ' short' : ''}" data-upgrade="${it.id}">升級 Lv.${to}<small>升級石 ${c.stones}・${c.gold}G</small></button>`;
    }
    return `<div class="shop-row smith-row" data-row="${it.id}">${gearMain(it, `bag:${it.id}`, worn)}<div class="smith-btns">${enh}${up}</div></div>`;
  }).join('') : '<p class="muted">還沒有可以強化的裝備。</p>';
  // 強化石與升級石的持有數量。
  const stones = ['enhance', 'upgrade'].map((k) => `<span class="inv-cell stack static" title="${STONES[k].name}"><img src="${iconUrl(`${k}Stone`)}" alt="${STONES[k].name}"><b class="cell-count">${village.stoneCount(ch, k)}</b><small class="cell-name">${STONES[k].name}</small></span>`).join('');
  // 子頁面：製作、強化、重鑄。
  const tabs = [['craft', '製作'], ['enhance', '強化・升級'], ['reforge', '重鑄']].map(([k, name]) => `<button type="button" role="tab" data-smith-tab="${k}" aria-selected="${app.smithTab === k}">${name}</button>`).join('');
  const body = app.smithTab === 'reforge'
    ? `<div class="inv-grid craft-grid">${stones}</div>
    <p class="muted small">重鑄：重新隨機裝備的款式、屬性與武器附帶的異常狀態，等級、稀有度、強化值與寶石都不變。看過結果再決定要不要換，不喜歡可以保留原本的（強化石與金幣不退）。</p>${rows}`
    : app.smithTab === 'enhance'
    ? `<div class="inv-grid craft-grid">${stones}</div>
    <p class="muted small">強化：每級主屬性 +8%，每次消耗強化石與金幣；+6 起可能失敗，失敗時強化值不變，強化石與金幣照樣消耗。<br>
    升級：消耗升級石與金幣，裝備等級 +${UPGRADE.step} 級（最高到角色等級），基礎屬性依新等級提升，強化值與寶石保留，一定成功。<br>
    強化石與升級石從打怪、寶箱、Boss 取得，也可以在商店購買。</p>${rows}`
    : `<h3>材料</h3><div class="inv-grid craft-grid">${mats}</div>
    <h3>製作書 <small class="muted">（點製作書選品質合成）</small></h3><div class="inv-grid craft-grid">${craft}</div>
    <p class="muted small">製作書 1 本＋同品質材料 ${CRAFT.cost} 個，做出保證該品質、等級為角色等級的裝備。材料來自分解裝備（在倉庫點裝備選「分解」）；製作書從打怪、寶箱或商店取得。</p>`;
  return `<div class="sub-tabs smith-tabs" role="tablist">${tabs}</div>${body}`;
}

/**
 * 寶石分頁：寶石袋（合成）與裝備的寶石孔（鑲嵌、取下）。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function gemPanel(ch) {
  const owned = ownedGems(ch);
  const pouch = owned.length
    ? `<div class="inv-grid">${owned.map(([key, n]) => gemCell(key, n, `data-gem-cell="${key}"`)).join('')}</div>`
    : '<p class="muted">寶石袋是空的。打倒怪物、打開寶箱取得；每升到 5 的倍數等級也會送 1 顆。</p>';
  const list = [...EQUIP_SLOTS.map((e) => ch.equipped[e.key]).filter(Boolean), ...ch.bag];
  const cards = list.length
    ? list.map((it) => {
      const gems = it.gems || [];
      const holes = [];
      for (let k = 0; k < socketCount(it); k++) {
        const key = gems[k];
        holes.push(key
          ? gemCell(key, 0, `data-unsocket="${it.id}" data-index="${k}"`)
          : `<button type="button" class="gem-cell empty" data-socket="${it.id}" aria-label="空孔，鑲嵌寶石"${owned.length ? '' : ' disabled'}>＋</button>`);
      }
      const slot = EQUIP_SLOTS.find((e) => ch.equipped[e.key] === it);
      return `<div class="socket-card">${gearButton(it, `data-peek="bag:${it.id}"`)}
        <span class="socket-info"><b class="item-name r${it.rarity}">${esc(it.name)}</b><small class="muted">${slot ? `裝備中・${slot.name}` : '背包'}・${socketCount(it)} 孔</small></span>
        <span class="socket-holes">${holes.join('')}</span></div>`;
    }).join('')
    : '<p class="muted">還沒有裝備。</p>';
  const fusable = owned.some(([key, n]) => n >= GEM_RULES.fuse && !GEMS[parseGem(key).kind].active && parseGem(key).tier < GEM_RULES.max);
  return `<div class="bag-head"><h3>寶石袋 <small class="muted">（點寶石查看效果與合成）</small></h3>${fusable ? '<button type="button" class="expand-btn ready" data-fuse-all="1"><span><b>全部合成</b><small>合成到最高等級</small></span></button>' : ''}</div>${pouch}
    <h3>鑲嵌 <small class="muted">（點「＋」鑲嵌，點寶石取下）</small></h3>${cards}
    <p class="muted small">普通與精良裝備 1 孔、稀有與傳說 2 孔。持續型寶石 ${GEM_RULES.fuse} 顆同級可合成高一級（Ⅰ～Ⅴ，效果 5%～15%）；寶石的吸血合計最多 ${GEM_RULES.leechCap}%。主動寶石在地城以按鈕使用，同種只算一個、最多 ${GEM_RULES.actives} 個按鈕。附魔石（毒、眠、雷）只能鑲在武器上，普通攻擊命中時有機率使敵人中毒、睡眠或暈眩（同種最多 ${GEM_RULES.enchantCap}%），也可以合成。取下寶石免費，寶石不會損壞。</p>`;
}

/**
 * 寶石袋中持有的寶石（依種類與等級排序）。
 * @param {object} ch 角色。
 * @returns {[string, number][]} 寶石代碼與數量。
 */
function ownedGems(ch) {
  const order = Object.keys(GEMS);
  return Object.entries(ch.gems || {}).filter(([, n]) => n > 0).sort(([a], [b]) => {
    const ga = parseGem(a);
    const gb = parseGem(b);
    return order.indexOf(ga.kind) - order.indexOf(gb.kind) || gb.tier - ga.tier;
  });
}

/** 寶石等級的羅馬數字。 */
const TIER_MARK = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];

/**
 * 寶石格子：寶石圖示、寶石顏色的外框、等級（Ⅰ～Ⅴ，主動寶石為「主」）與數量。
 * @param {string} key 寶石代碼。
 * @param {number} n 數量（0 時不顯示，例如已鑲在裝備上的寶石）。
 * @param {string} attrs 按鈕的額外屬性（點擊用的 data 屬性）。
 * @param {boolean} [label=false] 是否在格子下方顯示名稱。
 * @returns {string} HTML。
 */
function gemCell(key, n, attrs, label = false) {
  const g = parseGem(key);
  const d = GEMS[g.kind];
  return `<button type="button" class="gem-cell" style="--gem:${d.color}" ${attrs} aria-label="${gemName(key)}${n ? ` ×${n}` : ''}">${gemIconImg(key)}<b class="cell-tier">${d.active ? '主' : TIER_MARK[g.tier - 1]}</b>${n ? `<b class="cell-count">${n}</b>` : ''}${label ? `<small class="gem-label">${d.active ? d.label : `${d.stat}${d.enchant ? " " : " +"}${d.values[g.tier - 1]}%`}</small>` : ''}</button>`;
}

/**
 * 寶石圖示（不含外框）。
 * @param {string} key 寶石代碼。
 * @returns {string} HTML。
 */
function gemIconImg(key) {
  return `<img src="${iconUrl(`gem-${parseGem(key).kind}`)}" alt="">`;
}

/** 背包的分類：代碼、名稱、道具圖示、說明（是否佔背包格子）與右下角的捷徑（分頁、文字、圖示）。 */
const BAG_CATS = [
  { key: 'gear', name: '裝備', icon: 'sword', note: '每件佔 1 格' },
  { key: 'item', name: '道具', icon: 'potion', note: '不佔背包格子（禮包每種佔 1 格）', go: ['shop', '去商店', 'shop'] },
  { key: 'gem', name: '寶石', icon: 'gem-atk', note: '不佔背包格子', go: ['gem', '去鑲嵌', 'gem'] },
  { key: 'mat', name: '材料', icon: 'iron', note: `每種只佔 1 格，最多疊 ${LIMITS.stack} 個`, go: ['smith', '去製作', 'smith'] },
  { key: 'book', name: '書本', icon: 'book', note: `每種只佔 1 格，最多疊 ${LIMITS.stack} 個`, go: ['skill', '看技能', 'skill'] },
];

/** 背包格子的種類屬於哪一個分類（新手提示要切到看得到那一格的分類）。 */
const BAG_CAT_OF = { item: 'gear', potion: 'item', cure: 'item', scroll: 'item', ticket: 'item', pouch: 'item', gift: 'item', gem: 'gem', mat: 'mat', book: 'book', sbook: 'book', shard: 'book' };

/**
 * 背包某個分類的所有格子。
 * @param {object} ch 角色。
 * @param {string} cat 分類（見 BAG_CATS）。
 * @param {Map<object, string>} ups 比目前穿的更好的裝備（與最適合的欄位）。
 * @returns {string[]} 格子的 HTML。
 */
function bagCells(ch, cat, ups) {
  if (cat === 'gear') return ch.bag.map((it) => gearButton(it, `data-cell="item:${it.id}"`, ups.has(it)));
  if (cat === 'gem') return ownedGems(ch).map(([key, n]) => gemCell(key, n, `data-cell="gem:${key}"`));
  if (cat === 'mat') return stackCells({ mats: ch.mats }, ch, 'data-cell');
  if (cat === 'book') return stackCells({ books: ch.books, shards: ch.shards, skillBooks: ch.skillBooks }, ch, 'data-cell');
  return [
    ch.potions > 0 ? stackCell('potion', ch.potions, 'potion:', '', '回復藥水') : '',
    ch.cures > 0 ? stackCell('cure', ch.cures, 'cure:', '', '淨化藥水') : '',
    ch.scroll > 0 ? stackCell('key', ch.scroll, 'scroll:', '', '回城卷軸') : '',
    ...TICKET.names.map((name, k) => (village.ticketCount(ch, k + 1) ? stackCell(`ticket${k + 1}`, village.ticketCount(ch, k + 1), `ticket:${k + 1}`, '', name, 'data-cell', name.replace('入場卷', '')) : '')),
    ch.bagExpand > 0 ? stackCell('pouch', ch.bagExpand, 'pouch:', '', '背包擴充袋') : '',
    ...stackCells({ gifts: ch.gifts }, ch, 'data-cell'),
  ].filter(Boolean);
}

/**
 * 倉庫分頁：「個人」（上方裝備視窗、下方背包視窗）與「共用」（所有角色共用的金幣與倉庫）兩個子頁面。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function bagPanel(ch) {
  const tabs = `<div class="sub-tabs" role="tablist">${[['mine', '個人'], ['shared', `共用 ${village.sharedUsed(app.shared)}／${SHARED_SLOTS}`]].map(([k, name]) => `<button type="button" role="tab" data-bag-tab="${k}" aria-selected="${app.bagTab === k}">${name}</button>`).join('')}</div>`;
  if (app.bagTab === 'shared') return `${tabs}${sharedHtml(ch)}`;
  const limit = village.bagLimit(ch);
  const used = village.bagUsed(ch);
  const ups = village.upgradesIn(ch);
  const cat = BAG_CATS.find((c) => c.key === app.bagCat);
  const cells = bagCells(ch, cat.key, ups);
  // 空格：顯示剩下的容量（擴充背包時看得到成長）。
  if (cat.key === 'gear') for (let k = used; k < limit; k++) cells.push('<span class="inv-cell empty" aria-hidden="true"></span>');
  // 分類的提醒：有更好的裝備、有禮包可以開、有碎片可以合成。
  const dots = {
    gear: ups.size ? '有更好的裝備' : '',
    item: Object.values(ch.gifts || {}).some((n) => n > 0) ? '有禮包可以開' : '',
    book: Object.values(ch.shards || {}).some((n) => n >= GIFT.shardNeed) ? '有碎片可以合成' : '',
  };
  const cats = BAG_CATS.map((c) => `<button type="button" role="tab" data-bag-cat="${c.key}" aria-selected="${c === cat}" class="${dots[c.key] ? 'has-up' : ''}" aria-label="${c.name}${dots[c.key] ? `（${dots[c.key]}）` : ''}"><img class="gi" src="${iconUrl(c.icon)}" alt=""><span>${c.name}</span></button>`).join('');
  // 持有背包擴充袋時顯示「擴充」按鈕（已達上限時停用）。
  const full = limit >= BAG_EXPAND.max;
  const expand = ch.bagExpand > 0
    ? `<button type="button" class="expand-btn" data-use-pouch="1"${full ? ' disabled' : ''} aria-label="使用背包擴充袋（持有 ${ch.bagExpand} 個）${full ? '，已達上限' : `，增加 ${BAG_EXPAND.step} 格`}"><img src="${iconUrl('pouch')}" alt=""><span>${full ? '已滿級' : `擴充<b>+${BAG_EXPAND.step} 格</b>`}</span></button>`
    : '';
  const hint = cat.key === 'gear' && ups.size ? `<span class="up-note"><b>▲</b> ${ups.size} 件比目前穿的好</span>`
    : `<span>${cat.key === 'gear' && !full && !expand ? `擴充袋最多到 ${BAG_EXPAND.max} 格` : cat.note}</span>`;
  const act = cat.go
    ? `<button type="button" class="tool-btn" data-goto="${cat.go[0]}">${gi(cat.go[2])}${cat.go[1]}</button>`
    : `<button type="button" class="tool-btn" data-bulk="1"${ch.bag.length ? '' : ' disabled'}>${gi('market')}一次賣出／分解</button>`;
  return `${tabs}${paperDoll(ch, ups)}
    <section class="bag-win" aria-label="背包">
      <div class="bag-cats"><div role="tablist" aria-label="背包分類">${cats}</div>${expand}</div>
      <p class="bag-note"><b>背包 ${used}／${limit} 格</b>${hint}</p>
      <div class="inv-grid">${cells.join('')}</div>
      ${cells.length ? '' : `<p class="muted bag-none">目前沒有${cat.name}。</p>`}
      <div class="bag-foot"><span class="gold-sum"><img src="${iconUrl('coin')}" alt="金幣">${ch.gold}G</span>${act}</div>
    </section>`;
}

/**
 * 一件裝備的格子（共用倉庫、一次賣出等清單）。
 * @param {object} it 裝備。
 * @param {string} key 點擊時的代碼。
 * @param {string} [attr='data-cell'] 點擊代碼的屬性名稱。
 * @returns {string} HTML。
 */
function itemCell(it, key, attr = 'data-cell') {
  return gearButton(it, `${attr}="${key}"`);
}

/**
 * 堆疊道具的背包格子（材料、製作書、擴充袋）：圖示與右下角的數量。
 * @param {string} icon 圖示名稱。
 * @param {number} n 數量。
 * @param {string} key 點擊時的代碼。
 * @param {string} cls 額外的 class（材料以稀有度著色）。
 * @param {string} name 名稱（無障礙標籤）。
 * @param {string} [attr='data-cell'] 點擊代碼的屬性名稱。
 * @param {string} [mark=''] 右上角的等級文字（禮包與入場卷，不只靠顏色分辨）。
 * @returns {string} HTML。
 */
function stackCell(icon, n, key, cls, name, attr = 'data-cell', mark = '') {
  return `<button type="button" class="inv-cell stack ${cls}" ${attr}="${key}" aria-label="${name} ×${n}"><img src="${iconUrl(icon)}" alt="">${mark ? `<b class="cell-tier">${mark}</b>` : ''}<b class="cell-count">${n}</b></button>`;
}

/**
 * 堆疊類道具的格子（裝備材料、製作書、獎勵禮包、技能書碎片、技能書），背包與共用倉庫共用。
 * @param {{mats?: object, books?: object, gifts?: object, shards?: object, skillBooks?: object}} src 道具來源（角色或共用倉庫的 stacks）。
 * @param {object} ch 目前的角色（標示已學會的技能書）。
 * @param {string} attr 點擊代碼的屬性名稱。
 * @returns {string[]} 格子的 HTML。
 */
function stackCells(src, ch, attr) {
  const has = (f, k) => src[f] && src[f][k] > 0;
  // 技能稀有度。
  const rar = (id) => skills.SKILLS[id].rarity || 0;
  return [
    ...MATERIALS.filter((m) => has('mats', m.key)).map((m) => stackCell(m.key, src.mats[m.key], `mat:${m.key}`, `r${MATERIALS.indexOf(m)}`, m.name, attr)),
    ...CRAFT.books.filter((b) => has('books', b)).map((b) => stackCell('book', src.books[b], `book:${b}`, 'book', village.bookName(b), attr)),
    ...Object.keys(src.gifts || {}).filter((t) => has('gifts', t)).sort().map((t) => stackCell('gift', src.gifts[t], `gift:${t}`, `gift-cell tier${t}`, GIFT.names[t - 1], attr, GIFT.names[t - 1].replace('禮包', ''))),
    ...Object.keys(src.shards || {}).filter((id) => has('shards', id)).map((id) => stackCell('shard', src.shards[id], `shard:${id}`, `sbook r${rar(id)}${src.shards[id] >= GIFT.shardNeed ? ' ready' : ''}`, `技能書碎片「${skills.SKILLS[id].name}」`, attr)),
    ...Object.keys(src.skillBooks || {}).filter((id) => has('skillBooks', id)).map((id) => stackCell('skillbook', src.skillBooks[id], `sbook:${id}`, `sbook r${rar(id)}${skills.learnedBooks(ch).includes(id) ? ' learned' : ''}`, `${RARITIES[rar(id)].name}技能書「${skills.SKILLS[id].name}」`, attr)),
  ];
}

/**
 * 點倉庫「道具」區的格子：說明用途，並提供前往相關分頁（寶石→鑲嵌、藥水與卷軸→商店、入場卷→地城）或使用擴充袋。
 * @param {object} ch 角色。
 * @param {string} kind 道具種類（potion、cure、scroll、ticket、pouch、gem）。
 * @param {string} id 入場卷等級或寶石代碼。
 * @returns {Promise<{r: {ok: boolean, message: string}} | null>} 使用擴充袋的結果；其他為 null。
 */
async function openGoodsCell(ch, kind, id) {
  const info = {
    potion: ['回復藥水', 'potion', ch.potions, `在地城按藥水按鈕回復 40% HP。每趟最多帶 ${LIMITS.potions} 瓶，商店每瓶 ${LIMITS.potionPrice}G。`, ['去商店購買', 'shop']],
    cure: ['淨化藥水', 'cure', ch.cures, `解除中毒、睡眠、暈眩（睡著或暈眩時也能喝）。每趟最多帶 ${LIMITS.cures} 瓶，商店每瓶 ${LIMITS.curePrice}G。`, ['去商店購買', 'shop']],
    scroll: ['回城卷軸', 'key', ch.scroll, `在地城暫停選單使用，帶著這趟的全部所得回到村莊。每趟帶 1 張，商店 ${LIMITS.scrollPrice}G。`, ['去商店購買', 'shop']],
    pouch: ['背包擴充袋', 'pouch', ch.bagExpand, `使用後背包上限 +${BAG_EXPAND.step} 格（目前 ${village.bagLimit(ch)}／${BAG_EXPAND.max} 格）。`, null],
  };
  let title;
  let html;
  let go;
  if (kind === 'gem') {
    const g = parseGem(id);
    if (!g) return null;
    title = `${gemName(id)} ×${ch.gems[id] || 0}`;
    html = `<div class="tip-head">${gemCell(id, 0, 'disabled')}<b>${gemEffect(id)}</b></div><p>鑲嵌到裝備的寶石孔上才有效果（普通與精良裝備 1 孔、稀有與傳說 2 孔），取下免費、寶石不會損壞。${GEMS[g.kind].active ? '' : `同級 ${GEM_RULES.fuse} 顆可以合成高一級。`}</p>`;
    go = ['去鑲嵌', 'gem'];
  } else if (kind === 'ticket') {
    const t = Number(id);
    const areas = Object.keys(TICKET.area).filter((a) => TICKET.area[a] === t && AREAS[a]).map((a) => AREAS[a].name).join('、');
    title = `${TICKET.names[t - 1]} ×${village.ticketCount(ch, t)}`;
    html = `<div class="tip-head"><span class="inv-cell stack static"><img src="${iconUrl(`ticket${t}`)}" alt=""></span><b>進入地城每一關用掉 1 張</b></div><p>用在：${areas || '—'}。${t > 1 ? '沒有較低階的入場卷時，也可以拿這張來抵。' : ''}玩學習遊戲每天可以領，或在商店購買（每種每天限購 1 張）。</p>`;
    go = ['去地城', 'gate'];
  } else {
    const [name, icon, n, text, link] = info[kind];
    title = `${name} ×${n || 0}`;
    html = `<div class="tip-head"><span class="inv-cell stack static"><img src="${iconUrl(icon)}" alt=""></span><b>${name}</b></div><p>${text}</p>`;
    go = link;
  }
  const full = kind === 'pouch' && village.bagLimit(ch) >= BAG_EXPAND.max;
  const act = await openModal({
    title,
    html,
    actions: [
      { label: '關閉', value: null },
      ...(go ? [{ label: go[0], value: 'go', className: 'primary' }] : []),
      ...(kind === 'pouch' ? [{ label: full ? '已達上限' : `擴充 +${BAG_EXPAND.step} 格`, value: 'use', className: 'primary', disabled: full }] : []),
    ],
  });
  if (act === 'use') return { r: village.useBagExpand(ch) };
  if (act === 'go') {
    app.tab = go[1];
    window.scrollTo(0, 0);
    els.villagePanel.scrollTop = 0;
    renderVillage();
  }
  return null;
}

/** 背包堆疊類道具視窗裡的「存入共用倉庫」按鈕。 */
const SHARE_ACTION = { label: '存入共用倉庫', value: 'share' };

/** 背包格子種類對應的角色欄位（共用倉庫用）。 */
const STACK_FIELD = { mat: 'mats', book: 'books', sbook: 'skillBooks', gift: 'gifts', shard: 'shards' };

/**
 * 把背包的堆疊類道具存入共用倉庫：只有 1 個時直接存入，多個時詢問存 1 個或全部。
 * @param {object} ch 角色。
 * @param {string} field 欄位（mats、books、skillBooks、gifts、shards）。
 * @param {string} key 種類。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared: boolean} | null>} 結果；取消時為 null。
 */
async function shareStack(ch, field, key) {
  const n = (ch[field] && ch[field][key]) || 0;
  let amount = 1;
  if (n > 1) {
    amount = await openModal({
      title: '存入共用倉庫',
      html: `<p>${village.stackName(field, key)}：持有 ${n} 個。存入後所有角色都能取出。</p>`,
      actions: [{ label: '取消', value: null }, { label: '存 1 個', value: 1 }, { label: `全部存入（${n}）`, value: 'all', className: 'primary' }],
    });
    if (!amount) return null;
  }
  return { r: village.depositStack(ch, app.shared, field, key, amount), shared: true };
}

/**
 * 點共用倉庫裡的堆疊類道具：顯示名稱與數量，取出 1 個或全部到背包。
 * @param {object} ch 角色。
 * @param {string} field 欄位。
 * @param {string} key 種類。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared: boolean} | null>} 結果；關閉時為 null。
 */
async function openSharedStack(ch, field, key) {
  const n = (app.shared.stacks[field] && app.shared.stacks[field][key]) || 0;
  if (!n) return null;
  const mine = (ch[field] && ch[field][key]) || 0;
  const act = await openModal({
    title: '共用倉庫',
    html: `<p><b>${village.stackName(field, key)}</b> ×${n}</p><p class="muted small">${ch.name}身上有 ${mine} 個。取出後放進${ch.name}的背包（新的種類需要 1 格空位）。</p>`,
    actions: [{ label: '關閉', value: null }, ...(n > 1 ? [{ label: '取出 1 個', value: 1 }] : []), { label: n > 1 ? `全部取出（${n}）` : '取出到背包', value: 'all', className: 'primary' }],
  });
  return act ? { r: village.withdrawStack(ch, app.shared, field, key, act), shared: true } : null;
}

/**
 * 點背包格子：顯示內容與可做的操作，並執行玩家選的操作。
 * @param {object} ch 角色。
 * @param {string} key 格子代碼（item:id、mat:key、book:slot 等）。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared?: boolean} | null>} 操作結果；關閉時為 null。
 */
async function openBagCell(ch, key) {
  const [kind, id] = key.split(':');
  if (kind === 'gift') {
    const tier = Number(id);
    const k = tier - 1;
    const n = ch.gifts[id];
    const act = await openModal({
      title: `${GIFT.names[k]} ×${n}`,
      html: `<div class="gift-head"><span class="inv-cell stack static gift-cell tier${tier}"><img src="${iconUrl('gift')}" alt=""></span><p>來自學習遊戲的第一次過關或第一次全對。開啟可以得到：</p></div>
        <ul><li>金幣 ${GIFT.gold[k]}G</li><li>入場卷 ${TICKET.gift[k]} 張（${TICKET.names[village.progressTicketTier(ch) - 1]}，依目前進度）</li><li>裝備材料 ${GIFT.mats[k]} 個（等級愈高，高品質材料愈多）</li><li>技能書碎片 ${GIFT.shards[k]} 片（同一本的碎片 ${GIFT.shardNeed} 片合成 1 本技能書）</li><li>家園材料 ${HOME_GIFT.mats[k]} 個（已解鎖地城的材料或布料）、肥料 ${HOME_GIFT.fertilizer[k]} 個、種子 ${HOME_GIFT.seeds[k]} 顆</li>
        <li>機率：回復藥水 ${GIFT.potions[k]} 瓶（${Math.round(GIFT.potionChance[k] * 100)}%）、淨化藥水 ${GIFT.cures[k]} 瓶（${Math.round(GIFT.cureChance[k] * 100)}%）、背包擴充袋（${Math.round(GIFT.pouchChance[k] * 100)}%）</li></ul>
        <p class="muted">藥水超過持有上限（各 ${LIMITS.potionHold} 瓶）或背包已擴充到 ${BAG_EXPAND.max} 格時，改為金幣。</p>`,
      actions: [{ label: '關閉', value: null }, SHARE_ACTION, ...(n > 1 ? [{ label: `全部開啟（${n}）`, value: 'all' }] : []), { label: '開啟', value: 'one', className: 'primary' }],
    });
    if (act === 'share') return shareStack(ch, 'gifts', id);
    if (!act) return null;
    // 開啟（可以連續開全部），彙整得到的內容。
    const total = { gold: 0, mats: {}, shards: {}, potions: 0, cures: 0, pouch: 0, converted: 0, tickets: {}, homeMats: {}, fertilizer: 0, seeds: {}, recipes: [] };
    let opened = 0;
    let last = null;
    for (let i = 0; i < (act === 'all' ? n : 1); i++) {
      last = village.openGift(ch, tier, Math.random);
      if (!last.ok) break;
      opened++;
      total.gold += last.gold;
      for (const f of ['potions', 'cures', 'pouch', 'converted']) total[f] += last[f];
      if (last.tickets.n) total.tickets[last.tickets.tier] = (total.tickets[last.tickets.tier] || 0) + last.tickets.n;
      for (const [m, c] of Object.entries(last.mats)) total.mats[m] = (total.mats[m] || 0) + c;
      for (const [s2, c] of Object.entries(last.shards)) total.shards[s2] = (total.shards[s2] || 0) + c;
      // 家園：家園材料、肥料、種子與家具製作書（學過的已自動賣出，金幣算進總額）。
      for (const [m, c] of Object.entries(last.home.mats)) total.homeMats[m] = (total.homeMats[m] || 0) + c;
      total.fertilizer += last.home.fertilizer;
      for (const [s2, c] of Object.entries(last.home.seeds)) total.seeds[s2] = (total.seeds[s2] || 0) + c;
      if (last.home.recipe) total.recipes.push(last.home.recipe);
      total.gold += last.home.recipeGold;
    }
    if (!opened) return { r: last };
    const matList = Object.entries(total.mats).map(([m, c]) => `<span class="loot-chip"><img src="${iconUrl(m)}" alt="">${MATERIALS.find((x) => x.key === m).name} ×${c}</span>`).join('');
    const shardList = Object.entries(total.shards).map(([s2, c]) => `<span class="loot-chip r${skills.SKILLS[s2].rarity || 0}"><img src="${iconUrl('shard')}" alt=""><b class="item-name r${skills.SKILLS[s2].rarity || 0}">${skills.SKILLS[s2].name}</b> 碎片 ×${c}<small class="muted">（持有 ${ch.shards[s2]}／${GIFT.shardNeed}）</small></span>`).join('');
    const extras = [
      ...Object.entries(total.tickets).map(([t, n]) => `<span class="loot-chip"><img src="${iconUrl(`ticket${t}`)}" alt="">${TICKET.names[t - 1]} ×${n}</span>`),
      total.potions ? `<span class="loot-chip"><img src="${iconUrl('potion')}" alt="">回復藥水 ×${total.potions}</span>` : '',
      total.cures ? `<span class="loot-chip"><img src="${iconUrl('cure')}" alt="">淨化藥水 ×${total.cures}</span>` : '',
      total.pouch ? `<span class="loot-chip"><img src="${iconUrl('pouch')}" alt="">背包擴充袋 ×${total.pouch}</span>` : '',
      total.fertilizer ? `<span class="loot-chip"><img src="${homeSmallIcon('fertilizer')}" alt="">肥料 ×${total.fertilizer}</span>` : '',
      ...Object.entries(total.seeds).map(([s2, c]) => `<span class="loot-chip"><img src="${homeSmallIcon('seed')}" alt="">${CROPS[s2].name}種子 ×${c}</span>`),
      ...total.recipes.map((key) => `<span class="loot-chip r${HOME_ITEMS[key].rarity}"><img src="${homeIconUrl(key)}" alt="">${home.recipeName(key)}</span>`),
    ].join('');
    const homeMatList = HOME_MATS.filter((m) => total.homeMats[m.key]).map((m) => `<span class="loot-chip"><img src="${homeSmallIcon(m.key)}" alt="">${m.name} ×${total.homeMats[m.key]}</span>`).join('');
    const goldNote = total.converted ? `<small class="muted">（含超過上限換成的 ${total.converted}G）</small>` : '';
    await openModal({ title: `開啟了 ${opened} 個${GIFT.names[k]}`, html: `<p class="gold-text">金幣 +${total.gold}G ${goldNote}</p>${extras ? `<h3>道具</h3><div class="loot-chips">${extras}</div>` : ''}<h3>裝備材料</h3><div class="loot-chips">${matList}</div><h3>技能書碎片</h3><div class="loot-chips">${shardList}</div>${homeMatList ? `<h3>家園材料</h3><div class="loot-chips">${homeMatList}</div>` : ''}${last.ok ? '' : `<p class="notice-inline">${last.message}，其餘的禮包沒有開啟。</p>`}`, actions: [{ label: '好', value: null, className: 'primary' }] });
    return { r: { ok: true, message: `開啟了 ${opened} 個${GIFT.names[k]}` } };
  }
  if (kind === 'shard') {
    const s2 = skills.SKILLS[id];
    const have = ch.shards[id];
    const act = await openModal({
      title: `技能書碎片 ×${have}`,
      html: `<div class="skill-detail"><span class="skill-ico big">${skillIcon(id, s2.kind)}</span><div><span class="item-title"><span class="rarity r${s2.rarity || 0}">${RARITIES[s2.rarity || 0].name}</span> <b class="item-name r${s2.rarity || 0}">${s2.name}</b></span><small class="muted">適合職業：${skills.suitedName(id, CLASSES)}</small></div></div>
        <p>${skills.describeSkill(id, 1, skills.skillScale(ch, id))}</p>
        <p>集滿 ${GIFT.shardNeed} 片可以合成 1 本完整的技能書（目前 ${have}／${GIFT.shardNeed}）。</p>`,
      actions: [{ label: '關閉', value: null }, SHARE_ACTION, ...(have >= GIFT.shardNeed ? [{ label: '合成技能書', value: 'combine', className: 'primary' }] : [])],
    });
    if (act === 'share') return shareStack(ch, 'shards', id);
    return act === 'combine' ? { r: village.combineShards(ch, id) } : null;
  }
  if (kind === 'sbook') {
    const s = skills.SKILLS[id];
    const scale = skills.skillScale(ch, id);
    const learned = skills.learnedBooks(ch).includes(id);
    const html = `<div class="skill-detail"><span class="skill-ico big">${skillIcon(id, s.kind)}</span><div><span class="item-title"><span class="rarity r${s.rarity || 0}">${RARITIES[s.rarity || 0].name}</span> <b class="item-name r${s.rarity || 0}">${s.name}</b></span><small class="muted">適合職業：<b class="${scale < 1 ? 'down' : 'up'}">${skills.suitedName(id, CLASSES)}</b>・冷卻 ${s.cd} 秒</small></div></div>
      <p>${skills.describeSkill(id, 1, scale)}</p>
      ${scale < 1 ? `<p class="evo-note">${CLASSES[ch.cls].name}不是適合的職業，學了也能用，但強度只剩 ${Math.round(skills.BOOK_OFFCLASS * 100)}%。</p>` : ''}
      ${learned ? '<p class="muted">已經學會這個技能。</p>' : '<p class="muted small">學會後到「技能」裝進技能欄，可以用技能點升級。</p>'}`;
    const act = await openModal({
      title: `${RARITIES[s.rarity || 0].name}技能書 ×${ch.skillBooks[id]}`,
      html,
      actions: [{ label: '關閉', value: null }, SHARE_ACTION, { label: `賣出 ${village.skillBookPrice(id)}G`, value: 'sell' }, ...(learned ? [] : [{ label: '學習', value: 'learn', className: 'primary' }])],
    });
    if (act === 'share') return shareStack(ch, 'skillBooks', id);
    if (act === 'learn') return { r: village.useSkillBook(ch, id) };
    if (act === 'sell') return { r: village.sellSkillBook(ch, id) };
    return null;
  }
  if (kind === 'mat' || kind === 'book') {
    const mat = MATERIALS.findIndex((m) => m.key === id);
    const title = kind === 'mat' ? `${MATERIALS[mat].name} ×${ch.mats[id]}` : `${village.bookName(id)} ×${ch.books[id]}`;
    const html = kind === 'mat'
      ? `<p><span class="rarity r${mat}">${RARITIES[mat].name}</span> 合成材料。分解${RARITIES[mat].name}裝備取得（分解時有 ${Math.round(CRAFT.bonus * 100)}% 機率多得 1 個高一階的材料）。</p><p>在鐵匠的「製作」用 ${CRAFT.cost} 個合成一件${RARITIES[mat].name}裝備（還需要製作書）。</p>`
      : `<p>合成一件${ITEM_SLOTS[id]}，每次用掉 1 本。需要同品質的材料 ${CRAFT.cost} 個，品質決定裝備的稀有度。</p>`;
    const act = await openModal({ title, html, actions: [{ label: '關閉', value: null }, SHARE_ACTION, { label: '到鐵匠製作', value: 'smith', className: 'primary' }] });
    if (act === 'share') return shareStack(ch, kind === 'mat' ? 'mats' : 'books', id);
    if (act === 'smith') {
      app.tab = 'smith';
      renderVillage();
    }
    return null;
  }
  if (['potion', 'cure', 'scroll', 'ticket', 'pouch', 'gem'].includes(kind)) return openGoodsCell(ch, kind, id);
  const it = ch.bag.find((i) => i.id === id);
  if (!it) return null;
  const y = village.salvageYield(it);
  /** 材料名稱。 */
  const matName = (k) => MATERIALS.find((m) => m.key === k).name;
  const can = village.canWield(ch, it);
  const keys = it.slot === 'accessory' ? ['acc1', 'acc2'] : [village.slotFor(ch, it)];
  const wear = can
    ? keys.map((k, n) => ({ label: `${ch.equipped[k] ? '換上' : '穿上'}${keys.length > 1 ? `<small>飾品 ${n + 1}</small>` : ''}`, value: `equip:${k}`, className: 'primary' }))
    : [];
  const act = await openModal({
    title: ITEM_SLOTS[it.slot],
    html: `${gearVersus(ch, it, can ? keys : [])}${can ? '' : `<p class="notice-inline">這是${village.weaponOwner(it)}用的武器，${CLASSES[ch.cls].name}不能裝備。</p>`}<p class="muted small">分解得到${matName(y.key)} ×${y.n}${y.bonus ? `，${Math.round(CRAFT.bonus * 100)}% 機率多得${matName(y.bonus)}` : ''}。</p>`,
    more: [{ label: `${gi('smith')}強化`, value: 'smith' }, { label: `${gi('crate')}分解`, value: 'salvage' }, { label: `${gi('chest')}存共用`, value: 'deposit', aria: '存入共用倉庫' }, { label: `${gi('market')}賣 ${sellPrice(it)}G`, value: 'sell', aria: `賣出，${sellPrice(it)}G` }],
    actions: [{ label: '關閉', value: null }, ...wear],
    className: 'sheet gear',
  });
  if (!act) return null;
  if (act === 'smith') {
    goSmith(it.id);
    return null;
  }
  const gems = it.gems || [];
  const gemNote = gems.length ? `<br><small>上面的 ${gems.length} 顆寶石（${gemSummary(gems)}）會自動卸下，放回寶石袋。</small>` : '';
  if (act.startsWith('equip:')) {
    const slot = act.split(':')[1];
    const r = village.equip(ch, it.id, slot);
    if (r.ok) app.freshSlot = slot;
    return { r };
  }
  if (act === 'deposit') return { r: village.depositItem(ch, app.shared, it.id), shared: true };
  if (act === 'salvage') {
    if ((it.rarity >= 2 || it.enhance > 0 || gems.length) && !(await confirmDialog('分解裝備', `確定要分解 ${RARITIES[it.rarity].name}裝備「${esc(it.name)}${it.enhance ? ` +${it.enhance}` : ''}」嗎？分解後無法復原。${gemNote}`, '分解'))) return null;
    return { r: village.salvage(ch, it.id, Math.random) };
  }
  if ((it.rarity >= 2 || gems.length) && !(await confirmDialog('賣出裝備', `確定要賣出 ${RARITIES[it.rarity].name}裝備「${esc(it.name)}」嗎？${gemNote}`, '賣出'))) return null;
  return { r: village.sellItem(ch, it.id) };
}

/**
 * 點清單中的裝備格子：商店的裝備可以直接購買；背包與身上的裝備和在倉庫點開一樣。
 * @param {object} ch 角色。
 * @param {string} key shop:序號 或 bag:裝備 id。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared?: boolean} | null>} 結果；關閉時為 null。
 */
async function openPeek(ch, key) {
  const [kind, id] = key.split(':');
  if (kind === 'bag') {
    const slot = EQUIP_SLOTS.find((e) => ch.equipped[e.key] && ch.equipped[e.key].id === id);
    return slot ? openDollSlot(ch, slot.key) : openBagCell(ch, `item:${id}`);
  }
  const entry = ch.shop[Number(id)];
  if (!entry) return null;
  const it = entry.item;
  const can = village.canWield(ch, it);
  const buy = await openModal({
    title: ITEM_SLOTS[it.slot],
    html: `${gearVersus(ch, it, !can ? [] : it.slot === 'accessory' ? ['acc1', 'acc2'] : [village.slotFor(ch, it)])}${can ? '' : `<p class="notice-inline">這是${village.weaponOwner(it)}用的武器，${CLASSES[ch.cls].name}不能裝備。</p>`}<p class="muted small">持有 ${ch.gold}G。</p>`,
    actions: [{ label: '關閉', value: false }, { label: `購買 ${entry.price}G`, value: true, className: 'primary', disabled: ch.gold < entry.price }],
    className: 'sheet gear',
  });
  return buy ? { r: village.buyItem(ch, Number(id)) } : null;
}

/**
 * 點共用倉庫的格子：顯示裝備內容與「取出」。
 * @param {object} ch 角色。
 * @param {string} id 裝備 id。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared: boolean} | null>} 操作結果；關閉時為 null。
 */
async function openSharedCell(ch, id) {
  const it = app.shared.items.find((i) => i.id === id);
  if (!it) return null;
  const can = village.canWield(ch, it);
  const keys = it.slot === 'accessory' ? ['acc1', 'acc2'] : [village.slotFor(ch, it)];
  const note = can ? '' : `<p class="notice-inline">這是${village.weaponOwner(it)}用的武器，${CLASSES[ch.cls].name}不能裝備。</p>`;
  const act = await openModal({ title: `共用倉庫・${ITEM_SLOTS[it.slot]}`, html: `${gearVersus(ch, it, can ? keys : [])}${note}`, actions: [{ label: '關閉', value: null }, { label: '取出到背包', value: 'take', className: 'primary' }], className: 'sheet gear' });
  return act ? { r: village.withdrawItem(ch, app.shared, id), shared: true } : null;
}

/**
 * 前往鐵匠的「強化・升級」，並捲到指定的裝備。
 * @param {string} id 裝備 id。
 */
function goSmith(id) {
  app.tab = 'smith';
  app.smithTab = 'enhance';
  renderVillage();
  const row = els.villagePanel.querySelector(`[data-row="${id}"]`);
  if (!row) return;
  row.classList.add('row-focus');
  row.scrollIntoView({ block: 'center' });
}

/**
 * 裝備視窗：上方一行角色資訊，中間是站在石台上的角色，七個裝備格排在左右與下方，再加上主要能力與「詳細能力」。
 * @param {object} ch 角色。
 * @param {Map<object, string>} ups 背包中比目前穿的更好的裝備與最適合的欄位。
 * @returns {string} HTML。
 */
function paperDoll(ch, ups) {
  const s = characterStats(ch.cls, ch.level, Object.values(ch.equipped), ch.rebirth || 0, skills.passiveBonus(ch));
  const twoHand = weaponHands(ch.equipped.weapon) === 2;
  /** 背包裡有更好裝備的欄位（飾品算在換掉比較划算的那一格）。 */
  const better = new Set(ups.values());
  const slots = EQUIP_SLOTS.map(({ key }) => dollSlot(key, ch.equipped[key], { up: better.has(key), blocked: key === 'offhand' && twoHand, fresh: app.freshSlot === key }, SLOT_ICONS)).join('');
  app.freshSlot = null;
  /** 一項資訊：小標籤與內容。 */
  const cell = (name, value, cls = '') => `<span class="${cls}"><small>${name}</small><b>${value}</b></span>`;
  return `<section class="equip-win" aria-label="裝備">
    <div class="equip-info">${cell('名稱', esc(ch.name), 'who')}${cell('職業', village.classTitle(ch))}${cell('等級', ch.level)}</div>
    <div class="paper-doll">${slots}
      <div class="doll-hero" aria-hidden="true"><img src="${heroDataUrl(ch.cls, 8)}" alt=""></div>
      <div class="doll-stats left">${cell('攻擊', s.atk)}${cell('防禦', s.def)}</div>
      <div class="doll-stats right">${cell('HP', s.hp)}${cell('速度', s.spd)}</div>
    </div>
    <div class="equip-foot">${cell('戰力', gearPower(ch), 'power-sum')}<button type="button" class="tool-btn" data-ability="1">${gi('stats')}詳細能力</button></div>
  </section>`;
}

/**
 * 「詳細能力」：四項能力的組成（基礎、裝備、寶石、被動技能）、移動與攻擊速度、整體效果。
 * @param {object} ch 角色。
 */
function showAbility(ch) {
  const b = statBreakdown(ch);
  /** 有正負號的數字；沒有變化時為「—」。 */
  const sign = (v) => (v ? `<span class="${v > 0 ? 'up' : 'down'}">${v > 0 ? '+' : ''}${v}</span>` : '<span class="muted">—</span>');
  const rows = [['hp', 'HP'], ['atk', '攻擊'], ['def', '防禦'], ['spd', '速度']]
    .map(([k, name]) => `<tr><th scope="row">${name}</th><td>${b.bare[k]}</td><td>${sign(b.noGem[k] - b.bare[k])}</td><td>${sign(b.noPassive[k] - b.noGem[k])}</td><td>${sign(b.all[k] - b.noPassive[k])}</td><td><b>${b.all[k]}</b></td></tr>`).join('');
  const prof = speedProfile(b.all.spd);
  openModal({
    title: '詳細能力',
    html: `<table class="ability-table"><thead><tr><th scope="col">能力</th><th scope="col">基礎</th><th scope="col">裝備</th><th scope="col">寶石</th><th scope="col">被動</th><th scope="col">合計</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">每秒移動 ${prof.move.toFixed(1)} 格、攻擊間隔 ${(prof.interval * (CLASSES[ch.cls].attack.rate || 1)).toFixed(2)} 秒。</p>${effectsHtml(ch, false)}`,
    actions: [{ label: '知道了', value: null, className: 'primary' }],
    className: 'sheet',
  });
}

/**
 * 一張裝備卡：格子、名稱、稀有度、等級、屬性、附帶狀態、款式特色與寶石。
 * @param {object | null} it 裝備；null 表示這一格是空的。
 * @param {string} tag 上方的標示（例如「目前」「這一件」）。
 * @param {string} [extra=''] 卡片下方的內容（能力增減）。
 * @returns {string} HTML。
 */
function gearCard(it, tag, extra = '') {
  if (!it) return `<div class="gear-card none"><em>${tag}</em><span class="inv-cell empty"></span><b class="muted">空的</b>${extra}</div>`;
  const v = variantOf(it.type, it.variant);
  const hands = weaponHands(it) ? `<li>${weaponHands(it) === 2 ? '雙手' : '單手'}武器</li>` : '';
  return `<div class="gear-card r${it.rarity}"><em>${tag}</em><div class="gear-top">${gearCell(it)}<span><span class="rarity r${it.rarity}">${RARITIES[it.rarity].name}</span><small>Lv.${it.level}</small></span></div>
    <b class="item-name r${it.rarity}">${esc(it.name)}${it.enhance ? ` +${it.enhance}` : ''}</b>
    <ul class="gear-stats">${describeStats(it).split('、').map((x) => `<li>${x}</li>`).join('')}${it.status ? `<li class="status-line">${statusText(it.status)}</li>` : ''}${hands}${v ? `<li class="muted">特色：${VARIANT_STYLE_NAMES[v.style] || v.style}</li>` : ''}</ul>${socketsHtml(it)}${extra}</div>`;
}

/**
 * 穿上後的能力變化：先用一句話說明建不建議換與理由，再每項一列，寫出現在與之後的數值；上升為綠色 ▲、下降為紅色 ▼。
 * @param {object} ch 角色。
 * @param {object} it 裝備。
 * @param {string} key 裝備欄位。
 * @returns {string} HTML。
 */
function diffHtml(ch, it, key) {
  const advice = gearAdvisor(ch)(it, key);
  const why = gearReason(ch, it, key, advice);
  const tip = `<p class="gear-tip tip-${why.tone}"><b>${why.tone === 'up' ? '▲ ' : ''}${why.title}</b>${why.text ? `<span>${esc(why.text)}</span>` : ''}${why.note ? `<span class="gear-note">${esc(why.note)}</span>` : ''}</p>`;
  // 拿著雙手武器時不能拿副手，不列出不會發生的變化。
  if (advice.block) return tip;
  const rows = statChange(ch, it, key).map(([name, from, to]) => {
    const d = to - from;
    return `<li><span>${name}</span><span class="from">${from} → ${to}</span><b class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</b></li>`;
  });
  return `${tip}${rows.length ? `<ul class="gear-diff" aria-label="穿上後的變化">${rows.join('')}</ul>` : '<p class="gear-diff same">穿上後能力不變</p>'}`;
}

/**
 * 裝備對照：左邊目前穿的、右邊這一件，下方是穿上後的能力變化。飾品有兩格，分別對照。
 * @param {object} ch 角色。
 * @param {object} it 裝備。
 * @param {string[]} keys 可以穿到的欄位；空陣列表示不能裝備，只顯示這一件。
 * @returns {string} HTML。
 */
function gearVersus(ch, it, keys) {
  if (!keys.length) return `<div class="gear-vs one">${gearCard(it, '這一件')}</div>`;
  if (keys.length > 1) return `<div class="gear-vs one">${gearCard(it, '這一件')}</div><div class="gear-vs acc">${keys.map((k, n) => gearCard(ch.equipped[k], `換下飾品 ${n + 1}`, diffHtml(ch, it, k))).join('')}</div>`;
  const two = weaponHands(it) === 2 && ch.equipped.offhand ? `<p class="muted small">雙手武器會同時卸下副手「${esc(ch.equipped.offhand.name)}」。</p>` : '';
  return `<div class="gear-vs">${gearCard(ch.equipped[keys[0]], '目前')}${gearCard(it, '這一件')}</div>${diffHtml(ch, it, keys[0])}${two}`;
}

/**
 * 點裝備欄格子：顯示裝備內容、背包裡同部位可以換的裝備，並可以卸下或強化。
 * @param {object} ch 角色。
 * @param {string} key 裝備欄代碼。
 * @returns {Promise<{r: {ok: boolean, message: string}, shared?: boolean} | null>} 結果；關閉時為 null。
 */
async function openDollSlot(ch, key) {
  const def = EQUIP_SLOTS.find((e) => e.key === key);
  const it = ch.equipped[key];
  const others = ch.bag.filter((o) => o.slot === def.slot && village.canWield(ch, o));
  const advise = gearAdvisor(ch);
  const twoHand = !it && key === 'offhand' && weaponHands(ch.equipped.weapon) === 2;
  const tip = twoHand
    ? `${esc(ch.equipped.weapon.name)}是雙手武器，佔用兩隻手；換成單手武器（${CLASSES[ch.cls].weapon.filter((t) => weaponHands({ slot: 'weapon', type: t }) === 1).join('、')}）才能裝備副手。`
    : `${def.name}目前沒有裝備。${others.length ? '' : '背包裡也沒有可以穿的，去地城或商店找找看。'}`;
  const act = await openModal({
    title: def.name,
    html: `${it ? `<div class="gear-vs one">${gearCard(it, '裝備中')}</div>` : `<p>${tip}</p>`}${others.length ? '<h3>背包裡同部位的裝備</h3>' : ''}`,
    menu: others.map((o) => ({ label: gearFace(o, advise(o, key).better), value: `bag:${o.id}`, className: `inv-cell r${o.rarity}`, aria: gearLabel(o) })),
    menuClass: 'inv-grid pick-grid',
    actions: [{ label: '關閉', value: null }, ...(it ? [{ label: '強化', value: 'smith' }, { label: '卸下', value: 'unequip', className: 'primary' }] : [])],
    className: 'sheet gear',
  });
  if (!act) return null;
  if (act.startsWith('bag:')) return openBagCell(ch, `item:${act.slice(4)}`);
  if (act === 'smith') {
    goSmith(it.id);
    return null;
  }
  return { r: village.unequip(ch, key) };
}

/**
 * 技能分頁：技能點、每個技能的等級與說明、升級與裝備到技能欄。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function skillPanel(ch) {
  const points = skills.skillPoints(ch);
  const count = skills.skillSlotCount(ch);
  const trip = app.skillTrip ? skillTripHtml(ch) : '';
  // 技能欄：已裝備技能的圖示；尚未開放的格子上鎖。
  const slots = ch.skills.slots.map((id, n) => {
    if (n >= count) return `<span class="skill-slot locked"><span class="skill-ico"><img class="gi inline" src="img/guild/i-lock.webp" alt=""></span><small>技能 ${n + 1}</small><small class="muted">第 ${n + 1} 個技能</small></span>`;
    const sk = id && skills.SKILLS[id];
    return `<span class="skill-slot${sk ? '' : ' empty'}"><span class="skill-ico">${sk ? skillIcon(id, sk.kind) : '＋'}</span><small>技能 ${n + 1}</small><small class="muted">${sk ? sk.short : '未裝備'}</small></span>`;
  }).join('');
  // 子頁面：主動、被動；各自依可以學的時間排序（先依等級，再依轉職次數）。
  const order = (d) => (d.rebirth ? 1000 + d.rebirth : d.unlock);
  const sorted = (ids, defs) => ids.slice().sort((a, b) => order(defs[a]) - order(defs[b]));
  const learned = skills.classPassives(ch.cls).filter((id) => skills.passiveLevel(ch, id) > 0).length;
  const tabs = [['active', '主動'], ['passive', `被動 ${learned}／${skills.classPassives(ch.cls).length}`]].map(([k, name]) => `<button type="button" role="tab" data-skill-tab="${k}" aria-selected="${app.skillTab === k}">${name}</button>`).join('');
  // 已學會的技能書技能（非適合職業標示 30%）。
  const books = skills.learnedBooks(ch).map((id) => {
    const s = skills.SKILLS[id];
    const lv = skills.skillLevel(ch, id);
    const slot = ch.skills.slots.slice(0, count).indexOf(id);
    const off = skills.skillScale(ch, id) < 1;
    return skillCell(skillIcon(id, s.kind), s.name, `${lv}／${skills.SKILL_MAX}`, '', `data-skill-cell="${id}"`, { slot: slot >= 0 ? slot + 1 : 0, can: lv < skills.SKILL_MAX && points > 0, book: true, off, rarity: s.rarity || 0 });
  });
  const cells = app.skillTab === 'passive'
    ? sorted(skills.classPassives(ch.cls), skills.PASSIVES).map((id) => {
      const s = skills.PASSIVES[id];
      const lv = skills.passiveLevel(ch, id);
      const open = skills.passiveUnlocked(ch, id);
      return skillCell(PASSIVE_ICONS[Object.keys(s.per)[0]], s.name, open ? (lv ? `${lv}／${skills.PASSIVE_MAX}` : '未學') : '', open ? '' : skills.passiveUnlockText(id), `data-passive-cell="${id}"`, { passive: true, rebirth: s.rebirth, dim: open && !lv, can: open && lv < skills.PASSIVE_MAX && points > 0 });
    })
    : sorted(skills.classSkills(ch.cls), skills.SKILLS).map((id) => {
      const s = skills.SKILLS[id];
      const lv = skills.skillLevel(ch, id);
      const slot = ch.skills.slots.slice(0, count).indexOf(id);
      return skillCell(skillIcon(id, s.kind), s.name, lv ? `${lv}／${skills.SKILL_MAX}` : '', lv ? '' : skills.unlockText(id), `data-skill-cell="${id}"`, { rebirth: s.rebirth, slot: slot >= 0 ? slot + 1 : 0, can: lv && lv < skills.SKILL_MAX && points > 0 });
    });
  return `${trip}<div class="sub-tabs" role="tablist">${tabs}</div>
    <p class="skill-points">技能點 <b>${points}</b></p>
    ${app.skillTab === 'active' ? `<div class="skill-slots">${slots}</div>` : ''}
    <div class="skill-grid">${cells.join('')}</div>
    ${app.skillTab === 'active' ? `<h3>技能書技能 <small class="muted">${books.length}／${skills.bookSkillIds().length}（打倒 Boss 取得技能書，在倉庫學習；通用技能書全職業 100%）</small></h3>${books.length ? `<div class="skill-grid">${books.join('')}</div>` : '<p class="muted small">還沒有學會技能書技能。</p>'}` : ''}
    <p class="muted small">點圖示查看說明、升級${app.skillTab === 'active' ? '與裝到技能欄' : '（被動學會後一直生效，不佔技能欄）'}。每升 1 級得到 1 技能點，主動與被動共用。</p>
    <div class="hero-actions"><button type="button" class="link-btn" data-skill-reset="1">重置技能（免費退回所有點數）</button></div>`;
}

/**
 * 技能格子：圖示、名稱、右上角等級、左上角技能欄編號，未解鎖時上鎖並顯示解鎖條件。
 * @param {string} icon SVG 圖示。
 * @param {string} name 名稱。
 * @param {string} lvText 等級文字（未解鎖時為空）。
 * @param {string} lockText 解鎖條件（已解鎖時為空）。
 * @param {string} attrs 點擊用的 data 屬性。
 * @param {{passive?: boolean, rebirth?: number, slot?: number, dim?: boolean, can?: boolean, book?: boolean, off?: boolean, rarity?: number}} [opt] 被動、轉職次數、所在技能欄、尚未學習、可以升級、技能書技能、非適合職業（30%）、技能書稀有度。
 * @returns {string} HTML。
 */
function skillCell(icon, name, lvText, lockText, attrs, opt = {}) {
  const cls = ['skill-cell', opt.passive ? 'passive' : '', opt.rebirth ? 'rebirth' : '', opt.book ? `book r${opt.rarity || 0}` : '', lockText ? 'locked' : '', opt.dim ? 'dim' : ''].filter(Boolean).join(' ');
  return `<button type="button" class="${cls}" ${attrs} aria-label="${name}${lockText ? `（${lockText}）` : ''}">
    <span class="skill-ico">${lockText ? '<img class="gi inline" src="img/guild/i-lock.webp" alt="">' : icon}</span><small class="skill-name">${name}</small>
    ${lvText ? `<b class="skill-lv">${lvText}</b>` : ''}${opt.slot ? `<b class="skill-slot-no">${opt.slot}</b>` : ''}${opt.can ? '<i class="skill-up" aria-hidden="true">▲</i>' : ''}
    ${lockText ? `<small class="skill-lock">${lockText.replace('解鎖', '')}</small>` : ''}${opt.rebirth && !lockText ? `<i class="skill-star">${'★'.repeat(opt.rebirth)}</i>` : ''}${opt.off ? '<i class="skill-off">30%</i>' : ''}</button>`;
}

/**
 * 點主動技能：說明（目前與下一級、冷卻、解鎖條件），以及升級與裝到技能欄的按鈕。
 * @param {object} ch 角色。
 * @param {string} id 技能代碼。
 * @returns {Promise<{ok: boolean, message: string} | null>} 操作結果；關閉時為 null。
 */
async function openSkill(ch, id) {
  const s = skills.SKILLS[id];
  const lv = skills.skillLevel(ch, id);
  const points = skills.skillPoints(ch);
  const scale = skills.skillScale(ch, id);
  const st = skills.skillStats(id, Math.max(1, lv), scale);
  const bookNote = s.book ? `・技能書（適合：${skills.suitedName(id, CLASSES)}）${scale < 1 ? `・強度 ${Math.round(scale * 100)}%` : ''}` : '';
  const head = `<div class="skill-detail"><span class="skill-ico big">${skillIcon(id, s.kind)}</span><div><b>${lv ? `Lv.${lv}／${skills.SKILL_MAX}` : skills.unlockText(id)}</b><small class="muted">主動・冷卻 ${st.cd.toFixed(1)} 秒${s.rebirth ? `・轉職 ${'★'.repeat(s.rebirth)}` : ''}${bookNote}</small></div></div>`;
  const next = lv && lv < skills.SKILL_MAX ? `<p class="item-stats next">下一級：${skills.describeSkill(id, lv + 1, scale)}・冷卻 ${skills.skillStats(id, lv + 1).cd.toFixed(1)} 秒</p>` : '';
  const menu = [];
  if (lv) {
    const count = skills.skillSlotCount(ch);
    for (let n = 0; n < count; n++) {
      const cur = ch.skills.slots[n];
      menu.push({ label: cur === id ? `✓ 已裝在技能 ${n + 1}` : `裝到技能 ${n + 1}${cur ? `<small>換下 ${skills.SKILLS[cur].name}</small>` : ''}`, value: `slot:${n}`, disabled: cur === id });
    }
    menu.push({ label: lv >= skills.SKILL_MAX ? '已滿級' : `升級<small>花 1 技能點（剩 ${points} 點）</small>`, value: 'up', className: 'primary', disabled: lv >= skills.SKILL_MAX || !points });
  }
  const act = await openModal({ title: s.name, html: `${head}<p>${skills.describeSkill(id, Math.max(1, lv), scale)}</p>${next}`, menu, actions: [{ label: '關閉', value: null }] });
  if (!act) return null;
  return act === 'up' ? skills.upgradeSkill(ch, id) : skills.equipSkill(ch, id, Number(act.split(':')[1]));
}

/**
 * 點被動技能：說明（目前與下一級、解鎖條件）與學習／升級按鈕。
 * @param {object} ch 角色。
 * @param {string} id 被動技能代碼。
 * @returns {Promise<{ok: boolean, message: string} | null>} 操作結果；關閉時為 null。
 */
async function openPassive(ch, id) {
  const s = skills.PASSIVES[id];
  const lv = skills.passiveLevel(ch, id);
  const open = skills.passiveUnlocked(ch, id);
  const points = skills.skillPoints(ch);
  const head = `<div class="skill-detail"><span class="skill-ico big">${PASSIVE_ICONS[Object.keys(s.per)[0]]}</span><div><b>${open ? `Lv.${lv}／${skills.PASSIVE_MAX}` : skills.passiveUnlockText(id)}</b><small class="muted">被動・學會後一直生效${s.rebirth ? `・轉職 ${'★'.repeat(s.rebirth)}` : ''}</small></div></div>`;
  const now = lv ? `<p>${skills.describePassive(id, lv)}</p>` : '<p class="muted">尚未學習</p>';
  const next = lv < skills.PASSIVE_MAX ? `<p class="item-stats next">${lv ? '下一級' : 'Lv.1'}：${skills.describePassive(id, lv + 1)}</p>` : '';
  const menu = open ? [{ label: lv >= skills.PASSIVE_MAX ? '已滿級' : `${lv ? '升級' : '學習'}<small>花 1 技能點（剩 ${points} 點）</small>`, value: 'up', className: 'primary', disabled: lv >= skills.PASSIVE_MAX || !points }] : [];
  const act = await openModal({ title: s.name, html: `${head}${now}${next}`, menu, actions: [{ label: '關閉', value: null }] });
  return act === 'up' ? skills.upgradePassive(ch, id) : null;
}

/**
 * 共用倉庫區塊：所有角色共用的金幣（存入、取出）與 20 格道具（裝備與堆疊類道具，取出）。
 * @param {object} ch 目前的角色。
 * @returns {string} HTML。
 */
function sharedHtml(ch) {
  const sh = app.shared;
  const gold = `<div class="shop-row shared-gold"><img src="${iconUrl('coin')}" alt="" class="icon"><div class="item-main"><b>共用金幣 ${sh.gold}G</b><span class="item-stats">身上 ${ch.gold}G</span></div>
    <span class="row-actions"><button type="button" class="buy-btn" data-gold-in="100">存 100</button><button type="button" class="buy-btn" data-gold-in="all">全部存入</button>
    <button type="button" class="sell-btn" data-gold-out="100">取 100</button><button type="button" class="sell-btn" data-gold-out="all">全部取出</button></span></div>`;
  const used = village.sharedUsed(sh);
  const cells = [...sh.items.map((it) => itemCell(it, it.id, 'data-shared-cell')), ...stackCells(sh.stacks, ch, 'data-shared-stack')];
  for (let k = used; k < SHARED_SLOTS; k++) cells.push('<span class="inv-cell empty" aria-hidden="true"></span>');
  const items = `<div class="inv-grid">${cells.join('')}</div>${used ? '' : '<p class="muted small">共用倉庫是空的。到「個人」點背包的道具選「存入共用倉庫」，其他角色就能取出。</p>'}`;
  return `<h3>共用倉庫 <small class="muted">所有角色共用・${used}／${SHARED_SLOTS} 格（不能擴充）</small></h3>${gold}${items}
    <p class="muted small">點格子查看並取出到背包。裝備、裝備材料、製作書、技能書、獎勵禮包與技能書碎片都能存入（同種道具疊成 1 格），請到「個人」點背包中的道具選「存入共用倉庫」。</p>`;
}

/**
 * 轉職說明（對話框內容）：條件、下一個職稱、轉職的影響與 Lv.1 起始能力。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function rebirthHtml(ch) {
  const n = ch.rebirth || 0;
  if (n >= REBIRTH.max) return `<p>${village.classTitle(ch)}是${CLASSES[ch.cls].name}的最終職業，已完成全部 ${REBIRTH.max} 次轉職。</p>`;
  const nextTitle = REBIRTH.titles[ch.cls][n + 1];
  const now1 = characterStats(ch.cls, 1, [], n);
  const next1 = characterStats(ch.cls, 1, [], n + 1);
  const rows = [['HP', 'hp'], ['攻擊', 'atk'], ['防禦', 'def']].map(([name, k]) => `<dt>${name}</dt><dd>${now1[k]} → <b class="up">${next1[k]}</b></dd>`).join('');
  return `<p><b>${village.classTitle(ch)} → ${nextTitle}</b>（第 ${n + 1}／${REBIRTH.max} 次）</p>
    <p>條件：達到 <b>Lv.${levelCap(n)}</b>（目前 Lv.${ch.level}）。</p>
    <ul><li>回到 Lv.1，等級上限提高為 Lv.${levelCap(n + 1)}</li><li>解鎖 2 個轉職技能、1 個轉職被動</li><li>裝備、金幣、技能與地城進度全部保留</li><li>怪物變強，掉落與獎勵也變好</li></ul>
    <p class="muted small">Lv.1 起始能力（不含裝備）：</p><dl class="result-list">${rows}</dl>`;
}

/**
 * 整體效果：裝備（飾品）與寶石的百分比加成、吸血（含上限說明）、主動寶石、武器的異常狀態、金幣與經驗加成、技能欄格數。
 * @param {object} ch 角色。
 * @param {boolean} [info=true] 是否放吸血的說明按鈕（已經在對話框裡時不放）。
 * @returns {string} HTML。
 */
function effectsHtml(ch, info = true) {
  const worn = Object.values(ch.equipped).filter(Boolean);
  const gem = gemBonus(worn);
  const acc = { atkPct: 0, hpPct: 0, defPct: 0, goldPct: 0, xpPct: 0 };
  for (const it of worn) {
    const st = itemStats(it);
    for (const k of Object.keys(acc)) acc[k] += st[k] || 0;
  }
  const pb = skills.passiveBonus(ch);

  const cap = GEM_RULES.leechCap;
  // 武器本身的異常，加上武器上的附魔石。
  const procs = [ch.equipped.weapon && ch.equipped.weapon.status && statusText(ch.equipped.weapon.status), ...Object.entries(gem.enchant || {}).map(([k, v]) => statusText([k, v / 100]))].filter(Boolean);
  const weapon = procs.length ? procs.join('、') : '<span class="muted">—</span>';
  const actives = gem.actives.length ? gem.actives.map((k) => GEMS[k].label).join('、') : '<span class="muted">—</span>';
  // 整體效果以小標籤呈現：數值為主，來源可從屬性方塊查看。
  const chip = (name, value, extra = '') => `<span class="fx-chip"><small>${name}</small><b>${value}</b>${extra}</span>`;
  const sum = (...v) => v.reduce((x, y) => x + y, 0);
  const pctText = (v) => (v ? `+${v}%` : '<span class="muted">—</span>');
  return `<h3>整體效果</h3><div class="fx-chips">
      ${chip('攻擊', pctText(sum(acc.atkPct, gem.atk, pb.atkPct)))}${chip('HP', pctText(sum(acc.hpPct, gem.hp, pb.hpPct)))}${chip('防禦', pctText(sum(acc.defPct, gem.def, pb.defPct)))}${chip('速度', pctText(gem.spd))}
      ${chip('吸血', `${gem.leech ? `${Math.min(cap, gem.leech)}%` : '<span class="muted">—</span>'}<small class="muted"> Max ${cap}%</small>`, info ? '<button type="button" class="info-btn" data-info="leech" aria-label="吸血說明">i</button>' : '')}
      ${chip('金幣', pctText(acc.goldPct))}${chip('經驗', pctText(acc.xpPct))}${chip('技能欄', `${skills.skillSlotCount(ch)}／${skills.SKILL_SLOTS}`)}
      ${chip('武器', weapon)}${chip('主動寶石', actives)}
    </div>`;
}

/** 說明按鈕（ⓘ）的內容。 */
const INFO = {
  rebirthBonus: {
    title: '轉職加成',
    html: `<p>每轉職一次（依角色的轉職次數）：</p><ul>
      <li>所有怪物、菁英與 Boss 的 HP、攻擊 +${Math.round(REBIRTH.monster * 100)}%</li>
      <li>掉落的裝備等級 +${REBIRTH.dropLevel}，稀有度提高</li>
      <li>金幣與經驗值 +${Math.round(REBIRTH.reward * 100)}%</li></ul>`,
  },
  // 入場卷說明：ticket1～ticket5。
  ...Object.fromEntries(TICKET.names.map((name, k) => [`ticket${k + 1}`, {
    title: name,
    html: `<p>每趟探險出發時用掉 1 張。用在：${Object.keys(TICKET.area).filter((a) => TICKET.area[a] === k + 1).map((a) => AREAS[a].name).join('、')}。${k ? '沒有較低階的入場卷時，也可以拿這張來抵。' : ''}</p>
      <ul><li>商店售價 ${TICKET.price[k]}G（解鎖用得到的區域後才會販售，每天限購 ${TICKET.shopDaily} 張）</li><li>每個獎勵禮包都會開出入場卷（依目前進度的等級）</li><li>每天在學習遊戲（${GIFT.learning.map((g) => GIFT.games[g]).join('、')}）達標（第一次作答答對 ${PASS_TEXT} 以上），前 ${LEARN_REWARD.dailyTickets.length} 局最多可以領 ${DAILY_TICKET_MAX} 張（依目前進度的等級）</li><li>新角色送 ${TICKET.start} 張銅入場卷</li></ul>
      <p class="muted small">入場卷用完又沒有金幣時，到學習遊戲（${GIFT.learning.map((g) => GIFT.games[g]).join('、')}）達標：每天可以領入場卷，第一次過關或第一次全對還有獎勵禮包。</p>`,
  }])),
  leech: {
    title: '吸血',
    html: `<p>造成傷害時，依比例回復 HP。</p><ul>
      <li>寶石（血石）的吸血合計最多 ${GEM_RULES.leechCap}%，鑲超過的部分沒有效果。</li>
      <li>戰士的「嗜血」技能另外疊加，不受 ${GEM_RULES.leechCap}% 的限制。</li>
      <li>不論來源，每秒最多回復最大 HP 的 ${GEM_RULES.leechPerSec * 100}%（嗜血生效中為 ${GEM_RULES.leechPerSecSkill * 100}%）。</li></ul>`,
  },
};

/**
 * 顯示說明對話框。
 * @param {string} key 說明代碼（INFO 的鍵）。
 */
function showInfo(key) {
  const info = INFO[key];
  if (info) openModal({ title: info.title, html: info.html, actions: [{ label: '知道了', value: null, className: 'primary' }] });
}

/**
 * 角色分頁：等級、屬性與角色統計。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function heroPanel(ch) {
  const pb = skills.passiveBonus(ch);
  const s = characterStats(ch.cls, ch.level, Object.values(ch.equipped), ch.rebirth || 0, pb);
  const cap = levelCap(ch.rebirth || 0);
  const need = xpToNext(ch.level, cap);
  const max = ch.level >= cap;
  const st = ch.stats;
  const b = statBreakdown(ch);
  const rb = ch.rebirth || 0;
  // 上方大卡片：角色圖、職稱與轉職星數、名稱、等級、經驗條與戰力。
  const banner = `<div class="hero-banner" data-cls="${ch.cls}">
      <div class="doll-hero" aria-hidden="true"><img src="${heroDataUrl(ch.cls, 8)}" alt=""></div>
      <div class="hero-meta">
        <span class="hero-title">${village.classTitle(ch)}${rb ? ` <i class="stars">${'★'.repeat(rb)}</i>` : ''}</span>
        <b class="hero-name">${esc(ch.name)}</b>
        <span class="lv-line"><b class="lv-chip">Lv.${ch.level}${max ? ' MAX' : ''}</b><small class="muted">上限 Lv.${cap}</small></span>
        <span class="xp-track" aria-label="經驗值"><i style="width:${max ? 100 : Math.min(100, (ch.xp / need) * 100).toFixed(1)}%"></i></span>
        <small class="muted">${max ? '經驗值已滿' : `經驗 ${ch.xp}／${need}`}</small>
        <span class="power">戰力 <b>${gearPower(ch)}</b></span>
      </div>
    </div>`;
  // 屬性方塊：點了顯示組成（基礎、裝備、寶石、被動）。
  const tiles = [['hp', 'HP', PASSIVE_ICONS.hpPct], ['atk', '攻擊', PASSIVE_ICONS.atkPct], ['def', '防禦', PASSIVE_ICONS.shieldDefPct], ['spd', '速度', PASSIVE_ICONS.spd]].map(([k, name, icon]) => {
    const plus = s[k] - b.bare[k];
    return `<button type="button" class="stat-tile" data-stat="${k}"><span class="stat-ico">${icon}</span><small>${name}</small><b>${s[k]}</b>${plus ? `<i class="${plus > 0 ? 'up' : 'down'}">${plus > 0 ? '+' : ''}${plus}</i>` : '<i class="muted">—</i>'}</button>`;
  }).join('');
  const statTiles = [['遊玩時間', formatTime(st.playMs)], ['探險', st.runs], ['擊倒', st.kills], ['最高傷害', st.maxHit], ['傳說裝備', st.legends], ['倒下', st.deaths]]
    .map(([name, v]) => `<span class="mini-tile"><small>${name}</small><b>${v}</b></span>`).join('');
  return `${banner}<div class="stat-tiles">${tiles}</div>${rebirthButton(ch)}
    ${effectsHtml(ch)}
    <h3>角色統計</h3><div class="mini-tiles">${statTiles}</div>
    <div class="hero-actions"><button type="button" class="link-btn danger-text" data-delete="${ch.id}">刪除角色</button></div>`;
}

/**
 * 屬性的組成：沒穿裝備、穿裝備但不含寶石、含寶石但不含被動技能、全部。
 * @param {object} ch 角色。
 * @returns {{bare: object, noGem: object, noPassive: object, all: object}} 各層的屬性。
 */
function statBreakdown(ch) {
  const worn = Object.values(ch.equipped).filter(Boolean);
  return {
    bare: characterStats(ch.cls, ch.level, [], ch.rebirth || 0),
    noGem: characterStats(ch.cls, ch.level, worn.map((it) => ({ ...it, gems: [] })), ch.rebirth || 0),
    noPassive: characterStats(ch.cls, ch.level, worn, ch.rebirth || 0),
    all: characterStats(ch.cls, ch.level, worn, ch.rebirth || 0, skills.passiveBonus(ch)),
  };
}

/**
 * 點屬性方塊：顯示最終值與組成（基礎、裝備、寶石、被動）；速度另外顯示移動與攻擊間隔。
 * @param {object} ch 角色。
 * @param {string} k 屬性（hp、atk、def、spd）。
 */
function showStat(ch, k) {
  const b = statBreakdown(ch);
  const name = { hp: 'HP', atk: '攻擊', def: '防禦', spd: '速度' }[k];
  const sign = (v) => `${v > 0 ? '+' : ''}${v}`;
  const rows = [['基礎', b.bare[k], ''], ['裝備', b.noGem[k] - b.bare[k], 'up'], ['寶石', b.noPassive[k] - b.noGem[k], 'up'], ['被動技能', b.all[k] - b.noPassive[k], 'up']]
    .map(([label, v, cls], i) => `<dt>${label}</dt><dd class="${i && v ? cls : ''}">${i ? (v ? sign(v) : '—') : v}</dd>`).join('');
  let extra = '';
  if (k === 'spd') {
    const prof = speedProfile(b.all.spd);
    extra = `<p class="muted small">每秒移動 ${prof.move.toFixed(1)} 格、攻擊間隔 ${(prof.interval * (CLASSES[ch.cls].attack.rate || 1)).toFixed(2)} 秒。</p>`;
  }
  openModal({ title: `${name} ${b.all[k]}`, html: `<dl class="result-list">${rows}</dl>${extra}`, actions: [{ label: '知道了', value: null, className: 'primary' }] });
}

/**
 * 轉職按鈕：可以轉職時是酒紅色的主要按鈕；不能轉職時是木牌，點了顯示說明。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function rebirthButton(ch) {
  const n = ch.rebirth || 0;
  if (n >= REBIRTH.max) return `<button type="button" class="rebirth-btn done" data-rebirth-info="1"><b>★★★ ${village.classTitle(ch)}</b><small>已完成全部 ${REBIRTH.max} 次轉職</small></button>`;
  const ok = village.canRebirth(ch).ok;
  return `<button type="button" class="rebirth-btn${ok ? ' ready' : ''}" data-rebirth-info="1"><b>轉職 → ${REBIRTH.titles[ch.cls][n + 1]}</b><small>${ok ? '已達條件，點擊轉職' : `第 ${n + 1}／${REBIRTH.max} 次・需要 Lv.${levelCap(n)}（目前 Lv.${ch.level}）`}</small></button>`;
}

/**
 * 村莊分頁中的點擊（以 data 屬性分派）。
 * @param {MouseEvent} e 點擊事件。
 */
async function onVillageClick(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const ch = currentChar();
  const d = b.dataset;
  let r = null;
  if (d.start) {
    startRun(d.start, Number(d.depth));
    return;
  }
  if (d.skillBack) {
    const key = app.skillTrip;
    leaveSkills(key);
    await openMapNode(ch, key);
    return;
  }
  if (d.gateArea) {
    if (!village.areaUnlocked(ch, d.gateArea)) {
      const prev = AREA_KEYS[AREA_KEYS.indexOf(d.gateArea) - 1];
      villageMessage(`${AREAS[d.gateArea].name}：擊敗${AREAS[prev].name}的 Boss 後解鎖`, true);
      return;
    }
    app.gateArea = d.gateArea;
    app.lastTab = null;
    window.scrollTo(0, 0);
    renderVillage();
    return;
  }
  if (d.codex) {
    openCodex();
    return;
  }
  if (d.gateBack) {
    app.gateArea = null;
    renderVillage();
    window.scrollTo(0, 0);
    return;
  }
  if (d.mapNode) {
    await openMapNode(ch, d.mapNode);
    return;
  }
  if (d.stat) {
    showStat(ch, d.stat);
    return;
  }
  if (d.rebirthInfo) {
    // 不能轉職時只顯示說明；可以轉職時顯示說明並確認。
    const ok = village.canRebirth(ch).ok;
    const act = await openModal({ title: '轉職', html: rebirthHtml(ch), actions: ok ? [{ label: '取消', value: null }, { label: `轉職為${REBIRTH.titles[ch.cls][(ch.rebirth || 0) + 1]}`, value: 'go', className: 'primary' }] : [{ label: '知道了', value: null, className: 'primary' }] });
    if (act !== 'go') return;
    r = village.rebirth(ch);
  } else if (d.skillCell || d.passiveCell) {
    r = d.skillCell ? await openSkill(ch, d.skillCell) : await openPassive(ch, d.passiveCell);
    if (!r) return;
  } else if (d.skillTab) {
    app.skillTab = d.skillTab;
    renderVillage();
    return;
  }
  if (d.bagTab) {
    app.bagTab = d.bagTab;
    renderVillage();
    return;
  }
  if (d.peek) {
    const out = await openPeek(ch, d.peek);
    if (!out) return;
    villageMessage(out.r.message, !out.r.ok);
    if (out.r.ok) await (out.shared ? store.saveShared(ch, app.shared) : store.saveProgress(ch));
    renderVillage();
    return;
  }
  if (d.bagCat) {
    app.bagCat = d.bagCat;
    renderVillage();
    return;
  }
  if (d.ability) {
    showAbility(ch);
    return;
  }
  if (d.goto) {
    app.tab = d.goto;
    renderVillage();
    window.scrollTo(0, 0);
    return;
  }
  if (d.smithTab) {
    app.smithTab = d.smithTab;
    renderVillage();
    return;
  }
  if (d.homeTab || d.homeBook) {
    if (d.homeTab) app.homeTab = d.homeTab;
    if (d.homeBook) app.homeBook = d.homeBook;
    renderVillage();
    return;
  }
  if (d.goHouse) {
    enterHouse(ch);
    return;
  }
  if (d.homeExpand) {
    const next = LAND[home.homeOf(ch).level];
    if (!next || !(await confirmDialog('擴建土地', `花費 ${next.price}G 與${Object.entries(next.mats).map(([m, n]) => `${home.homeMatName(m)} ${n}`).join('、')}，把土地擴建到等級 ${home.homeOf(ch).level + 1} 嗎？原本的家具位置不變。`, '擴建'))) return;
    r = home.expandHome(ch);
  }
  if (d.homeItem) {
    r = await openHomeItem(ch, d.homeItem);
    if (!r) return;
  }
  if (d.sharedStack) {
    const [kind, id] = d.sharedStack.split(':');
    const out = await openSharedStack(ch, STACK_FIELD[kind], id);
    if (!out) return;
    if (out.r.ok) await store.saveShared(ch, app.shared);
    villageMessage(out.r.message, !out.r.ok);
    renderVillage();
    return;
  }
  if (d.cell || d.sharedCell || d.doll) {
    const out = d.cell ? await openBagCell(ch, d.cell) : d.doll ? await openDollSlot(ch, d.doll) : await openSharedCell(ch, d.sharedCell);
    if (!out) return;
    villageMessage(out.r.message, !out.r.ok);
    if (out.r.ok) await (out.shared ? store.saveShared(ch, app.shared) : store.saveProgress(ch));
    renderVillage();
    return;
  }
  if (d.craftBook) {
    const out = await openCraft(ch, d.craftBook);
    if (!out) return;
    r = out;
  } else if (d.sellSbook) r = village.sellSkillBook(ch, d.sellSbook);
  else if (d.buyBook !== undefined) r = village.buyBook(ch, Number(d.buyBook));
  else if (d.info) {
    showInfo(d.info);
    return;
  } else if (d.passiveUp) r = skills.upgradePassive(ch, d.passiveUp);
  else if (d.buy === 'potion') r = village.buyPotion(ch);
  else if (d.buy === 'cure') r = village.buyCure(ch);
  else if (d.buy === 'enhanceStone') r = village.buyStone(ch, 'enhance');
  else if (d.buy === 'upgradeStone') r = village.buyStone(ch, 'upgrade');
  else if (d.gemCell) {
    const key = d.gemCell;
    const g = parseGem(key);
    const canFuse = !GEMS[g.kind].active && g.tier < GEM_RULES.max;
    const n = (ch.gems && ch.gems[key]) || 0;
    const note = canFuse ? `<p class="muted small">${GEM_RULES.fuse} 顆合成 1 顆${gemName(`${g.kind}-${g.tier + 1}`)}（${GEM_RULES.fuseCost[g.tier]}G）。</p>` : `<p class="muted small">${GEMS[g.kind].active ? '主動寶石不能合成。' : '已是最高等級。'}</p>`;
    const act = await openModal({
      title: `${gemName(key)} ×${n}`,
      html: `<div class="gem-detail">${gemCell(key, n, 'disabled tabindex="-1"')}<p>${gemEffect(key)}</p></div>${note}`,
      actions: [{ label: '關閉', value: null }, ...(canFuse && n >= GEM_RULES.fuse ? [{ label: '合成到最高', value: 'all' }, { label: `合成 1 次`, value: 'fuse', className: 'primary' }] : canFuse ? [{ label: `合成（${GEM_RULES.fuse} 顆）`, value: 'fuse', className: 'primary' }] : [])],
    });
    if (act === 'all') r = await fuseAllDialog(ch, g.kind);
    else if (act === 'fuse') r = village.fuseGem(ch, key);
    if (!r) return;
  } else if (d.unsocket) {
    const found = village.findItem(ch, d.unsocket);
    const key = found && found.item.gems[Number(d.index)];
    if (!key) return;
    const act = await openModal({
      title: gemName(key),
      html: `<div class="gem-detail">${gemCell(key, 0, 'disabled tabindex="-1"')}<p>${gemEffect(key)}<br><small class="muted">鑲在 ${esc(found.item.name)}。取下免費，寶石會放回寶石袋。</small></p></div>`,
      actions: [{ label: '關閉', value: null }, { label: '取下', value: 'take', className: 'primary' }],
    });
    if (act !== 'take') return;
    r = village.unsocketGem(ch, d.unsocket, Number(d.index));
  }
  else if (d.socket) {
    const key = await pickGem(ch, d.socket);
    if (!key) return;
    r = village.socketGem(ch, d.socket, key);
  }
  else if (d.buy === 'scroll') r = village.buyScroll(ch);
  else if (d.buy === 'pouch') r = village.buyBagExpand(ch);
  else if (d.buyTicket) r = village.buyTicket(ch, Number(d.buyTicket));
  else if (d.buyHomeMat) r = home.buyHomeMat(ch, d.buyHomeMat, Number(d.n || 1));
  else if (d.buyRecipe !== undefined) r = home.buyRecipe(ch, Number(d.buyRecipe));
  else if (d.buySeed) r = home.buySeed(ch, d.buySeed);
  else if (d.buyFeed) r = home.buyFeed(ch, Number(d.buyFeed));
  else if (d.buyAnimal) r = home.buyAnimal(ch, d.buyAnimal);
  else if (d.eat) {
    const cur = home.homeOf(ch).meal;
    if (cur && !(await confirmDialog('吃料理', `已經吃了${MEALS[cur].name}（${home.mealText(cur)}）。要改吃${MEALS[d.eat].name}（${home.mealText(d.eat)}）嗎？原本的料理會放回去。`, '改吃'))) return;
    r = home.eatMeal(ch, d.eat);
  } else if (d.sellGood) r = home.sellGood(ch, d.sellGood, Number(d.n || 1), village.localDay());
  else if (d.fuseAll) {
    r = await fuseAllDialog(ch);
    if (!r) return;
  } else if (d.bulk) {
    r = await bulkDialog(ch);
    if (!r) return;
  }
  else if (d.usePouch) r = village.useBagExpand(ch);
  else if (d.buyItem !== undefined) r = village.buyItem(ch, Number(d.buyItem));
  else if (d.sell) {
    const found = village.findItem(ch, d.sell);
    // 稀有以上或鑲有寶石的裝備先確認；鑲有寶石時說明寶石會放回寶石袋。
    const gems = (found && found.item.gems) || [];
    if (found && (found.item.rarity >= 2 || gems.length)) {
      const note = gems.length ? `<br><small>上面的 ${gems.length} 顆寶石（${gemSummary(gems)}）會自動卸下，放回寶石袋。</small>` : '';
      if (!(await confirmDialog('賣出裝備', `確定要賣出 ${RARITIES[found.item.rarity].name}裝備「${esc(found.item.name)}」嗎？${note}`, '賣出'))) return;
    }
    r = village.sellItem(ch, d.sell);
  } else if (d.equip) r = village.equip(ch, d.equip, d.slot);
  else if (d.unequip) r = village.unequip(ch, d.unequip);
  else if (d.skillUp) r = skills.upgradeSkill(ch, d.skillUp);
  else if (d.skillSlot !== undefined) r = skills.equipSkill(ch, d.skill, Number(d.skillSlot));
  else if (d.skillReset) r = skills.resetSkills(ch);
  else if (d.reforge) r = await openReforge(ch, d.reforge);
  else if (d.enhance) r = village.enhance(ch, d.enhance, Math.random);
  else if (d.upgrade) r = village.upgradeItem(ch, d.upgrade);
  else if (d.rebirth) {
    const next = REBIRTH.titles[ch.cls][(ch.rebirth || 0) + 1];
    if (!(await confirmDialog('轉職', `確定要轉職為「${next}」嗎？等級會回到 Lv.1（經驗值歸零），起始能力提升；裝備、金幣、技能與地城進度都會保留。`, '轉職'))) return;
    r = village.rebirth(ch);
  } else if (d.delete) {
    if (!(await confirmDialog('刪除角色', `確定要刪除「${esc(ch.name)}」嗎？等級、裝備與金幣都會消失，無法復原。`, '刪除'))) return;
    if (app.run && app.run.charId === ch.id) {
      app.run = null;
      await store.saveProgress(ch, null);
    }
    app.chars.delete(ch.id);
    await store.deleteCharacter(ch.id);
    app.current = null;
    store.saveMeta(null);
    goHome();
    return;
  }
  let sharedChanged = false;
  if (!r) {
    // 共用倉庫：裝備存入與取出、金幣存入與取出。
    sharedChanged = true;
    const amount = (v) => (v === 'all' ? 'all' : Number(v));
    if (d.deposit) r = village.depositItem(ch, app.shared, d.deposit);
    else if (d.withdraw) r = village.withdrawItem(ch, app.shared, d.withdraw);
    else if (d.goldIn) r = village.depositGold(ch, app.shared, amount(d.goldIn));
    else if (d.goldOut) r = village.withdrawGold(ch, app.shared, amount(d.goldOut));
  }
  if (!r) return;
  villageMessage(r.message, !r.ok || r.success === false);
  if (r.ok) await (sharedChanged ? store.saveShared(ch, app.shared) : store.saveProgress(ch));
  renderVillage();
}

/**
 * 一次合成寶石到能到的最高等級：先預覽會做出哪些寶石與花費，確認後合成。
 * @param {object} ch 角色（會被修改）。
 * @param {string} [kind] 只合成這一種（省略時全部持續型寶石）。
 * @returns {Promise<{ok: boolean, message: string} | null>} 結果；取消時為 null。
 */
async function fuseAllDialog(ch, kind) {
  // 預覽：在複製的寶石袋與金幣上試算。
  const plan = village.fuseAll({ ...ch, gems: { ...(ch.gems || {}) }, gold: ch.gold }, kind);
  if (!plan.ok) {
    await openModal({ title: '全部合成', html: `<p>${plan.message}</p>`, actions: [{ label: '知道了', value: null, className: 'primary' }] });
    return null;
  }
  const chips = Object.entries(plan.made).map(([key, n]) => `<span class="loot-chip">${gemIconImg(key)}${gemName(key)} ×${n}</span>`).join('');
  const ok = await openModal({
    title: kind ? `${GEMS[kind].name}合成到最高` : '全部合成',
    html: `<p>由低到高，每 ${GEM_RULES.fuse} 顆同種同級合成 1 顆高一級，可以連續往上合成。</p><p>合成 <b>${plan.fused}</b> 次，花費 <b class="gold-text">${plan.cost}G</b>（持有 ${ch.gold}G），做出：</p><div class="loot-chips">${chips}</div>${/金幣不足/.test(plan.message) ? '<p class="notice-inline">金幣不足，只會合成到買得起的部分。</p>' : ''}`,
    actions: [{ label: '取消', value: false }, { label: `合成（-${plan.cost}G）`, value: true, className: 'primary' }],
  });
  return ok ? village.fuseAll(ch, kind) : null;
}

/**
 * 一次賣出或分解背包中的普通（或普通＋精良）裝備；比目前穿的更好的、強化過的不會被選進去。
 * @param {object} ch 角色（會被修改）。
 * @returns {Promise<{ok: boolean, message: string} | null>} 結果；取消時為 null。
 */
async function bulkDialog(ch) {
  const groups = [[0, '普通'], [1, '普通＋精良']].map(([max, name]) => ({ max, name, list: village.bulkTargets(ch, max) }));
  const pick = await openModal({
    title: '一次賣出／分解',
    html: '<p class="muted small">比目前穿的更好（▲）與強化過的裝備不會被選進去；鑲嵌的寶石會自動放回寶石袋。</p>',
    menu: groups.map((g) => ({ label: `${g.name}裝備（${g.list.length} 件）`, value: g.max, disabled: !g.list.length })),
    actions: [{ label: '取消', value: null }],
  });
  if (pick === null || pick === undefined) return null;
  const list = groups.find((g) => g.max === pick).list;
  const gold = list.reduce((n, it) => n + sellPrice(it), 0);
  // 分解預估：依品質累計材料（不含 25% 的高一階加碼）。
  const mats = {};
  for (const it of list) {
    const y = village.salvageYield(it);
    mats[y.key] = (mats[y.key] || 0) + y.n;
  }
  const matText = Object.entries(mats).map(([k, n]) => `${MATERIALS.find((m) => m.key === k).name} ×${n}`).join('、');
  const cells = list.map((it) => itemCell(it, it.id, 'data-none')).join('');
  const act = await openModal({
    title: `${groups.find((g) => g.max === pick).name}裝備 ${list.length} 件`,
    html: `<div class="inv-grid bulk-grid">${cells}</div><p>賣出：<b class="gold-text">+${gold}G</b></p><p>分解：約 ${matText}（另有機會多得高一階材料）</p>`,
    actions: [{ label: '取消', value: null }, { label: '全部分解', value: 'salvage' }, { label: `全部賣出（+${gold}G）`, value: 'sell', className: 'primary' }],
  });
  const ids = list.map((it) => it.id);
  if (act === 'sell') return village.sellMany(ch, ids);
  if (act === 'salvage') return village.salvageMany(ch, ids, Math.random);
  return null;
}

/**
 * 整理要儲存的已領取紀錄：領取時間只留最近 3 天，已領取的代碼全部保留（避免重複領取）。
 * @returns {{claimed: string[], claimedAt: Object<string, number>, cleared: number}} 已領取的紀錄。
 */
function giftState() {
  const after = Date.now() - CLAIM_LOG_MS;
  app.claimedAt = Object.fromEntries(Object.entries(app.claimedAt).filter(([, at]) => at > after));
  return { claimed: app.claimed, claimedAt: app.claimedAt, cleared: app.claimCleared };
}

/**
 * 獲得紀錄：列出其他遊戲的第一次過關與第一次全對；還沒領取的可以「全部領取」，禮包放進目前角色的背包（每個紀錄只能領一次）。
 * @param {object} ch 角色。
 * @returns {Promise<void>}
 */
async function openRewards(ch) {
  const list = store.loadRewards();
  const pending = list.filter((r) => !app.claimed.includes(r.id));
  // 每日紀錄給入場卷（等級依目前角色的進度）或今日複習金幣，其他紀錄給禮包。
  const tier = village.progressTicketTier(ch);
  const row = (r, done) => (r.type === 'daily'
    ? `<div class="reward-row${done ? ' done' : ''}"><span class="inv-cell stack static ticket-cell"><img src="${iconUrl(r.review ? 'coin' : `ticket${tier}`)}" alt=""></span><div><b>${r.review ? '今日複習' : '每日練習'} ${r.day}</b><small>${esc(GIFT.games[r.game])}・${esc(r.label)}</small></div><em>${done ? '已領取' : r.review ? `${r.gold * tier}G` : `${TICKET.short[tier - 1]} ×${r.tickets}`}</em></div>`
    : `<div class="reward-row${done ? ' done' : ''}"><span class="inv-cell stack static gift-cell tier${r.tier}"><img src="${iconUrl('gift')}" alt=""></span><div><b>${GIFT.games[r.game]}</b><small>${esc(r.label)}</small></div><em>${done ? '已領取' : GIFT.names[r.tier - 1]}</em></div>`);
  const shownAfter = Math.max(Date.now() - CLAIM_LOG_MS, app.claimCleared);
  const done = list.filter((r) => app.claimed.includes(r.id) && app.claimedAt[r.id] > shownAfter)
    .sort((a, b) => app.claimedAt[b.id] - app.claimedAt[a.id]);
  const html = `<p class="muted small">在學習遊戲（${GIFT.learning.map((g) => GIFT.games[g]).join('、')}）<b>第一次過關</b>或<b>第一次全對</b>（沒用提示）時取得獎勵禮包，難度愈高，禮包等級愈高；重複過關不會再給。<b>每天</b>前 ${LEARN_REWARD.dailyTickets.length} 局達標，最多可以領 ${DAILY_TICKET_MAX} 張入場卷（目前進度的等級）；完成「今日複習」另有金幣。第一次作答答對 ${PASS_TEXT} 以上才算達標，沒達標可以再試一局。每個紀錄只能領一次，領取後放進目前角色。</p>
    ${pending.length ? pending.map((r) => row(r, false)).join('') : '<p class="muted">目前沒有可以領取的禮包。到大廳玩學習遊戲吧！</p>'}
    ${done.length ? `<h3>已領取</h3><p class="muted small">只保留最近 3 天的領取紀錄。</p>${done.map((r) => row(r, true)).join('')}` : ''}`;
  const act = await openModal({
    title: '獲得紀錄',
    html,
    actions: [
      { label: '關閉', value: null },
      ...(done.length ? [{ label: '清除紀錄', value: 'clear' }] : []),
      ...(pending.length ? [{ label: `全部領取（${pending.length}）`, value: 'claim', className: 'primary' }] : []),
    ],
  });
  if (act === 'clear') {
    app.claimCleared = Date.now();
    await store.saveGifts(giftState());
    villageMessage('已清除領取紀錄');
    openRewards(ch);
    return;
  }
  if (act !== 'claim') return;
  const now = Date.now();
  let got = 0;
  let gifts = 0;
  let tickets = 0;
  let gold = 0;
  for (const r of pending) {
    if (r.type === 'daily') {
      tickets += village.addTickets(ch, tier, r.tickets);
      gold += r.gold * tier;
      ch.gold += r.gold * tier;
    }
    else if (village.addGift(ch, r.tier)) gifts++;
    else break;
    app.claimed.push(r.id);
    app.claimedAt[r.id] = now;
    got++;
  }
  await store.saveClaimed(ch, giftState());
  const parts = [gifts ? `${gifts} 個獎勵禮包（到倉庫開啟）` : '', tickets ? `${tickets} 張${TICKET.names[tier - 1]}` : '', gold ? `${gold}G` : ''].filter(Boolean).join('、');
  villageMessage(got === pending.length ? `領取了 ${parts}` : `背包已滿，領取了 ${got}／${pending.length} 筆：${parts}`, got < pending.length);
  renderVillage();
}

/**
 * 重鑄裝備：扣除材料後並列原本與新的結果，讓玩家選擇保留、換成新的或再重鑄一次。每次扣除後立即存檔。
 * @param {object} ch 角色（會被修改）。
 * @param {string} id 裝備 id。
 * @returns {Promise<{ok: boolean, message: string}>} 結果。
 */
async function openReforge(ch, id) {
  for (;;) {
    const r = village.reforge(ch, id, Math.random);
    if (!r.ok) return r;
    await store.saveProgress(ch);
    const c = reforgeCost(r.item);
    const again = village.stoneCount(ch, 'enhance') >= c.stones && ch.gold >= c.gold;
    const act = await openModal({
      title: '重鑄結果',
      html: `<div class="gear-vs">${gearCard(r.item, '原本')}${gearCard(r.next, '重鑄後')}</div><p class="muted small">持有強化石 ${village.stoneCount(ch, 'enhance')} 顆、${ch.gold}G。</p>`,
      actions: [
        { label: '保留原本', value: 'keep' },
        ...(again ? [{ label: `再重鑄（${c.gold}G）`, value: 'again' }] : []),
        { label: '換成新的', value: 'use', className: 'primary' },
      ],
      dismissValue: 'keep',
      className: 'sheet gear',
    });
    if (act === 'use') return village.applyReforge(ch, r.next);
    if (act !== 'again') return { ok: true, message: `保留原本的${r.item.name}` };
  }
}

/**
 * 用製作書合成：先選品質（材料不足或金幣不足的格子停用），武器再選類型，成功後顯示新裝備。
 * @param {object} ch 角色。
 * @param {string} slot 製作書的部位。
 * @returns {Promise<{ok: boolean, message: string} | null>} 合成結果；取消時為 null。
 */
async function openCraft(ch, slot) {
  const have = (ch.books && ch.books[slot]) || 0;
  if (!have) {
    await openModal({ title: village.bookName(slot), html: `<p>還沒有${village.bookName(slot)}。打怪、開寶箱有機會掉落，商店也會陳列製作書。</p>`, actions: [{ label: '知道了', value: null, className: 'primary' }] });
    return null;
  }
  const tiers = MATERIALS.map((m, t) => {
    const c = village.craftCost(ch, t);
    const own = (ch.mats && ch.mats[c.mat]) || 0;
    const ok = own >= c.n && ch.gold >= c.gold;
    return {
      label: `<img src="${iconUrl(m.key)}" alt=""><span class="rarity r${t}">${RARITIES[t].name}</span><small class="gem-label">${m.name}<br>${own}／${c.n}<br>${c.gold}G</small>`,
      value: t, className: `inv-cell craft-tier r${t}`, disabled: !ok,
    };
  });
  const tier = await openModal({ title: `${village.bookName(slot)} ×${have}`, html: '<p class="muted small">選擇品質（決定裝備的稀有度）：</p>', menu: tiers, menuClass: 'menu-grid', actions: [{ label: '取消', value: null }] });
  if (tier === null || tier === undefined) return null;
  let type;
  if (slot === 'weapon') {
    // 武器製作書：選擇武器類型（單手或雙手）。
    type = await openModal({
      title: '選擇武器類型',
      menu: CLASSES[ch.cls].weapon.map((t) => ({
        label: `<img src="${iconUrl(itemIconName({ slot: 'weapon', type: t }))}" alt=""><b>${t}</b><small class="gem-label">${WEAPON_HANDS[t] === 2 ? '雙手・攻擊較高' : '單手・可拿盾牌'}</small>`,
        value: t, className: `inv-cell craft-tier r${tier}`,
      })),
      menuClass: 'menu-grid',
      actions: [{ label: '取消', value: null }],
    });
    if (!type) return null;
  }
  const r = village.craftItem(ch, slot, Number(tier), Math.random, type);
  if (r.ok) await openModal({ title: '合成成功！', html: `${gearVersus(ch, r.item, r.item.slot === 'accessory' ? ['acc1', 'acc2'] : [village.slotFor(ch, r.item)])}<p class="muted small">已放進背包。</p>`, actions: [{ label: '好', value: null, className: 'primary' }], className: 'sheet gear' });
  return r;
}

/**
 * 選擇要鑲嵌的寶石（對話框列出寶石袋中的寶石）。
 * @param {object} ch 角色。
 * @param {string} id 裝備 id。
 * @returns {Promise<string | null>} 寶石代碼；取消時為 null。
 */
async function pickGem(ch, id) {
  const found = village.findItem(ch, id);
  if (!found) return null;
  const menu = ownedGems(ch).map(([key, n]) => {
    const g = parseGem(key);
    const d = GEMS[g.kind];
    return {
      label: `${gemIconImg(key)}<b class="cell-tier">${d.active ? '主' : TIER_MARK[g.tier - 1]}</b><b class="cell-count">${n}</b><small class="gem-label">${d.active ? d.label : `${d.stat} +${d.values[g.tier - 1]}%`}</small>`,
      value: key,
      className: 'gem-cell',
      style: `--gem:${d.color}`,
    };
  });
  if (!menu.length) return null;
  return openModal({ title: `鑲嵌到 ${esc(found.item.name)}`, html: '<p class="muted small">選擇要鑲嵌的寶石：</p>', menu, menuClass: 'menu-grid', actions: [{ label: '取消', value: null }] });
}

// ---------- 探險 ----------

/**
 * 出發前檢查藥水：回復藥水或淨化藥水沒有帶滿時，詢問要不要補齊（已補齊、或設定中關閉「出發前提醒補藥水」時直接通過）。
 * 勾選「不再提醒」會關閉這個設定（可在設定中重新開啟）。
 * @param {object} ch 角色（補齊時會被修改並存檔）。
 * @returns {Promise<boolean>} 繼續出發為 true；按取消為 false。
 */
async function offerRefill(ch) {
  // 第一趟直接出發：新角色已經有藥水，不讓新玩家在進地城前多看一個對話框。
  if (isFirstRun(ch)) return true;
  const need = village.refillNeed(ch);
  if ((!need.potions && !need.cures) || !app.settings.refillPrompt) return true;
  const rows = [
    need.potions ? `<li>回復藥水 ${ch.potions}／${LIMITS.potions}（缺 ${need.potions} 瓶，${need.potions * LIMITS.potionPrice}G）</li>` : '',
    need.cures ? `<li>淨化藥水 ${ch.cures || 0}／${LIMITS.cures}（缺 ${need.cures} 瓶，${need.cures * LIMITS.curePrice}G）</li>` : '',
  ].join('');
  const short = ch.gold < need.cost;
  // 連一瓶都買不起時不顯示「補齊」。
  const canBuy = (need.potions && ch.gold >= LIMITS.potionPrice) || (need.cures && ch.gold >= LIMITS.curePrice);
  const note = !canBuy ? '，金幣不足，無法補充' : short ? '，不夠全部補齊，會先買回復藥水、買到金幣用完為止' : '';
  const act = await openModal({
    title: '藥水沒有帶滿',
    html: `<p>每趟最多攜帶回復藥水 ${LIMITS.potions} 瓶、淨化藥水 ${LIMITS.cures} 瓶，要先補齊嗎？</p><ul>${rows}</ul><p class="muted small">持有金幣 ${ch.gold}G${note}。</p><label class="check-row"><input type="checkbox" id="refill-mute"> 不再提醒（可在「設定」重新開啟）</label>`,
    actions: [
      { label: '取消', value: null },
      { label: '直接出發', value: 'go', className: canBuy ? '' : 'primary' },
      ...(canBuy ? [{ label: `補齊並出發（${short ? '盡量補' : `${need.cost}G`}）`, value: 'refill', className: 'primary' }] : []),
    ],
    dismissValue: null,
  });
  // 對話框關閉後內容仍在，直接讀取勾選狀態。
  if ($('refill-mute') && $('refill-mute').checked) {
    app.settings.refillPrompt = false;
    store.saveSettings(app.settings);
  }
  if (!act) return false;
  if (act === 'refill') await refill(ch);
  return true;
}

/**
 * 補齊藥水並存檔，進入地城後在畫面上顯示補了多少（金幣不足時說明只補了部分）。
 * @param {object} ch 角色（會被修改）。
 * @returns {Promise<void>}
 */
async function refill(ch) {
  const r = village.refillPotions(ch);
  await store.saveProgress(ch);
  toast(r.message);
}

/**
 * 「技能還沒用」的說明卡：出發前的提醒與倒下的結算共用。
 * @param {NonNullable<ReturnType<typeof skillHint>>} hint 還沒用的技能點與技能。
 * @returns {string} HTML。
 */
function skillHintHtml(hint) {
  const rows = [
    hint.points ? `<b>還有 ${hint.points} 點技能點沒用</b><p>用來升級技能，打怪會更快，也更不容易倒下。</p>` : '',
    hint.idle.length ? `<b>「${hint.idle.map((id) => skills.SKILLS[id].name).join('」「')}」還沒裝上</b><p>裝到技能欄，在地城裡才按得到。</p>` : '',
  ].join('');
  return `<div class="skill-hint"><img src="${iconUrl('skillbook')}" alt=""><div>${rows}</div></div>`;
}

/**
 * 出發前提醒還沒用的技能點與沒裝備的技能；同一批只提醒一次（先存檔再顯示，重新整理也不會重複）。
 * 藥水也沒帶滿時，在同一個視窗用勾選框一起處理，不再另外跳出補藥水的視窗。
 * @param {object} ch 角色（會記下已提醒）。
 * @param {string} key 要出發的關卡（「區域:深度」）。
 * @param {number} spend 出發時買入場卷要先花掉的金幣。
 * @returns {Promise<'ask' | 'refill' | 'skip' | null>} 繼續出發時為藥水的處理方式：ask 沒有提醒，照常詢問；refill 直接補齊；skip 不補。不出發（去看技能或關閉）時為 null。
 */
async function remindSkills(ch, key, spend) {
  const hint = departHint(ch);
  if (!hint) return 'ask';
  markHinted(ch);
  await store.saveProgress(ch);
  const need = village.refillNeed(ch);
  const gold = ch.gold - spend;
  const canBuy = (need.potions && gold >= LIMITS.potionPrice) || (need.cures && gold >= LIMITS.curePrice);
  const potions = app.settings.refillPrompt && canBuy
    ? `<label class="check-row tall"><input type="checkbox" id="hint-refill"> 藥水還缺 ${need.potions + need.cures} 瓶，出發時順便補（${gold < need.cost ? '盡量補' : `${need.cost}G`}）</label>` : '';
  const act = await openModal({
    title: '出發前，先看看技能！',
    html: `${skillHintHtml(hint)}${potions}`,
    actions: [{ label: '直接出發', value: 'go' }, { label: '去看技能', value: 'skill', className: 'primary' }],
  });
  if (act === 'skill') goSkills(key, hint.tab);
  if (act !== 'go') return null;
  return potions && $('hint-refill').checked ? 'refill' : 'skip';
}

/**
 * 由提醒前往技能分頁，並記住看完要回去的關卡。
 * @param {string} key 關卡（「區域:深度」）。
 * @param {'active' | 'passive'} tab 先看哪個子頁。
 */
function goSkills(key, tab) {
  app.skillTrip = key;
  app.skillTab = tab;
  app.tab = 'skill';
  renderVillage();
  window.scrollTo(0, 0);
  els.villagePanel.scrollTop = 0;
}

/**
 * 離開技能分頁，回到地城分頁的那個區域（接著由呼叫者打開關卡視窗）。
 * @param {string} key 關卡（「區域:深度」）。
 */
function leaveSkills(key) {
  app.skillTrip = null;
  app.tab = 'gate';
  app.gateArea = key.split(':')[0];
  renderVillage();
}

/**
 * 由提醒來到技能分頁時，最上方的操作說明與「回去出發」按鈕。
 * @param {object} ch 角色。
 * @returns {string} HTML。
 */
function skillTripHtml(ch) {
  const hint = skillHint(ch);
  const [area, depth] = app.skillTrip.split(':');
  const empty = ch.skills.slots.findIndex((id) => !id) + 1;
  const guide = !hint ? '技能都準備好了，出發吧！'
    : hint.idle.length ? `點「${skills.SKILLS[hint.idle[0]].name}」，再按「裝到技能 ${empty}」。`
      : `點有 ▲ 的技能，再按「${hint.tab === 'passive' ? '學習」或「升級' : '升級'}」。想選哪個都可以！`;
  return `<div class="skill-trip"><p>${guide}</p><button type="button" data-skill-back="1">回去出發<small>${AREAS[area].name}${depth === 'evo' ? '進化 Boss' : ` 深度 ${depth}`}</small></button></div>`;
}

/**
 * 開始新的探險。
 * @param {string} area 區域代碼。
 * @param {number} depth 深度。
 * @param {boolean} [evo=false] 是否為進化 Boss 挑戰（區域地圖的第 6 關，直接進 Boss 層）。
 * @param {'ask' | 'refill' | 'skip'} [potions='ask'] 藥水沒帶滿時：詢問、直接補齊，或不補（見 remindSkills）。
 */
async function startRun(area, depth, evo = false, potions = 'ask') {
  const ch = currentChar();
  if (!ch || app.run) return;
  if (potions === 'refill') await refill(ch);
  else if (potions === 'ask' && !(await offerRefill(ch))) return;
  const ticket = village.useTicket(ch, area);
  if (!ticket.ok) {
    villageMessage(ticket.message, true);
    return;
  }
  const carry = village.packForRun(ch);
  const seed = (Math.floor(Math.random() * 0x7fffffff) ^ Date.now()) >>> 0;
  // 出發前吃的料理：只對這一趟有效。
  const meal = home.takeMeal(ch);
  const world = new World(ch, { area, depth, seed, potions: carry.potions, scroll: carry.scroll, cures: carry.cures, meal, evo, codex: app.codex });
  store.recordStart(area, depth);
  enterWorld(world, ch, false);
  await saveRun();
}

/** 繼續進行中的探險（由暫停畫面開始）。 */
function continueRun() {
  if (!app.run) return;
  const ch = app.chars.get(app.run.charId);
  if (!ch) return;
  app.current = ch.id;
  store.saveMeta(ch.id);
  const world = World.restore(ch, app.run.snap, Math.random, app.codex);
  enterWorld(world, ch, true);
}

/**
 * 進入地城畫面。
 * @param {World} world 探險。
 * @param {object} ch 角色。
 * @param {boolean} paused 是否先停在暫停畫面。
 */
function enterWorld(world, ch, paused) {
  app.world = world;
  world.aimAssist = app.settings.aimAssist;
  world.autoGem = app.settings.autoGem;
  app.ending = false;
  app.transition = false;
  app.saveTimer = 0;
  app.hudCache = {};
  resetInput();
  showScreen('game');
  document.body.classList.toggle('tap-move', app.settings.tapMove);
  if (!app.renderer) app.renderer = new Renderer(els.canvas, els.minimap);
  app.renderer.shakeOn = app.settings.shake && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  app.renderer.floorCache = null;
  app.renderer.quizK = 0;
  app.renderer.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('minimap-frame').hidden = !app.settings.minimap;
  $('hud-avatar').src = heroDataUrl(ch.cls, 3);
  requestAnimationFrame(() => {
    app.renderer.resize();
    app.renderer.draw(world, 0);
    updateHud(true);
  });
  // 上次離開時題目還沒作答：重新顯示同一題。
  hideQuiz();
  if (world.brk && world.brk.asking) openQuiz();
  // 翻開祭壇的書後離開：接著同一題或同一組祝福。
  if (world.altar.open >= 0) openAltarCard();
  // 書讀到一半離開：接著同一本、同一個階段。
  if (world.books.open) openBookCard();
  // 機關房的預測還沒回答：接著同一題。
  if (world.elem && world.elem.ask) openElementCard('ask');
  loadStudyBank();
  loadExamBanks();
  app.tutorial = needTutorial(world, app.tipsSeen) ? createTutorial(world) : null;
  renderTutorial();
  if (paused) pauseGame();
  else resumeGame();
}

/** 顯示目前的教學步驟並標示對應的按鈕；沒有教學時收起。 */
function renderTutorial() {
  document.querySelectorAll('.tut-focus').forEach((el) => el.classList.remove('tut-focus'));
  const step = app.tutorial && TUTORIAL_STEPS[app.tutorial.step];
  $('tutorial').hidden = !step;
  if (!step) return;
  // 有滑鼠的裝置（電腦）顯示鍵盤操作，手機與平板顯示觸控操作。
  const text = matchMedia('(hover: hover) and (pointer: fine)').matches ? step.keys : (app.settings.tapMove && step.tap) || step.touch;
  $('tutorial-title').textContent = `教學 ${app.tutorial.step + 1}／${TUTORIAL_STEPS.length}　${step.title}`;
  $('tutorial-text').textContent = text;
  const target = $(step.focus);
  if (target && !(step.id === 'move' && app.settings.tapMove)) target.classList.add('tut-focus');
}

/** 結束教學並記為已看過（所有角色共用；設定的「重新顯示新手提示」會一起重設）。 */
function endTutorial() {
  app.tutorial = null;
  if (!app.tipsSeen.includes(TUTORIAL_ID)) app.tipsSeen.push(TUTORIAL_ID);
  store.saveTips(app.tipsSeen);
  renderTutorial();
}

/** 依探險狀態推進教學；完成最後一步時顯示鼓勵並收起。 */
function stepTutorial() {
  if (!app.tutorial || !updateTutorial(app.tutorial, app.world)) return;
  if (app.tutorial.step < TUTORIAL_STEPS.length) {
    renderTutorial();
    return;
  }
  endTutorial();
  toast('做得好！找到樓梯往下走吧');
}

/**
 * 儲存目前的探險與角色。
 * @returns {Promise<void>}
 */
async function saveRun() {
  const w = app.world;
  if (!w || app.ending) return;
  app.run = { charId: w.ch.id, snap: w.snapshot() };
  await store.saveProgress(w.ch, app.run, app.codex);
}

/** 開始繪製迴圈。 */
function startLoop() {
  if (app.running) return;
  app.running = true;
  app.lastTs = 0;
  app.acc = 0;
  app.raf = requestAnimationFrame(frame);
}

/** 停止繪製迴圈。 */
function stopLoop() {
  app.running = false;
  cancelAnimationFrame(app.raf);
}

/**
 * 每一幀：以固定時間步更新遊戲邏輯，再繪製畫面。省電模式時只以 30 fps 執行。
 * @param {number} ts 時間戳記（毫秒）。
 */
function frame(ts) {
  if (!app.running) return;
  app.raf = requestAnimationFrame(frame);
  if (app.settings.saver && app.lastTs && ts - app.lastTs < 1000 / 30 - 4) return;
  const dt = app.lastTs ? Math.min(0.1, (ts - app.lastTs) / 1000) : STEP;
  app.lastTs = ts;
  const w = app.world;
  // 題目卡開著時世界停住，只繼續畫面。
  if (!app.transition && !app.quiz) {
    app.acc += dt;
    while (app.acc >= STEP && app.running && !app.transition && !app.quiz) {
      app.acc -= STEP;
      w.update(STEP, readInput());
      stepTutorial();
      app.input.dodge = false;
      app.input.potion = false;
      app.input.cure = false;
      app.input.skill = [false, false, false, false];
      app.input.gem = [false, false];
      handleEvents();
    }
    app.saveTimer += dt;
    if (app.saveTimer >= AUTOSAVE && app.running) {
      app.saveTimer = 0;
      saveRun();
    }
  }
  if (app.screen === 'game') {
    app.renderer.draw(w, dt);
    updateHud(false);
  }
}

/**
 * 處理遊戲事件：升級、拾取、受傷、下樓、勝利、倒下、回城。
 */
function handleEvents() {
  const w = app.world;
  const events = w.events.splice(0);
  for (const e of events) {
    if (e.type === 'hurt') {
      els.hurtFlash.classList.remove('on');
      void els.hurtFlash.offsetWidth;
      els.hurtFlash.classList.add('on');
      app.renderer.shake(2, 0.15);
      buzz(25);
    } else if (e.type === 'levelup') {
      const g = CLASSES[w.ch.cls].growth;
      toast(`LEVEL UP！Lv.${e.level}　HP +${g.hp}・攻擊 +${g.atk}・防禦 +${g.def}`);
      saveRun();
    } else if (e.type === 'item') {
      toast(`取得 ${RARITIES[e.item.rarity].name}・${e.item.name}`, `r${e.item.rarity}`);
      saveRun();
    } else if (e.type === 'skill') {
      if (e.kind === 'slam') app.renderer.shake(3, 0.3);
      buzz(12);
    } else if (e.type === 'codex') {
      toast(`研究冊可以讀新的一頁：${MONSTERS[e.monster].name}`);
    } else if (e.type === 'message') {
      toast(e.text);
    } else if (e.type === 'status') {
      const tips = { poison: '中毒了！', sleep: '睡著了！被攻擊 3 次會醒來', stun: '暈眩了！暫時不能行動' };
      toast(`${tips[e.kind]}${w.player.cures > 0 ? '（淨化藥水可以解除）' : ''}`, 'status-toast');
      buzz(30);
    } else if (e.type === 'gem') {
      toast(e.gift ? `Lv.${e.gift} 獎勵：${e.name}` : `取得 ${e.name}`, 'gem-toast');
      saveRun();
    } else if (e.type === 'active') {
      buzz(15);
    } else if (e.type === 'read') {
      buzz(15);
      // 這次看破剛好打出破綻時，提示等題目卡收起後再顯示，避免兩句疊在一起。
      if (!w.brk.asking) showHintOnce('read');
    } else if (e.type === 'break') {
      app.renderer.shake(3, 0.3);
      buzz(30);
      openQuiz();
    } else if (e.type === 'boss-bar') {
      app.renderer.shake(2, 0.25);
      buzz(25);
    } else if (e.type === 'break-strike') {
      app.renderer.shake(5, 0.4);
      buzz(50);
    } else if (e.type === 'elem-ask') {
      openElementCard('ask');
    } else if (e.type.startsWith('elem-')) {
      elementEvent(e);
    } else if (e.type === 'boss-heal-start') {
      toast(`${e.name} 開始回復！快攻擊打斷它`);
    } else if (e.type === 'boss-heal-break') {
      toast(`打斷了 ${e.name} 的回復！`);
      app.renderer.shake(2, 0.2);
    } else if (e.type === 'boss-heal') {
      toast(`${e.name} 回復了 ${e.amount} HP`);
    } else if (e.type === 'phase2') {
      toast(`${e.name} 發怒了！`);
      app.renderer.shake(3, 0.4);
    } else if (e.type === 'enrage') {
      toast(`${e.name} 狂暴了！出招變快`);
      app.renderer.shake(4, 0.5);
    } else if (e.type === 'boss-evolved') {
      toast(`${e.name || 'Boss'} 復活了！`);
      app.renderer.shake(4, 0.5);
      buzz(40);
    } else if (e.type === 'boss-defeated') {
      toast(`擊敗 ${e.name}！走進傳送點回村莊`);
      app.renderer.shake(4, 0.6);
      saveRun();
    } else if (e.type === 'stairs') {
      changeFloor();
    } else if (e.type === 'dead') {
      endRun('dead');
      return;
    } else if (e.type === 'victory') {
      endRun('victory');
      return;
    } else if (e.type === 'recall') {
      endRun('recall');
      return;
    }
  }
  // 第一次走進元素機關房：先說明玩法與安全提醒。
  if (!app.quiz && !app.transition && !app.tipsSeen.includes(ELEMENT_TIP.id) && inElementRoom(w)) openElementCard('tip');
}

/** 下樓：淡出、產生下一層、淡入，並存檔。 */
function changeFloor() {
  app.transition = true;
  els.fade.classList.add('on');
  setTimeout(() => {
    const w = app.world;
    if (!w || app.ending) return;
    w.nextFloor();
    app.renderer.floorCache = null;
    app.transition = false;
    app.acc = 0;
    els.fade.classList.remove('on');
    toast(w.floorIndex >= FLOORS ? 'Boss 層！看到紅色範圍就快閃開' : `第 ${w.floorIndex + 1} 層`);
    saveRun();
  }, 280);
}

/**
 * 結束探險並顯示結算畫面。
 * @param {'victory' | 'dead' | 'recall' | 'abandon'} result 結果。
 */
async function endRun(result) {
  if (app.ending) return;
  stopLoop();
  const w = app.world;
  await finishRun(w, w.ch, result, { silent: false });
}

/**
 * 結算探險、更新統計與存檔，並顯示結算畫面。
 * @param {World} w 探險。
 * @param {object} ch 角色。
 * @param {'victory' | 'dead' | 'recall' | 'abandon'} result 結果。
 * @param {{silent: boolean}} opts silent 時不顯示結算畫面（例如在首頁放棄另一個角色的探險）。
 * @returns {Promise<string | undefined>} silent 時為自動撿起的摘要（沒有時為空字串）。
 */
async function finishRun(w, ch, result, { silent }) {
  app.ending = true;
  hideQuiz();
  const r = village.settleRun(ch, w, result);
  const swept = sweptText(w.swept);
  const { newRecord } = store.recordEnd(r.area, { result: result === 'abandon' ? 'dead' : result, ms: r.ms, kills: r.kills, potionsUsed: r.potionsUsed });
  village.refreshShop(ch, Math.random);
  // 回到村莊：決定這次要不要問研究冊的題目（替另一個角色放棄探險時不算回村）。
  if (!silent) returnHome(app.codex, Math.random);
  app.run = null;
  app.world = null;
  await store.saveProgress(ch, null, app.codex);
  if (silent) return swept;
  const title = { victory: '探險成功！', dead: '倒下了…', recall: '使用回城卷軸', abandon: '放棄探險' }[result];
  const items = lootHtml(ch, r.items, r.gems);
  // 倒下時若還有技能沒用，在結算畫面最上方提醒（不另外跳視窗）；同樣內容的新手提示就不再出現。
  const hint = result === 'dead' ? skillHint(ch) : null;
  if (hint) {
    for (const [id, on] of [['skillpt', hint.points], ['newskill', hint.idle.length]]) if (on && !app.tipsSeen.includes(id)) app.tipsSeen.push(id);
    store.saveTips(app.tipsSeen);
  }
  const won = result === 'victory';
  /** 一格數字：名稱與內容。 */
  const tile = (name, value) => `<span><small>${name}</small><b>${value}</b></span>`;
  const place = `${AREAS[r.area].name} ${r.evo ? '進化 Boss 挑戰' : `深度 ${r.depth}`}`;
  const clears = won ? `<small>第 ${r.clears} 次${r.evo ? '打倒' : `破關${r.evolved ? '・進化 Boss' : ''}`}</small>` : '';
  const html = `${hint ? skillHintHtml(hint) : ''}<div class="end-head"><img src="img/guild/${won ? 'win' : 'rest'}.webp" alt=""><div><b>${place}</b>${clears}${newRecord ? '<span class="record-badge">最快擊敗紀錄！</span>' : ''}</div></div>
    <div class="end-tiles">${tile('耗時', formatTime(r.ms))}${tile('擊倒數', r.kills)}${tile('受到傷害', r.damageTaken)}${tile('經驗值', `+${r.xp}`)}${tile('金幣', `+${r.gold}G`)}${r.stones && (r.stones.enhance || r.stones.upgrade) ? tile('強化／升級石', `+${r.stones.enhance || 0}／+${r.stones.upgrade || 0}`) : ''}</div>
    ${r.levels ? `<p class="end-note good">升了 ${r.levels} 級！</p>` : ''}${r.goldLost ? `<p class="end-note">倒下失去 ${r.goldLost}G</p>` : ''}
    ${r.unlocks.length ? `<p class="end-note good">解鎖：${r.unlocks.join('、')}</p>` : ''}
    ${swept ? `<p class="end-note" id="swept">${esc(swept)}</p>` : ''}
    ${items}${foundHtml(w)}${reviewHtml(w)}`;
  const closed = openModal({ title, html, actions: [...(hint ? [{ label: '去看技能', value: 'skill' }] : []), { label: '回村莊', value: true, className: 'primary' }], dismissValue: true, className: won ? 'end win' : 'end' });
  if (swept) flySwept(w.swept);
  const act = await closed;
  app.ending = false;
  app.current = ch.id;
  app.skillTrip = null;
  app.tab = r.items.length ? 'bag' : 'gate';
  showScreen('village');
  if (act === 'skill') {
    // 這次先看技能：研究冊的題目留在研究冊裡回答。
    laterCodex();
    goSkills(`${r.area}:${r.evo ? 'evo' : r.depth}`, hint.tab);
    return;
  }
  renderVillage();
}

/**
 * 結算的掉落清單：每件裝備一列，點開看屬性與穿上後的變化；寶石同種合併。
 * @param {object} ch 角色。
 * @param {object[]} items 取得的裝備。
 * @param {string[]} gems 取得的寶石。
 * @returns {string} HTML。
 */
function lootHtml(ch, items, gems) {
  const counts = new Map();
  for (const g of gems) counts.set(g, (counts.get(g) || 0) + 1);
  // 稀有的排前面，不用捲動就先看到最好的。
  const rows = [...items].sort((a, b) => b.rarity - a.rarity).map((it) => `<details class="loot-row r${it.rarity}"><summary>${gearCell(it)}<span><b class="item-name r${it.rarity}">${esc(it.name)}${it.enhance ? ` +${it.enhance}` : ''}</b><small><span class="rarity r${it.rarity}">${RARITIES[it.rarity].name}</span> Lv.${it.level}</small></span></summary>
    <p>${ITEM_SLOTS[it.slot]}・${describeStats(it)}${it.status ? `・${statusText(it.status)}` : ''}</p>${village.canWield(ch, it) ? diffHtml(ch, it, gearAdvisor(ch)(it).slot) : `<p class="muted">${village.weaponOwner(it)}用</p>`}</details>`);
  const stones = [...counts].map(([g, n]) => `<span class="loot-chip">${gemIconImg(g)}${gemName(g)} ×${n}</span>`);
  return `<h3>取得的裝備 <small class="muted">${items.length ? `${items.length} 件・點開看屬性` : ''}</small></h3>${rows.length ? `<div class="loot-rows">${rows.join('')}</div>` : '<p class="muted">這趟沒有取得裝備。</p>'}${stones.length ? `<h3>取得的寶石</h3><div class="loot-chips">${stones.join('')}</div>` : ''}`;
}

/**
 * 自動撿起的吸取效果：掉落物的圖示從原本在畫面上的位置飛進結算畫面的摘要。
 * 只是裝飾，不擋點按、不延後結算；系統設定減少動態效果時不播放。
 * @param {Array<{it: object}>} list World.swept。
 */
function flySwept(list) {
  const line = $('swept');
  if (!line || !line.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const view = els.canvas.getBoundingClientRect();
  const goal = line.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'sweep-layer';
  layer.setAttribute('aria-hidden', 'true');
  list.slice(0, SWEEP_MAX).forEach(({ it }, k) => {
    const at = app.renderer.worldToScreen(it.x, it.y);
    // 在畫面外的掉落物從畫面邊緣飛入。
    const x = view.left + Math.max(0, Math.min(view.width, at.x));
    const y = view.top + Math.max(0, Math.min(view.height, at.y));
    const img = document.createElement('img');
    img.src = iconUrl(pickupIconName(it));
    img.alt = '';
    layer.appendChild(img);
    img.animate([
      { transform: `translate(${x}px, ${y}px) scale(1)`, opacity: 1 },
      { transform: `translate(${goal.left + goal.width / 2}px, ${goal.top + goal.height / 2}px) scale(0.4)`, opacity: 0.6 },
    ], { duration: SWEEP_MS, delay: k * 12, easing: 'ease-in', fill: 'both' });
  });
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), SWEEP_MS + SWEEP_MAX * 12);
}

/**
 * 寶石清單的摘要，例如「普通的紅寶石 ×2、月光石」。
 * @param {string[]} gems 寶石代碼。
 * @returns {string} 摘要。
 */
function gemSummary(gems) {
  const count = new Map();
  for (const key of gems) count.set(key, (count.get(key) || 0) + 1);
  return [...count].map(([key, n]) => `${gemName(key)}${n > 1 ? ` ×${n}` : ''}`).join('、');
}

/** 暫停：停止迴圈、遮住畫面並存檔。 */
function pauseGame() {
  if (app.screen !== 'game' || !app.world || app.ending) return;
  stopLoop();
  resetInput();
  els.pauseCover.hidden = false;
  $('scroll-btn').disabled = app.world.player.scroll <= 0 || app.world.bossDefeated;
  $('scroll-btn').innerHTML = `<img class="gi" src="${iconUrl('key')}" alt="">${app.world.player.scroll > 0 ? '<span>使用回城卷軸<small>帶著全部所得回村</small></span>' : '沒有回城卷軸'}`;
  saveRun();
}

/** 繼續遊戲。 */
function resumeGame() {
  if (app.screen !== 'game' || !app.world) return;
  els.pauseCover.hidden = true;
  startLoop();
}

/** 使用回城卷軸。 */
async function useScroll() {
  const w = app.world;
  if (!w) return;
  if (w.player.scroll <= 0) {
    toast('沒有回城卷軸（可在村莊的商店購買）');
    return;
  }
  if (w.bossDefeated) {
    toast('已擊敗 Boss，走進傳送點即可回村莊');
    return;
  }
  // 確認期間停止遊戲迴圈，避免在對話框開著時被攻擊。
  const wasRunning = app.running;
  stopLoop();
  resetInput();
  const ok = await confirmDialog('使用回城卷軸', '帶著本趟的全部所得返回村莊？', '回城');
  if (ok && w.useScroll()) {
    els.pauseCover.hidden = true;
    handleEvents();
  } else if (wasRunning && els.pauseCover.hidden) {
    startLoop();
  }
}

/** 放棄探險（等同倒下）。 */
async function abandonRun() {
  if (!app.world || !(await confirmDialog('放棄探險', '放棄這一趟探險嗎？經驗值與裝備保留，但會失去一半本趟撿到的金幣。', '放棄'))) return;
  els.pauseCover.hidden = true;
  endRun('abandon');
}

/**
 * 顯示短訊息（遊戲畫面上方）。
 * @param {string} text 訊息。
 * @param {string} [cls] 額外的 class（稀有度顏色）。
 */
function toast(text, cls = '') {
  if (performance.now() < app.hintUntil) return;
  els.toast.textContent = text;
  els.toast.className = `toast show ${cls}`;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    els.toast.className = 'toast';
  }, TOAST_MS);
}

/**
 * 顯示一次性的操作提示（每種只顯示一次，所有角色共用；設定的「重新顯示新手提示」會一起重設）。
 * @param {'read'} key 提示。
 */
function showHintOnce(key) {
  const tip = BREAK_TIPS[key];
  if (app.tipsSeen.includes(tip.id)) return;
  app.tipsSeen.push(tip.id);
  store.saveTips(app.tipsSeen);
  showHint(tip.text);
}

/**
 * 顯示停留較久的說明，這段時間不會被其他短訊息蓋掉。
 * @param {string} text 說明。
 */
function showHint(text) {
  app.hintUntil = 0;
  toast(text, 'hint');
  clearTimeout(app.toastTimer);
  app.hintUntil = performance.now() + HINT_MS;
  app.toastTimer = setTimeout(() => {
    els.toast.className = 'toast';
  }, HINT_MS);
}

// ---------- 題目卡 ----------

/** 打開題目卡：第一次先選題目等級，之後直接出題。世界在作答前不會推進。 */
function openQuiz() {
  resetInput();
  app.quiz = { phase: 'level', ready: 0, picked: -1, tip: !app.tipsSeen.includes(BREAK_TIPS.open.id) };
  if (app.quiz.tip) {
    app.tipsSeen.push(BREAK_TIPS.open.id);
    store.saveTips(app.tipsSeen);
  }
  $('quiz').hidden = false;
  app.renderer.quizView = true;
  // 收起畫面上的短訊息，不和題目卡重疊。
  app.hintUntil = 0;
  els.toast.className = 'toast';
  if (app.settings.quizLevel) askQuiz();
  else {
    renderQuiz();
    saveRun();
  }
}

/** 出題（沿用存檔中還沒作答的同一題；改過題目等級時換一題），並立即存檔。 */
function askQuiz() {
  const b = app.world.brk;
  const level = app.settings.quizLevel;
  if (!b.question || (b.question.kind === 'math' && b.question.level !== level)) {
    // 每個 Boss 的三題最多換一題評量錯題；剛選完題目等級時先出那個等級的題目。
    const exam = !b.question && !b.exam && app.quiz.picked !== LEVEL_PICKED ? takeExamWrong(app.world, 3 + b.total) : null;
    if (exam) b.exam = true;
    b.question = exam || makeQuestion({ level, words: store.loadLearnedWords(), used: b.used });
    b.used.push(b.question.key);
  }
  app.quiz.phase = 'ask';
  app.quiz.question = b.question;
  renderQuiz();
  saveRun();
}

/**
 * 顯示題目卡目前的階段（level 選等級、ask 作答、result 看結果），並重新開始防誤觸計時。
 */
function renderQuiz() {
  const { phase, question: q, picked, tip } = app.quiz;
  app.quiz.ready = performance.now() + QUIZ_GUARD_MS;
  const right = phase === 'result' && picked === q.answer;
  const exam = phase !== 'level' && q.kind === 'exam';
  const title = phase === 'level' ? '選擇題目等級' : phase === 'ask' ? '破綻！答對就能重擊' : right ? '答對了！弱點重擊！' : picked < 0 ? '跳過了，看看答案' : exam ? '差一點！看看解說' : '差一點！看看答案';
  $('quiz-title').textContent = title;
  $('quiz-note').textContent = tip && phase !== 'result' ? BREAK_TIPS.open.text : phase === 'ask' && picked === LEVEL_PICKED ? '題目等級之後可以在首頁的「設定」更改' : phase === 'ask' ? `第 ${app.world.brk.bar + 1} 條血的題目${q.kind === 'word' ? '：這個英文單字是什麼意思？' : ''}` : '';
  $('quiz-prompt').textContent = phase === 'level' ? '' : phase === 'result' && q.kind === 'math' ? q.prompt.replace('？', q.options[q.answer]) : q.prompt;
  const box = $('quiz-options');
  box.innerHTML = '';
  box.className = `quiz-options${phase === 'level' ? ' levels' : q.kind === 'word' ? ' words' : ''}`;
  $('quiz-prompt').classList.remove('study');
  $('quiz-explain').textContent = '';
  if (exam) renderExam(q, phase === 'result' && !right);
  const labels = phase === 'level' ? levelLabels() : exam ? examLabels(q) : q.options.map(esc);
  labels.forEach((label, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = label;
    if (phase === 'result') {
      b.disabled = true;
      if (k === q.answer) b.className = 'right';
      else if (k === picked) b.className = 'wrong';
    }
    b.addEventListener('click', () => pickQuiz(k));
    box.appendChild(b);
  });
  $('quiz-result').textContent = phase === 'result' && !right && !exam ? `正確答案：${q.kind === 'word' ? `${q.prompt} ＝ ` : ''}${q.options[q.answer]}` : '';
  const next = $('quiz-next');
  next.hidden = right;
  next.textContent = phase === 'result' ? '繼續戰鬥' : '跳過';
  next.className = `quiz-next${phase === 'result' ? ' primary' : ''}`;
  enterCard();
}

/**
 * 顯示評量錯題的題幹、科目標示與解說（破綻與祭壇共用；選項由呼叫端放入）。
 * @param {object} q 題目（見 examReview.js）。
 * @param {boolean} explain 是否顯示解說。
 */
function renderExam(q, explain) {
  const { title, format } = EXAM_SUBJECTS[q.subject];
  $('quiz').classList.add('exam');
  $('quiz-note').insertAdjacentHTML('afterbegin', `<b class="exam-tag">評量複習・${title}</b> `);
  $('quiz-prompt').classList.add('study');
  $('quiz-prompt').innerHTML = richText(q.prompt, format);
  $('quiz-options').className = `quiz-options study${isShortOptions(q.options, format) ? ' short' : ''}${isPunctuation(q.options.map((text) => ({ text }))) ? ' punct' : ''}`;
  $('quiz-explain').innerHTML = explain ? richText(q.explain, format) : '';
}

/**
 * 評量錯題的選項；分數與注音包在同一個元素裡，換行與打勾的位置才正確。
 * @param {object} q 題目。
 * @returns {string[]} HTML。
 */
function examLabels(q) {
  return q.options.map((o) => `<span>${richText(o, EXAM_SUBJECTS[q.subject].format)}</span>`);
}

/**
 * 三個心算等級的按鈕內容。
 * @returns {string[]} HTML。
 */
function levelLabels() {
  return QUIZ_LEVELS.map((l) => `${l.name}<small>${l.desc}<br>例如 ${l.sample}</small>`);
}

/** 換頁：回到卡片頂端並重新播放淡入動畫，讓孩子看出這段時間還不能按。 */
function enterCard() {
  const card = document.querySelector('.quiz-card');
  card.classList.remove('enter');
  void card.offsetWidth;
  card.classList.add('enter');
  card.scrollTop = 0;
}

/**
 * 點選項（或按數字鍵）：選等級，或作答。剛換頁時的點按不算。
 * @param {number} k 選項位置（從 0 起算）。
 */
function pickQuiz(k) {
  const z = app.quiz;
  if (!z || performance.now() < z.ready) return;
  if (z.altar) pickAltar(k);
  else if (z.book) pickBookAnswer(k);
  else if (z.elem) pickElement(k);
  else if (z.phase === 'level') {
    app.settings.quizLevel = QUIZ_LEVELS[k].id;
    store.saveSettings(app.settings);
    z.tip = false;
    z.picked = LEVEL_PICKED;
    askQuiz();
  } else if (z.phase === 'ask') finishQuiz(k);
}

/**
 * 作答或跳過：先把結果交給世界並存檔（之後重新整理也不會再答一次），再顯示結果；答對時稍後自動繼續。
 * @param {number} picked 選了哪一個；-1 為跳過。
 */
function finishQuiz(picked) {
  const z = app.quiz;
  const right = !!z.question && picked === z.question.answer;
  answerBreak(app.world, right);
  saveRun();
  if (!z.question) {
    // 還沒選等級就跳過：沒有題目可以看答案。
    closeQuiz();
    return;
  }
  z.phase = 'result';
  z.picked = picked;
  renderQuiz();
  if (right) setTimeout(() => app.quiz === z && closeQuiz(), QUIZ_HIT_MS);
}

/** 按下「跳過」或「繼續戰鬥」。 */
function nextQuiz() {
  const z = app.quiz;
  if (!z || performance.now() < z.ready || $('quiz-next').hidden) return;
  if (z.elem) finishElement(null);
  else if (z.book) nextBook();
  else if (z.phase === 'result') closeQuiz();
  else finishQuiz(-1);
}

/** 收起題目卡並讓戰鬥繼續（清掉作答期間的按鍵，要重新按才會攻擊或移動）。 */
function closeQuiz() {
  hideQuiz();
  resetInput();
  app.acc = 0;
  showHintOnce('read');
}

// ---------- 評量闖關的錯題 ----------

/** 已載入或載入中的科目。 */
const examLoaded = new Set();

/**
 * 有錯題時在背景載入那幾科的題庫：先找評量闖關自己的離線快取，沒有才連網。不等待；沒載好或失敗時照原本方式出題，下次進地城再試。
 * @returns {Promise<void>}
 */
async function loadExamBanks() {
  const { due, rest } = examWrongs(store.loadExamData(), dateKey());
  for (const subject of new Set([...due, ...rest].map(examSubject))) {
    if (examLoaded.has(subject)) continue;
    examLoaded.add(subject);
    try {
      const url = new URL(`../exam/data/bank-${subject}.json`, document.baseURI).href;
      const res = (globalThis.caches && (await caches.match(url).catch(() => null))) || (await fetch(url));
      for (const q of (await res.json()).questions) if (isBattleReady(q)) app.examBank.set(q.id, q);
    } catch {
      examLoaded.delete(subject);
    }
  }
}

/**
 * 挑一題評量錯題並記下這一趟出過；沒有可出的題目時為 null，也不會用到其他題目的亂數。
 * @param {World} w 探險。
 * @param {number} salt 用途（每一次出題各用一個，重新整理也挑到同一題）。
 * @returns {object | null} 題目。
 */
function takeExamWrong(w, salt) {
  if (!app.examBank.size) return null;
  const { question, found } = pickExamWrong(app.examBank, examWrongs(store.loadExamData(), dateKey()), { used: runUsed(w), recent: recentExam(store.loadExamTrips(), w.seed) }, seededRng((w.seed + w.floorIndex * 7919 + salt * 15485863 + 41) >>> 0));
  if (found) store.addExamTrip(w.seed, question?.key);
  return question;
}

// ---------- 求知祭壇 ----------

/** 等待短題題庫載入的時間上限（毫秒），超過就改出心算。 */
const STUDY_WAIT_MS = 3000;
/** 短題題庫（載入中或已載入的 Promise）。 */
let studyBank = null;

/**
 * 載入短題題庫（進入地城時先載入，離線時由快取提供）；失敗時為 null，下次再試。
 * @returns {Promise<object | null>} 題庫。
 */
function loadStudyBank() {
  studyBank ||= fetch('data/study.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((bank) => {
    if (!bank) studyBank = null;
    return bank;
  });
  return studyBank;
}

/** 按下「翻開書本」：世界停住並打開題目卡。 */
function pressAltar() {
  if (!app.running || app.transition || app.quiz || !openAltar(app.world)) return;
  buzz(15);
  openAltarCard();
}

/** 打開祭壇的卡片，接續目前的階段（作答、看解說、選祝福）。 */
async function openAltarCard() {
  resetInput();
  $('altar-btn').hidden = true;
  const w = app.world;
  const a = w.altar;
  const z = { altar: true, phase: 'wait', ready: Infinity, picked: -1 };
  app.quiz = z;
  $('quiz').hidden = false;
  app.hintUntil = 0;
  els.toast.className = 'toast';
  renderAltar();
  if (a.phase === 'ask' && !a.question) {
    // 兩座祭壇最多一題換成評量錯題；題庫還沒載好就不等。
    const exam = a.used.some((k) => k.startsWith('exam:')) ? null : takeExamWrong(w, 1);
    if (exam) setAltarQuestion(w, exam);
  }
  if (a.phase === 'ask' && !a.question) {
    // 先找做過的自然與社會題；沒有時改出心算（還沒選過等級時先選）。
    const bank = await Promise.race([loadStudyBank(), new Promise((resolve) => setTimeout(resolve, STUDY_WAIT_MS, null))]);
    // 等待期間離開了地城，或已重新打開。
    if (app.quiz !== z) return;
    const q = pickStudy(bank, studyHistory(store.loadStudyRecords()), { used: a.used.map((k) => k.replace(/^exam:/, '')), recent: store.loadAltarRecent() }, altarRng(w, 1));
    if (q) {
      setAltarQuestion(w, q);
      store.addAltarRecent(q.key);
    } else if (app.settings.quizLevel) askAltarMath();
    else z.phase = 'level';
  }
  if (z.phase === 'wait') z.phase = a.phase;
  renderAltar();
  saveRun();
}

/** 祭壇改出心算（等級與破綻題目共用）。 */
function askAltarMath() {
  const w = app.world;
  setAltarQuestion(w, makeQuestion({ level: app.settings.quizLevel, used: w.altar.used }, altarRng(w, 1)));
}

/**
 * 顯示祭壇卡片目前的階段（wait 翻書、level 選心算等級、ask 作答、fix 看解說點正解、right 答對、pick 選祝福），並重新開始防誤觸計時。
 */
function renderAltar() {
  const z = app.quiz;
  const a = app.world.altar;
  const q = a.question;
  const { phase } = z;
  z.ready = phase === 'wait' ? Infinity : performance.now() + QUIZ_GUARD_MS;
  const asking = phase === 'ask' || phase === 'fix' || phase === 'right';
  const study = asking && q.kind === 'study';
  const exam = asking && q.kind === 'exam';
  $('quiz-title').textContent = { wait: '求知祭壇', level: '選擇題目等級', ask: '求知祭壇', fix: '差一點！看看解說', right: '答對了！', pick: '選一個祝福' }[phase];
  $('quiz-note').textContent = {
    wait: '翻開書頁中…', level: '題目等級之後可以在首頁的「設定」更改', ask: `${study ? `${STUDY_GAMES[q.game]}・你做過的題目。` : ''}慢慢想，答錯也有祝福`,
    fix: '點一下正確答案，就能選祝福', right: '', pick: '只在這一趟有效',
  }[phase];
  const prompt = $('quiz-prompt');
  prompt.textContent = !asking ? '' : phase !== 'ask' && q.kind === 'math' ? q.prompt.replace('？', q.options[q.answer]) : q.prompt;
  prompt.classList.toggle('study', study);
  const box = $('quiz-options');
  box.innerHTML = '';
  box.className = `quiz-options${phase === 'level' ? ' levels' : study ? ' study' : phase === 'pick' ? ` bless${a.offers.length === 2 ? ' two' : ''}` : ''}`;
  const labels = phase === 'level' ? levelLabels()
    : phase === 'pick' ? a.offers.map((id) => `<img src="${iconUrl(`bless-${id}`)}" alt="">${BLESSINGS[id].name}<small>${BLESSINGS[id].text}</small>`)
      : exam ? examLabels(q) : asking ? q.options.map(esc) : [];
  labels.forEach((label, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = label;
    if (phase === 'fix' || phase === 'right') {
      b.disabled = phase === 'right' || k !== q.answer;
      if (k === q.answer) b.className = 'right';
      else if (k === z.picked) b.className = 'wrong';
    }
    b.addEventListener('click', () => pickQuiz(k));
    box.appendChild(b);
  });
  $('quiz-result').textContent = '';
  $('quiz-explain').textContent = phase === 'fix' && study ? q.explain : '';
  $('quiz').classList.toggle('exam', exam);
  if (exam) renderExam(q, phase === 'fix');
  $('quiz-next').hidden = true;
  enterCard();
}

/**
 * 在祭壇卡片點第 k 個按鈕：選等級、作答、點正解或選祝福；每一步都先交給世界並存檔，再換頁。
 * @param {number} k 按鈕位置。
 */
function pickAltar(k) {
  const z = app.quiz;
  const w = app.world;
  const a = w.altar;
  if (z.phase === 'level') {
    if (!QUIZ_LEVELS[k]) return;
    app.settings.quizLevel = QUIZ_LEVELS[k].id;
    store.saveSettings(app.settings);
    askAltarMath();
    z.phase = 'ask';
  } else if (z.phase === 'ask' || z.phase === 'fix') {
    if (!answerAltar(w, k)) return;
    z.picked = k;
    if (z.phase === 'ask' && a.right) {
      z.phase = 'right';
      setTimeout(() => {
        if (app.quiz !== z) return;
        z.phase = 'pick';
        renderAltar();
      }, QUIZ_HIT_MS);
    } else z.phase = a.phase;
  } else if (z.phase === 'pick') {
    const id = a.offers[k];
    if (!chooseBlessing(w, id)) return;
    saveRun();
    hideQuiz();
    resetInput();
    app.acc = 0;
    buzz(30);
    toast(`得到「${BLESSINGS[id].name}」：${BLESSINGS[id].text}`);
    return;
  } else return;
  saveRun();
  renderAltar();
}

/**
 * 結算時提示可以回去複習的題目（在祭壇答錯的自然、社會題與評量錯題）；沒有時為空字串。
 * @param {World} w 探險。
 * @returns {string} HTML。
 */
function reviewHtml(w) {
  /** 一題的來源與題目；認不得的略過。 */
  const line = (r) => {
    if (STUDY_GAMES[r.game]) return [`<li><b>${STUDY_GAMES[r.game]}</b>：${esc(r.prompt)}</li>`];
    const subject = r.game === 'exam' && Object.hasOwn(EXAM_SUBJECTS, r.subject) && EXAM_SUBJECTS[r.subject];
    return subject ? [`<li><b>評量闖關・${subject.title}</b>：${richText(r.prompt, subject.format)}</li>`] : [];
  };
  const list = w.altar.review.flatMap(line);
  const review = list.length ? `<h3>可以回去複習</h3><ul class="review-list">${list.join('')}</ul>` : '';
  const { asked, right } = w.books;
  if (!asked) return review;
  const titles = reviewTitles(w).map((t) => `「${esc(t)}」`).join('、');
  return `<h3>地城裡的書</h3><p class="end-note">讀書答對 ${right}／${asked} 題${titles ? `；下次再遇到 ${titles}，可以再想一想` : '，全部答對！'}</p>${review}`;
}

// ---------- 樓層的書 ----------

/** 按下「讀這本書」：世界停住並打開書本；第一次翻開時記為讀過，之後優先出沒讀過的書。 */
function pressBook() {
  const w = app.world;
  if (!app.running || app.transition || app.quiz || !openBook(w, store.loadBooksRead())) return;
  buzz(15);
  openBookCard();
  store.addBookRead(floorBook(w).id);
}

/** 打開書本的卡片，接續目前的階段（讀短文、作答、看解說），並立即存檔。 */
function openBookCard() {
  resetInput();
  $('book-btn').hidden = true;
  app.quiz = { book: true, phase: '', ready: 0, peek: false, healed: 0 };
  $('quiz').hidden = false;
  $('quiz').classList.add('book');
  app.hintUntil = 0;
  els.toast.className = 'toast';
  saveRun();
  renderBook();
}

/**
 * 顯示書本目前的階段（read 讀短文、ask 作答、result 看結果與短文裡的依據），並重新開始防誤觸計時。
 * 作答時可以回去看短文（z.peek），不影響進度。
 */
function renderBook() {
  const z = app.quiz;
  const v = bookView(app.world);
  const { book, ask } = v;
  z.phase = v.phase;
  z.ready = performance.now() + QUIZ_GUARD_MS;
  const reading = v.phase === 'read' || z.peek;
  const done = v.phase === 'result';
  const right = done && v.picked === v.answer;
  $('quiz-title').textContent = reading ? book.title : done ? (right ? '答對了！' : '差一點！看看解說') : `第 ${v.n + 1} 題`;
  $('quiz-note').textContent = reading ? `${BOOK_SUBJECTS[book.subject]}短文` : done ? (z.healed ? `回復 ${z.healed} HP` : '') : `《${book.title}》・答案在短文裡找得到`;
  const prompt = $('quiz-prompt');
  prompt.classList.add('study');
  prompt.textContent = reading ? book.text : ask.prompt;
  const box = $('quiz-options');
  box.innerHTML = '';
  box.className = 'quiz-options study';
  if (!reading) {
    v.options.forEach((label, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (done) {
        b.disabled = true;
        b.className = k === v.answer ? 'right' : k === v.picked ? 'wrong' : '';
      }
      b.addEventListener('click', () => pickQuiz(k));
      box.appendChild(b);
    });
  }
  $('quiz-result').textContent = '';
  $('quiz-explain').textContent = done ? ask.explain : '';
  // 結果頁附上短文，並標出找得到答案的那一句（底線加底色，不只靠顏色）。
  const [before, after] = book.text.split(ask.cite);
  $('quiz-text').innerHTML = done ? `<small>短文裡的線索</small>${esc(before)}<mark>${esc(ask.cite)}</mark>${esc(after)}` : '';
  const next = $('quiz-next');
  next.hidden = v.phase === 'ask' && !z.peek;
  next.textContent = z.peek ? '回到題目' : v.phase === 'read' ? '讀完了，看題目' : v.more ? '再挑戰 1 題' : '收起書本';
  next.className = 'quiz-next primary';
  const alt = $('quiz-alt');
  alt.hidden = z.peek || (done && !v.more);
  alt.textContent = v.phase === 'read' ? '先不讀' : done ? '收起書本' : '再看一次短文';
  enterCard();
}

/** 按下書本卡片的主要按鈕：看題目、回到題目、再挑戰 1 題或收起書本。 */
function nextBook() {
  const z = app.quiz;
  const w = app.world;
  if (z.peek) z.peek = false;
  else if (!startAsk(w) && !nextAsk(w)) {
    shutBook();
    return;
  }
  z.healed = 0;
  saveRun();
  renderBook();
}

/** 按下書本卡片的次要按鈕：作答中回去看短文，其他階段收起書本。 */
function altBook() {
  const z = app.quiz;
  if (!z || !z.book || performance.now() < z.ready) return;
  if (z.phase === 'ask') {
    z.peek = true;
    renderBook();
  } else shutBook();
}

/**
 * 作答：先交給世界並存檔（重新整理不能再答一次），再顯示結果。
 * @param {number} k 選項位置。
 */
function pickBookAnswer(k) {
  const z = app.quiz;
  const res = z.peek ? null : answerBook(app.world, k);
  if (!res) return;
  z.healed = res.healed;
  buzz(res.right ? 30 : 15);
  saveRun();
  renderBook();
}

/** 收起書本並讓探險繼續（清掉閱讀期間的按鍵，要重新按才會攻擊或移動）。 */
function shutBook() {
  closeBook(app.world);
  saveRun();
  hideQuiz();
  resetInput();
  app.acc = 0;
}

// ---------- 元素機關房 ----------

/**
 * 打開機關房的卡片：tip 為第一次進來的說明，ask 為導電前的預測。世界在關閉前不會推進。
 * @param {'tip' | 'ask'} phase 階段。
 */
function openElementCard(phase) {
  resetInput();
  app.quiz = { elem: true, phase, ready: 0, picked: [] };
  $('quiz').hidden = false;
  app.renderer.quizView = true;
  app.hintUntil = 0;
  els.toast.className = 'toast';
  renderElement();
  enterCard();
  saveRun();
}

/** 顯示機關房的卡片；剛打開時 0.6 秒內的點按不算。 */
function renderElement() {
  const z = app.quiz;
  const w = app.world;
  const tip = z.phase === 'tip';
  if (!z.ready) z.ready = performance.now() + QUIZ_GUARD_MS;
  $('quiz-title').textContent = tip ? ELEMENT_TIP.title : '如果現在敲雷水晶，電會傳到哪幾隻？';
  $('quiz-note').textContent = tip ? '' : '看看有編號的怪物，牠們的腳在哪裡？可以選不只一隻';
  $('quiz-prompt').textContent = '';
  $('quiz-prompt').classList.remove('study');
  $('quiz-result').textContent = '';
  $('quiz').classList.toggle('elem-ask', !tip);
  const box = $('quiz-options');
  box.innerHTML = '';
  box.className = 'quiz-options elem';
  if (!tip) {
    w.elem.ask.forEach((id, k) => {
      const m = w.monsters.find((o) => o.id === id);
      const on = z.picked.includes(k);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = on ? 'picked' : '';
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `<b class="elem-no">${k + 1}</b><img src="${monsterDataUrl(m.type, 2)}" alt=""><small>${on ? '✓ ' : ''}${MONSTERS[m.type].name}</small>`;
      b.addEventListener('click', () => pickQuiz(k));
      box.appendChild(b);
    });
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'elem-ok';
    ok.disabled = !z.picked.length;
    ok.textContent = z.picked.length ? `選好 ${z.picked.length} 隻，看結果` : '先點選怪物';
    ok.addEventListener('click', () => {
      if (performance.now() >= z.ready && z.picked.length) finishElement(z.picked);
    });
    box.appendChild(ok);
  }
  const explain = $('quiz-explain');
  explain.textContent = tip ? ELEMENT_TIP.text : ELEMENT_TEXTS.hint;
  if (tip) {
    const safe = document.createElement('b');
    safe.className = 'elem-safe';
    safe.textContent = ELEMENT_TIP.safe;
    explain.appendChild(safe);
  }
  const next = $('quiz-next');
  next.hidden = false;
  next.textContent = tip ? '知道了' : '跳過';
  next.className = `quiz-next${tip ? ' primary' : ''}`;
}

/**
 * 點選或取消第 k 隻怪物。
 * @param {number} k 位置。
 */
function pickElement(k) {
  const z = app.quiz;
  if (z.phase !== 'ask' || k >= app.world.elem.ask.length) return;
  z.picked = z.picked.includes(k) ? z.picked.filter((n) => n !== k) : [...z.picked, k];
  renderElement();
}

/**
 * 關閉機關房的卡片：說明記為看過；預測（或跳過）先交給世界並存檔，再開始導電預警。
 * @param {number[] | null} picked 選了哪幾隻；null 為跳過或看完說明。
 */
function finishElement(picked) {
  const w = app.world;
  if (app.quiz.phase === 'tip') {
    app.tipsSeen.push(ELEMENT_TIP.id);
    store.saveTips(app.tipsSeen);
    w.player.invuln = Math.max(w.player.invuln, ELEMENTS.grace);
  } else answerElement(w, picked);
  hideQuiz();
  resetInput();
  app.acc = 0;
  saveRun();
}

/**
 * 機關房的事件：火盆翻倒、冰融化成水、開始預警、導電；會改變進度的都立即存檔，重新整理不能重複使用。
 * @param {{type: string, wet?: boolean, hit?: number, self?: boolean, pred?: string, why?: string}} e 事件。
 */
function elementEvent(e) {
  if (e.type === 'elem-fire') buzz(15);
  else if (e.type === 'elem-water') showHint(ELEMENT_TEXTS.water);
  else if (e.type === 'elem-warn') {
    if (e.wet) showHint(ELEMENT_TEXTS.wet);
  } else {
    app.renderer.shake(2, 0.2);
    buzz(30);
    // 預測的結果與自己被電到的提醒可能同時發生，兩句都要看得到。
    const lines = [e.pred ? ELEMENT_TEXTS[e.pred === 'right' ? 'right' : e.why] : '', e.self ? ELEMENT_TEXTS.self : ''].filter(Boolean);
    if (lines.length) showHint(lines.join('。'));
  }
  saveRun();
}

// ---------- 怪物研究冊 ----------

/** 三枚印章的名稱。 */
const STAMPS = ['遇見', '觀察', '理解'];

/**
 * 地城分頁上的研究冊入口：遇見與理解的種數，有新內容時標示。
 * @returns {string} HTML。
 */
function codexBanner() {
  const met = CODEX_TYPES.filter((t) => app.codex.kills[t]).length;
  const news = codexNews(app.codex);
  return `<button type="button" class="codex-banner${news ? ' has' : ''}" data-codex="1"><span aria-hidden="true"><img class="gi inline" src="img/guild/i-codex.webp" alt=""></span><span><b>怪物研究冊</b><small>遇見 ${met}／${CODEX_TYPES.length} 種・理解 ${app.codex.done.length} 種</small></span>${news ? `<em>${app.codex.quiz ? '有題目可以回答' : '有新的一頁'}</em>` : '<em>›</em>'}</button>`;
}

/**
 * 印章列：蓋過的是紅色印章，還沒蓋的是虛線空格。
 * @param {number} n 已蓋的印章數。
 * @param {boolean} [labels=false] 是否顯示完整名稱（列表只顯示圓點）。
 * @param {boolean} [fresh=false] 最後一枚是否播放蓋章動畫。
 * @returns {string} HTML。
 */
function stampsHtml(n, labels = false, fresh = false) {
  return `<span class="stamps${labels ? ' big' : ''}" role="img" aria-label="${n ? `印章：${STAMPS.slice(0, n).join('、')}` : '還沒有印章'}">${STAMPS.map((s, k) => `<i class="${k < n ? 'on' : ''}${fresh && k === n - 1 ? ' fresh' : ''}">${labels ? s : ''}</i>`).join('')}</span>`;
}

/** 打開研究冊的列表；點怪物看那一頁，看完回到列表。沒遇見過的怪物只顯示剪影。 */
async function openCodex() {
  for (;;) {
    const type = await openModal({
      title: '怪物研究冊',
      html: `<p class="codex-intro">打倒怪物就會記在這裡，所有角色共用。</p>`,
      menu: CODEX_TYPES.map((t) => {
        const n = stampCount(app.codex, t);
        const fresh = canRead(app.codex, t) && !app.codex.read.includes(t);
        const ask = app.codex.quiz && app.codex.quiz.type === t;
        return { value: t, className: `codex-cell${n ? '' : ' unseen'}`, label: `<img src="${monsterDataUrl(t, 4)}" alt=""><b>${n ? MONSTERS[t].name : '？？？'}</b>${stampsHtml(n)}${ask ? '<em>題目</em>' : fresh ? '<em>可讀</em>' : ''}` };
      }),
      menuClass: 'codex-grid',
      actions: [{ label: '關閉', value: null, className: 'primary' }],
    });
    if (!type || !(await openCodexPage(type))) break;
  }
  if (app.screen === 'village') renderVillage();
}

/**
 * 打開一種怪物的頁面。打倒滿 15 隻後分成「真實世界」和「遊戲裡」兩欄；第一次打開就記為讀過。
 * @param {string} type 怪物種類。
 * @returns {Promise<boolean>} 是否回到列表。
 */
async function openCodexPage(type) {
  const c = app.codex;
  const n = stampCount(c, type);
  const kills = c.kills[type] || 0;
  if (markRead(c, type)) store.saveCodex(c);
  const p = CODEX_PAGES[type];
  const ask = !!c.quiz && c.quiz.type === type;
  const note = n === 3 ? `你理解牠了：打${MONSTERS[type].name}時傷害 +${CODEX.bonus * 100}%（Boss 層除外）`
    : ask ? '有一題等你回答' : '讀完了嗎？之後探險回來會問你一題';
  const body = n < 2
    ? `<p class="codex-lock">${n ? `再打倒 <b>${CODEX.study - kills}</b> 隻，就能讀這一頁。` : `還沒遇見。去${codexAreas(type).join('、')}找找看！`}</p>`
    : `<div class="codex-cols"><section class="codex-real"><h3>真實世界<small>${p.topic}</small></h3>${p.real.map((s) => `<p>${s}</p>`).join('')}${p.words.length ? `<dl>${p.words.map(([w, d]) => `<div><dt>${w}</dt><dd>${d}</dd></div>`).join('')}</dl>` : ''}</section>
      <section class="codex-game"><h3>遊戲裡<small>想像出來的設定</small></h3><p>${p.game}</p><p><b>攻略</b>　${p.tip}</p></section></div><p class="codex-note">${note}</p>`;
  const act = await openModal({
    title: n ? MONSTERS[type].name : '？？？',
    html: `<div class="codex-head${n ? '' : ' unseen'}"><img src="${monsterDataUrl(type, 4)}" alt=""><div>${stampsHtml(n, true)}<small>${n ? `打倒 ${kills} 隻・出沒：${codexAreas(type).join('、')}` : '還沒遇見'}</small></div></div>${body}`,
    actions: [{ label: '‹ 回研究冊', value: 'back' }, ...(ask ? [{ label: '回答題目', value: 'ask', className: 'primary' }] : [{ label: '關閉', value: null, className: 'primary' }])],
  });
  if (act === 'ask') {
    await showCodexQuiz();
    return false;
  }
  return act === 'back';
}

/** 把這次回村的題目留到研究冊裡回答，不再主動跳出來。 */
function laterCodex() {
  if (!app.codex.quiz || app.codex.quiz.later) return;
  app.codex.quiz.later = true;
  store.saveCodex(app.codex);
}

/** 回村後主動問一題：只在村莊、沒有其他對話框時出現；按過「稍後」就不再跳出來。 */
async function askCodex() {
  if (app.screen !== 'village' || app.tipBusy || !els.modal.hidden || !app.codex.quiz || app.codex.quiz.later) return;
  await showCodexQuiz();
  if (app.screen === 'village') renderVillage();
}

/** 顯示題目、作答與結果。作答後先存檔再顯示結果，重新整理也不能重答。 */
async function showCodexQuiz() {
  const c = app.codex;
  const q = codexQuestion(c);
  if (!q) return;
  const name = MONSTERS[q.type].name;
  const head = `<div class="codex-head"><img src="${monsterDataUrl(q.type, 4)}" alt=""><p class="codex-ask">${q.q}</p></div>`;
  app.codexAsking = true;
  try {
    const picked = await openModal({
      title: `研究冊：${name}`, html: head, menu: q.options.map((label, k) => ({ label, value: k })), menuClass: 'codex-options',
      actions: [{ label: '稍後', value: null }], guard: QUIZ_GUARD_MS,
    });
    if (picked === null) {
      laterCodex();
      return;
    }
    const right = answerCodex(c, picked);
    await store.saveCodex(c);
    const act = await openModal({
      title: right ? '答對了！' : '差一點！看看解說',
      html: `${head}<ul class="codex-answers">${q.options.map((o, k) => (k === q.answer ? `<li class="right">✓ ${o}</li>` : k === picked ? `<li class="wrong">✗ ${o}</li>` : '')).join('')}</ul><p>${q.why}</p>
        ${right ? `<div class="codex-stamped">${stampsHtml(3, true, true)}<p>你理解${name}了！<br>打牠時傷害 +${CODEX.bonus * 100}%（Boss 層除外）</p></div>` : '<p class="muted">沒關係，下次探險回來再試一次。</p>'}`,
      actions: [{ label: '看這一頁', value: 'page' }, { label: '知道了', value: null, className: 'primary' }], guard: QUIZ_GUARD_MS,
    });
    app.codexAsking = false;
    if (act === 'page' && (await openCodexPage(q.type))) await openCodex();
  } finally {
    app.codexAsking = false;
  }
}

/**
 * 結算時列出這一趟在研究冊的新發現；沒有時為空字串。
 * @param {World} w 探險。
 * @returns {string} HTML。
 */
function foundHtml(w) {
  const names = (list) => list.map((t) => MONSTERS[t].name).join('、');
  const { met, open } = w.found;
  if (!met.length && !open.length) return '';
  return `<h3>怪物研究冊</h3>${met.length ? `<p>新遇見：${names(met)}</p>` : ''}${open.length ? `<p>可以讀新的一頁：${names(open)}</p>` : ''}`;
}

/** 收起題目卡（不影響探險的狀態）。 */
function hideQuiz() {
  app.quiz = null;
  $('quiz').hidden = true;
  $('quiz').classList.remove('elem-ask', 'book', 'exam');
  $('quiz-alt').hidden = true;
  $('quiz-text').textContent = '';
  if (app.renderer) app.renderer.quizView = false;
}

/**
 * 更新 HUD（數值有變化時才寫入 DOM）。
 * @param {boolean} force 是否強制更新。
 */
function updateHud(force) {
  const w = app.world;
  if (!w) return;
  const p = w.player;
  const ch = w.ch;
  const c = app.hudCache;
  /**
   * 數值改變時才更新元素。
   * @param {string} key 快取鍵。
   * @param {any} value 新值。
   * @param {() => void} fn 更新函式。
   */
  const set = (key, value, fn) => {
    if (!force && c[key] === value) return;
    c[key] = value;
    fn();
  };
  set('hp', `${p.hp}/${p.maxHp}`, () => {
    // 血條立即變化，白色殘影稍後才跟上（CSS transition），讓受到的傷害一目了然。
    const pct = `${(p.hp / p.maxHp) * 100}%`;
    $('hp-fill').style.width = pct;
    $('hp-trail').style.width = pct;
    $('hp-text').textContent = `${p.hp}／${p.maxHp}`;
    $('hp-fill').parentElement.classList.toggle('low', p.hp / p.maxHp < 0.3);
  });
  const cap = levelCap(ch.rebirth || 0);
  const need = xpToNext(ch.level, cap);
  set('xp', `${ch.level}/${ch.xp}/${ch.rebirth || 0}`, () => {
    $('xp-fill').style.width = ch.level >= cap ? '100%' : `${(ch.xp / need) * 100}%`;
    // 轉職過的角色在等級前顯示星數（每轉職一次一顆）。
    $('hud-level').textContent = `${'★'.repeat(ch.rebirth || 0)}${ch.level >= cap ? 'MAX' : ch.level}`;
  });
  set('floor', `${w.area}/${w.floorIndex}`, () => {
    const rb = w.ch.rebirth || 0;
    $('hud-floor').textContent = `${AREAS[w.area].name} ${w.evo ? '進化 Boss' : `${w.depth}-${w.floorIndex >= 3 ? 'B' : w.floorIndex + 1}`}${rb ? ` ${'★'.repeat(rb)}` : ''}`;
  });
  set('gold', w.loot.gold, () => {
    $('hud-gold').textContent = w.loot.gold;
  });
  set('time', Math.floor(w.elapsed), () => {
    $('timer').textContent = formatTime(w.elapsed * 1000);
  });
  set('recall', `${p.scroll}/${w.bossDefeated}`, () => {
    $('recall-count').textContent = p.scroll;
    $('recall-btn').classList.toggle('empty', p.scroll <= 0 || w.bossDefeated);
  });
  set('potions', p.potions, () => {
    $('potion-count').textContent = p.potions;
    $('potion-btn').classList.toggle('empty', p.potions <= 0);
  });
  set('potionCd', Math.ceil(Math.max(0, p.potionCd) * 10), () => {
    cooldown('potion', p.potionCd, w.potionCooldown(), Math.ceil(p.potionCd));
  });
  set('cures', p.cures, () => {
    $('cure-count').textContent = p.cures;
    $('cure-btn').classList.toggle('empty', p.cures <= 0);
  });
  set('cureCd', Math.ceil(Math.max(0, p.cureCd) * 10), () => cooldown('cure', p.cureCd, 1, ''));
  // 提醒使用：HP 低於 50% 且有回復藥水、身上有異常狀態且有淨化藥水時閃爍（冷卻中不閃）。
  const lowHp = p.hp > 0 && p.hp < p.maxHp * 0.5 && p.potions > 0 && p.potionCd <= 0;
  const ailing = (p.status.poison > 0 || p.status.sleep > 0 || p.status.stun > 0) && p.cures > 0 && p.cureCd <= 0;
  set('potionAlert', lowHp, () => $('potion-btn').classList.toggle('alert', lowHp));
  set('cureAlert', ailing, () => $('cure-btn').classList.toggle('alert', ailing));
  // 異常狀態與護盾：HP 條下方的小標籤（剩餘秒數）。
  const st = p.status;
  const chips = [];
  for (const k of ['poison', 'sleep', 'stun']) if (st[k] > 0) chips.push(`<span class="st-chip st-${k}">${STATUS[k].name} ${Math.ceil(st[k])}</span>`);
  if (p.shield > 0) chips.push(`<span class="st-chip st-shield">護盾 ${p.shield}</span>`);
  if (p.wardT > 0) chips.push(`<span class="st-chip st-ward">免疫 ${Math.ceil(p.wardT)}</span>`);
  const chipHtml = chips.join('');
  set('status', chipHtml, () => {
    $('hud-status').innerHTML = chipHtml;
    els.stage.classList.toggle('asleep', st.sleep > 0);
  });
  // 祝福：圖示與名稱；守護顯示剩下的護盾，反擊可以使出時亮起。
  const counter = w.altar.blessings.includes('counter') && p.counterT > 0;
  set('bless', `${w.altar.blessings}|${counter}|${w.altar.shield}`, () => {
    $('hud-bless').innerHTML = w.altar.blessings.map((id) => `<span class="bless-chip${id === 'counter' && counter ? ' on' : ''}"><img src="${iconUrl(`bless-${id}`)}" alt="">${BLESSINGS[id].name}${id === 'guard' && w.altar.shield > 0 ? ` ${w.altar.shield}` : ''}</span>`).join('');
  });
  const near = nearAltar(w) && !app.quiz && !app.transition;
  set('altar', near, () => {
    $('altar-btn').hidden = !near;
  });
  const byBook = nearBook(w) && !app.quiz && !app.transition;
  set('book', byBook, () => {
    $('book-btn').hidden = !byBook;
  });
  for (const n of [0, 1]) {
    const kind = p.actives[n];
    const cd = kind ? Math.max(0, p.gemCd[n]) : 0;
    // 護盾效果的剩餘秒數（右上角的小標籤）。
    const left = kind === 'shield' ? (p.shield > 0 ? p.shieldT : 0) : kind === 'ward' ? Math.max(0, p.wardT) : 0;
    set(`gemKind${n}`, kind || 'none', () => {
      $(`gem${n + 1}-btn`).hidden = !kind;
      if (!kind) return;
      $(`gem${n + 1}-icon`).innerHTML = ICONS[kind];
      $(`gem${n + 1}-name`).textContent = GEMS[kind].short;
      $(`gem${n + 1}-btn`).setAttribute('aria-label', GEMS[kind].label);
      $(`gem${n + 1}-btn`).dataset.kind = kind;
    });
    set(`gemCd${n}`, Math.ceil(cd * 10), () => cooldown(`gem${n + 1}`, cd, kind ? GEMS[kind].cd : 1, Math.ceil(cd)));
    set(`gemDur${n}`, Math.ceil(left), () => {
      $(`gem${n + 1}-dur`).textContent = left > 0 ? Math.ceil(left) : '';
      $(`gem${n + 1}-btn`).classList.toggle('active', left > 0);
    });
    // 自動使用護盾開啟時，按鈕左上角顯示「AUTO」。
    set(`gemAuto${n}`, !!w.autoGem, () => {
      const btn = $(`gem${n + 1}-btn`);
      btn.classList.toggle('auto', !!w.autoGem);
      btn.setAttribute('aria-label', `${kind ? GEMS[kind].label : ''}${w.autoGem ? '（自動）' : ''}`);
    });
  }
  for (const n of [0, 1, 2, 3]) {
    const sk = w.skills[n];
    const cd = sk ? Math.max(0, p.skillCd[n]) : 0;
    set(`skillId${n}`, sk ? sk.id : n < w.skills.length ? 'none' : 'locked', () => {
      const btn = $(`skill${n + 1}-btn`);
      // 第 3、4 格在獲得第 3、4 個技能前仍保留位置，顯示灰色與鎖頭，下緣標出解鎖條件。
      const locked = n >= w.skills.length;
      btn.classList.toggle('locked', locked);
      btn.classList.toggle('empty', !sk && !locked);
      btn.disabled = locked;
      btn.setAttribute('aria-label', locked ? `技能 ${n + 1}（未解鎖）` : `技能 ${n + 1}`);
      $(`skill${n + 1}-icon`).innerHTML = sk ? skillIcon(sk.id, sk.kind) : locked ? ICONS.lock : '';
      $(`skill${n + 1}-name`).textContent = sk ? sk.short : locked ? slotUnlockLabel(ch, n) : '未裝備';
    });
    set(`skill${n}`, Math.ceil(cd * 10), () => cooldown(`skill${n + 1}`, cd, sk ? sk.cd : 1, Math.ceil(cd)));
  }
  set('dodgeCd', Math.ceil(Math.max(0, p.dodgeCd) * 10), () => cooldown('dodge', p.dodgeCd, w.dodgeTime(), p.dodgeCd.toFixed(1)));
  // Boss 血條畫在 Boss 頭上（Renderer.bossBar），HUD 不另外顯示。
}

/**
 * 未開放技能欄的解鎖提示：第 n 格在獲得第 n+1 個主動技能時開放，
 * 依職業尚未解鎖的基本技能（依等級排序）推算需要的等級；沒有可推算的就顯示「未解鎖」。
 * @param {object} ch 角色。
 * @param {number} n 技能欄索引（0 起算）。
 * @returns {string} 例如「Lv.12」。
 */
function slotUnlockLabel(ch, n) {
  if (!ch) return '未解鎖';
  const waiting = skills.classSkills(ch.cls)
    .filter((id) => !skills.SKILLS[id].rebirth && skills.skillLevel(ch, id) === 0)
    .map((id) => skills.SKILLS[id].unlock)
    .sort((a, b) => a - b);
  const lv = waiting[n - skills.ownedSkillCount(ch)];
  return lv ? `Lv.${lv}` : '未解鎖';
}

/**
 * 更新按鈕的放射狀冷卻遮罩與秒數；冷卻結束的瞬間閃一下提示可再使用。
 * @param {string} name 按鈕名稱（potion、cure、dodge、skill1～skill4、gem1、gem2）。
 * @param {number} left 剩餘秒數。
 * @param {number} total 冷卻總秒數。
 * @param {string | number} label 顯示的秒數。
 */
function cooldown(name, left, total, label) {
  const btn = $(`${name}-btn`);
  const cd = $(`${name}-cd`);
  const cooling = left > 0;
  cd.style.setProperty('--p', cooling ? Math.min(1, left / total).toFixed(3) : '0');
  cd.textContent = cooling ? label : '';
  if (btn.classList.contains('cooling') && !cooling) {
    btn.classList.remove('ready');
    void btn.offsetWidth;
    btn.classList.add('ready');
  }
  btn.classList.toggle('cooling', cooling);
}

/**
 * 手機震動回饋（支援的裝置才有作用，跟隨「畫面震動」設定）。
 * @param {number} ms 毫秒。
 */
function buzz(ms) {
  if (app.settings.shake && navigator.vibrate) navigator.vibrate(ms);
}

// ---------- 輸入 ----------

/** 清除所有輸入狀態（暫停或切換畫面時）。 */
function resetInput() {
  const i = app.input;
  i.keys.clear();
  i.stick = { x: 0, y: 0 };
  i.attackHeld = false;
  i.dodge = false;
  i.potion = false;
  i.cure = false;
  i.skill = [false, false, false, false];
  i.gem = [false, false];
  app.stickPointer = null;
  app.attackPointer = null;
  idleStick();
  $('attack-btn').classList.remove('pressed');
}

/**
 * 合併鍵盤與搖桿輸入。
 * @returns {{mx: number, my: number, attack: boolean, dodge: boolean, potion: boolean, cure: boolean, skill1: boolean, skill2: boolean, skill3: boolean, skill4: boolean, gem1: boolean, gem2: boolean}} 輸入。
 */
function readInput() {
  const i = app.input;
  const k = i.keys;
  let mx = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0);
  let my = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0);
  if (mx && my) {
    mx *= Math.SQRT1_2;
    my *= Math.SQRT1_2;
  }
  if (!mx && !my) {
    mx = i.stick.x;
    my = i.stick.y;
  }
  return {
    mx, my, attack: i.attackHeld || k.has('attack'), dodge: i.dodge, potion: i.potion, cure: i.cure,
    skill1: i.skill[0], skill2: i.skill[1], skill3: i.skill[2], skill4: i.skill[3], gem1: i.gem[0], gem2: i.gem[1],
  };
}

/** 持續按住的按鍵與對應動作。 */
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyJ: 'attack', Space: 'attack',
};

/**
 * 鍵盤按下。
 * @param {KeyboardEvent} e 鍵盤事件。
 */
function onKeyDown(e) {
  if (!els.modal.hidden) {
    if (e.key === 'Escape') closeModal(JSON.parse(els.modal.dataset.dismiss || 'null'));
    return;
  }
  if (app.screen !== 'game') return;
  if (!els.pauseCover.hidden) {
    if (e.key === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      resumeGame();
    }
    return;
  }
  if (e.code === 'KeyP' || e.key === 'Escape') {
    pauseGame();
    return;
  }
  if (app.quiz) {
    // 題目卡：1～6 作答，0 跳過或繼續；其他按鍵（含空白鍵攻擊）都不會傳到戰鬥，Tab 與 Enter 留給按鈕操作。
    if (e.key === 'Tab' || e.key === 'Enter') return;
    e.preventDefault();
    const n = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
    if (e.repeat) return;
    if (n >= 0 && n < $('quiz-options').children.length) pickQuiz(n);
    else if (e.key === '0') nextQuiz();
    return;
  }
  if (e.code === 'KeyK' || e.key === 'Shift') app.input.dodge = true;
  else if (e.code === 'KeyE') {
    pressAltar();
    pressBook();
  } else if (e.code === 'KeyL') app.input.potion = true;
  else if (e.code === 'KeyH') pressCure();
  else if (e.code === 'KeyU') pressSkill(0);
  else if (e.code === 'KeyI') pressSkill(1);
  else if (e.code === 'KeyO') pressSkill(2);
  else if (e.code === 'KeyY') pressSkill(3);
  else if (e.code === 'Digit1') pressGem(0);
  else if (e.code === 'Digit2') pressGem(1);
  else if (e.code === 'KeyM') {
    app.settings.minimap = !app.settings.minimap;
    store.saveSettings(app.settings);
    $('minimap-frame').hidden = !app.settings.minimap;
  } else if (KEYMAP[e.code]) app.input.keys.add(KEYMAP[e.code]);
  else return;
  e.preventDefault();
}

/**
 * 鍵盤放開。
 * @param {KeyboardEvent} e 鍵盤事件。
 */
function onKeyUp(e) {
  if (KEYMAP[e.code]) app.input.keys.delete(KEYMAP[e.code]);
}

/** 搖桿回到閒置位置（左下角，半透明）。 */
function idleStick() {
  els.stick.classList.add('idle');
  els.stick.style.left = '';
  els.stick.style.top = '';
  els.stickKnob.style.transform = '';
}

/**
 * 浮動搖桿：在搖桿區任何位置按下，搖桿底座就移到手指下，拖曳決定方向與力道（死區 12%，拖到半徑 30% 為全速）。
 * 手機使用原生觸控事件並在按下時阻止瀏覽器的預設手勢，避免長按或拖曳時被判定為「觸控取消」而停下；
 * 只有手指真的離開才停止。滑鼠則使用指標事件。點地移動模式下，短按（未拖曳）視為點選地圖上的該位置。
 */
function bindStick() {
  const R = 46;
  /**
   * 開始操作搖桿：底座移到按下的位置。
   * @param {string} id 手指或指標的識別碼。
   * @param {number} cx 畫面 x。
   * @param {number} cy 畫面 y。
   */
  const begin = (id, cx, cy) => {
    const rect = els.stickZone.getBoundingClientRect();
    app.stickPointer = { id, x: cx, y: cy, moved: 0, t: performance.now() };
    els.stick.classList.remove('idle');
    els.stick.style.left = `${cx - rect.left}px`;
    els.stick.style.top = `${cy - rect.top}px`;
    els.stickKnob.style.transform = '';
    if (app.world) app.world.player.path = [];
  };
  /**
   * 依手指位置更新搖桿向量。
   * @param {number} cx 畫面 x。
   * @param {number} cy 畫面 y。
   */
  const move = (cx, cy) => {
    const s = app.stickPointer;
    const dx = cx - s.x;
    const dy = cy - s.y;
    const len = Math.hypot(dx, dy);
    s.moved = Math.max(s.moved, len);
    // 方向一律以手指相對於中心的單位向量計算；手指拖到半徑外時只把搖桿頭的顯示限制在邊緣，速度維持全速。
    const ux = dx / (len || 1);
    const uy = dy / (len || 1);
    const shown = Math.min(len, R);
    els.stickKnob.style.transform = `translate(${ux * shown}px, ${uy * shown}px)`;
    // 死區 12%；一離開死區就有 6 成速度，拖到半徑 30%（約 14px）即為全速，與鍵盤相同。
    const r = Math.min(1, len / R);
    const k = r < 0.12 ? 0 : Math.min(1, 0.6 + ((r - 0.12) / 0.18) * 0.4);
    app.input.stick = k === 0 ? { x: 0, y: 0 } : { x: ux * k, y: uy * k };
  };
  /**
   * 手指離開：停止移動，搖桿回到閒置位置；點地移動模式下的短按改為設定目的地。
   * @param {number} cx 放開時的畫面 x。
   * @param {number} cy 放開時的畫面 y。
   * @param {boolean} released 是否為正常放開（取消時不當作點地）。
   */
  const finish = (cx, cy, released) => {
    const s = app.stickPointer;
    app.stickPointer = null;
    app.input.stick = { x: 0, y: 0 };
    idleStick();
    if (released && app.settings.tapMove && s.moved < 10 && performance.now() - s.t < 300) tapMoveAt(cx, cy);
  };
  /**
   * 在觸控清單中找出目前操作搖桿的手指。
   * @param {TouchList} list 觸控清單。
   * @returns {Touch | null} 手指。
   */
  const findTouch = (list) => {
    for (const t of list) if (app.stickPointer && `t${t.identifier}` === app.stickPointer.id) return t;
    return null;
  };
  els.stickZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (app.stickPointer) return;
    const t = e.changedTouches[0];
    begin(`t${t.identifier}`, t.clientX, t.clientY);
  }, { passive: false });
  els.stickZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const t = findTouch(e.changedTouches);
    if (t) move(t.clientX, t.clientY);
  }, { passive: false });
  /**
   * 手指離開或系統中斷觸控。系統中斷時，若這根手指其實還在螢幕上（仍在 touches 清單中），就繼續維持移動。
   * @param {TouchEvent} e 觸控事件。
   */
  const touchEnd = (e) => {
    const t = findTouch(e.changedTouches);
    if (!t) return;
    if (e.type === 'touchcancel' && findTouch(e.touches)) return;
    finish(t.clientX, t.clientY, e.type === 'touchend');
  };
  els.stickZone.addEventListener('touchend', touchEnd);
  els.stickZone.addEventListener('touchcancel', touchEnd);
  // 滑鼠（桌面）：觸控已由上面的觸控事件處理，這裡略過觸控產生的指標事件。
  els.stickZone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || app.stickPointer) return;
    e.preventDefault();
    els.stickZone.setPointerCapture(e.pointerId);
    begin(`p${e.pointerId}`, e.clientX, e.clientY);
  });
  els.stickZone.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' && app.stickPointer && app.stickPointer.id === `p${e.pointerId}`) move(e.clientX, e.clientY);
  });
  /**
   * 滑鼠放開。
   * @param {PointerEvent} e 指標事件。
   */
  const pointerEnd = (e) => {
    if (e.pointerType === 'touch' || !app.stickPointer || app.stickPointer.id !== `p${e.pointerId}`) return;
    finish(e.clientX, e.clientY, e.type === 'pointerup');
  };
  els.stickZone.addEventListener('pointerup', pointerEnd);
  els.stickZone.addEventListener('pointercancel', pointerEnd);
}

/**
 * 點地移動：把畫面座標換成地圖座標並設定目的地。
 * @param {number} clientX 畫面 x。
 * @param {number} clientY 畫面 y。
 */
function tapMoveAt(clientX, clientY) {
  if (!app.world || !app.running) return;
  const rect = els.canvas.getBoundingClientRect();
  const pt = app.renderer.screenToWorld(clientX - rect.left, clientY - rect.top);
  if (!app.world.setMoveTarget(pt.x, pt.y)) toast('那裡走不過去');
}

/**
 * 按下技能鈕或技能鍵：沒有裝備、冷卻中、睡眠或暈眩時以短訊息說明。
 * @param {number} n 技能欄位（0～3）。
 */
function pressSkill(n) {
  const w = app.world;
  if (!w || n >= w.skills.length) return;
  const sk = w.skills[n];
  const st = w.player.status;
  if (!sk) toast(`技能 ${n + 1} 沒有裝備技能（在村莊的「技能」分頁設定）`);
  else if (w.player.skillCd[n] > 0) toast(`${sk.name}冷卻中（${Math.ceil(w.player.skillCd[n])} 秒）`);
  else if (st.sleep > 0 || st.stun > 0) toast(`${st.sleep > 0 ? '睡眠' : '暈眩'}中不能使用技能`);
  else app.input.skill[n] = true;
}

/** 按下淨化藥水鈕或按鍵：沒有藥水或沒有異常狀態時以短訊息說明。 */
function pressCure() {
  const w = app.world;
  if (!w) return;
  if (w.player.cures <= 0) toast('沒有淨化藥水了（可在村莊的商店購買）');
  else if (!w.playerAfflicted()) toast('現在沒有異常狀態');
  else app.input.cure = true;
}

/**
 * 按下主動寶石鈕或按鍵：自動模式開啟時，這一下只關閉自動模式（改為手動，不展開護盾）；
 * 手動模式下冷卻中以短訊息說明，否則展開護盾。
 * @param {number} n 按鈕位置（0 或 1）。
 */
function pressGem(n) {
  const w = app.world;
  if (!w) return;
  const kind = w.player.actives[n];
  if (!kind) return;
  if (w.autoGem) {
    app.settings.autoGem = false;
    w.autoGem = false;
    store.saveSettings(app.settings);
    toast('護盾改為手動使用（可在設定重新開啟自動）');
    return;
  }
  if (w.player.gemCd[n] > 0) toast(`${GEMS[kind].label}冷卻中（${Math.ceil(w.player.gemCd[n])} 秒）`);
  else app.input.gem[n] = true;
}

/** 動作按鈕：攻擊按住連續、閃避與藥水為點按；點地移動模式下點地圖設定目的地。 */
function bindButtons() {
  const atk = $('attack-btn');
  /** 按住攻擊鍵（記錄是哪一根手指或哪個指標按住）。 */
  const hold = (id) => {
    app.attackPointer = id;
    app.input.attackHeld = true;
    atk.classList.add('pressed');
  };
  /** 放開攻擊鍵。 */
  const release = () => {
    app.attackPointer = null;
    app.input.attackHeld = false;
    atk.classList.remove('pressed');
  };
  // 手機用原生觸控事件，按住時不會被瀏覽器的長按手勢中斷；滑鼠用指標事件。
  atk.addEventListener('touchstart', (e) => {
    e.preventDefault();
    hold(`t${e.changedTouches[0].identifier}`);
  }, { passive: false });
  /**
   * 攻擊鍵上的手指離開（系統中斷但手指仍在螢幕上時繼續按住）。
   * @param {TouchEvent} e 觸控事件。
   */
  const touchUp = (e) => {
    const mine = (list) => [...list].some((t) => `t${t.identifier}` === app.attackPointer);
    if (!mine(e.changedTouches)) return;
    if (e.type === 'touchcancel' && mine(e.touches)) return;
    release();
  };
  atk.addEventListener('touchend', touchUp);
  atk.addEventListener('touchcancel', touchUp);
  atk.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    e.preventDefault();
    atk.setPointerCapture(e.pointerId);
    hold(`p${e.pointerId}`);
  });
  /**
   * 滑鼠放開攻擊鍵。
   * @param {PointerEvent} e 指標事件。
   */
  const pointerUp = (e) => {
    if (e.pointerType !== 'touch') release();
  };
  atk.addEventListener('pointerup', pointerUp);
  atk.addEventListener('pointercancel', pointerUp);
  $('tutorial-skip').addEventListener('click', endTutorial);
  $('quiz-next').addEventListener('click', nextQuiz);
  // 另一隻手指還按著搖桿時不會產生 click，所以觸控與滑鼠都用 pointerdown；click 留給鍵盤與輔助工具。
  $('altar-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pressAltar();
  });
  $('altar-btn').addEventListener('click', pressAltar);
  $('book-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pressBook();
  });
  $('book-btn').addEventListener('click', pressBook);
  $('quiz-alt').addEventListener('click', altBook);
  $('dodge-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    app.input.dodge = true;
  });
  $('potion-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const p = app.world && app.world.player;
    if (!p) return;
    if (p.potions <= 0) toast('沒有回復藥水了');
    else if (p.hp >= p.maxHp) toast('HP 已經全滿');
    else if (p.potionCd > 0) toast(`藥水冷卻中（${Math.ceil(p.potionCd)} 秒）`);
    else app.input.potion = true;
  });
  for (const n of [0, 1, 2, 3]) {
    $(`skill${n + 1}-btn`).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pressSkill(n);
    });
  }
  $('cure-btn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pressCure();
  });
  for (const n of [0, 1]) {
    $(`gem${n + 1}-btn`).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pressGem(n);
    });
  }
  els.canvas.addEventListener('pointerdown', (e) => {
    if (app.settings.tapMove) tapMoveAt(e.clientX, e.clientY);
  });
}

// ---------- 首頁的對話框 ----------

/** 顯示統計。 */
async function openStats() {
  const stats = store.loadStats();
  const rows = AREA_KEYS.map((a) => {
    const s = stats[a];
    const avg = s.completed ? formatTime(s.totalMs / s.completed) : '—';
    return `<tr><td>${AREAS[a].name}</td><td>${s.started}</td><td>${s.completed}</td><td>${s.bestMs === null ? '—' : formatTime(s.bestMs)}</td><td>${avg}</td><td>${s.noHint}</td><td>${s.deaths}</td><td>${s.bestDepth || '—'}</td></tr>`;
  }).join('');
  const html = `<div class="table-wrap"><table class="stats-table"><thead><tr><th>地城</th><th>進入</th><th>擊敗<br>Boss</th><th>最快</th><th>平均</th><th>不喝<br>藥</th><th>倒下</th><th>最深</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">「不喝藥」為沒有使用藥水就擊敗 Boss 的次數；角色個別的統計在村莊的「角色」分頁。</p>`;
  const v = await openModal({ title: '統計', html, actions: [{ label: '重設統計', value: 'reset', className: 'danger' }, { label: '關閉', value: null, className: 'primary' }] });
  if (v === 'reset' && (await confirmDialog('重設統計', '確定要清除所有地城統計嗎？角色與裝備不受影響。', '重設'))) {
    store.resetStats();
    openStats();
  }
}

/** 顯示玩法說明。 */
function openRules() {
  openModal({
    title: '玩法',
    html: `<ol>
      <li>建立角色（戰士、弓箭手、法師、盜賊、武僧各一位），在村莊選擇地城與深度後出發。</li>
      <li>每趟有 3 層＋Boss 層。找到<b>金色樓梯</b>下樓，在最後一層擊敗 Boss，走進傳送點回村。</li>
      <li>打倒怪物得到經驗值、金幣與裝備；裝備有<b>普通、精良、稀有、傳說</b>四種稀有度。</li>
      <li>地上出現<b>紅色範圍</b>或<b>虛線</b>時，代表怪物即將攻擊那裡，趕快閃避！</li>
      <li><b>看破與破綻</b>：在 Boss 的紅色範圍快打到時才閃開，血條下的寶石就會亮一顆；全部亮起時 Boss 會停下 3 秒，答對一題就使出重擊（每場最多 2 次）。不限時，可以跳過，答錯也不會受傷。</li>
      <li><b>求知祭壇</b>：第 1 層與第 3 層各有一座（小地圖上的青色菱形），走到旁邊按「翻開書本」。答一題就能選一個只在這趟有效的祝福：答對 3 選 1，答錯看完解說後 2 選 1。題目來自你在自然探險、社會科學做過的題目，沒有時出心算。不去也沒關係。</li>
      <li><b>評量複習</b>：在評量闖關答錯過的短題，有時會出現在 Boss 的破綻和求知祭壇，標示「評量複習」。看懂就好，不影響評量闖關的成績和複習日期。</li>
      <li><b>怪物研究冊</b>：前三個地城有 15 種怪物，打倒 1 隻蓋「遇見」章，打倒 ${CODEX.study} 隻蓋「觀察」章，可以讀真實世界的知識與攻略。讀過以後，探險回來會問你一題，答對蓋「理解」章，打那種怪物時傷害 +${CODEX.bonus * 100}%（Boss 層除外）。可以按「稍後」，答錯也沒關係。村莊上方有爪印的書可以打開。</li>
      <li>倒下時保留經驗值與裝備，但會失去一半本趟撿到的金幣。回城卷軸可以帶著全部所得回村。</li>
      <li>擊敗 Boss 後解鎖更深的深度與下一個地城。</li>
      <li>每個職業有 4 個基本技能，在 Lv.1、5、12、20 解鎖；每轉職一次再解鎖 2 個轉職技能。每升 1 級得到 1 技能點。技能欄 2 格，獲得第 3、第 4 個技能（升級或學會技能書）時開放第 3、第 4 格。另有<b>被動技能</b>（Lv.8、Lv.16 各 1 個，每轉職一次再 1 個），花技能點學習，學會後一直生效。</li>
      <li><b>單手與雙手武器</b>：單手武器（劍、弩、魔杖）可以搭配副手的盾牌；雙手武器（斧、弓、法杖）攻擊較高，但佔用兩隻手、不能拿盾牌。</li>
      <li><b>異常狀態</b>：中毒（5 秒內每秒失去 2% HP，會被毒死）、睡眠（10 秒不能行動，被攻擊 3 次醒來）、暈眩（10 秒不能行動，被攻擊也不會醒）。喝<b>淨化藥水</b>可以解除。你的武器和部分技能也能讓敵人陷入這些狀態（Boss 只受 30% 的時間）。</li>
      <li><b>分解與合成</b>：在倉庫點裝備可以「分解」成材料（有機會多得高品質材料）；用製作書加 12 個同品質材料，在鐵匠合成保證品質的裝備。製作書從打怪、寶箱或商店取得。</li>
      <li><b>寶石</b>：鑲在裝備的孔裡（普通、精良 1 孔；稀有、傳說 2 孔）。紅寶石＝攻擊、翡翠＝HP、藍寶石＝防禦、黃玉＝速度、血石＝吸血；3 顆同級可以合成高一級。守護鑽石（血量護盾）與月光石（抗異常護盾）會在地城右上出現按鈕。</li>
    </ol>
    <h3>操作</h3>
    <ul>
      <li>手機：左下按住拖曳移動；右下「攻擊」按住連續攻擊、「閃避」翻滾（短暫無敵）；金色按鈕是技能（2 × 2，轉職後最多 4 顆）；右上是回城卷軸與道具按鈕（藥水回復 40% HP、淨化藥水解除異常狀態、主動寶石）。</li>
      <li>設定中可開啟「點地移動」：點地圖上的位置，角色自動走過去。</li>
      <li>鍵盤：WASD／方向鍵移動、J／空白鍵攻擊、K／Shift 閃避、E 翻開求知祭壇的書、L 藥水、H 淨化藥水、U／I／O／Y 技能 1～4、1／2 主動寶石、M 小地圖、P／Esc 暫停；題目卡用 1～4 作答、0 跳過或繼續。</li>
    </ul>
    <h3>注意</h3>
    <ul>
      <li>進度只存在這台裝置的瀏覽器中。iOS Safari 未加入主畫面時，7 天未使用可能被清除資料。</li>
      <li>主畫面 App 與 Safari 的資料互不相通，請固定用同一種方式開啟。</li>
    </ul>`,
    actions: [{ label: '知道了', value: null, className: 'primary' }],
  });
}

/** 顯示設定（點地移動、瞄準輔助、省電模式、畫面震動、出發前提醒補藥水、自動護盾、破綻題目等級、重設新手提示）。 */
async function openSettings() {
  const items = [
    ['tapMove', '點地移動', '點地圖位置自動走過去（不需拖曳）'],
    ['aimAssist', '瞄準輔助', '攻擊時自動轉向最近的怪物'],
    ['saver', '省電模式', '畫面改為每秒 30 幀'],
    ['shake', '畫面震動', '受傷與 Boss 攻擊時震動畫面'],
    ['refillPrompt', '出發前提醒補藥水', '藥水沒有帶滿時，出發前詢問要不要補齊'],
    ['autoGem', '自動使用護盾', 'HP 低於 50% 時自動開血量護盾、中異常狀態時自動開抗異常護盾'],
  ];
  // 本次開啟設定後是否已重設新手提示（按鈕改為「已重設」）。
  let tipsReset = false;
  for (;;) {
    const v = await openModal({
      title: '設定',
      menu: [
        ...items.map(([k, name, desc]) => ({ label: `<span>${name}<small>${desc}</small></span><b class="toggle ${app.settings[k] ? 'on' : ''}">${app.settings[k] ? '開' : '關'}</b>`, value: k, className: 'setting-row' })),
        { label: `<span>破綻與祭壇題目<small>打出 Boss 破綻、翻開求知祭壇時的心算：${QUIZ_LEVELS.map((l) => `${l.name}＝${l.desc}`).join('、')}</small></span><b class="toggle on">${(QUIZ_LEVELS.find((l) => l.id === app.settings.quizLevel) || { name: '未選' }).name}</b>`, value: 'quizLevel', className: 'setting-row' },
        { label: `<span>重新顯示新手提示<small>道具、技能的說明再顯示一次</small></span><b class="toggle${tipsReset ? ' on' : ''}">${tipsReset ? '已重設' : '重設'}</b>`, value: 'resetTips', className: 'setting-row' },
      ],
      actions: [{ label: '完成', value: null, className: 'primary' }],
    });
    if (!v) return;
    if (v === 'resetTips') {
      app.tipsSeen = [];
      store.saveTips(app.tipsSeen);
      tipsReset = true;
      continue;
    }
    if (v === 'quizLevel') {
      // 依序切換三個等級。
      app.settings.quizLevel = (app.settings.quizLevel % QUIZ_LEVELS.length) + 1;
      store.saveSettings(app.settings);
      continue;
    }
    app.settings[v] = !app.settings[v];
    // 探險中改設定時，自動使用護盾立即生效。
    if (app.world) app.world.autoGem = app.settings.autoGem;
    store.saveSettings(app.settings);
  }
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
 * 確認所有必要資源都在快取中，更新離線狀態（詢問本遊戲自己註冊的 Service Worker）。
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
 * 是否正在探險（沒有暫停）；這時先不顯示更新橫幅。
 * @returns {boolean} 探險進行中為 true。
 */
function isPlaying() {
  return app.codexAsking || (app.screen === 'game' && els.pauseCover.hidden);
}

/** 更新前暫停並存檔。 */
async function saveBeforeUpdate() {
  if (app.screen === 'game') pauseGame();
  await saveRun();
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
    beforeReload: saveBeforeUpdate,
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

/**
 * 在首頁顯示提示訊息。
 * @param {string[]} paragraphs 段落文字（內建字串）。
 */
function showHomeNotice(paragraphs) {
  els.homeNotice.innerHTML = paragraphs.map((p) => `<p>${p}</p>`).join('');
  els.homeNotice.hidden = paragraphs.length === 0;
}

/** 綁定所有事件。 */
function bindEvents() {
  els.themeBtn.addEventListener('click', cycleTheme);
  els.continueBtn.addEventListener('click', continueRun);
  els.charList.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.create) createCharacter(b.dataset.create);
    else if (b.dataset.char) selectCharacter(b.dataset.char);
  });
  $('rules-btn').addEventListener('click', openRules);
  $('stats-btn').addEventListener('click', openStats);
  $('settings-btn').addEventListener('click', openSettings);
  $('village-home-btn').addEventListener('click', goHome);
  $('codex-btn').addEventListener('click', () => openCodex());
  $('gift-btn').addEventListener('click', () => {
    const ch = currentChar();
    if (ch) openRewards(ch);
  });
  els.villageTabs.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    app.tab = b.dataset.tab;
    app.skillTrip = null;
    els.villageMessage.textContent = '';
    // 換分頁時回到頂端（地城分頁之後會自動捲到目前進度的關卡）。
    window.scrollTo(0, 0);
    els.villagePanel.scrollTop = 0;
    renderVillage();
  });
  els.villagePanel.addEventListener('click', onVillageClick);
  $('house-back-btn').addEventListener('click', leaveHouse);
  $('house-edit-btn').addEventListener('click', toggleHouseEdit);
  $('house-mini-toggle').addEventListener('click', toggleHouseMini);
  setHouseMini(loadHouseMini());
  $('house-bar').addEventListener('click', onHouseBarClick);
  $('house-float').addEventListener('click', onHouseFloatClick);
  window.addEventListener('resize', fitHouse);
  $('pause-btn').addEventListener('click', pauseGame);
  $('resume-btn').addEventListener('click', resumeGame);
  $('scroll-btn').addEventListener('click', useScroll);
  $('recall-btn').addEventListener('click', useScroll);
  $('abandon-btn').addEventListener('click', abandonRun);
  $('game-home-btn').addEventListener('click', goHome);
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal && performance.now() >= app.modalReady) closeModal(JSON.parse(els.modal.dataset.dismiss || 'null'));
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  bindStick();
  bindButtons();

  window.addEventListener('popstate', () => {
    if (app.ignorePop) {
      app.ignorePop = false;
      return;
    }
    if (app.screen === 'game') {
      if (app.ending) {
        history.pushState({ screen: 'game' }, '');
        return;
      }
      pauseGame();
      stopLoop();
    }
    if (app.screen !== 'home') {
      closeModal(null);
      showScreen('home');
      renderHome();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (app.screen === 'game') pauseGame();
    } else {
      if (app.screen === 'home') renderHome();
    }
  });
  window.addEventListener('pagehide', () => {
    if (app.screen === 'game') pauseGame();
  });
  window.addEventListener('resize', () => {
    if (app.screen === 'game' && app.renderer) {
      app.renderer.resize();
      if (!app.running && app.world) app.renderer.draw(app.world, 0);
    }
  });
  window.addEventListener('blur', resetInput);

  // 防止誤觸：iOS 捏合縮放、長按選單。
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

/**
 * 與遊戲大廳部署在同一網域時（大廳會在 localStorage 記錄自己的路徑），顯示返回大廳的連結。
 */
function setupPortalLink() {
  let path = null;
  try {
    path = localStorage.getItem('games.portal');
  } catch {
    // 忽略：無法讀取時不顯示連結。
  }
  if (!path || !path.startsWith('/') || path.startsWith('//')) return;
  for (const link of [$('portal-link'), ...document.querySelectorAll('a.portal')]) {
    link.href = path;
    link.hidden = false;
    link.addEventListener('click', leaveToPortal);
  }
}

/**
 * 回到大廳：先把進度存好才離開，大廳的「接著玩」才接得回來。以新分頁等方式開啟時不攔。
 * @param {MouseEvent} e 點擊事件。
 */
async function leaveToPortal(e) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  const { href } = e.currentTarget;
  if (app.house) await store.saveProgress(currentChar());
  await saveBeforeUpdate();
  location.href = href;
}

/** 啟動程式：讀取存檔後顯示首頁。 */
async function init() {
  // 遊玩歷程與帳號凍結（與大廳共用，見 playlog.js）。
  const play = trackPlay('pocketdungeon');
  guardFreeze({ onLock: play.flush, onUnlock: play.resume });
  applyTheme();
  // 圖資料（PNG 圖集）解碼完成後才能畫角色、怪物與道具圖。
  await spritesReady();
  fillIcons(document);
  bindEvents();
  if (history.state && history.state.screen) history.replaceState(null, '');
  const ok = await store.openDb();
  const data = await store.loadAll();
  app.chars = data.characters;
  app.run = data.run;
  app.shared = data.shared;
  app.codex = data.codex;
  app.claimed = data.claimed;
  app.claimedAt = data.claimedAt;
  app.claimCleared = data.claimCleared;
  app.current = data.meta.current && app.chars.has(data.meta.current) ? data.meta.current : null;
  const notices = [];
  if (!ok) notices.push('此瀏覽器無法儲存資料（可能是私密瀏覽模式），關閉後進度會遺失。');
  for (const p of data.problems) notices.push(`${p}。`);
  if (isIosBrowserTab()) {
    notices.push('建議用 Safari 的「分享 → 加入主畫面」安裝，並從主畫面圖示開啟：主畫面 App 與 Safari 的進度互不相通，只在 Safari 中玩時，7 天未使用可能被清除資料。');
  }
  showHomeNotice(notices);
  setupPortalLink();
  showScreen('home');
  renderHome();
  setupServiceWorker();
}

/** 測試與除錯用：取得目前的狀態（不影響遊戲）。 */
window.__pd = () => app;

init();
