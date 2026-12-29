// 遊戲大廳：列出各遊戲目錄、顯示進度與戰績、離線狀態，並可一次下載所有遊戲的離線資源。
// 每個遊戲部署在與本頁同層的獨立目錄（例如 ./sudoku/），各自擁有 Service Worker 與快取。
// 遊戲與大廳同網域，大廳以唯讀方式讀取各遊戲的 `<遊戲>.save`、`<遊戲>.stats` 顯示進度。
// 遊玩歷程（`games.history`）與帳號凍結（`games.freeze`）由共用模組 playlog.js 處理。

import { ART_GLYPHS } from './artGlyphs.js';
import { loadHistory, guardFreeze, validateFreeze, freezeAccount, formatClock, HISTORY_LIMIT } from './playlog.js';
import { REWARD_KEY, dailyProgress } from './learnReward.js';

/**
 * 遊戲清單：新增遊戲時加一筆，並把建置結果放到同名目錄。
 * `featured` 的遊戲顯示在「主打遊戲」，不列在下方遊戲列表；`record: 'rpg'` 的卡片改顯示角色與冒險紀錄（見 rpgRecordLines）。
 * `reward: true` 為學習遊戲，列在「獎勵遊戲」分頁（過關可拿口袋地城的獎勵禮包與入場卷），其餘列在「益智遊戲」分頁。
 * `tool: true` 為工具程式，列在「工具程式」分頁；沒有局數與難度，卡片紀錄見 toolRecordLines。
 */
const GAMES = [
  { dir: 'pocketdungeon', title: '口袋地城', desc: '像素動作 RPG，闖地城打倒 Boss', tags: [['layers', '多個地城'], ['sword', '多種職業']], featured: true, record: 'rpg' },
  { dir: 'sudoku', title: '數獨', desc: '9 × 9 經典數獨，邏輯推理', tags: [['layers', '4 種難度'], ['bulb', '提示・筆記']] },
  { dir: 'crossmath', title: '數學填字', desc: '交叉算式，用數字庫填滿空格', tags: [['layers', '4 種難度'], ['plus', '加減乘除']], reward: true },
  { dir: 'numberlink', title: '數字連線', desc: '連起相同數字，線不交叉並填滿棋盤', tags: [['layers', '4 種難度'], ['link', '4×4～10×10']] },
  { dir: 'idiom', title: '成語填字', desc: '選字完成成語，學會意思與用法', tags: [['layers', '4 種難度'], ['book', '成語卡・成語本']], reward: true },
  { dir: 'roll', title: '滾滾解謎', desc: '推箱子、浮起來、滑過去、彈上去', tags: [['layers', '4 章 80 關'], ['sparkle', '物理小知識']] },
  { dir: 'words', title: '英文單字連線', desc: '旅行與生活單字，配對學英文', tags: [['layers', '34 個分類'], ['book', '單字卡・單字本']], reward: true },
  { dir: 'spelling', title: '英文單字拼圖', desc: '看中文拼英文，高中 6,000 字分 6 級', tags: [['layers', '6 個 Level'], ['book', '發音・單字本']], reward: true },
  { dir: 'olympiad', title: '奧數挑戰', desc: '奧數選擇題，答錯有解題重點引導', tags: [['layers', '4 種難度'], ['bulb', '解題重點・錯題本']], reward: true },
  { dir: 'science', title: '自然探險', desc: '國小到國中自然科學，預習與複習', tags: [['layers', '低年級到國中'], ['book', '科學卡・複習本']], reward: true },
  { dir: 'writing', title: '作文工坊', desc: '從句子到文章，練習寫作', tags: [['layers', '國小到國中'], ['book', '寫作小卡・選寫']], reward: true },
  { dir: 'social', title: '社會科學', desc: '國小到國中歷史、地理與公民，預習與複習', tags: [['layers', '小三到國中'], ['book', '知識卡・今日複習']], reward: true },
  { dir: 'exam', title: '評量闖關', desc: '數學、國語、自然、社會，選範圍一關一關闖', tags: [['layers', '小一到國三'], ['book', '訂正關・模擬考']], reward: true },
  { dir: 'codebreaker', title: '密碼偵探', desc: '看回饋推理，破解保險箱的顏色密碼', tags: [['layers', '4 種難度'], ['lock', '推理回顧']] },
  { dir: 'calc', title: '計算機', desc: '四則運算、括號與百分比', tags: [['calc', '即時結果'], ['clock', '計算紀錄']], tool: true },
  { dir: 'recorder', title: '錄音程式', desc: '錄音、聲音分析與剪輯，看聲波與分貝', tags: [['mic', '分析・降噪'], ['download', 'WAV・M4A']], tool: true },
];

/**
 * 插圖上的文字：圖片本身不含文字與數字，由向量路徑（src/artGlyphs.js）疊在空白的方塊上。
 * 不用網頁文字：基線位置隨瀏覽器與字型不同，字會偏離方塊中央。
 * 座標以 512 × 384 的插圖為準，每筆為 [文字, 中心 x, 中心 y, 字級, 顏色, 旋轉角度]。
 */
const ART_TEXT = {
  sudoku: [['5', 222, 92, 46, '#1f5fe0'], ['8', 373, 92, 46, '#1f5fe0'], ['3', 297, 167, 46, '#1f5fe0'], ['1', 222, 242, 46, '#1f5fe0'], ['7', 373, 167, 46, '#1f5fe0'], ['9', 373, 242, 46, '#7a4a00']],
  crossmath: [
    ['3', 201, 76], ['+', 248, 76], ['4', 295, 76], ['=', 342, 76], ['7', 389, 76],
    ['+', 201, 125], ['5', 201, 173], ['=', 201, 221], ['8', 201, 270],
    ['+', 389, 125], ['2', 389, 173], ['=', 389, 221], ['9', 389, 270],
    ['+', 248, 270], ['1', 295, 270], ['=', 342, 270],
  ].map(([text, x, y]) => [text, x, y, 32, /\d/.test(text) ? '#7a3300' : '#1f5fe0']),
  idiom: [['一', 251, 136, 66, '#1f5a3c'], ['諾', 357, 136, 66, '#1f5a3c'], ['千', 251, 232, 66, '#1f5a3c'], ['金', 357, 232, 66, '#7a4a00']],
  words: [['apple', 390, 180, 34, '#1f5fe0', 5]],
  spelling: [['A', 151, 202, 62, '#6c42da'], ['B', 257, 202, 62, '#d62a69'], ['C', 359, 202, 62, '#a35c00']],
  calc: [['8 + 7', 324, 85, 40, '#0d4a34']],
};

