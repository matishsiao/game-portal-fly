// 錄音程式畫面：錄音、播放、即時聲波與分貝、錄音列表、下載與分享。

import { measure, toDb, meterRatio, formatDb, formatTime, formatSize, defaultName, fileName, buildRecording, pickFormat, DB_FLOOR } from './audio.js';
import { startCapture, convert } from './capture.js';
import { createEditor } from './editor.js';
import { drawLive, drawOverview, LIVE_LIMIT } from './wave.js';
import { loadAll, save, remove, saveSummary } from './storage.js';
import { trackPlay, guardFreeze } from './playlog.js';
import { ask, closeDialogs, setupShell } from './shell.js';

/** 單段錄音的長度上限（秒）；錄音中的原始音訊放在記憶體，避免手機記憶體不足。 */
const MAX_SECONDS = 30 * 60;
/** 峰值超過此分貝時提示音量過大（可能破音）。 */
const CLIP_DB = -0.5;

/**
 * 以 id 取得元素。
 * @param {string} id 元素 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(id);

/** 匯入檔案的大小上限（位元組）；解碼後會放大約 10 倍。 */
const MAX_IMPORT = 60e6;

/** 狀態：idle、starting、recording、paused、saving、converting（轉檔）、importing（匯入）。 */
let mode = 'idle';
let capture = null;
let list = [];
let selected = null;
let wakeLock = null;

/** 音訊環境與播放用的分析節點，第一次點按時建立。 */
let ctx = null;
let analyser = null;
let playbackData = null;
const audio = new Audio();
let audioUrl = '';

/** 即時聲波、平滑後的平方平均、最大峰值與是否需要重畫。 */
const live = { levels: [], power: 0, max: 0, clipAt: 0, dirty: true };

/** 建立（或恢復）音訊環境，並把播放聲音接到分析節點；須由使用者點按觸發。 */
function ensureContext() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    playbackData = new Float32Array(analyser.fftSize);
    ctx.createMediaElementSource(audio).connect(analyser).connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

/**
 * 設定 iOS 的音訊用途：播放時不受靜音鍵影響，錄音時允許使用麥克風。
 * @param {'playback' | 'play-and-record'} type 用途。
 */
function setSession(type) {
  if (navigator.audioSession) navigator.audioSession.type = type;
}

/**
 * 顯示提示訊息；空字串則隱藏。
 * @param {string} text 訊息。
 */
function notice(text) {
  $('notice').textContent = text;
  $('notice').hidden = !text;
}

// ---------- 即時聲波與分貝 ----------

/** 清空即時聲波與最大值。 */
function resetLive() {
  Object.assign(live, { levels: [], power: 0, max: 0, clipAt: 0, dirty: true });
}

/**
 * 加入一段音量。
 * @param {number} peak 峰值 0～1。
 * @param {number} power 平方平均。
 */
function pushLevel(peak, power) {
  live.levels.push(peak);
  if (live.levels.length > LIVE_LIMIT) live.levels.splice(0, live.levels.length - LIVE_LIMIT);
  // 上升快、下降慢，數字才看得清楚。
  live.power += (power - live.power) * (power > live.power ? 0.5 : 0.12);
  live.max = Math.max(live.max, peak);
  if (toDb(peak) > CLIP_DB) live.clipAt = performance.now();
  live.dirty = true;
}

/** 重畫即時聲波、分貝數字與音量表。 */
function renderLive() {
  const active = live.levels.length > 0;
  const db = active ? toDb(Math.sqrt(live.power)) : DB_FLOOR;
  drawLive($('live-wave'), live.levels);
  $('db').textContent = active ? formatDb(db) : '--';
  $('play-db').textContent = audio.paused ? '' : `${formatDb(db)} dB`;
  $('db-max').textContent = active ? formatDb(toDb(live.max)) : '--';
  $('meter-fill').style.clipPath = `inset(0 ${100 - meterRatio(db) * 100}% 0 0)`;
  $('clip').hidden = !(live.clipAt && performance.now() - live.clipAt < 1500);
  live.dirty = false;
}

