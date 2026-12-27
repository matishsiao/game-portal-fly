// 提案外觀需要的畫面結構：左上角回大廳、返回箭頭、分頁圖示、結算主角與裝備對照。只調整已畫好的畫面，不改規則與資料。

import { itemDataUrl, itemIconName } from '../../js/pd/sprites.js';
import { describeStats } from '../../js/pd/rules.js';
import { slotFor } from '../../js/pd/village.js';
import { RARITIES } from '../../js/pd/data.js';

/** 圖片資料夾（相對於頁面的 base）。 */
const IMG = 'dev/ui-proposal/img/';
/** 圖示的 HTML。 */
const icon = (name) => `<img class="px-icon" src="${IMG}i-${name}.webp" alt="">`;
/** 村莊分頁的圖示；「家園」用菜圃，不用小房子，避免和「回到大廳」混淆。 */
const TAB_ICONS = { gate: 'gate', shop: 'shop', smith: 'smith', gem: 'gem', bag: 'bag', home: 'garden', skill: 'skill', hero: 'hero' };

/**
 * 產生階梯角的九宮格外框（SVG，1 格 = 2 CSS px），上下左右各 5 格、下緣加上厚度。
 * @param {{line: string, face: string, hi?: string, lip?: string, lipH?: number, rim?: string, rivet?: string}} c 外框線、面、上緣亮邊、厚邊顏色與格數、內圈（稀有度）、四角鉚釘。
 * @returns {string} CSS 的 url()。
 */
function frame({ line, face, hi, lip, lipH = 0, rim, rivet }) {
  const W = 16;
  const H = 16 + lipH;
  const rects = [];
  /** 加入一個矩形。 */
  const rect = (x, y, w, h, fill) => rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`);
  /** 畫出四角為階梯的矩形；steps 為由上往下每一列往內縮的格數。 */
  const stepped = (x, y, w, h, steps, fill) => {
    steps.forEach((s, i) => rect(x + s, y + i, w - 2 * s, h - 2 * i, fill));
  };
  stepped(0, 0, W, H, [3, 1, 1, 0], line);
  if (lipH) stepped(1, 1, W - 2, H - 2, [2, 1, 0], lip);
  stepped(1, 1, W - 2, 14, [2, 1, 0], rim || face);
  if (rim) stepped(2, 2, W - 4, 12, [1, 0], face);
  if (hi) {
    rect(3, 1, W - 6, 1, hi);
    rect(2, 2, 1, 2, hi);
  }
  if (rivet) for (const [x, y] of [[2, 2], [W - 3, 2], [2, 13], [W - 3, 13]]) rect(x, y, 1, 1, rivet);
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * 4}" height="${H * 4}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">${rects.join('')}</svg>`)}")`;
}

/** 兩個方向、淺色與深色的外框配色。 */
const FRAMES = {
  a: {
    light: {
      card: { line: '#3a1d4f', face: '#fffaf0', hi: '#ffffff', lip: '#cbb2d8', lipH: 2 }, go: { line: '#3b1a08', face: '#ffc83d', hi: '#fff0a6', lip: '#b8740c', lipH: 2 },
      main: { line: '#2b0b1c', face: '#a3283c', hi: '#dd6476', lip: '#5e1226', lipH: 2 }, deep: { line: '#1e0c2c', face: '#53307a', hi: '#8c62b8', lip: '#301548', lipH: 2 },
      well: { line: '#cbb2d8', face: '#efe3f2' }, panel: { line: '#3a1d4f', face: '#fffaf0', hi: '#ffffff', lip: '#a78abb', lipH: 2 },
      r0: { line: '#3a1d4f', face: '#f6f1f4', rim: '#a49aa6' }, r1: { line: '#3a1d4f', face: '#e6f6e0', rim: '#3da24b' }, r2: { line: '#3a1d4f', face: '#e0edff', rim: '#3a7ee0' }, r3: { line: '#3a1d4f', face: '#fff0c2', rim: '#e39a12' }, slot: { line: '#3a1d4f', face: '#fffaf0' }, book: { line: '#3a1d4f', face: '#f3e8fc', rim: '#9a6ac8' },
    },
    dark: {
      card: { line: '#0c0512', face: '#35223f', hi: '#5a3f69', lip: '#1c0f25', lipH: 2 }, well: { line: '#4b3358', face: '#271731' }, panel: { line: '#c89a3a', face: '#2c1b36', hi: '#4b3358', lip: '#160a1e', lipH: 2 },
      r0: { line: '#0c0512', face: '#3a2a44', rim: '#a99fb0' }, r1: { line: '#0c0512', face: '#22402c', rim: '#5fd068' }, r2: { line: '#0c0512', face: '#213657', rim: '#5aa7ff' }, r3: { line: '#0c0512', face: '#4d3816', rim: '#f2b84b' }, slot: { line: '#0c0512', face: '#35223f' }, book: { line: '#0c0512', face: '#3a2750', rim: '#b58ae0' },
    },
  },
  b: {
    light: {
      well: { line: '#b5803f', face: '#f6d592' }, dim: { line: '#1c0d10', face: '#4b2a22', hi: '#6b4030' },
      r0: { line: '#17101c', face: '#352a3c', rim: '#8d8896', rivet: '#e4e0ea' }, r1: { line: '#17101c', face: '#1f3a28', rim: '#4fb35c', rivet: '#d4ffd0' }, r2: { line: '#17101c', face: '#1f3052', rim: '#4d93f2', rivet: '#d6e8ff' }, r3: { line: '#17101c', face: '#4a3210', rim: '#f0ac2c', rivet: '#fff3b8' }, slot: { line: '#17101c', face: '#352a3c', rim: '#6d6876', rivet: '#b9b4c2' }, book: { line: '#17101c', face: '#36234c', rim: '#a77bd6', rivet: '#ecd9ff' },
    },
    dark: { well: { line: '#5d3b2c', face: '#2b1a1c' }, paper: { line: '#0e0608', face: '#3d2726', hi: '#5f3f36', rim: '#6d4a34' } },
  },
};