/** 縮圖在 512 × 384 插圖中的範圍 [x, y, 邊長]，與 scripts/make-art.mjs 的縮圖範圍相同；只列有文字的插圖。 */
const THUMB_BOX = { sudoku: [140, 10, 320], crossmath: [140, 10, 320], idiom: [140, 10, 320], words: [140, 10, 339.4], spelling: [80, 30, 339.4], calc: [160, 10, 339.4] };

/** 難度代碼與名稱，依由易到難排列。 */
const DIFFICULTY_LABEL = { easy: '簡單', medium: '中等', hard: '困難', expert: '專家' };

/** 遊戲歷程在大廳顯示的筆數；其餘按「顯示更多」開啟列表。 */
const HISTORY_PREVIEW = 10;

/** 「接著玩」下方最多列出幾個最近玩過的遊戲。 */
const RECENT_LIMIT = 4;

/** 讓遊戲頁顯示「所有遊戲」連結的 localStorage 鍵（同網域共用）。 */
const PORTAL_KEY = 'games.portal';

const STATUS_TEXT = {
  ready: '離線可玩',
  none: '尚未下載',
  installing: '下載中…',
  incomplete: '資源不完整',
  unavailable: '目前無法取得',
  unsupported: '不支援離線',
};

const supported = 'serviceWorker' in navigator;
const statusEls = new Map();

/**
 * 產生引用內嵌圖示集的 SVG 標記。
 * @param {string} name 圖示名稱（不含 i- 前綴）。
 * @returns {string} SVG 字串。
 */
function icon(name) {
  return `<svg class="i" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/**
 * 產生疊在插圖上的文字（純裝飾，螢幕閱讀器略過）。
 * @param {string} dir 遊戲目錄。
 * @param {number[]} box 顯示範圍 [x, y, 寬, 高]，以 512 × 384 的插圖為準。
 * @returns {string} SVG 字串；沒有文字時為空字串。
 */
function artText(dir, box) {
  const items = ART_TEXT[dir];
  if (!items) return '';
  const texts = items.map(([text, x, y, size, color, angle = 0]) => `<path d="${ART_GLYPHS[text]}" fill="${color}" transform="translate(${x} ${y}) rotate(${angle}) scale(${size / 100})"/>`);
  return `<svg class="art-text" viewBox="${box.join(' ')}" aria-hidden="true">${texts.join('')}</svg>`;
}

/**
 * 產生遊戲縮圖（方形插圖加上文字）。
 * @param {string} dir 遊戲目錄。
 * @returns {string} HTML 字串，放在 .thumb 裡。
 */
function thumbArt(dir) {
  const [x, y, size] = THUMB_BOX[dir] || [];
  return `<img src="img/thumb-${dir}.webp" alt="" width="168" height="168" loading="lazy" decoding="async">${size ? artText(dir, [x, y, size, size]) : ''}`;
}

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
 * 將累計時間格式化為簡短的「x 小時」或「x 分」。
 * @param {number} ms 毫秒。
 * @returns {string} 時間字串。
 */
function formatDuration(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} 分`;
  const hours = ms / 3600000;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} 小時`;
}

/**
 * 將一段遊玩時間格式化為「x 分 y 秒」，超過 1 小時為「x 小時 y 分」。
 * @param {number} ms 毫秒。
 * @returns {string} 時間字串。
 */
function formatPlay(ms) {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h} 小時 ${m} 分`;
  return m ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

/**
 * 安全讀取 localStorage 的 JSON；不存在、無法讀取或格式錯誤時回傳 null。
 * @param {string} key 儲存鍵。
 * @returns {any} 解析結果。
 */
function readJson(key) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * 讀取某個遊戲的進度與戰績（唯讀，資料不完整時忽略）。
 * @param {{dir: string}} game 遊戲。
 * @returns {{unfinished: {difficulty: string, elapsedMs: number} | null, completed: number, noHint: number, totalMs: number, best: {difficulty: string, ms: number} | null}} 進度摘要。
 */
function readProgress(game) {
  const save = readJson(`${game.dir}.save`);
  const unfinished =
    save && !save.completed && DIFFICULTY_LABEL[save.difficulty] && Number.isFinite(save.elapsedMs)
      ? { difficulty: save.difficulty, elapsedMs: save.elapsedMs }
      : null;
  const stats = readJson(`${game.dir}.stats`) || {};
  let completed = 0;
  let noHint = 0;
  let totalMs = 0;
  let best = null;
  for (const key of Object.keys(DIFFICULTY_LABEL)) {
    const s = stats[key];
    if (!s || typeof s !== 'object') continue;
    if (Number.isFinite(s.completed)) completed += s.completed;
    if (Number.isFinite(s.noHint)) noHint += s.noHint;
    if (Number.isFinite(s.totalMs)) totalMs += s.totalMs;
    // 以最難的已完成難度作為代表紀錄。
    if (Number.isFinite(s.bestMs) && s.bestMs > 0) best = { difficulty: key, ms: s.bestMs };
  }
  return { unfinished, completed, noHint, totalMs, best };
}

/**
 * 跳脫 HTML 特殊字元（玩家自訂的角色名稱等）。
 * @param {string} text 文字。
 * @returns {string} 可安全放進 HTML 的文字。
 */
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * RPG 遊戲卡片的紀錄：冒險中時顯示角色、等級與所在樓層（按鈕顯示「繼續」），否則顯示擊敗 Boss、擊倒怪物與最深樓層。
 * 只讀取遊戲寫給大廳的 localStorage 摘要（`<dir>.save` 與 `<dir>.areaStats`），不讀遊戲內部的資料庫。
 * @param {{dir: string}} game 遊戲。
 * @returns {string[]} 兩行紀錄的 HTML。
 */
