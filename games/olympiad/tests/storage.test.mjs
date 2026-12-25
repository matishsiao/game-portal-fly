// 本機儲存測試：統計、獎勵紀錄（第一次過關、第一次全對、每日練習、不重複）、題目紀錄與錯題本、設定。

import test from 'node:test';
import assert from 'node:assert/strict';

/** 模擬瀏覽器的 localStorage。 */
class MemoryStorage {
  /** 建立空白儲存。 */
  constructor() {
    this.map = new Map();
  }

  /**
   * 讀取。
   * @param {string} k 鍵。
   * @returns {string | null} 值。
   */
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }

  /**
   * 寫入。
   * @param {string} k 鍵。
   * @param {string} v 值。
   */
  setItem(k, v) {
    this.map.set(k, String(v));
  }

  /**
   * 刪除。
   * @param {string} k 鍵。
   */
  removeItem(k) {
    this.map.delete(k);
  }
}

globalThis.localStorage = new MemoryStorage();
const store = await import('../src/js/storage.js');

/**
 * 讀取共用的獎勵紀錄。
 * @returns {object[]} 紀錄。
 */
const rewards = () => JSON.parse(localStorage.getItem('games.rewards') || '[]');

/** 達標與未達標的第一次作答成績（門檻 60%）。 */
const PASS = { correct: 6, total: 10 };
const FAIL = { correct: 5, total: 10 };

/** 查詢：固定題 easy-001 與所有模板題都存在。 */
const lookup = (id) => (id === 'easy-001' || id.includes('#') ? { id } : null);

test('達標才給獎勵：第一次過關寫入 clear、全對寫入 perfect（等級 +1）、前三個達標局各 1 張入場卷；未達標只記統計', () => {
  localStorage.map.clear();
  const miss = store.recordComplete('medium', 60000, false, FAIL);
  assert.equal(miss.reward.pass, false);
  assert.deepEqual(rewards(), []);
  const first = store.recordComplete('medium', 60000, false, PASS);
  assert.deepEqual(first.reward.rewards, ['中等 第一次過關禮包', '入場卷 1 張（今天第 1／3 局）']);
  assert.deepEqual(rewards().filter((r) => r.type !== 'daily').map((r) => [r.id, r.tier]), [['olympiad:medium:clear', 2]]);
  const second = store.recordComplete('medium', 50000, true, PASS);
  assert.deepEqual(second.reward.rewards, ['中等 第一次全對禮包', '入場卷 1 張（今天第 2／3 局）']);
  assert.deepEqual(rewards().filter((r) => r.type === 'perfect').map((r) => [r.id, r.tier, r.game]), [['olympiad:medium:perfect', 3, 'olympiad']]);
  store.recordComplete('medium', 40000, true, PASS);
  assert.deepEqual(store.recordComplete('medium', 45000, true, PASS).reward.rewards, []);
  assert.equal(rewards().filter((r) => r.type === 'daily').length, 3);
  const stats = store.loadStats().medium;
  assert.equal(stats.completed, 5);
  assert.equal(stats.noHint, 3);
  assert.equal(stats.bestMs, 40000);
});

test('重設統計後再過關不會重複給禮包', () => {
  const before = rewards().length;
  store.resetStats();
  store.recordComplete('medium', 30000, true, PASS);
  assert.equal(rewards().length, before);
});

test('已有其他遊戲的紀錄時只附加，不修改既有紀錄', () => {
  localStorage.map.clear();
  const other = [{ id: 'idiom:easy:clear', game: 'idiom', type: 'clear', tier: 1, label: 'x', at: 1 }];
  localStorage.setItem('games.rewards', JSON.stringify(other));
  store.recordComplete('expert', 1000, true, PASS);
  const list = rewards();
  assert.deepEqual(list[0], other[0]);
  assert.deepEqual(list.filter((r) => r.game === 'olympiad' && r.type !== 'daily').map((r) => r.tier), [4, 5]);
});

test('題目紀錄：答錯進錯題本，一次答對移出；模板題以模板記錄並顯示答錯的那一題', () => {
  localStorage.map.clear();
  store.markSeen(['easy-001', 'chicken-legs#12-5'], 1000);
  store.markResult('easy-001', false);
  store.markResult('chicken-legs#12-5', false);
  assert.deepEqual(new Set(store.reviewIds(lookup)), new Set(['easy-001', 'chicken-legs#12-5']));
  const rec = store.loadRecord();
  assert.deepEqual(rec['chicken-legs'].recent, ['chicken-legs#12-5']);
  store.markSeen(['chicken-legs#14-4'], 2000);
  store.markResult('chicken-legs#14-4', true);
  store.markResult('easy-001', true);
  assert.deepEqual(store.reviewIds(lookup), []);
  assert.equal(store.practicedCount(lookup), 1);
});

test('重設統計不清除錯題本；清除錯題本需另外操作', () => {
  localStorage.map.clear();
  store.markSeen(['easy-001'], 1);
  store.markResult('easy-001', false);
  store.resetStats();
  assert.deepEqual(store.reviewIds(lookup), ['easy-001']);
  store.clearReview();
  assert.deepEqual(store.reviewIds(lookup), []);
});

test('紀錄與統計損毀時視為空白，不影響遊戲', () => {
  localStorage.setItem('olympiad.record', '{壞掉');
  localStorage.setItem('olympiad.stats', '[1,2]');
  assert.deepEqual(store.loadRecord(), {});
  assert.equal(store.loadStats().easy.completed, 0);
});

test('設定：預設跟隨系統、休息提醒開啟', () => {
  localStorage.map.clear();
  assert.deepEqual(store.loadSettings(), { theme: 'system', rest: true });
  store.saveSettings({ theme: 'dark', rest: false });
  assert.deepEqual(store.loadSettings(), { theme: 'dark', rest: false });
});
