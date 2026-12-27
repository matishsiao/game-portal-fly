// 要檢查的畫面清單：網址參數（測試存檔的狀態）與打開畫面的步驟，供 ui-shots.mjs 使用。

/** 進入主要角色的村莊並切到指定分頁。 */
const go = (tab, more = '') => `await tap('[data-char="warrior"]'); await until(() => app.screen === 'village'); await tap('[data-tab="${tab}"]'); ${more}`;

/** 繼續探險並立刻以指定的方式結束，等結算出現。 */
const end = (how) => `await tap('#continue-btn'); await until(() => app.world); await tap('#resume-btn'); window.${how}(); await until(() => !$('#modal').hidden);`;

/** 走進家裡，再與指定的物件或田地互動。 */
const house = (more = '') => go('home', `await tap('[data-go-house]'); await until(() => app.house); ${more}`);

/** 接續正在顯示題目卡的探險。 */
const card = (more = '') => `await tap('#continue-btn'); await until(() => app.world); $('#pause-cover').hidden = true; await until(() => app.quiz && app.quiz.phase !== 'wait'); ${more}`;

/** 等防誤觸時間過去，再點第幾個選項：對的或錯的。 */
const answer = (right) => `await until(() => performance.now() > app.quiz.ready); const q = app.quiz.question || app.world.altar.question; await tap('#quiz-options button:nth-child(' + ((${right} ? q.answer : (q.answer + 1) % q.options.length) + 1) + ')');`;

/** 接續探險，留在地圖上（不推進時間，畫面才會固定）。 */
const field = (more = '') => `await tap('#continue-btn'); await until(() => app.world); await tap('#resume-btn'); ${more} await new Promise((r) => setTimeout(r, 120)); app.running = false;`;

/** 從書的短文換到題目。 */
const toAsk = "await until(() => performance.now() > app.quiz.ready); await tap('#quiz-next'); await until(() => app.quiz.phase === 'ask');";

/** 書的題目：等防誤觸時間過去，再點對的或錯的選項。 */
const bookAnswer = (right) => `await until(() => performance.now() > app.quiz.ready); { const s = app.world.books.floors[app.world.floorIndex]; await tap('#quiz-options button:nth-child(' + (s.order.indexOf(${right ? 0 : 1}) + 1) + ')'); }`;