function rpgRecordLines(game) {
  const save = readJson(`${game.dir}.save`);
  const stats = readJson(`${game.dir}.areaStats`);
  let bosses = 0;
  let kills = 0;
  let depth = 0;
  let started = 0;
  for (const s of Object.values(stats && typeof stats === 'object' ? stats : {})) {
    if (!s || typeof s !== 'object') continue;
    if (Number.isFinite(s.completed)) bosses += s.completed;
    if (Number.isFinite(s.kills)) kills += s.kills;
    if (Number.isFinite(s.started)) started += s.started;
    if (Number.isFinite(s.bestDepth)) depth = Math.max(depth, s.bestDepth);
  }
  const summary = `${icon('trophy')} 擊敗 Boss ${bosses} 次・擊倒 ${kills} 隻`;
  if (save && !save.completed && typeof save.name === 'string' && Number.isInteger(save.level)) {
    const floor = Number.isInteger(save.depth) ? `・第 ${save.depth} 層` : '';
    return [`<span>${icon('sword')} ${esc(save.name)} Lv.${save.level}${floor}</span>`, `<span>${summary}</span>`];
  }
  if (!started) return [`<span>${icon('sword')} 建立角色，展開第一次冒險</span>`, `<span>${icon('star')} 深入地城，打倒 Boss 吧</span>`];
  return [`<span>${summary}</span>`, `<span>${icon('layers')} 最深到達第 ${depth} 層</span>`];
}

/**
 * 工具程式卡片的紀錄：計算機顯示計算紀錄筆數，錄音程式顯示錄音數量與總長度。
 * @param {{dir: string}} game 工具。
 * @returns {string[]} 紀錄的 HTML。
 */
function toolRecordLines(game) {
  if (game.dir === 'calc') {
    const list = readJson('calc.history');
    const count = Array.isArray(list) ? list.length : 0;
    return [`<span>${icon('clock')} ${count ? `最近 ${count} 筆計算` : '還沒有計算紀錄'}</span>`];
  }
  const s = readJson('recorder.summary');
  const has = s && Number.isInteger(s.count) && s.count > 0 && Number.isFinite(s.totalMs);
  return [`<span>${icon('mic')} ${has ? `${s.count} 段錄音・共 ${formatTime(s.totalMs)}` : '還沒有錄音'}</span>`];
}

/**
 * 取得遊戲目錄的完整網址（即該遊戲 Service Worker 的 scope）。
 * @param {{dir: string}} game 遊戲。
 * @returns {string} 以 / 結尾的網址。
 */
function scopeOf(game) {
  return new URL(`./${game.dir}/`, location.href).href;
}

// ---------- 畫面 ----------

/** 依目前時段更新問候語與圖示。 */
function renderGreeting() {
  const hour = new Date().getHours();
  let text = '晚安，來一局放鬆一下';
  let name = 'moon';
  if (hour >= 5 && hour < 11) {
    text = '早安，來一局醒醒腦';
    name = 'sun';
  } else if (hour >= 11 && hour < 17) {
    text = '午安，休息一下吧';
    name = 'sun';
  } else if (hour >= 17 && hour < 20) {
    text = '傍晚好，輕鬆玩一局';
    name = 'sunset';
  }
  document.getElementById('greeting').textContent = text;
  document.getElementById('greeting-icon').setAttribute('src', `img/ui-${name}.webp`);
}

/** 建立遊戲卡片（主打遊戲、獎勵遊戲、益智遊戲、工具程式）與「即將推出」卡片。 */
function renderGames() {
  const list = document.getElementById('games');
  const rewardList = document.getElementById('reward-games');
  const toolList = document.getElementById('tool-list');
  const featured = document.getElementById('featured');
  for (const game of GAMES) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.className = game.featured ? 'game-card featured' : 'game-card';
    a.href = `./${game.dir}/`;
    a.dataset.theme = game.dir;
    const [w, h] = game.featured ? [900, 450] : [560, 420];
    a.innerHTML = `
      <span class="card-main">
        <span class="card-art"><img src="img/card-${game.dir}.webp" alt="" width="${w}" height="${h}" loading="lazy" decoding="async">${artText(game.dir, [0, 0, 512, 384])}</span>
        <span class="card-body">
          <span class="game-title"></span>
          <span class="game-desc"></span>
          <span class="card-tags">${game.tags.map(([name, label]) => `<span class="tag">${icon(name)}${label}</span>`).join('')}</span>
          <span class="game-record"></span>
        </span>
      </span>
      <span class="card-foot">
        <span class="card-meta">
          ${game.reward ? '<span class="meta-chip reward-chip"><img src="img/ui-gift.webp" alt="" width="16" height="16">獎勵</span>' : ''}
          <span class="meta-chip update-chip" hidden>${icon('sparkle')}有新版本</span>
          <span class="meta-chip game-status">${icon('check')}<span class="status-text">檢查中…</span></span>
          <span class="game-version"></span>
        </span>
        <span class="play-btn">${icon('play')}${game.tool ? '開啟' : '開始'}</span>
      </span>`;
    a.querySelector('.game-title').textContent = game.title;
    a.querySelector('.game-desc').textContent = game.desc;
    statusEls.set(game.dir, a.querySelector('.game-status'));
    li.appendChild(a);
    (game.featured ? featured : game.tool ? toolList : game.reward ? rewardList : list).appendChild(li);
  }
  document.getElementById('featured-section').hidden = featured.children.length === 0;
  const soon = document.createElement('li');
  soon.className = 'coming-soon';
  soon.innerHTML = `${icon('plus')}<span>更多遊戲即將推出</span>`;
  list.appendChild(soon);
}

