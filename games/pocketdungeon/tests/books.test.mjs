// 樓層的書的單元測試：內容格式、每層一本的位置、挑書、作答流程、只給少量 HP、中途存檔與舊存檔。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newCharacter, loadBooksRead, addBookRead } from '../src/js/storage.js';
import { AREA_KEYS, BOOK, FLOORS } from '../src/js/pd/data.js';
import { BOOKS, BOOK_SUBJECTS } from '../src/js/pd/booksData.js';
import { answerBook, bookView, closeBook, floorBook, nearBook, nextAsk, openBook, pickBook, readyBook, reviewTitles, startAsk } from '../src/js/pd/books.js';
import { nearAltar, openAltar } from '../src/js/pd/altar.js';
import { generateFloor, validateFloor } from '../src/js/pd/dungeon.js';
import { World } from '../src/js/pd/world.js';
import { seededRng } from '../src/js/pd/rules.js';

/** 沒有任何操作的輸入。 */
const IDLE = { mx: 0, my: 0, attack: false, dodge: false, potion: false, cure: false };

/**
 * 建立一趟探險，玩家站在書旁、剩一半 HP，場上沒有怪物。
 * @param {object} [run] 覆寫的探險設定。
 * @returns {World} 探險。
 */
function atBook(run = {}) {
  const w = new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor: 0, ...run }, seededRng(1));
  w.monsters = [];
  Object.assign(w.player, { x: w.floor.book.x, y: w.floor.book.y, hp: Math.round(w.player.maxHp / 2) });
  return w;
}

/**
 * 存檔後重新讀取（經過 JSON，與真正的存檔相同）。
 * @param {World} w 探險。
 * @param {(snap: object) => void} [change] 讀取前修改快照。
 * @returns {World} 讀回的探險。
 */
function reload(w, change = () => {}) {
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  change(snap);
  return World.restore(w.ch, snap, seededRng(2));
}

/**
 * 回答目前的題目。
 * @param {World} w 探險。
 * @param {boolean} right 是否答對。
 * @returns {object | null} 結果。
 */
const reply = (w, right) => answerBook(w, floorBook(w).order.indexOf(right ? 0 : 1));