let frame = 0;

/** 每個畫面更新一次；沒有錄音或播放時停止，避免耗電。 */
function tick() {
  frame = 0;
  if (!audio.paused && analyser) {
    analyser.getFloatTimeDomainData(playbackData);
    const { peak, power } = measure(playbackData);
    pushLevel(peak, power);
    renderPosition();
  }
  if (live.dirty) renderLive();
  if (mode === 'recording' || !audio.paused) startTicking();
}

/** 開始更新畫面（已在更新時忽略）。 */
function startTicking() {
  if (!frame) frame = requestAnimationFrame(tick);
}

// ---------- 錄音 ----------

/**
 * 更新錄音長度；頂部列也顯示，捲動到列表時仍看得到。
 * @param {number} seconds 秒數。
 */
function renderTime(seconds) {
  const text = formatTime(seconds);
  if ($('time').textContent === text) return;
  $('time').textContent = text;
  $('rec-flag-time').textContent = text;
}

/** 錄音按鈕停用前是否有焦點。 */
let recFocused = false;

/** 依錄音狀態更新按鈕與標示。 */
function renderMode() {
  const busy = mode === 'recording' || mode === 'paused';
  $('rec-btn').classList.toggle('active', busy);
  // 準備與儲存時會短暫停用而失去焦點，恢復後還給它，鍵盤使用者才能直接按下停止。
  if (document.activeElement === $('rec-btn')) recFocused = true;
  $('rec-btn').disabled = !busy && mode !== 'idle';
  if (recFocused && !$('rec-btn').disabled) {
    recFocused = false;
    if (document.activeElement === document.body) $('rec-btn').focus({ preventScroll: true });
  }
  for (const id of ['edit-btn', 'import-btn', 'delete-btn']) $(id).disabled = mode !== 'idle';
  $('convert-btn').disabled = mode !== 'idle' && mode !== 'converting';
  $('rec-label').textContent = busy ? '停止並儲存' : mode === 'starting' ? '準備中…' : mode === 'saving' ? '儲存中…' : '開始錄音';
  $('pause-btn').hidden = !busy;
  $('pause-btn').textContent = mode === 'paused' ? '繼續錄音' : '暫停';
  $('play-btn').disabled = mode !== 'idle';
  $('seek').disabled = mode !== 'idle';
  const playing = !audio.paused;
  $('state').textContent = { recording: '● 錄音中', paused: '錄音已暫停', starting: '等待麥克風', saving: '儲存中', converting: '轉檔中', importing: '匯入中' }[mode] || (playing ? '▶ 播放中' : '待命');
  // 樣式依狀態改變整個畫面：錄音中為紅框紅底，暫停為黃框；頂部列同時改為顯示狀態與時間。
  document.body.dataset.mode = busy ? mode : '';
  $('rec-flag').hidden = !busy;
  $('rec-flag-text').textContent = mode === 'paused' ? '❚❚ 錄音已暫停' : '● 錄音中';
  document.title = busy ? `${mode === 'paused' ? '❚❚ 已暫停' : '● 錄音中'}｜錄音程式` : '錄音程式';
}

/**
 * 切換錄音狀態。
 * @param {typeof mode} next 新狀態。
 */
function setMode(next) {
  mode = next;
  renderMode();
  // 聲波的顏色隨狀態改變。
  live.dirty = true;
  startTicking();
}

/** 錄音中保持螢幕開啟；手機鎖定螢幕會中斷麥克風。 */
async function keepAwake() {
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    if (mode !== 'recording' && mode !== 'paused') releaseAwake();
  } catch {
    // 不支援或被拒絕時照常錄音。
  }
}

/** 恢復螢幕自動關閉。 */
function releaseAwake() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}