/**
 * 讀取每個遊戲最後一次遊玩的時間（由共用的遊玩歷程計算）。
 * @returns {Map<string, number>} 遊戲目錄 → 時間（毫秒），由新到舊。
 */
function lastPlayed() {
  const last = new Map();
  for (const r of historyEntries().entries) last.set(r.game, Math.max(last.get(r.game) || 0, r.end || r.start));
  return new Map([...last].sort((a, b) => b[1] - a[1]));
}

/**
 * 更新最上方的「接著玩」：玩到一半的遊戲優先（最近玩的在前），沒有時顯示剛玩過的遊戲；下方列出最近玩過的其他遊戲。
 * 主打遊戲有自己的大卡片，不重複列出；最近玩的就是主打遊戲時，把主打遊戲移到「接著玩」上面。
 * @param {{game: object, progress: {difficulty: string, elapsedMs: number}}[]} unfinished 玩到一半的遊戲，依最近遊玩排序。
 * @param {Map<string, number>} last 每個遊戲最後遊玩的時間，由新到舊。
 */
function renderResume(unfinished, last) {
  const played = [...last.keys()].map((dir) => GAMES.find((game) => game.dir === dir));
  const recent = played.filter((game) => !game.featured);
  const game = unfinished.length ? unfinished[0].game : recent.find((g) => !g.tool);
  const section = document.getElementById('resume-section');
  const featured = document.getElementById('featured-section');
  section.hidden = !game && recent.length === 0;
  const first = played.length && played[0].featured ? featured : section;
  const second = first === section ? featured : section;
  // 順序沒變就不搬動，避免打斷焦點與捲動位置。
  if (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_PRECEDING) second.before(first);

  const card = document.getElementById('resume-card');
  card.hidden = !game;
  if (game) {
    const progress = unfinished.length ? unfinished[0].progress : null;
    card.href = `./${game.dir}/`;
    document.getElementById('resume-thumb').innerHTML = thumbArt(game.dir);
    document.getElementById('resume-label').textContent = progress ? '繼續玩' : '再玩一次';
    document.getElementById('resume-title').textContent = game.title;
    document.getElementById('resume-detail').innerHTML = progress
      ? `${icon('layers')} ${DIFFICULTY_LABEL[progress.difficulty]}　${icon('clock')} ${formatTime(progress.elapsedMs)}`
      : `${icon('clock')} ${formatClock(last.get(game.dir))} 玩過`;
  }
  const list = document.getElementById('recent-list');
  list.innerHTML = '';
  for (const g of recent.filter((item) => item !== game).slice(0, RECENT_LIMIT)) {
    const li = document.createElement('li');
    li.innerHTML = `<a class="recent-card" href="./${g.dir}/"><span class="thumb">${thumbArt(g.dir)}</span><span class="recent-title"></span></a>`;
    li.querySelector('.recent-title').textContent = g.title;
    list.appendChild(li);
  }
  list.hidden = list.children.length === 0;
}

/** 依本機資料更新「接著玩」、「繼續遊戲」、各卡片戰績與戰績總覽。 */
function renderProgress() {
  const continueList = document.getElementById('continue-list');
  continueList.innerHTML = '';
  let completed = 0;
  let noHint = 0;
  let totalMs = 0;
  const unfinished = [];
  for (const game of GAMES) {
    const p = readProgress(game);
    completed += p.completed;
    noHint += p.noHint;
    totalMs += p.totalMs;

    const card = document.querySelector(`.game-card[data-theme="${game.dir}"]`);
    const record = card.querySelector('.game-record');
    const lines = [];
    if (game.record === 'rpg') {
      lines.push(...rpgRecordLines(game));
    } else if (game.tool) {
      lines.push(...toolRecordLines(game));
    } else {
      lines.push(`<span>${icon('trophy')} 已完成 ${p.completed} 局</span>`);
      if (p.best) lines.push(`<span>${icon('star')} ${DIFFICULTY_LABEL[p.best.difficulty]}最佳 ${formatTime(p.best.ms)}</span>`);
      else lines.push(`<span>${icon('star')} 挑戰第一個紀錄吧</span>`);
    }
    record.innerHTML = lines.join('');
    card.querySelector('.play-btn').innerHTML = `${icon('play')}${game.tool ? '開啟' : p.unfinished ? '繼續' : '開始'}`;

    // 主打遊戲的卡片已經在最上方顯示「繼續」，不再重複列在繼續遊戲。
    if (p.unfinished && !game.featured) unfinished.push({ game, progress: p.unfinished });
  }
  const last = lastPlayed();
  // 最近玩的排前面；沒有遊玩歷程的維持清單順序。
  unfinished.sort((a, b) => (last.get(b.game.dir) || 0) - (last.get(a.game.dir) || 0));
  for (const { game, progress } of unfinished) {
    const a = document.createElement('a');
    a.className = 'continue-card';
    a.href = `./${game.dir}/`;
    a.innerHTML = `
      <span class="thumb">${thumbArt(game.dir)}</span>
      <span class="continue-text">
        <span class="continue-title"></span>
        <span class="continue-detail">${icon('layers')} ${DIFFICULTY_LABEL[progress.difficulty]}　${icon('clock')} ${formatTime(progress.elapsedMs)}</span>
      </span>
      <span class="play-dot" aria-hidden="true">${icon('play')}</span>`;
    a.querySelector('.continue-title').textContent = game.title;
    continueList.appendChild(a);
  }
  renderResume(unfinished, last);
  const count = document.getElementById('continue-count');
  count.hidden = unfinished.length === 0;
  count.textContent = String(unfinished.length);
  document.getElementById('continue-empty').hidden = unfinished.length > 0;
  document.getElementById('stat-completed').textContent = String(completed);
  document.getElementById('stat-nohint').textContent = String(noHint);
  document.getElementById('stat-time').textContent = formatDuration(totalMs);
}

/** 大廳記住所選分頁的 localStorage 鍵。 */
const TAB_KEY = 'portal.tab';
/** 遊戲分頁（依畫面順序）。 */
const TABS = ['continue', 'reward', 'puzzle', 'tool'];