/** 所有畫面：名稱對應 query（ui-check.html 的參數）與 run（在頁面執行的步驟）。 */
export const SCREENS = {
  home: {},
  'home-run': { query: 'run=1' },
  'home-new': { query: 'state=new' },
  create: { run: "await tap('[data-create]');" },
  rules: { run: "await tap('#rules-btn');" },
  stats: { run: "await tap('#stats-btn');" },
  'stats-reset': { run: "await tap('#stats-btn'); await tap('#modal-actions .danger');" },
  settings: { run: "await tap('#settings-btn');" },
  'other-run': { query: 'run=1', run: "await tap('[data-char=archer]');" },
  update: { run: "$('#update-banner').hidden = false;" },
  pause: { query: 'run=1', run: "await tap('#continue-btn');" },
  'pause-abandon': { query: 'run=1', run: "await tap('#continue-btn'); await tap('#abandon-btn');" },
  'pause-scroll': { query: 'run=1', run: "await tap('#continue-btn'); await tap('#scroll-btn');" },
  'end-win': { query: 'run=1', run: end('__win') },
  'end-lose': { query: 'run=1', run: end('__lose') },
  'end-open': { query: 'run=1', run: `${end('__win')} await tap('.loot-row summary');` },
  rewards: { run: go('gate', "await tap('#gift-btn');") },
  gift: { run: go('bag', "$('[data-bag-cat=item]')?.click(); await tap('[data-cell^=\"gift:\"]');") },
  'gift-open': { run: go('bag', "$('[data-bag-cat=item]')?.click(); await tap('[data-cell^=\"gift:\"]'); await tap('#modal-actions .primary');") },
  tip: { query: 'tips=1', run: go('bag', "await until(() => !$('#modal').hidden);") },
  bag: { run: go('bag') },
  'bag-item': { run: go('bag', "await tap('[data-bag-cat=item]');") },
  'bag-gem': { run: go('bag', "await tap('[data-bag-cat=gem]');") },
  'bag-mat': { run: go('bag', "await tap('[data-bag-cat=mat]');") },
  'bag-book': { run: go('bag', "await tap('[data-bag-cat=book]');") },
  'bag-empty': { query: 'state=empty', run: go('bag') },
  'bag-full': { query: 'state=full', run: go('bag') },
  'bag-shared': { query: 'state=shared', run: go('bag', "await tap('[data-bag-tab=shared]');") },
  shop: { run: go('shop') },
  'shop-gear': { run: go('shop', "await tap('[data-peek^=\"shop:\"]');") },
  'shop-sell': { run: go('shop', "$('[data-peek^=\"bag:\"]').scrollIntoView();") },
  smith: { run: go('smith') },
  'smith-enhance': { run: go('smith', "await tap('[data-smith-tab=enhance]');") },
  'smith-reforge': { run: go('smith', "await tap('[data-smith-tab=reforge]');") },
  reforge: { run: go('smith', "app.chars.get('warrior').stones = { enhance: 99, upgrade: 99 }; await tap('[data-smith-tab=reforge]'); await tap('[data-reforge]');") },
  craft: { run: go('smith', "await tap('[data-craft-book=weapon]');") },
  'craft-type': { run: go('smith', "await tap('[data-craft-book=weapon]'); await tap('.craft-tier');") },
  'craft-done': { run: go('smith', "await tap('[data-craft-book=weapon]'); await tap('.craft-tier'); await tap('.craft-tier');") },
  gems: { run: go('gem') },
  'gem-one': { run: go('gem', "await tap('[data-gem-cell]');") },
  'gem-fuse': { run: go('gem', "await tap('[data-fuse-all]');") },
  'gem-pick': { run: go('gem', "await tap('[data-socket]');") },
  'gem-off': { run: go('gem', "await tap('[data-unsocket]');") },
  bulk: { run: go('bag', "await tap('[data-bulk]');") },
  'bulk-list': { run: go('bag', "await tap('[data-bulk]'); await tap('.menu-list button:last-child');") },
  'share-stack': { run: go('bag', "await tap('[data-bag-cat=mat]'); await tap('[data-cell]'); await tap('#modal-actions button:nth-child(2)');") },
  mat: { run: go('bag', "await tap('[data-bag-cat=mat]'); await tap('[data-cell]');") },
  sbook: { run: go('bag', "await tap('[data-bag-cat=book]'); await tap('[data-cell^=\"sbook:\"]');") },
  shard: { run: go('bag', "await tap('[data-bag-cat=book]'); await tap('[data-cell^=\"shard:\"]');") },
  potion: { run: go('bag', "await tap('[data-bag-cat=item]'); await tap('[data-cell^=\"potion:\"]');") },
  pouch: { run: go('bag', "await tap('[data-bag-cat=item]'); await tap('[data-cell^=\"pouch:\"]');") },
  ticket: { run: go('bag', "await tap('[data-bag-cat=item]'); await tap('[data-cell^=\"ticket:\"]');") },
  salvage: { run: go('bag', "await tap('.inv-cell.r3.upgrade'); await tap('.menu-row button:nth-child(2)');") },
  sell: { run: go('bag', "await tap('.inv-cell.r3.upgrade'); await tap('.menu-row button:nth-child(4)');") },
  'shared-gear': { query: 'state=shared', run: go('bag', "await tap('[data-bag-tab=shared]'); await tap('[data-shared-cell]');") },
  'shared-stack': { query: 'state=shared', run: go('bag', "await tap('[data-bag-tab=shared]'); await tap('[data-shared-stack]');") },
  gear: { run: go('bag', "await tap('.inv-cell.r3.upgrade[data-cell^=\"item:\"]');") },
  'gear-acc': { run: go('bag', "app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3) && await tap('[data-cell=\"item:' + app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3).id + '\"]');") },
  'gear-note': { run: go('bag', "app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3) && await tap('[data-cell=\"item:' + app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3).id + '\"]'); $('.gear-note').scrollIntoView({ block: 'center' });") },
  'gear-two': { run: go('bag', "await tap('[data-cell=\"item:' + app.chars.get('warrior').bag.find((i) => i.type === '斧').id + '\"]');") },
  'gear-shield': { run: go('bag', "await tap('[data-cell=\"item:' + app.chars.get('warrior').bag.find((i) => i.slot === 'offhand').id + '\"]');") },
  'gear-flat': { run: go('bag', "const w = app.chars.get('warrior'); w.equipped.weapon = { ...w.equipped.weapon, variant: 'rapier', name: '細劍', stats: { atk: 60, atkPct: 5 }, gems: [], status: undefined }; w.bag[0] = { ...w.bag[0], variant: 'broadsword', name: '闊劍', enhance: 7, stats: { atk: 88 }, status: undefined }; await tap('[data-tab=bag]'); await tap('[data-cell=\"item:' + w.bag[0].id + '\"]');") },
  'gear-worn': { run: go('bag', "await tap('[data-doll=weapon]');") },
  gate: { run: go('gate') },
  'gate-rebirth': { query: 'state=rebirth', run: go('gate') },
  'gate-empty': { query: 'state=empty', run: go('gate') },
  'ticket-info': { run: go('gate', "await tap('[data-info=ticket2]');") },
  'rebirth-info': { run: go('gate', "await tap('[data-info=rebirthBonus]');") },
  map: { run: go('gate', "await tap('[data-gate-area=lava], [data-gate-area]:nth-child(3)');") },
  'map-now': { run: go('gate', "await tap('[data-gate-area]:nth-child(7)');") },
  node: { run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":1\"]');") },
  'node-buy': { run: go('gate', "await tap('[data-gate-area]:nth-child(7)'); await tap('[data-map-node$=\":1\"]');") },
  'node-lack': { query: 'state=empty', run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":1\"]');") },
  'node-lock': { run: go('gate', "await tap('[data-gate-area]:nth-child(7)'); await tap('[data-map-node$=\":5\"]');") },
  'node-evo': { run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":evo\"]');") },
  remind: { query: 'state=rebirth', run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":1\"]'); await tap('#modal-actions .primary'); await until(() => $('.skill-hint'));") },
  'skill-trip': { query: 'state=rebirth', run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":1\"]'); await tap('#modal-actions .primary'); await until(() => $('.skill-hint')); await tap('#modal-actions .primary');") },
  refill: { query: 'state=rebirth', run: go('gate', "await tap('[data-gate-area]:nth-child(5)'); await tap('[data-map-node$=\":1\"]'); await tap('#modal-actions .primary'); await until(() => $('.skill-hint')); await tap('#modal-actions .primary'); await tap('[data-skill-back]'); await until(() => $('.node-head')); await tap('#modal-actions .primary'); await until(() => $('#refill-mute'));") },
  codex: { run: go('gate', "await tap('[data-codex]');") },
  'codex-page': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(1)'); await until(() => $('.codex-cols'));") },
  'codex-ask': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(2)'); await until(() => $('.codex-cols'));") },
  'codex-lock': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(7)'); await until(() => $('.codex-lock'));") },
  'codex-quiz': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(2)'); await until(() => $('.codex-cols')); await tap('#modal-actions .primary'); await until(() => $('.codex-options'));") },
  'codex-right': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(2)'); await until(() => $('.codex-cols')); await tap('#modal-actions .primary'); await until(() => $('.codex-options')); await new Promise((r) => setTimeout(r, 900)); const q = app.codex.quiz; await tap('.codex-options button:nth-child(' + (q.order.indexOf(0) + 1) + ')'); await until(() => $('.codex-answers'));") },
  'codex-wrong': { run: go('gate', "await tap('[data-codex]'); await tap('.codex-cell:nth-child(2)'); await until(() => $('.codex-cols')); await tap('#modal-actions .primary'); await until(() => $('.codex-options')); await new Promise((r) => setTimeout(r, 900)); const q = app.codex.quiz; await tap('.codex-options button:nth-child(' + (q.order.indexOf(1) + 1) + ')'); await until(() => $('.codex-answers'));") },
  skill: { run: go('skill') },
  'skill-books': { query: 'state=rebirth', run: go('skill') },
  'skill-passive': { run: go('skill', "await tap('[data-skill-tab=passive]');") },
  'skill-one': { run: go('skill', "await tap('[data-skill-cell]:not(.locked)');") },
  'skill-lock': { run: go('skill', "await tap('[data-skill-cell].locked');") },
  'passive-one': { run: go('skill', "await tap('[data-skill-tab=passive]'); await tap('[data-passive-cell]:not(.locked)');") },
  hero: { run: go('hero') },
  'hero-rebirth': { query: 'state=rebirth', run: go('hero') },
  rebirth: { run: go('hero', "await tap('[data-rebirth-info]');") },
  'rebirth-ok': { query: 'state=rebirth', run: go('hero', "await tap('[data-rebirth-info]');") },
  stat: { run: go('hero', "await tap('[data-stat=spd]');") },
  leech: { run: go('hero', "await tap('[data-info=leech]');") },
  'hero-delete': { run: go('hero', "await tap('[data-delete]');") },
  ability: { run: go('bag', "await tap('[data-ability]');") },
  'home-tab': { query: 'state=home', run: go('home') },
  'home-tab-new': { run: go('home') },
  'home-goods': { query: 'state=home', run: go('home', "await tap('[data-home-tab=goods]');") },
  'home-book': { query: 'state=home', run: go('home', "await tap('[data-home-tab=book]');") },
  'home-festival': { query: 'state=home', run: go('home', "await tap('[data-home-tab=book]'); await tap('[data-home-book=festival]');") },
  'home-diary': { query: 'state=home', run: go('home', "await tap('[data-home-tab=diary]');") },
  'home-market': { query: 'state=home', run: go('home', "await tap('[data-home-tab=market]');") },
  'home-item': { query: 'state=home', run: go('home', "await tap('[data-home-tab=book]'); await tap('[data-home-item]');") },
  'home-item-lock': { query: 'state=home', run: go('home', "await tap('[data-home-tab=book]'); await tap('[data-home-item].locked');") },
  'shop-home': { query: 'state=home', run: go('shop', "[...document.querySelectorAll('.village-panel h3')].find((h) => h.textContent.startsWith('種子')).scrollIntoView();") },
  house: { query: 'state=home', run: house() },
  'house-edit': { query: 'state=home', run: house("await tap('#house-edit-btn');") },
  'house-place': { query: 'state=home', run: house("await tap('#house-edit-btn'); await tap('[data-house-pick]');") },
  'house-select': { query: 'state=home', run: house("await tap('#house-edit-btn'); app.house.selected = 0; app.house.hooks.select(0);") },
  'house-tile': { query: 'state=home', run: house("await tap('#house-edit-btn'); await tap('[data-house-tab=tile]');") },
  workbench: { query: 'state=home', run: house("app.house.hooks.interact({ kind: 'item', index: 0 }); await until(() => !$('#modal').hidden);") },
  herb: { query: 'state=home', run: house("__place('brew'); await until(() => !$('#modal').hidden);") },
  'herb-one': { query: 'state=home', run: house("__place('brew'); await until(() => !$('#modal').hidden); await tap('#modal .inv-cell:nth-child(6)');") },
  chest: { query: 'state=home', run: house("app.chars.get('warrior').home.chest.push(...app.chars.get('warrior').bag.splice(0, 3)); __place('chest'); await until(() => !$('#modal').hidden);") },
  shelf: { query: 'state=home', run: house("__place('display'); await until(() => !$('#modal').hidden);") },
  dye: { query: 'state=home', run: house("await tap('#house-edit-btn'); app.house.selected = 0; app.house.hooks.select(0); await tap('[data-float=dye]');") },
  animal: { query: 'state=home', run: house("__place('animal'); await until(() => !$('#modal').hidden);") },
  plant: { query: 'state=home', run: house("app.house.hooks.interact({ kind: 'plot', index: 0 }); await until(() => !$('#modal').hidden);") },
  crop: { query: 'state=home', run: house("Object.assign(app.chars.get('warrior').home.plots[0], { crop: 'apple', grown: 60000 }); app.house.hooks.interact({ kind: 'plot', index: 0 }); await until(() => !$('#modal').hidden);") },
  'crop-clear': { query: 'state=home', run: house("Object.assign(app.chars.get('warrior').home.plots[0], { crop: 'apple', grown: 60000 }); app.house.hooks.interact({ kind: 'plot', index: 0 }); await until(() => !$('#modal').hidden); await tap('#modal-actions button:nth-child(2)');") },
  harvest: { query: 'state=home', run: house("app.chars.get('warrior').home.diary = []; Object.assign(app.chars.get('warrior').home.plots[0], { crop: 'apple', grown: 1e12 }); app.house.hooks.interact({ kind: 'plot', index: 0 }); await until(() => !$('#modal').hidden);") },
  'quiz-level': { query: 'card=break-level', run: card() },
  'quiz-math': { query: 'card=break-ask', run: card() },
  'quiz-word': { query: 'card=break-word', run: card() },
  'quiz-right': { query: 'card=break-ask', run: card(answer(true)) },
  'quiz-wrong': { query: 'card=break-word', run: card(answer(false)) },
  'altar-ask': { query: 'card=altar-ask', run: card() },
  'altar-fix': { query: 'card=altar-ask', run: card(answer(false)) },
  'altar-math': { query: 'card=altar-math', run: card() },
  'altar-pick': { query: 'card=altar-pick', run: card() },
  'book-near': { query: 'card=book-near', run: field("await until(() => !$('#book-btn').hidden);") },
  'book-read': { query: 'card=book-read', run: card() },
  'book-long': { query: 'card=book-long', run: card() },
  'book-ask': { query: 'card=book-long', run: card(toAsk) },
  'book-right': { query: 'card=book-long', run: card(toAsk + bookAnswer(true)) },
  'book-wrong': { query: 'card=book-long', run: card(toAsk + bookAnswer(false)) },
  'book-last': { query: 'card=book-read', run: card(toAsk + bookAnswer(true) + "await until(() => performance.now() > app.quiz.ready); await tap('#quiz-next'); " + bookAnswer(false)) },
  'bar-1': { query: 'card=bar-1', run: field() },
  'bar-2': { query: 'card=bar-2', run: field() },
  'bar-3': { query: 'card=bar-3', run: field() },
  'elem-ask': { query: 'card=elem-ask', run: card("await until(() => performance.now() > app.quiz.ready); await tap('#quiz-options button:nth-child(2)');") },
  'elem-tip': { query: 'card=elem-tip', run: "await tap('#continue-btn'); await until(() => app.world); await tap('#resume-btn'); await until(() => app.quiz);" },
};