/** 開始錄音。 */
async function startRecording() {
  if (mode !== 'idle') return;
  notice('');
  audio.pause();
  if (!navigator.mediaDevices || !window.AudioWorkletNode) {
    notice('此瀏覽器不支援錄音，或網頁不是以 HTTPS 開啟。');
    return;
  }
  setMode('starting');
  resetLive();
  renderLive();
  renderTime(0);
  try {
    setSession('play-and-record');
    ensureContext();
    capture = await startCapture(
      ctx,
      ({ peak, power, seconds }) => {
        pushLevel(peak, power);
        renderTime(seconds);
        if (seconds >= MAX_SECONDS) stopRecording('已達單段 30 分鐘上限，錄音已自動停止並儲存。');
      },
      () => stopRecording('麥克風中斷，已儲存中斷前的錄音。'),
    );
  } catch (e) {
    setMode('idle');
    const reason = {
      NotAllowedError: '沒有麥克風權限。請在瀏覽器或系統設定允許本網站使用麥克風，再試一次。',
      NotFoundError: '找不到麥克風。',
      NotReadableError: '麥克風正被其他程式使用。',
    }[e.name];
    notice(reason || `無法開始錄音（${e.message}）。`);
    return;
  }
  setMode('recording');
  keepAwake();
  startTicking();
  // 等待麥克風權限時帳號可能已被凍結。
  if (document.querySelector('.pf-lock')) stopRecording();
}

/**
 * 停止並儲存錄音。
 * @param {string} [message] 儲存後顯示的說明。
 */
async function stopRecording(message = '') {
  if (mode !== 'recording' && mode !== 'paused') return;
  setMode('saving');
  releaseAwake();
  const current = capture;
  capture = null;
  try {
    const data = await current.stop();
    if (!data) {
      notice('沒有錄到聲音。');
      return;
    }
    notice(message);
    await addRecording(data, defaultName(new Date()));
  } catch (e) {
    notice(`錄音儲存失敗（${e.message}）。`);
  } finally {
    setMode('idle');
  }
}

/**
 * 加入一段新錄音、選取並存檔；存檔失敗時保留到關閉頁面為止。
 * @param {object} data 錄音內容。
 * @param {string} name 名稱。
 */
async function addRecording(data, name) {
  const at = Date.now();
  const rec = { id: `${at}`, name, at, ...data };
  list.unshift(rec);
  select(rec);
  try {
    await save(rec);
    saveSummary(list);
    // 請瀏覽器不要在空間不足時自動清除錄音。
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch {
    rec.unsaved = true;
    renderList();
    notice('錄音無法存入這個瀏覽器（空間不足或私密瀏覽），關閉頁面後會消失，請立即下載。');
  }
}

/**
 * 匯入音檔：解碼並混成單聲道，存成新錄音。
 * @param {File} file 音檔。
 */
async function importFile(file) {
  if (mode !== 'idle') return;
  notice('');
  if (file.size > MAX_IMPORT) {
    notice(`檔案太大（${formatSize(file.size)}），上限為 ${formatSize(MAX_IMPORT)}。`);
    return;
  }
  audio.pause();
  setMode('importing');
  try {
    ensureContext();
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    if (decoded.duration > MAX_SECONDS) throw new Error('長度超過 30 分鐘');
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const channel = decoded.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
    }
    await addRecording(buildRecording(mono, decoded.sampleRate), file.name.replace(/\.[^.]+$/, '').slice(0, 60) || defaultName(new Date()));
  } catch (e) {
    notice(e.name === 'EncodingError' ? '無法讀取這個音檔，請改用 WAV、MP3 或 M4A。' : `無法匯入（${e.message}）。`);
  } finally {
    setMode('idle');
  }
}

/** 這個瀏覽器可產生的壓縮格式；不支援時為 null。 */
const packFormat = window.MediaRecorder ? pickFormat((t) => MediaRecorder.isTypeSupported(t)) : null;
let cancelConvert = null;