/**
 * 切換遊戲分頁（繼續遊戲、獎勵遊戲、益智遊戲、工具程式）。
 * @param {string} name 分頁名稱。
 * @param {boolean} [remember=false] 是否記住這次的選擇（玩家點選時）。
 */
function selectTab(name, remember = false) {
  for (const tab of TABS) {
    const on = tab === name;
    const btn = document.getElementById(`tab-${tab}`);
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    document.getElementById(`panel-${tab}`).hidden = !on;
  }
  if (!remember) return;
  try {
    localStorage.setItem(TAB_KEY, name);
  } catch {
    // 忽略：無法儲存時下次改用預設分頁。
  }
}

/**
 * 設定遊戲分頁：點選或用左右鍵切換；一開始顯示上次選的分頁，
 * 沒選過（或上次是繼續遊戲但已沒有玩到一半的遊戲）時，玩到一半的遊戲有 2 個以上就顯示繼續遊戲，
 * 否則顯示獎勵遊戲（只有 1 個時，最上方的「接著玩」已經顯示）。
 */
function setupTabs() {
  for (const tab of TABS) {
    const btn = document.getElementById(`tab-${tab}`);
    btn.addEventListener('click', () => selectTab(tab, true));
    /**
     * 左右鍵移到相鄰的分頁。
     * @param {KeyboardEvent} e 鍵盤事件。
     */
    btn.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
      selectTab(next, true);
      document.getElementById(`tab-${next}`).focus();
    });
  }
  let saved = null;
  try {
    saved = localStorage.getItem(TAB_KEY);
  } catch {
    saved = null;
  }
  const unfinished = document.getElementById('continue-list').children.length;
  if (!TABS.includes(saved) || (saved === 'continue' && !unfinished)) saved = unfinished > 1 ? 'continue' : 'reward';
  selectTab(saved);
}

/**
 * 建立一筆遊戲歷程的列表項目。
 * @param {{game: string, start: number, ms: number}} r 遊玩紀錄。
 * @param {Map<string, string>} titles 遊戲目錄對應的名稱。
 * @returns {HTMLLIElement} 列表項目。
 */
function historyItem(r, titles) {
  const li = document.createElement('li');
  li.className = 'history-item';
  li.innerHTML = `
    <span class="thumb">${thumbArt(r.game)}</span>
    <span class="history-text">
      <span class="history-title"></span>
      <span class="history-when">${icon('clock')} ${formatClock(r.start)} 開始</span>
    </span>
    <span class="history-ms">${formatPlay(r.ms)}</span>`;
  li.querySelector('.history-title').textContent = titles.get(r.game);
  return li;
}

/**
 * 讀取要顯示的遊戲歷程（只留大廳有的遊戲），由新到舊。
 * @returns {{entries: object[], titles: Map<string, string>, totalMs: number}} 紀錄、遊戲名稱與合計時間。
 */
function historyEntries() {
  const titles = new Map(GAMES.map((game) => [game.dir, game.title]));
  const entries = loadHistory().filter((r) => titles.has(r.game));
  return { entries, titles, totalMs: entries.reduce((sum, r) => sum + r.ms, 0) };
}

/**
 * 遊戲歷程：大廳只列最新的 10 筆；超過時顯示「顯示更多」，點了開啟最近 100 筆的列表。
 */
function renderHistory() {
  const { entries, titles, totalMs } = historyEntries();
  document.getElementById('history-summary').textContent = entries.length
    ? `最近 ${entries.length} 筆（最多保留 ${HISTORY_LIMIT} 筆），合計 ${formatPlay(totalMs)}`
    : '還沒有紀錄。進入任何遊戲玩超過 10 秒，就會記下開始時間與玩了多久。';
  const list = document.getElementById('history-list');
  list.innerHTML = '';
  for (const r of entries.slice(0, HISTORY_PREVIEW)) list.appendChild(historyItem(r, titles));
  const more = document.getElementById('history-more');
  more.hidden = entries.length <= HISTORY_PREVIEW;
  more.textContent = `顯示更多（最近 ${entries.length} 筆）`;
}

/** 開啟「最近的遊戲歷程」列表（最多 100 筆）。 */
function openHistoryDialog() {
  const { entries, titles, totalMs } = historyEntries();
  document.getElementById('history-dialog-summary').textContent = `共 ${entries.length} 筆，合計 ${formatPlay(totalMs)}`;
  const list = document.getElementById('history-all');
  list.innerHTML = '';
  for (const r of entries) list.appendChild(historyItem(r, titles));
  const dialog = document.getElementById('history-dialog');
  dialog.showModal();
  list.scrollTop = 0;
}

/** 設定遊戲歷程的「顯示更多」與列表的關閉（按鈕、點背景、Esc）。 */
function setupHistory() {
  const dialog = document.getElementById('history-dialog');
  document.getElementById('history-more').addEventListener('click', openHistoryDialog);
  document.getElementById('history-close').addEventListener('click', () => dialog.close());
  /**
   * 點對話框外的背景時關閉。
   * @param {MouseEvent} e 點擊事件。
   */
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

/**
 * 設定「凍結帳號」：輸入凍結時數與密碼（輸入兩次），凍結後整個大廳與所有遊戲都被凍結畫面蓋住。
 */
function setupFreeze() {
  const dialog = document.getElementById('freeze-dialog');
  const form = document.getElementById('freeze-form');
  const msg = document.getElementById('freeze-msg');
  const guard = guardFreeze({ onUnlock: refreshView });
  document.getElementById('freeze-btn').addEventListener('click', () => {
    form.reset();
    msg.textContent = '';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    document.getElementById('freeze-hours').focus();
  });
  /** 關閉設定視窗。 */
  const close = () => {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  };
  document.getElementById('freeze-cancel').addEventListener('click', close);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const hoursText = document.getElementById('freeze-hours').value.trim();
    const hours = /^\d+$/.test(hoursText) ? Number(hoursText) : NaN;
    const password = document.getElementById('freeze-password').value;
    const error = validateFreeze(hours, password, document.getElementById('freeze-confirm').value);
    if (error) {
      msg.textContent = `✕ ${error}`;
      return;
    }
    const submit = document.getElementById('freeze-submit');
    submit.disabled = true;
    const ok = await freezeAccount(password, hours);
    submit.disabled = false;
    if (!ok) {
      msg.textContent = '✕ 無法儲存凍結設定（瀏覽器可能禁止儲存資料）';
      return;
    }
    close();
    guard.check();
  });
}

