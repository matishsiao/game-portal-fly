// 錄音的本機儲存：錄音檔存 IndexedDB（資料庫 recorder），給大廳的摘要存 localStorage 的 recorder.summary。

/**
 * 錄音資料。
 * @typedef {object} Recording
 * @property {string} id 唯一代碼。
 * @property {string} name 名稱。
 * @property {number} at 錄音時間（毫秒）。
 * @property {number} seconds 長度（秒）。
 * @property {number[]} peaks 波形（0～1）。
 * @property {number} maxDb 最大音量（dBFS）。
 * @property {number} avgDb 平均音量（dBFS）。
 * @property {Blob} wav WAV 檔。
 * @property {{blob: Blob, ext: string} | null} packed 壓縮檔；瀏覽器不支援時為 null。
 */

const STORE = 'recordings';
let opening = null;

/**
 * 開啟資料庫（只開一次；失敗時下次重試）。
 * @returns {Promise<IDBDatabase>} 資料庫。
 */
function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('recorder', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

/**
 * 執行一次交易，交易完成後才回傳。
 * @param {IDBTransactionMode} mode 模式。
 * @param {(store: IDBObjectStore) => IDBRequest} run 要執行的操作。
 * @returns {Promise<any>} 操作結果。
 */
async function transact(mode, run) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = run(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 讀取所有錄音。
 * @returns {Promise<Recording[]>} 由新到舊的錄音。
 */
export async function loadAll() {
  return (await transact('readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at);
}

/**
 * 新增或更新一段錄音。
 * @param {Recording} rec 錄音。
 * @returns {Promise<void>} 寫入完成。
 */
export const save = (rec) => transact('readwrite', (s) => s.put(rec));

/**
 * 刪除一段錄音。
 * @param {string} id 錄音代碼。
 * @returns {Promise<void>} 刪除完成。
 */
export const remove = (id) => transact('readwrite', (s) => s.delete(id));

/**
 * 寫入大廳卡片使用的摘要。
 * @param {Recording[]} list 所有錄音。
 */
export function saveSummary(list) {
  try {
    const seconds = list.reduce((sum, r) => sum + r.seconds, 0);
    localStorage.setItem('recorder.summary', JSON.stringify({ count: list.length, totalMs: Math.round(seconds * 1000) }));
  } catch {
    // 忽略：大廳不顯示錄音數量。
  }
}