/** 將沒有壓縮檔的錄音（編輯結果、匯入的檔案）轉成 M4A；轉檔中再按一次則取消。 */
async function convertSelected() {
  if (cancelConvert) {
    cancelConvert();
    return;
  }
  const rec = selected;
  if (mode !== 'idle' || !packFormat) return;
  audio.pause();
  notice('');
  setMode('converting');
  ensureContext();
  const job = convert(ctx, rec.wav, packFormat, (seconds) => {
    if (rec === selected) $('convert-btn').textContent = `取消轉檔（${Math.min(99, Math.floor((seconds / rec.seconds) * 100))}%）`;
  });
  cancelConvert = job.cancel;
  try {
    const packed = await job.done;
    if (packed) {
      rec.packed = packed;
      if (!rec.unsaved) await save(rec);
    }
  } catch (e) {
    notice(`轉檔失敗（${e.message}）。`);
  } finally {
    cancelConvert = null;
    setMode('idle');
    if (selected) renderFiles(selected);
  }
}

/** 暫停或繼續錄音。 */
function togglePause() {
  if (mode === 'recording') {
    capture.pause();
    setMode('paused');
  } else if (mode === 'paused') {
    capture.resume();
    setMode('recording');
    startTicking();
  }
}

// ---------- 播放 ----------

/** 更新播放時間與整段波形的位置。 */
function renderPosition() {
  if (!selected) return;
  const at = Math.min(audio.currentTime, selected.seconds);
  drawOverview($('overview'), selected.peaks, at / selected.seconds);
  $('position').textContent = `${formatTime(at)} / ${formatTime(selected.seconds)}`;
  $('seek').value = String(at);
  $('seek').setAttribute('aria-valuetext', formatTime(at));
}

/**
 * 更新下載、轉檔與分享按鈕。
 * @param {object} rec 錄音。
 */
function renderFiles(rec) {
  $('wav-btn').textContent = `下載 WAV・${formatSize(rec.wav.size)}`;
  $('packed-btn').hidden = !rec.packed;
  if (rec.packed) $('packed-btn').textContent = `下載 ${rec.packed.ext.toUpperCase()}・${formatSize(rec.packed.blob.size)}`;
  $('convert-btn').hidden = !!rec.packed || !packFormat;
  if (packFormat) $('convert-btn').textContent = `轉成 ${packFormat.ext.toUpperCase()}・約 ${formatTime(rec.seconds)}`;
  $('share-btn').hidden = !(navigator.canShare && navigator.canShare({ files: [shareFile(rec)] }));
}

/** 將播放速度套用到播放器；換錄音時瀏覽器會重設速度。 */
function applyRate() {
  audio.defaultPlaybackRate = Number($('rate').value);
  audio.playbackRate = audio.defaultPlaybackRate;
}

/**
 * 選取要播放的錄音並載入播放器。
 * @param {object | null} rec 錄音；null 表示沒有錄音。
 */
function select(rec) {
  audio.pause();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = rec ? URL.createObjectURL(rec.wav) : '';
  if (rec) audio.src = audioUrl;
  else audio.removeAttribute('src');
  selected = rec;
  $('player').hidden = !rec;
  if (rec) {
    $('player-name').textContent = rec.name;
    $('player-info').textContent = `平均 ${formatDb(rec.avgDb)}・最大 ${formatDb(rec.maxDb)} dBFS`;
    $('seek').max = String(rec.seconds);
    renderFiles(rec);
    renderPosition();
  }
  renderList();
}

/** 播放或暫停目前選取的錄音。 */
async function togglePlay() {
  if (!selected || mode !== 'idle') return;
  if (!audio.paused) {
    audio.pause();
    return;
  }
  setSession('playback');
  ensureContext();
  resetLive();
  try {
    await audio.play();
  } catch (e) {
    if (e.name !== 'AbortError') notice(`無法播放（${e.message}）。`);
  }
}

/** 播放狀態改變時更新按鈕與畫面。 */
function onPlayState() {
  const playing = !audio.paused;
  $('play-btn').textContent = playing ? '暫停' : '播放';
  $('play-btn').classList.toggle('pause', playing);
  renderMode();
  renderLive();
  renderPosition();
  if (playing) startTicking();
}