/**
 * 更新遊戲卡片上的離線狀態。
 * @param {{dir: string}} game 遊戲。
 * @param {keyof STATUS_TEXT} status 狀態代碼。
 */
function setGameStatus(game, status) {
  const el = statusEls.get(game.dir);
  el.querySelector('.status-text').textContent = game.tool && status === 'ready' ? '離線可用' : STATUS_TEXT[status];
  el.querySelector('use').setAttribute('href', status === 'ready' ? '#i-check' : status === 'installing' ? '#i-download' : '#i-wifi-off');
  el.dataset.status = status;
}

// ---------- 離線資源 ----------

/**
 * 透過 MessageChannel 詢問 Service Worker 快取是否完整。
 * @param {ServiceWorker} sw Service Worker。
 * @returns {Promise<{ok: boolean}>} 回覆內容；逾時視為不完整。
 */
function checkCache(sw) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve({ ok: false }), 5000);
    /**
     * 接收回覆。
     * @param {MessageEvent} event 回覆事件。
     */
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data || { ok: false });
    };
    sw.postMessage({ type: 'CHECK_CACHE' }, [channel.port2]);
  });
}

/**
 * 查詢某個遊戲的離線狀態。
 * @param {{dir: string}} game 遊戲。
 * @returns {Promise<keyof STATUS_TEXT>} 狀態代碼。
 */
async function gameStatus(game) {
  if (!supported) return 'unsupported';
  // getRegistration 會回傳最接近的 scope；必須確認是該遊戲自己的註冊，而不是本頁的。
  const reg = await navigator.serviceWorker.getRegistration(scopeOf(game));
  if (!reg || reg.scope !== scopeOf(game)) return 'none';
  if (!reg.active) return reg.installing || reg.waiting ? 'installing' : 'none';
  const result = await checkCache(reg.active);
  return result.ok ? 'ready' : 'incomplete';
}

/**
 * 等待剛註冊的 Service Worker 安裝完成。
 * @param {ServiceWorkerRegistration} reg 註冊資訊。
 * @returns {Promise<boolean>} 成功啟用為 true，安裝失敗為 false。
 */
function waitForActive(reg) {
  if (reg.active && !reg.installing) return Promise.resolve(true);
  const worker = reg.installing || reg.waiting;
  if (!worker) return Promise.resolve(!!reg.active);
  return new Promise((resolve) => {
    /** 依狀態判斷安裝結果。 */
    const onChange = () => {
      if (worker.state === 'activated') resolve(true);
      else if (worker.state === 'redundant') resolve(false);
    };
    worker.addEventListener('statechange', onChange);
    onChange();
  });
}

/**
 * 下載某個遊戲的離線資源：註冊該遊戲目錄下的 Service Worker（效果等同開過一次該遊戲）。
 * @param {{dir: string}} game 遊戲。
 * @returns {Promise<keyof STATUS_TEXT>} 下載後的狀態。
 */
async function installGame(game) {
  const current = await gameStatus(game);
  if (current === 'ready' || current === 'unsupported') return current;
  setGameStatus(game, 'installing');
  try {
    const reg = await navigator.serviceWorker.register(`${scopeOf(game)}sw.js`, { scope: scopeOf(game) });
    if (!(await waitForActive(reg))) return 'incomplete';
  } catch {
    return 'unavailable';
  }
  return gameStatus(game);
}

/**
 * 取得某個遊戲自己的 Service Worker 註冊；尚未註冊時回傳 null。
 * @param {{dir: string}} game 遊戲。
 * @returns {Promise<ServiceWorkerRegistration | null>} 註冊資訊。
 */
async function gameRegistration(game) {
  if (!supported) return null;
  const reg = await navigator.serviceWorker.getRegistration(scopeOf(game));
  return reg && reg.scope === scopeOf(game) ? reg : null;
}

/**
 * 判斷遊戲是否已下載好新版、等待玩家在遊戲內按「重新整理以更新」。
 * @param {{dir: string}} game 遊戲。
 * @returns {Promise<boolean>} 有等待中的新版時為 true。
 */
async function hasPendingUpdate(game) {
  const reg = await gameRegistration(game);
  return !!(reg && reg.active && reg.waiting);
}

/**
 * 在遊戲卡片顯示目前版本，以及已下載、等待玩家更新的新版本。
 * @param {{dir: string}} game 遊戲。
 */
async function renderGameVersion(game) {
  const el = document.querySelector(`.game-card[data-theme="${game.dir}"] .game-version`);
  const reg = await gameRegistration(game);
  const current = reg && reg.active ? (await checkCache(reg.active)).label : null;
  const next = reg && reg.active && reg.waiting ? (await checkCache(reg.waiting)).label : null;
  let text = current ? `版本 ${current}` : '';
  if (next) text += `\n新版 ${next} 已下載`;
  el.textContent = text;
}

/** 大廳一直開著時，檢查大廳與各遊戲新版本的間隔（毫秒）。 */
const UPDATE_INTERVAL_MS = 10 * 60 * 1000;

/** 上次替遊戲檢查更新的時間。 */
let lastUpdateCheck = 0;

/**
 * 有網路時替每個已下載的遊戲檢查新版本，並在背景下載完成；不會直接切換版本，
 * 由玩家進入遊戲後按「重新整理以更新」決定何時更新，避免影響進行中的局。
 * @param {boolean} [force=false] 為 true 時忽略 10 分鐘的檢查間隔。
 */
