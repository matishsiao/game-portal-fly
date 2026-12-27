// 要檢查的畫面清單：網址參數（測試存檔的狀態）與打開畫面的步驟，供 ui-shots.mjs 使用。

/** 進入主要角色的村莊並切到指定分頁。 */
const go = (tab, more = '') => `await tap('[data-char="warrior"]'); await until(() => app.screen === 'village'); await tap('[data-tab="${tab}"]'); ${more}`;

/** 繼續探險並立刻以指定的方式結束，等結算出現。 */
const end = (how) => `await tap('#continue-btn'); await until(() => app.world); await tap('#resume-btn'); window.${how}(); await until(() => !$('#modal').hidden);`;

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
  gift: { run: go('bag', "await tap('[data-bag-cat=item]'); await tap('[data-cell^=\"gift:\"]');") },
  'gift-open': { run: go('bag', "await tap('[data-bag-cat=item]'); await tap('[data-cell^=\"gift:\"]'); await tap('#modal-actions .primary');") },
  tip: { query: 'tips=1', run: go('bag', "await until(() => !$('#modal').hidden);") },
  bag: { run: go('bag') },
  'bag-item': { run: go('bag', "await tap('[data-bag-cat=item]');") },
  'bag-gem': { run: go('bag', "await tap('[data-bag-cat=gem]');") },
  'bag-mat': { run: go('bag', "await tap('[data-bag-cat=mat]');") },
  'bag-book': { run: go('bag', "await tap('[data-bag-cat=book]');") },
  'bag-empty': { query: 'state=empty', run: go('bag') },
  'bag-full': { query: 'state=full', run: go('bag') },
  'bag-shared': { run: go('bag', "await tap('[data-bag-tab=shared]');") },
  gear: { run: go('bag', "await tap('.inv-cell.r3.upgrade[data-cell^=\"item:\"]');") },
  'gear-acc': { run: go('bag', "app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3) && await tap('[data-cell=\"item:' + app.chars.get('warrior').bag.find((i) => i.slot === 'accessory' && i.rarity === 3).id + '\"]');") },
  'gear-worn': { run: go('bag', "await tap('[data-doll=weapon]');") },
  ability: { run: go('bag', "await tap('[data-ability]');") },
};

/** 檢查水平捲動、超出畫面、小於 44 的觸控區、被截斷或溢出按鈕的文字，以及最小字級。 */
export const CHECK = `(() => {
  const root = document.querySelector('#modal').hidden ? document.querySelector('#pause-cover:not([hidden])') || document.querySelector('main:not([hidden])') : document.querySelector('#modal');
  const seen = [...root.querySelectorAll('button, a, input')].filter((e) => e.getClientRects().length);
  const name = (e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 14);
  const scrolls = (e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX);
  return {
    overflow: document.documentElement.scrollWidth - innerWidth,
    outside: seen.filter((e) => { const r = e.getBoundingClientRect(); return (r.left < -1 || r.right > innerWidth + 1) && !e.closest('.scroll-x, .palette, .house-stage'); }).map(name),
    small: seen.map((e) => [name(e), e.getBoundingClientRect(), e]).filter(([, r, e]) => !e.matches('.static, [tabindex="-1"], input[type=checkbox]') && (r.width < 43.5 || r.height < 43.5)).map(([n, r]) => n + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)),
    cut: [...root.querySelectorAll('*')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && !scrolls(e) && !e.closest('.may-cut')).map((e) => e.className + ':' + e.textContent.trim().slice(0, 12)),
    spill: seen.flatMap((e) => { const b = e.getBoundingClientRect(); return [...e.querySelectorAll('b, small, span'), e].filter((t) => { if (![...t.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false; const g = document.createRange(); g.selectNodeContents(t); const r = g.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1 || r.bottom > b.bottom + 1 || r.top < b.top - 1); }).map((t) => t.textContent.trim().slice(0, 14)); }),
    minFont: Math.min(...[...root.querySelectorAll('*')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))),
  };
})()`;
