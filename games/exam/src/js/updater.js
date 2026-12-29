// 版本更新共用模組：檢查新版、顯示「重新整理以更新」橫幅、玩家同意後換成新版。
// 正本在大廳的 src/updater.js，各遊戲與工具的 src/js/updater.js 是逐字相同的複本（根目錄 npm test 會檢查）。

/** 頁面一直開著時，檢查新版的間隔（毫秒）。 */
export const CHECK_INTERVAL_MS = 10 * 60 * 1000;
/** 回到前景或恢復連線時，兩次檢查之間至少相隔的時間（毫秒）。 */
export const RETURN_GAP_MS = 60 * 1000;
/** 有新版但正在作答或戰鬥時，每隔多久重新判斷能不能顯示橫幅（毫秒）。 */
export const BUSY_POLL_MS = 1000;
/** 要求啟用新版後，最久等多少毫秒就直接重新載入。 */
export const ACTIVATE_TIMEOUT_MS = 5000;

/** 載入這個頁面時控制它的 Service Worker；要在模組載入時就記下，之後可能已被其他分頁換掉。 */
const initialController = globalThis.navigator?.serviceWorker?.controller ?? null;

/**
 * 監看自己的 Service Worker：開啟時立刻檢查新版（不等瀏覽器延後數秒的檢查），之後在回到前景、恢復連線
 * 與頁面持續開著時定期檢查。有新版時顯示橫幅，只有玩家按下按鈕才會重新載入。
 * @param {ServiceWorkerRegistration} reg 自己註冊的 Service Worker 註冊資訊。
 * @param {object} options 選項。
 * @param {HTMLElement} options.banner 更新橫幅。
 * @param {HTMLElement} options.button 「重新整理以更新」按鈕。
 * @param {() => boolean} [options.busy] 是否正在作答或戰鬥；為 true 時先不顯示橫幅，避免畫面位移或誤觸。
 * @param {() => (void | boolean | Promise<void | boolean>)} [options.beforeReload] 重新載入前存檔；回傳 false 或存檔失敗時不更新，保留目前畫面。
 * @param {() => void} [options.onChange] 啟用中的版本改變時呼叫（更新離線狀態文字）。
 */
export function watchUpdates(reg, { banner, button, busy = () => false, beforeReload = () => {}, onChange = () => {} }) {
  const container = navigator.serviceWorker;
  /** 這個頁面的程式來自哪個 Service Worker；第一次安裝時為 null。 */
  let pageWorker = initialController && reg.active && initialController.scriptURL === reg.active.scriptURL ? initialController : reg.active;
  let lastCheck = 0;
  let busyTimer = 0;
  let updating = false;
  let reloading = false;

  /**
   * 是否有新版可以換：新版已下載等待啟用，或其他分頁已啟用新版而這一頁還是舊程式。
   * @returns {boolean} 有新版時為 true。
   */
  const hasUpdate = () => !!reg.active && (!!reg.waiting || (!!pageWorker && reg.active !== pageWorker));

  /** 依目前狀態顯示或隱藏橫幅；有新版時持續重新判斷，離開作答畫面後才顯示。 */
  const render = () => {
    const pending = hasUpdate();
    banner.hidden = !pending || busy();
    if (pending && !busyTimer) busyTimer = setInterval(render, BUSY_POLL_MS);
    if (!pending && busyTimer) {
      clearInterval(busyTimer);
      busyTimer = 0;
    }
  };

  /** 重新載入頁面（只執行一次）。 */
  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };

  /** 啟用中的版本改變：玩家要求的更新就重新載入，否則只更新顯示。 */
  const onActivated = () => {
    if (updating) {
      reload();
      return;
    }
    if (!pageWorker) pageWorker = reg.active;
    render();
    onChange();
  };

  /** 監看安裝中的版本，下載完成時顯示橫幅。 */
  const watchInstalling = () => {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') onActivated();
      else render();
    });
  };

  /**
   * 檢查新版；失敗不影響遊戲，下次再檢查。
   * @param {number} gap 距離上次檢查至少要多久（毫秒）。
   */
  const check = (gap) => {
    if (!navigator.onLine || !reg.active || Date.now() - lastCheck < gap) return;
    lastCheck = Date.now();
    reg.update().catch(() => {});
  };

  /** 回到這個頁面：先依目前狀態更新橫幅，再檢查新版。 */
  const onReturn = () => {
    if (document.visibilityState !== 'visible') return;
    render();
    check(RETURN_GAP_MS);
  };

  /** 玩家同意更新：先存檔，再啟用新版並重新載入。 */
  const apply = async () => {
    if (updating) return;
    updating = true;
    const allowed = await Promise.resolve().then(beforeReload).catch(() => false);
    if (allowed === false) {
      updating = false;
      return;
    }
    const worker = reg.waiting;
    if (!worker) {
      reload();
      return;
    }
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') reload();
    });
    worker.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(reload, ACTIVATE_TIMEOUT_MS);
  };

  reg.addEventListener('updatefound', watchInstalling);
  container.addEventListener('controllerchange', onActivated);
  button.addEventListener('click', apply);
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) onReturn();
  });
  window.addEventListener('online', () => check(RETURN_GAP_MS));
  setInterval(() => {
    if (document.visibilityState === 'visible') check(RETURN_GAP_MS);
  }, CHECK_INTERVAL_MS);

  watchInstalling();
  render();
  check(0);
}