async function checkGameUpdates(force = false) {
  if (!supported || !navigator.onLine) return;
  if (!force && Date.now() - lastUpdateCheck < 10 * 60 * 1000) return;
  lastUpdateCheck = Date.now();
  await Promise.all(
    GAMES.map(async (game) => {
      const reg = await gameRegistration(game);
      if (!reg || !reg.active) return;
      try {
        await reg.update();
      } catch {
        return;
      }
      const worker = reg.installing;
      if (!worker) return;
      await new Promise((resolve) => {
        /** 新版安裝完成或失敗時結束等待。 */
        const onChange = () => {
          if (worker.state !== 'installing') resolve();
        };
        worker.addEventListener('statechange', onChange);
        onChange();
      });
    }),
  );
  refreshAll();
}

/**
 * 重新整理所有遊戲的離線狀態、新版本標記、就緒標記與「準備出發」區塊。
 */
async function refreshAll() {
  const statuses = await Promise.all(
    GAMES.map(async (game) => {
      const status = await gameStatus(game);
      setGameStatus(game, status);
      return status;
    }),
  );
  const updates = await Promise.all(GAMES.map(hasPendingUpdate));
  GAMES.forEach((game, idx) => {
    document.querySelector(`.game-card[data-theme="${game.dir}"] .update-chip`).hidden = !updates[idx];
  });
  const updateNames = GAMES.filter((_, idx) => updates[idx]).map((game) => game.title);
  await Promise.all(GAMES.map(renderGameVersion));
  const readyCount = statuses.filter((s) => s === 'ready').length;
  const allReady = readyCount === GAMES.length;
  const chip = document.getElementById('ready-chip');
  chip.innerHTML = `${icon(allReady ? 'plane' : 'wifi-off')}離線就緒 ${readyCount}/${GAMES.length}`;
  chip.classList.toggle('ready', allReady);

  const prepare = document.getElementById('prepare');
  prepare.classList.toggle('done', allReady);
  document.getElementById('prepare-icon').setAttribute('src', `img/ui-${allReady ? 'check' : 'plane'}.webp`);
  document.getElementById('prepare-title').textContent = allReady ? '可以出發了' : '準備出發';
  let desc = allReady
    ? '所有遊戲都已下載，沒有網路也能玩。'
    : '連網時會自動下載所有遊戲；完成後搭機或沒有網路時也能玩。';
  if (updateNames.length) {
    desc += `${updateNames.join('、')}已下載新版本，進入遊戲後點上方「重新整理以更新」即可使用。`;
  }
  document.getElementById('prepare-desc').textContent = desc;

  const btn = document.getElementById('download-btn');
  const hint = document.getElementById('download-hint');
  const pending = statuses.some((s) => s !== 'ready' && s !== 'unsupported');
  btn.hidden = !supported || !pending;
  btn.disabled = !navigator.onLine;
  hint.hidden = btn.hidden || navigator.onLine;
  hint.textContent = '目前沒有網路，連網後才能下載。';
}

let downloading = false;

/**
 * 一次下載所有遊戲的離線資源；已在下載中時忽略。
 */
async function downloadAll() {
  if (downloading) return;
  downloading = true;
  const btn = document.getElementById('download-btn');
  const label = document.getElementById('download-label');
  btn.disabled = true;
  label.textContent = '下載中…';
  for (const game of GAMES) setGameStatus(game, await installGame(game));
  label.textContent = '重新下載離線資源';
  downloading = false;
  await refreshAll();
}

/**
 * 有網路時自動下載尚未就緒的遊戲（全部約數百 KB），不需玩家逐一開啟遊戲。
 * 裝置開啟省數據模式時不自動下載，改由玩家按按鈕。
 */
async function autoDownload() {
  const saveData = navigator.connection && navigator.connection.saveData;
  if (!supported || !navigator.onLine || saveData) return;
  const statuses = await Promise.all(GAMES.map(gameStatus));
  if (statuses.some((s) => s === 'none' || s === 'incomplete')) downloadAll();
}

/**
 * 設定大廳本身的離線狀態。
 * @param {string} text 狀態文字。
 */
function setPortalStatus(text) {
  document.getElementById('portal-status').textContent = text;
}

/**
 * 顯示大廳版本。目前頁面由控制它的 Service Worker 提供，所以以控制者的版本為準；
 * 背景已下載的新版會在下次開啟時套用。
 * @param {ServiceWorkerRegistration} reg 大廳的註冊資訊。
 * @param {string | undefined} activeLabel 最新啟用版本的標籤。
 */
async function renderPortalVersion(reg, activeLabel) {
  const own = new URL('./sw.js', location.href).href;
  const controller = navigator.serviceWorker.controller;
  const current = controller && controller.scriptURL === own ? (await checkCache(controller)).label : activeLabel;
  let text = current ? `大廳版本 ${current}` : '';
  if (current && activeLabel && activeLabel !== current) text += `（新版 ${activeLabel} 已下載，下次開啟時套用）`;
  document.getElementById('version-line').textContent = text;
}

/** 大廳的 Service Worker 註冊資訊；註冊成功後才有值。 */
let portalReg = null;
let lastPortalCheck = 0;
/** 玩家是否已在大廳點按過；點按過就不自動重新載入，改顯示更新列，避免打斷操作。 */
let touched = false;
/** 載入這個頁面的大廳版本（由當時的控制者回報）；用來排除版本沒變的 controllerchange。 */
let loadVersion = Promise.resolve(null);

/**
 * 檢查大廳是否有新版本（最多每分鐘一次）。iOS 從主畫面開啟的 App 常是從背景恢復、不會重新載入，
 * 所以除了開啟時，每次切回前景與恢復連線時也要檢查，否則要關掉 App 兩次才會看到新版。
 */
async function checkPortalUpdate() {
  if (!portalReg || !navigator.onLine || Date.now() - lastPortalCheck < 60 * 1000) return;
  lastPortalCheck = Date.now();
  try {
    await portalReg.update();
  } catch {
    // 忽略：網路不穩時下次再檢查。
  }
}