// ---------- 列表、下載與管理 ----------

/** 重建錄音列表。 */
function renderList() {
  const ul = $('list');
  ul.textContent = '';
  for (const rec of list) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = '<b></b><small></small>';
    btn.firstChild.textContent = rec.name;
    btn.lastChild.textContent = `${formatTime(rec.seconds)}・${new Date(rec.at).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' })}${rec.unsaved ? '・⚠ 尚未儲存' : ''}`;
    if (rec === selected) btn.setAttribute('aria-current', 'true');
    btn.addEventListener('click', () => {
      if (rec !== selected && mode === 'idle') select(rec);
    });
    li.append(btn);
    ul.append(li);
  }
  $('list-title').textContent = `我的錄音（${list.length}）`;
  $('list-empty').hidden = list.length > 0;
}

/**
 * 下載檔案。
 * @param {Blob} blob 檔案內容。
 * @param {string} name 檔名。
 */
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/**
 * 分享用的檔案：優先使用較小的壓縮檔。
 * @param {object} rec 錄音。
 * @returns {File} 檔案。
 */
function shareFile(rec) {
  const { blob, ext } = rec.packed || { blob: rec.wav, ext: 'wav' };
  return new File([blob], fileName(rec.name, ext), { type: blob.type });
}

/** 重新命名目前選取的錄音。 */
async function rename() {
  const rec = selected;
  const name = ((await ask({ title: '改名', ok: '儲存', input: { label: '錄音名稱', value: rec.name, max: 60 } })) || '').trim().slice(0, 60);
  if (!name || name === rec.name) return;
  const before = rec.name;
  rec.name = name;
  try {
    if (!rec.unsaved) await save(rec);
  } catch {
    rec.name = before;
    notice('無法儲存新名稱。');
  }
  if (rec === selected) $('player-name').textContent = rec.name;
  renderList();
}

/** 確認後刪除目前選取的錄音。 */
async function removeSelected() {
  const rec = selected;
  if ((await ask({ title: '確定刪除這段錄音？', text: `「${rec.name}」刪除後無法復原。`, ok: '刪除', danger: true })) === null) return;
  try {
    if (!rec.unsaved) await remove(rec.id);
  } catch {
    notice('無法刪除錄音。');
    return;
  }
  list = list.filter((r) => r !== rec);
  saveSummary(list);
  if (selected === rec) select(list[0] || null);
  else renderList();
}

const editor = createEditor({
  /** @returns {{ctx: AudioContext, analyser: AnalyserNode}} 可播放的音訊環境。 */
  audio() {
    setSession('playback');
    ensureContext();
    return { ctx, analyser };
  },
  notice,
  save: addRecording,
  download,
  /** 回到錄音列表。 */
  onClose() {
    $('home').hidden = false;
    window.scrollTo(0, 0);
    if (selected) renderPosition();
  },
});

/** 以編輯畫面開啟目前選取的錄音。 */
async function openEditor() {
  if (mode !== 'idle') return;
  audio.pause();
  notice('');
  try {
    $('home').hidden = true;
    await editor.open(selected);
  } catch (e) {
    $('home').hidden = false;
    notice(`無法開啟（${e.message}）。`);
  }
}

/** 使用者已同意離開；離開時不再由瀏覽器詢問一次。 */
let leaving = false;

/**
 * 是否有離開頁面就會消失的內容：錄音中、處理中、編輯結果尚未另存，或錄音無法存入瀏覽器。
 * @returns {boolean} 有時為 true。
 */
const risky = () => mode !== 'idle' || editor.isDirty() || list.some((r) => r.unsaved);

/**
 * 按左上角的小房子時：沒有會遺失的內容就直接離開，否則先留下並詢問。
 * @returns {boolean} 是否直接離開。
 */
function beforeLeave() {
  if (!risky()) return true;
  confirmLeave();
  return false;
}

