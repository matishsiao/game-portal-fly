// 選單頁的 Service Worker：只快取並回應選單自己的檔案。
// 遊戲目錄（例如 ./sudoku/）的請求一律不處理，交給各遊戲自己的 Service Worker 或網路，
// 確保選單與各遊戲的快取、更新互不影響。
// VERSION、LABEL、ASSETS 與 INTEGRITY 的佔位字串由 scripts/build.mjs 在建置時替換；開發模式不提供此檔。

const VERSION = '__VERSION__';
/** 顯示用版本標籤（最後修改日期・雜湊）。 */
const LABEL = '__LABEL__';
const ASSETS = __ASSETS__;
/** 各檔案的內容雜湊；下載到的內容不符（例如 CDN 還留著舊檔）就安裝失敗，不會新舊混用。 */
const INTEGRITY = __INTEGRITY__;
const CACHE = `portal-${VERSION}`;
const OWN_URLS = new Set(ASSETS.map((url) => new URL(url, self.registration.scope).href));
const ROOT = self.registration.scope;

/**
 * 確認快取裡的檔案內容與這一版相同。
 * @param {Response} response 快取的回應。
 * @param {string} url 檔案路徑（ASSETS 的項目）。
 * @returns {Promise<boolean>} 雜湊相同時為 true。
 */
async function isCurrent(response, url) {
  const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
  return `sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}` === INTEGRITY[url];
}

/**
 * 準備新版的快取：舊版快取裡內容完全相同的檔案直接沿用，其餘重新下載並核對雜湊；任何一個失敗即失敗。
 */
async function fillCache() {
  const cache = await caches.open(CACHE);
  const names = (await caches.keys()).filter((key) => key.startsWith('portal-'));
  const stored = await Promise.all(names.map((name) => caches.open(name)));
  const missing = [];
  await Promise.all(
    ASSETS.map(async (url) => {
      for (const old of stored) {
        const response = await old.match(url);
        if (response && (await isCurrent(response.clone(), url))) {
          await cache.put(url, response);
          return;
        }
      }
      missing.push(url);
    }),
  );
  await cache.addAll(missing.map((url) => new Request(url, { cache: 'reload', integrity: INTEGRITY[url] })));
}

/**
 * 安裝：下載選單所有資源；任何一個失敗即安裝失敗，舊版繼續運作。
 * @param {ExtendableEvent} event 安裝事件。
 */
self.addEventListener('install', (event) => {
  event.waitUntil(fillCache());
  self.skipWaiting();
});

/**
 * 啟用：只刪除選單自己的舊版快取（portal- 開頭），不碰遊戲的快取。
 * 不呼叫 clients.claim()，避免接管已開啟的遊戲頁。
 * @param {ExtendableEvent} event 啟用事件。
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('portal-') && k !== CACHE).map((k) => caches.delete(k)))),
  );
});

/**
 * 讀取資源：只處理選單根網址與選單自己的檔案，快取優先；其他請求不攔截。
 * @param {FetchEvent} event 請求事件。
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (url.href === ROOT || url.href === `${ROOT}index.html`) {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match('./index.html')).then((res) => res || fetch(request)),
    );
    return;
  }
  if (!OWN_URLS.has(url.href)) return;
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true })).then((res) => res || fetch(request)),
  );
});

/**
 * 接收頁面訊息：CHECK_CACHE 回報選單資源是否都已快取。
 * @param {ExtendableMessageEvent} event 訊息事件。
 */
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'CHECK_CACHE') return;
  const port = event.ports[0];
  // 尚未安裝自己 Service Worker 的遊戲頁會暫時由本 Service Worker 控制；
  // 它們詢問時不可回報「完整」，以免誤顯示該遊戲已可離線使用。
  const source = event.source && event.source.url ? new URL(event.source.url) : null;
  if (source) {
    source.search = '';
    source.hash = '';
  }
  if (source && source.href !== ROOT && source.href !== `${ROOT}index.html`) {
    port.postMessage({ ok: false, missing: -1, version: VERSION, label: LABEL, notOwner: true });
    return;
  }
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(ASSETS.map((url) => cache.match(url))))
      .then((results) => {
        const missing = results.filter((r) => !r).length;
        port.postMessage({ ok: missing === 0, missing, version: VERSION, label: LABEL });
      })
      .catch(() => port.postMessage({ ok: false, missing: ASSETS.length, version: VERSION, label: LABEL })),
  );
});