/** 戰鬥中的 HUD 與操作鈕（.hud、.pad）不檢查觸控區與字級，尺寸依共用規格另外規定。檢查水平捲動、超出畫面、小於 44 的觸控區、被截斷或溢出按鈕的文字，以及最小字級。 */
export const CHECK = `(() => {
  const root = document.querySelector('#modal').hidden ? document.querySelector('#quiz:not([hidden])') || document.querySelector('#pause-cover:not([hidden])') || document.querySelector('main:not([hidden])') : document.querySelector('#modal');
  const seen = [...root.querySelectorAll('button, a, input')].filter((e) => e.getClientRects().length);
  const name = (e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 14);
  const scrolls = (e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX);
  return {
    overflow: document.documentElement.scrollWidth - innerWidth,
    outside: seen.filter((e) => { const r = e.getBoundingClientRect(); return (r.left < -1 || r.right > innerWidth + 1) && !e.closest('.scroll-x, .palette, .house-stage'); }).map(name),
    small: seen.map((e) => [name(e), e.getBoundingClientRect(), e]).filter(([, r, e]) => !e.closest('.hud, .pad') && !e.matches('.static, .menu-sep, [tabindex="-1"], input[type=checkbox]') && (r.width < 43.5 || r.height < 43.5)).map(([n, r]) => n + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)),
    cut: [...root.querySelectorAll('*')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && !scrolls(e) && !e.closest('.may-cut')).map((e) => e.className + ':' + e.textContent.trim().slice(0, 12)),
    spill: seen.flatMap((e) => { const b = e.getBoundingClientRect(); return [...e.querySelectorAll('b, small, span'), e].filter((t) => { if (![...t.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false; const g = document.createRange(); g.selectNodeContents(t); const r = g.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1 || r.bottom > b.bottom + 1 || r.top < b.top - 1); }).map((t) => t.textContent.trim().slice(0, 14)); }),
    minFont: Math.min(99, ...[...root.querySelectorAll('*')].filter((e) => e.getClientRects().length && !e.closest('.hud, .pad') && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))),
  };
})()`;