/** 把外框寫成 CSS 變數（--f-名稱）；深色沒有寫到的沿用淺色。 */
function installFrames(style) {
  const css = [':root', ':root[data-theme="dark"]'].map((sel, i) => `${sel}{${Object.entries(FRAMES[style][i ? 'dark' : 'light']).map(([k, c]) => `--f-${k}:${frame(c)};`).join('')}}`).join('');
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
}

/** 左上角「回到大廳」的連結；網址與原本的「‹ 所有遊戲」相同。 */
const lobbyLink = () => `<a class="nav-btn lobby-btn" href="${localStorage.getItem('games.portal') || '../'}" aria-label="回到大廳">${icon('home')}</a>`;

/** 首頁固定的部分。 */
function dressHome(style) {
  const header = document.querySelector('.home-header');
  header.insertAdjacentHTML('afterbegin', `<img class="hero-art" src="${IMG}${style}-hero.webp" alt="">${lobbyLink()}`);
  document.querySelector('#portal-link').style.display = 'none';
  for (const [id, name] of [['rules-btn', 'rules'], ['stats-btn', 'stats'], ['settings-btn', 'settings']]) document.getElementById(id).insertAdjacentHTML('afterbegin', icon(name));
  document.querySelector('.hero-sub').innerHTML = '復古像素動作 RPG<br>一趟 5～10 分鐘';
}

/** 村莊頂部列與分頁、暫停選單。 */
function dressVillage() {
  const back = document.querySelector('#village-home-btn');
  back.insertAdjacentHTML('beforebegin', lobbyLink());
  back.className = 'nav-btn back-btn';
  back.setAttribute('aria-label', '回遊戲首頁');
  back.innerHTML = icon('back');
  document.querySelector('.village-info div').append(document.querySelector('#village-gold'));
  document.querySelector('#codex-btn').firstChild.replaceWith(Object.assign(new Image(), { className: 'px-icon', src: itemDataUrl('skillbook'), alt: '' }));
  document.querySelector('#gift-btn').firstChild.replaceWith(Object.assign(new Image(), { className: 'px-icon', src: itemDataUrl('gift'), alt: '' }));
  for (const b of document.querySelectorAll('.village-tabs button')) b.innerHTML = `${icon(TAB_ICONS[b.dataset.tab])}<span>${b.textContent}</span>`;
  const home = document.querySelector('#game-home-btn');
  home.innerHTML = `${icon('camp')}<span>回遊戲首頁<small>保留進度</small></span>`;
  home.insertAdjacentHTML('afterend', lobbyLink().replace('nav-btn lobby-btn', 'link-btn lobby-row').replace('</a>', '<span>回到大廳<small>先存好探險再離開</small></span></a>'));
}

/** 角色卡：把一整行說明拆成容易讀的短行。 */
function dressChars() {
  for (const small of document.querySelectorAll('.char-card:not(.empty) .char-text small:not(.gold-text):not([data-done])')) {
    const [title, lv, place] = small.textContent.split('・');
    small.dataset.done = '1';
    small.innerHTML = `<span>${title.trim()} ${lv}</span><span>${place}</span>`;
  }
  // 原文的 🎁 改成圖示的說法，並縮短成一行。
  const gift = document.querySelector('#home-gifts small');
  if (gift && gift.textContent.includes('🎁')) gift.textContent = '選角色進村莊，點右上角的禮物領取';
  const theme = document.querySelector('#theme-btn');
  const text = theme.textContent;
  const name = { '主題：跟隨系統': 'system', '主題：淺色': 'light', '主題：深色': 'dark' }[text.trim()];
  if (name) {
    theme.innerHTML = icon(name);
    theme.setAttribute('aria-label', `切換主題，目前為${text.trim().slice(3)}`);
  }
}