test('內容：至少 45 篇、每篇 2 題、60～120 字，每區四個類別各一篇', () => {
  assert.ok(BOOKS.length >= 45);
  assert.equal(new Set(BOOKS.map((b) => b.id)).size, BOOKS.length);
  assert.equal(new Set(BOOKS.map((b) => b.title)).size, BOOKS.length);
  for (const area of AREA_KEYS) assert.deepEqual(BOOKS.filter((b) => b.area === area).map((b) => b.subject).sort(), Object.keys(BOOK_SUBJECTS).sort(), area);
  for (const b of BOOKS) {
    const n = [...b.text].length;
    assert.ok(n >= 60 && n <= 120, `${b.id} ${n} 字`);
    assert.equal(b.asks.length, 2, b.id);
    for (const q of b.asks) {
      assert.equal(new Set(q.options).size, 3, b.id);
      assert.ok(q.prompt && q.explain, b.id);
      assert.equal(b.text.split(q.cite).length, 2, `${b.id} 的依據在短文裡剛好出現一次`);
    }
    assert.ok(!/[,!?;:]/.test(JSON.stringify([b.title, b.text, b.asks.map((q) => [q.prompt, q.options.join(''), q.explain])]).replace(/[",:[\]]/g, '')), `${b.id} 使用全形標點`);
  }
  // 不能靠「選最長的」猜對。
  const longest = BOOKS.flatMap((b) => b.asks).filter((q) => q.options[0].length > Math.max(q.options[1].length, q.options[2].length)).length;
  assert.ok(longest <= 38, `正解最長的有 ${longest} 題`);
});

test('審查紀錄：每一篇都有來源與審查結果', () => {
  const doc = readFileSync(new URL('../data/reviews/books.md', import.meta.url), 'utf8');
  for (const b of BOOKS) assert.ok(doc.includes(`\`${b.id}\``), b.id);
});

test('每個一般樓層都有一本走得到的書，Boss 層沒有；怪物、寶箱與祭壇的位置不受影響', () => {
  for (const area of AREA_KEYS) {
    for (let seed = 1; seed <= 40; seed++) {
      for (let floor = 0; floor <= FLOORS; floor++) {
        const f = generateFloor({ seed, area, depth: 1 + (seed % 5), floor });
        assert.equal(!!f.book, floor < FLOORS);
        assert.deepEqual(validateFloor(f), [], `${area} ${seed} ${floor}`);
      }
    }
  }
});

test('挑書：沒讀過的優先、先挑這一區的，都讀過時挑最久以前讀的；這趟出現過的不再出', () => {
  const rng = seededRng(3);
  for (const area of AREA_KEYS) {
    const id = pickBook(area, [], [], rng);
    assert.equal(BOOKS.find((b) => b.id === id).area, area);
  }
  const grass = BOOKS.filter((b) => b.area === 'grass').map((b) => b.id);
  assert.equal(pickBook('grass', grass.slice(0, 3), [], rng), grass[3]);
  assert.ok(!grass.includes(pickBook('grass', grass, [], rng)), '這區讀完換別區沒讀過的');
  const all = BOOKS.map((b) => b.id).reverse();
  assert.equal(pickBook('grass', all, [], rng), all[0]);
  assert.equal(pickBook('grass', all, [all[0]], rng), all[1]);
  // 每趟 3 本：連續 16 趟剛好讀完 48 篇，沒有重複。
  const read = [];
  for (let k = 0; k < BOOKS.length; k++) read.push(pickBook(AREA_KEYS[k % 12], read, read.slice(-2), rng));
  assert.equal(new Set(read).size, BOOKS.length);
});

test('流程：讀短文、作答、看解說、再挑戰一題、收起；看書時世界停住', () => {
  const w = atBook();
  assert.ok(nearBook(w));
  assert.ok(openBook(w, []));
  assert.ok(!openBook(w, []), '已經翻開');
  assert.equal(bookView(w).phase, 'read');
  const { elapsed } = w;
  w.update(1 / 60, { ...IDLE, mx: 1, attack: true });
  assert.equal(w.elapsed, elapsed);
  assert.equal(reply(w, true), null, '還沒看到題目不能作答');
  assert.ok(startAsk(w));
  assert.ok(!nextAsk(w), '沒作答不能跳題');
  assert.equal(reply(w, false).right, false);
  assert.equal(reply(w, true), null, '同一題只能答一次');
  assert.ok(bookView(w).picked >= 0 && bookView(w).more);
  assert.ok(nextAsk(w));
  assert.equal(reply(w, true).right, true);
  assert.ok(!nextAsk(w), '只有兩題');
  assert.deepEqual([w.books.asked, w.books.right, reviewTitles(w).length], [2, 1, 1]);
  assert.ok(closeBook(w));
  assert.equal(readyBook(w), null);
  assert.ok(!nearBook(w) && !openBook(w, []), '讀完不能再翻開');
  assert.ok(w.player.invuln > 0);
  w.update(1 / 60, IDLE);
  assert.ok(w.elapsed > elapsed);
});

test('獎勵只有少量 HP：不超過上限，不給金幣、經驗、掉落物、藥水與入場卷', () => {
  const w = atBook();
  const rest = () => JSON.stringify([w.ch, w.loot, w.pickups, w.player.potions, w.player.cures, w.altar.blessings]);
  const before = rest();
  openBook(w, []);
  startAsk(w);
  const { hp, maxHp } = w.player;
  assert.equal(reply(w, true).healed, Math.round(maxHp * BOOK.heal));
  assert.equal(w.player.hp, hp + Math.round(maxHp * BOOK.heal));
  w.player.hp = maxHp - 1;
  nextAsk(w);
  assert.equal(reply(w, true).healed, 1);
  assert.equal(w.player.hp, maxHp);
  closeBook(w);
  assert.equal(rest(), before);
});

test('還沒作答就收起：之後翻開是同一本、同一個階段；可以完全不讀', () => {
  const w = atBook();
  openBook(w, []);
  const { id } = floorBook(w);
  closeBook(w);
  assert.ok(nearBook(w));
  openBook(w, [id]);
  assert.equal(floorBook(w).id, id, '不能靠收起來換書');
  startAsk(w);
  const { options } = bookView(w);
  closeBook(w);
  openBook(w, [id]);
  assert.deepEqual([bookView(w).phase, bookView(w).options], ['ask', options]);
});

test('重新整理：每個階段都接回同一本、同一題、同樣的選項；答過的不能再答、不能再領', () => {
  let w = atBook();
  openBook(w, []);
  /** 讀回後畫面內容要相同。 */
  const same = () => {
    const v = bookView(w);
    w = reload(w);
    assert.deepEqual(bookView(w), v);
  };
  same();
  startAsk(w);
  same();
  const { hp } = w.player;
  reply(w, true);
  const healed = w.player.hp;
  assert.ok(healed > hp);
  same();
  assert.equal(reply(w, true), null);
  assert.equal(w.player.hp, healed);
  nextAsk(w);
  same();
  reply(w, false);
  closeBook(w);
  w = reload(w);
  assert.ok(!w.books.open && !nearBook(w) && !openBook(w, []));
  assert.deepEqual([w.books.asked, w.books.right], [2, 1]);
});

test('舊存檔沒有書的資料：照常讀取，這一層的書可以讀；怪物、寶箱與祭壇不變', () => {
  for (const floor of [0, 1, 2]) {
    const w = new World(newCharacter('warrior', 'a'), { area: 'medium', depth: 2, seed: 21, floor }, seededRng(1));
    const r = reload(w, (s) => { delete s.books; });
    assert.ok(readyBook(r));
    assert.equal(r.books.open, false);
    assert.deepEqual([r.monsters.length, r.chests.length, r.floor.altar], [w.monsters.length, w.chests.length, w.floor.altar]);
  }
});

test('舊存檔的祭壇正開著：祭壇照常接續，書不會同時翻開', () => {
  const w = new World(newCharacter('warrior', 'a'), { area: 'easy', depth: 1, seed: 7, floor: 0 }, seededRng(1));
  w.monsters = [];
  Object.assign(w.player, { x: w.floor.altar.x, y: w.floor.altar.y });
  assert.ok(nearAltar(w) && openAltar(w));
  const r = reload(w, (s) => { delete s.books; });
  assert.equal(r.altar.open, 0);
  Object.assign(r.player, { x: r.floor.book.x, y: r.floor.book.y });
  assert.ok(!nearBook(r) && !openBook(r, []));
});

test('損毀的資料：不會卡住，答過的紀錄不完整時當作讀完', () => {
  const w = atBook();
  for (const bad of ['x', 5, [], { open: true }, { open: true, floors: { 0: { id: '沒有這本', phase: 'ask' } } }, { floors: 3, review: 'a', right: -1 }]) {
    const r = reload(w, (s) => { s.books = bad; });
    assert.equal(r.books.open, false, JSON.stringify(bad));
    r.update(1 / 60, IDLE);
    assert.ok(r.elapsed > w.elapsed);
  }
  const r = reload(w, (s) => { s.books = { open: true, floors: { 0: { id: BOOKS[0].id, phase: 'result', n: 0, picks: [] } } }; });
  assert.ok(!r.books.open && !nearBook(r));
});

test('讀過的紀錄：重讀移到最後，壞資料視為沒有', () => {
  const data = new Map();
  globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
  assert.deepEqual(loadBooksRead(), []);
  for (const id of ['a', 'b', 'a']) addBookRead(id);
  assert.deepEqual(loadBooksRead(), ['b', 'a']);
  data.set('pocketdungeon.books', '{"a":1}');
  assert.deepEqual(loadBooksRead(), []);
  delete globalThis.localStorage;
});