/** 錄音中先確認、存好再回大廳；其他會遺失的內容也先確認。 */
async function confirmLeave() {
  if (mode === 'recording' || mode === 'paused') {
    if ((await ask({ title: '還在錄音', text: '會先停止並儲存這段錄音，再回到大廳。', ok: '儲存並離開' })) === null) return;
    await stopRecording();
    // 沒有錄到聲音或存檔失敗時留在這裡，讓使用者看到原因。
    if (!$('notice').hidden) return;
  }
  if (risky()) {
    const text = editor.isDirty() ? '編輯結果尚未另存，離開後會消失。' : mode !== 'idle' ? '還在處理音檔，離開會中斷。' : '有錄音無法存入這個瀏覽器，離開後會消失，請先下載。';
    if ((await ask({ title: '確定回到大廳？', text, ok: '離開', danger: true })) === null) return;
  }
  leaving = true;
  window.location.href = document.querySelector('a.lobby-home').href;
}

/** 綁定所有事件。 */
function bindEvents() {
  $('rec-btn').addEventListener('click', () => (mode === 'idle' ? startRecording() : stopRecording()));
  $('pause-btn').addEventListener('click', togglePause);
  $('play-btn').addEventListener('click', togglePlay);
  $('seek').addEventListener('input', () => {
    audio.currentTime = Number($('seek').value);
    renderPosition();
  });
  for (const type of ['play', 'pause', 'ended']) audio.addEventListener(type, onPlayState);
  audio.addEventListener('seeked', renderPosition);
  $('wav-btn').addEventListener('click', () => download(selected.wav, fileName(selected.name, 'wav')));
  $('packed-btn').addEventListener('click', () => download(selected.packed.blob, fileName(selected.name, selected.packed.ext)));
  $('convert-btn').addEventListener('click', convertSelected);
  $('edit-btn').addEventListener('click', openEditor);
  $('rate').addEventListener('change', applyRate);
  $('import-btn').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', () => {
    const [file] = $('import-file').files;
    $('import-file').value = '';
    if (file) importFile(file);
  });
  $('share-btn').addEventListener('click', () => navigator.share({ files: [shareFile(selected)] }).catch(() => {}));
  $('rename-btn').addEventListener('click', rename);
  $('delete-btn').addEventListener('click', removeSelected);
  document.addEventListener('visibilitychange', () => {
    // 手機切到背景會中斷麥克風，先存檔；電腦切換分頁則繼續錄音。
    if (document.visibilityState === 'hidden') {
      if (window.matchMedia('(pointer: coarse)').matches) stopRecording('切到背景時已停止並儲存錄音。');
    } else if (mode === 'recording' || mode === 'paused') keepAwake();
  });
  window.addEventListener('beforeunload', (e) => {
    if (leaving) return;
    if (risky()) e.preventDefault();
  });
  new ResizeObserver(() => {
    renderLive();
    renderPosition();
  }).observe($('live-wave'));
}

/** 啟動程式。 */
async function init() {
  const play = trackPlay('recorder');
  setupShell('recorder', () => {
    const ok = mode === 'idle' && !editor.isDirty();
    if (!ok) notice('請先停止錄音或另存編輯結果，再更新。');
    return ok;
  }, beforeLeave);
  if (window.history.state === 'editor') window.history.replaceState(null, '');
  bindEvents();
  renderMode();
  guardFreeze({
    /** 凍結時停止播放，並儲存錄到一半的內容。 */
    onLock: () => {
      play.flush();
      closeDialogs();
      audio.pause();
      editor.stop();
      stopRecording();
    },
    onUnlock: play.resume,
  });
  try {
    const saved = await loadAll();
    // 載入期間可能已錄好新的錄音。
    const ids = new Set(list.map((r) => r.id));
    list = [...list, ...saved.filter((r) => !ids.has(r.id))];
    saveSummary(list);
  } catch {
    notice('無法讀取已儲存的錄音（可能是私密瀏覽）；錄音後請立即下載。');
  }
  if (selected) renderList();
  else select(list[0] || null);
}

init();