/** 列出畫面上看得到的文字：位置、顏色（含透明度）與字級，供對比檢查使用；停用的按鈕另外標示。 */
export const TEXTS = `(() => {
  const root = document.querySelector('#modal').hidden ? document.querySelector('#quiz:not([hidden])') || document.querySelector('#pause-cover:not([hidden])') || document.querySelector('main:not([hidden])') : document.querySelector('#modal');
  const out = [];
  for (const e of root.querySelectorAll('*')) {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim());
    if (!own.length || !e.getClientRects().length || e.closest('canvas, .hud, .pad')) continue;
    const g = document.createRange(); g.selectNodeContents(own[0]);
    const r = g.getClientRects()[0];
    if (!r || r.width < 2) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== e && !e.contains(hit) && !hit.contains(e)) continue;
    let alpha = 1; for (let p = e; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    out.push({ text: own[0].data.trim().slice(0, 12), cls: e.className || e.tagName, off: !!e.closest(':disabled'), alpha, color: getComputedStyle(e).color, box: [r.left, r.top, r.width, r.height] });
  }
  return out;
})()`;

/** 比對文字顏色與「把字變透明後」的實際背景，回傳對比不到 4.5 的文字。 */
export const CONTRAST = `async (png, texts, scale) => {
  const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g2, b]) => 0.2126 * lin(r) + 0.7152 * lin(g2) + 0.0722 * lin(b);
  const bad = [];
  for (const t of texts) {
    const [x, y, w, h] = t.box.map((v) => Math.max(1, Math.round(v * scale)));
    const d = g.getImageData(x, y, w, h).data; const bg = [0, 0, 0];
    for (let k = 0; k < d.length; k += 4) for (let j = 0; j < 3; j++) bg[j] += d[k + j];
    for (let j = 0; j < 3; j++) bg[j] /= d.length / 4;
    const m = t.color.match(/[\\d.]+/g).map(Number); const a = (m[3] ?? 1) * t.alpha;
    const fg = bg.map((v, j) => v * (1 - a) + m[j] * a);
    const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p); const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) bad.push((t.off ? '（停用）' : '') + t.text + ' ' + ratio.toFixed(1) + ' [' + t.cls + ']');
  }
  return [...new Set(bad)];
}`;