/**
 * 大廳的新版本已啟用（新版 Service Worker 接管這個頁面）：大廳本身沒有進行中的狀態，
 * 玩家還沒操作或頁面在背景時直接重新載入；正在操作時顯示更新列，由玩家點按套用。
 * 剛重新載入時瀏覽器偶爾會再觸發一次版本相同的 controllerchange，版本沒變就忽略，避免多餘的重新載入。
 */
async function onPortalUpdated() {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  const [before, now] = await Promise.all([loadVersion, checkCache(controller).then((r) => r.version)]);
  if (!now || now === before) return;
  if (!touched || document.visibilityState === 'hidden') {
    location.reload();
    return;
  }
  document.getElementById('portal-update').hidden = false;
}

/**
 * 註冊大廳的 Service Worker（只快取大廳本身），並更新狀態。
 */
async function setupPortalWorker() {
  if (!supported) {
    setPortalStatus('此瀏覽器不支援離線使用');
    return;
  }
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch {
    setPortalStatus('開發模式：大廳未啟用離線快取');
    return;
  }
  portalReg = reg;
  // 先前已有舊版控制這個頁面時，新版啟用會觸發 controllerchange；第一次安裝不會觸發。
  const controller = navigator.serviceWorker.controller;
  if (controller) {
    loadVersion = checkCache(controller).then((r) => r.version || null);
    navigator.serviceWorker.addEventListener('controllerchange', onPortalUpdated);
  }
  if (await waitForActive(reg)) {
    const result = await checkCache(reg.active);
    setPortalStatus(result.ok ? '大廳已可離線開啟' : '大廳離線資源下載中…');
    renderPortalVersion(reg, result.label);
  } else {
    setPortalStatus('大廳離線資源下載失敗，請連網後重新開啟');
  }
  checkPortalUpdate();
}

// ---------- 啟動 ----------

/**
 * 判斷是否已從主畫面以 App 模式開啟。
 * @returns {boolean} 是時為 true。
 */
function isStandalone() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * 判斷目前的手機平台。
 * @returns {'ios' | 'android' | 'other'} 平台。
 */
function mobilePlatform() {
  if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return 'other';
}

/** Chrome 提供的安裝提示事件，保留到玩家按下「安裝到主畫面」時使用。 */
let installPrompt = null;

/**
 * 設定 Android Chrome 的一鍵安裝：攔截瀏覽器的安裝提示，改由「安裝到主畫面」按鈕觸發。
 */
function setupInstall() {
  const btn = document.getElementById('install-btn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    btn.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    btn.hidden = true;
    showNotice('已安裝到主畫面。之後請從主畫面的「遊戲飛行」圖示開啟。');
  });
}

/**
 * 在大廳顯示提示訊息。
 * @param {string} text 訊息（內建字串）。
 */
function showNotice(text) {
  const notice = document.getElementById('notice');
  notice.innerHTML = `${icon('info')} ${text}`;
  notice.hidden = false;
}

/**
 * 記錄大廳網址，讓同網域的遊戲首頁可以顯示返回大廳的連結。
 */
function rememberPortal() {
  try {
    localStorage.setItem(PORTAL_KEY, new URL('./', location.href).pathname);
  } catch {
    // 忽略：無法儲存時遊戲頁不顯示返回連結。
  }
}

/**
 * 作答獎勵提示：顯示今天已經達標幾局（各遊戲達標時在 `games.rewards` 寫入 `daily:日期:n`，見 learnReward.js）。
 */
function renderRewardTip() {
  const el = document.getElementById('reward-daily');
  if (!el) return;
  const { rounds, max } = dailyProgress(readJson(REWARD_KEY));
  const done = rounds >= max;
  el.textContent = done
    ? `✓ 今天 ${max} 局都達標了，到口袋地城點 🎁 領入場卷`
    : rounds
      ? `今天達標 ${rounds}／${max} 局，再玩一局還能多拿 1 張入場卷`
      : `今天還沒達標，玩一局學習遊戲就能拿到今天的入場卷（最多 ${max} 局）`;
  el.classList.toggle('done', done);
}

/** 回到大廳（含從遊戲按返回、從背景切回）時更新進度與狀態。 */
function refreshView() {
  renderGreeting();
  renderRewardTip();
  renderProgress();
  renderHistory();
  refreshAll();
  checkPortalUpdate();
  checkGameUpdates();
}

/** 啟動大廳。 */
function init() {
  renderGames();
  renderRewardTip();
  setupFreeze();
  setupHistory();
  rememberPortal();
  setupInstall();
  const platform = mobilePlatform();
  if (platform !== 'other' && !isStandalone()) {
    // 手機瀏覽器分頁中開啟（尚未從主畫面開啟）：展開安裝說明並提示。
    document.getElementById('help').open = true;
    showNotice(
      platform === 'ios'
        ? '建議用 Safari 的「分享 → 加入主畫面」安裝，並固定從主畫面圖示開啟；只在 Safari 中玩時，7 天未使用可能被清除資料。'
        : '建議安裝到主畫面：點「安裝到主畫面」按鈕，或 Chrome 右上角 ⋮ →「安裝應用程式」。步驟見下方「出發前檢查」。',
    );
  }
  document.getElementById('download-btn').addEventListener('click', downloadAll);
  /** 記錄玩家已操作過大廳。 */
  const markTouched = () => {
    touched = true;
  };
  document.addEventListener('pointerdown', markTouched, { capture: true, once: true });
  document.addEventListener('keydown', markTouched, { capture: true, once: true });
  document.getElementById('portal-update').addEventListener('click', () => location.reload());
  window.addEventListener('online', () => {
    refreshAll();
    checkPortalUpdate();
    autoDownload();
    checkGameUpdates(true);
  });
  window.addEventListener('offline', refreshAll);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) refreshView();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshView();
  });
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    checkPortalUpdate();
    checkGameUpdates(true);
  }, UPDATE_INTERVAL_MS);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  setupPortalWorker();
  refreshView();
  setupTabs();
  autoDownload();
}

init();