/** 裝備的一欄對照。 */
function side(label, it) {
  if (!it) return `<div class="side"><small>${label}</small><span class="inv-cell empty"></span><b>沒有裝備</b></div>`;
  return `<div class="side"><small>${label}</small><span class="inv-cell r${it.rarity}"><img src="${itemDataUrl(itemIconName(it))}" alt=""></span><b class="item-name r${it.rarity}">${it.name}${it.enhance ? ` +${it.enhance}` : ''}</b><span class="side-lv"><span class="rarity r${it.rarity}">${RARITIES[it.rarity].name}</span> Lv.${it.level}</span><span class="side-stats">${describeStats(it).split('、').join('<br>')}</span></div>`;
}

/** 對話框：結算加上主角與所得格子，裝備加上左右對照。 */
function dressModal() {
  const dialog = document.querySelector('#modal .dialog');
  const body = document.querySelector('#modal-body');
  const title = document.querySelector('#modal-title').textContent;
  if (document.querySelector('#modal').hidden || !body.firstElementChild || body.querySelector('[data-done]')) return;
  const mark = document.createElement('i');
  mark.dataset.done = '1';
  mark.hidden = true;
  body.append(mark);
  dialog.classList.remove('win', 'lose', 'gear');
  const app = window.__pd();
  const ch = app.chars.get('warrior');
  const list = body.querySelector('.result-list');
  if (list && ['探險成功！', '倒下了…', '使用回城卷軸', '放棄探險'].includes(title)) {
    const lose = title === '倒下了…' || title === '放棄探險';
    dialog.classList.add(lose ? 'lose' : 'win');
    body.insertAdjacentHTML('afterbegin', `<img class="result-hero" src="${IMG}${lose ? 'rest' : 'win'}.webp" alt="">`);
    const badge = body.querySelector('.record-badge');
    if (badge) body.querySelector('.result-hero').after(badge);
    for (const dt of [...list.querySelectorAll('dt')]) {
      const dd = dt.nextElementSibling;
      const div = document.createElement('div');
      dt.innerHTML = dt.textContent.replace('／', '／<wbr>');
      dt.before(div);
      div.append(dt, dd);
      // 括號裡的補充另起一行，主要數字才看得清楚。
      if (dt.textContent !== '地城' && !dd.querySelector('small')) dd.innerHTML = dd.textContent.replace(/（(.+)）/, '<small>$1</small>');
    }
    list.after(...[body.querySelector('.swept')].filter(Boolean));
    for (const li of body.querySelectorAll('.loot-list li')) {
      const name = li.querySelector('.item-name').textContent;
      const it = [...ch.bag].reverse().find((i) => `${i.name}${i.enhance ? ` +${i.enhance}` : ''}` === name && li.textContent.includes(`Lv.${i.level}`));
      if (it) li.insertAdjacentHTML('afterbegin', `<span class="inv-cell r${it.rarity}"><img src="${itemDataUrl(itemIconName(it))}" alt=""></span>`);
    }
  } else if (title === '裝備' && body.querySelector('.menu-list')) {
    const name = body.querySelector('.item-name').textContent;
    const it = ch.bag.find((i) => `${i.name}${i.enhance ? ` +${i.enhance}` : ''}` === name);
    if (!it || it.slot === 'accessory') return;
    dialog.classList.add('gear');
    body.insertAdjacentHTML('afterbegin', `<div class="versus">${side('目前穿的', ch.equipped[slotFor(ch, it)])}<i class="arrow" aria-hidden="true"></i>${side('這一件', it)}</div>`);
    const compare = body.querySelector('.compare');
    if (compare) body.querySelector('.versus').after(compare);
    compare?.insertAdjacentHTML('afterbegin', '<small>換上後</small>');
    for (const e of body.querySelectorAll('.shop-row .item-title, .shop-row .item-stats:not(.muted):not(.status-line)')) e.remove();
  }
}

/**
 * 套用提案外觀，並在畫面重新繪製後補上結構。
 * @param {'a' | 'b'} style 方向。
 */
export function applySkin(style) {
  installFrames(style);
  dressHome(style);
  dressVillage();
  dressChars();
  new MutationObserver(() => {
    dressChars();
    dressModal();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
}
