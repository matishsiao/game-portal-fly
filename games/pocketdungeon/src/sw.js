// Service Worker：預先快取全部資源，一律快取優先；新版完整下載後才可啟用。
// VERSION、LABEL、ASSETS 與 INTEGRITY 的佔位字串由 scripts/build.mjs 在建置時替換；開發模式不提供此檔。

const VERSION = '__VERSION__';
/** 顯示用版本標籤（最後修改日期・雜湊）。 */
const LABEL = '__LABEL__';
const ASSETS = __ASSETS__;
/** 各檔案的內容雜湊；下載到的內容不符（例如 CDN 還留著舊檔）就安裝失敗，不會新舊混用。 */
const INTEGRITY = __INTEGRITY__;
const CACHE = `pocketdungeon-${VERSION}`;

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
  const names = (await caches.keys()).filter((key) => key.startsWith('pocketdungeon-'));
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
 * 安裝：把新版全部資源下載進新的快取；任何一個失敗即安裝失敗，舊版繼續運作。
 * @param {ExtendableEvent} event 安裝事件。
 */
self.addEventListener('install', (event) => {
  event.waitUntil(fillCache());
});

/**
 * 啟用：刪除舊版快取並接管頁面。只有在新版已完整快取後才會走到這一步。
 * @param {ExtendableEvent} event 啟用事件。
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pocketdungeon-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/**
 * 讀取資源：導覽請求一律回傳快取的 index.html，其他資源快取優先，找不到才連網。
 * @param {FetchEvent} event 請求事件。
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match('./index.html')).then((res) => res || fetch(request)),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true })).then((res) => res || fetch(request)),
  );
});

/**
 * 接收頁面訊息：SKIP_WAITING 啟用新版；CHECK_CACHE 回報必要資源是否都已快取。
 * @param {ExtendableMessageEvent} event 訊息事件。
 */
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CHECK_CACHE') {
    const port = event.ports[0];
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
  }
});
