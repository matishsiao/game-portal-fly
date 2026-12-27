// 分析與編輯畫面：波形／聲譜圖、選取、播放、編輯、效果與分析。運算在 dsp-worker.js 執行。

import { measure, toDb, formatDb, formatTime, buildRecording, readWav, fileName } from './audio.js';
import { EditBuffer } from './edit.js';
import { ask } from './shell.js';
import { GRAM_SIZE, gramHz, noteName } from './dsp.js';

/** 一次載入的長度上限（秒）；更長的錄音分段開啟，避免手機記憶體不足。 */
const PART_SECONDS = window.matchMedia('(pointer: coarse)').matches ? 300 : 900;
/** 畫面最少顯示的取樣數。 */
const MIN_VIEW = 200;

/** 靜音條件的共用參數。 */
const SILENCE = [
  { key: 'threshold', label: '低於（dBFS）', min: -80, max: -20, step: 1, value: -45 },
  { key: 'seconds', label: '至少持續（秒）', min: 0.1, max: 10, step: 0.1, value: 0.5 },
];
const SPEED = [{ key: 'percent', label: '速度（%）', min: 50, max: 200, step: 5, value: 125 }];

/** 效果清單；沒有選取範圍時套用到整段。 */
const EFFECTS = [
  { task: 'noise', label: '降噪', help: '先選取一段只有噪音的部分，按「取得噪音樣本」，再選要處理的範圍套用。沒有取樣時會自動找背景段落。', params: [{ key: 'reduction', label: '衰減量（dB）', min: 3, max: 40, step: 1, value: 15 }, { key: 'sensitivity', label: '靈敏度（dB）', min: 0, max: 20, step: 1, value: 8 }] },
  { task: 'normalize', label: '正規化（峰值）', help: '移除直流偏移，並把最大音量調到指定值。', params: [{ key: 'target', label: '峰值（dBFS）', min: -20, max: 0, step: 0.5, value: -1 }] },
  { task: 'loudness', label: '響度正規化', help: '調到指定的整體響度，峰值不超過 −1 dBFS。', params: [{ key: 'target', label: '響度（LUFS）', min: -36, max: -10, step: 1, value: -16 }] },
  { task: 'amplify', label: '放大／縮小', help: '超過 0 dBFS 的部分存檔時會消波。', params: [{ key: 'gain', label: '增益（dB）', min: -30, max: 30, step: 0.5, value: 6 }] },
  { task: 'compress', label: '壓縮（平衡大小聲）', help: '降低大聲的部分，再把整體音量拉高。', params: [{ key: 'threshold', label: '門檻（dBFS）', min: -50, max: -5, step: 1, value: -24 }, { key: 'ratio', label: '比例（:1）', min: 1.5, max: 10, step: 0.5, value: 3 }] },
  { task: 'fadeIn', label: '淡入', params: [] },
  { task: 'fadeOut', label: '淡出', params: [] },
  { task: 'highpass', label: '高通濾波（去低頻）', help: '去除風聲、桌面震動等低頻；人聲建議 80～100 Hz。', params: [{ key: 'hz', label: '截止頻率（Hz）', min: 20, max: 8000, step: 10, value: 80 }] },
  { task: 'lowpass', label: '低通濾波（去高頻）', help: '去除嘶聲；人聲建議 8000 Hz 以上。', params: [{ key: 'hz', label: '截止頻率（Hz）', min: 200, max: 20000, step: 100, value: 8000 }] },
  { task: 'truncate', label: '截短靜音', help: '把太長的停頓縮短。', params: [...SILENCE, { key: 'keep', label: '保留（秒）', min: 0, max: 2, step: 0.1, value: 0.3 }] },
  { task: 'tempo', label: '變速（不變調）', params: SPEED },
  { task: 'speed', label: '變速（連音調一起變）', params: SPEED },
  { task: 'reverse', label: '倒轉', params: [] },
];

/** 標記在畫面上的顏色。 */
const KIND_COLOR = { clip: '#e5383b', click: '#f08c32', front: '#2e9e5b', back: '#7a8499', silence: '#7a8499', sound: '#2e9e5b', beat: '#3a86d8' };

/** 聲譜圖色階：由弱到強。 */
const GRAM_COLORS = (() => {
  const stops = [[8, 8, 20], [60, 20, 110], [180, 45, 110], [250, 140, 50], [255, 245, 180]];
  return Array.from({ length: 256 }, (_, i) => {
    const p = (i / 255) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(p));
    return stops[k].map((c, j) => c + (stops[k + 1][j] - c) * (p - k));
  });
})();

/**
 * 以 id 取得編輯畫面的元素。
 * @param {string} id 不含 ed- 前綴的 id。
 * @returns {HTMLElement} 元素。
 */
const $ = (id) => document.getElementById(`ed-${id}`);

/**
 * 建立元素。
 * @param {string} tag 標籤。
 * @param {string} [text] 文字。
 * @param {string} [className] 類別。
 * @returns {HTMLElement} 元素。
 */
function el(tag, text = '', className = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  if (className) e.className = className;
  return e;
}

/**
 * 頻率的顯示文字。
 * @param {number} hz 頻率。
 * @returns {string} 例如「440.0 Hz」「3.20 kHz」。
 */
const formatHz = (hz) => (hz < 1000 ? `${hz.toFixed(1)} Hz` : `${(hz / 1000).toFixed(2)} kHz`);

/**
 * 建立編輯器。
 * @param {object} deps 主畫面提供的功能。
 * @param {() => {ctx: AudioContext, analyser: AnalyserNode}} deps.audio 取得音訊環境（點按時呼叫）。
 * @param {(text: string) => void} deps.notice 顯示提示。
 * @param {(samples: object, name: string) => Promise<void>} deps.save 將結果存成新錄音。
 * @param {(blob: Blob, name: string) => void} deps.download 下載檔案。
 * @param {() => void} deps.onClose 關閉後呼叫。
 * @returns {{open: (rec: object) => Promise<void>, stop: () => void, isDirty: () => boolean}} 控制介面。
 */
export function createEditor(deps) {
  let rec = null;
  let buf = null;
  let rate = 48000;
  let sel = { a: 0, b: 0 };
  let cursor = 0;
  let view = { start: 0, len: 1 };
  let labels = [];
  let clipboard = null;
  let profile = null;
  let contrast = {};
  let dirty = false;
  let busy = false;
  let gram = false;
  let gramCache = null;
  let gramTimer = 0;
  /** 等待計算或計算中的聲譜圖條件；播放時每個畫面都會重畫，條件相同就不重新排程。 */
  let gramWanted = '';
  let playing = null;
  /** 目前開啟的分段（由 0 起）。 */
  let part = 0;

  // ---------- 背景運算 ----------

  let worker = null;
  let jobs = new Map();
  let jobId = 0;

  /**
   * 在背景執行一項運算。
   * @param {string} task 名稱。
   * @param {Float32Array} samples 音訊；會移交給背景執行緒，須為獨立複本。
   * @param {object} [params] 參數。
   * @returns {Promise<any>} 結果。
   */
  function compute(task, samples, params) {
    if (!worker) {
      worker = new Worker(new URL('./dsp-worker.js', import.meta.url), { type: 'module' });
      /**
       * 收到結果。
       * @param {MessageEvent} e 訊息事件。
       */
      worker.onmessage = (e) => {
        const job = jobs.get(e.data.id);
        jobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error));
        else job.resolve(e.data.result);
      };
      /** 背景執行緒無法啟動或當掉時，讓所有等待中的運算失敗，下次重新建立。 */
      worker.onerror = () => {
        for (const job of jobs.values()) job.reject(new Error('背景運算失敗，可能是記憶體不足'));
        jobs = new Map();
        worker.terminate();
        worker = null;
      };
    }
    return new Promise((resolve, reject) => {
      jobs.set(++jobId, { resolve, reject });
      worker.postMessage({ id: jobId, task, samples, rate, params }, [samples.buffer]);
    });
  }

  /**
   * 執行一段需要等待的工作：期間鎖定操作，失敗時顯示原因。
   * @param {() => Promise<void>} work 工作。
   */
  async function run(work) {
    if (busy) return;
    busy = true;
    deps.notice('');
    stop();
    $('panel').inert = true;
    $('busy').hidden = false;
    try {
      await work();
    } catch (e) {
      deps.notice(`無法完成：${e.message}。`);
    } finally {
      busy = false;
      $('panel').inert = false;
      $('busy').hidden = true;
      render();
    }
  }

  // ---------- 選取與畫面 ----------

  /** @returns {{a: number, b: number}} 選取範圍；沒有選取時為整段。 */
  const target = () => (sel.b > sel.a ? sel : { a: 0, b: buf.data.length });
  /** @returns {Float32Array} 目標範圍的複本。 */
  const copyTarget = () => buf.data.slice(target().a, target().b);
  /**
   * 取樣位置對應的時間文字。
   * @param {number} at 取樣位置。
   * @returns {string} 例如「01:23.45」。
   */
  const clock = (at) => `${formatTime(at / rate)}.${String(Math.floor(((at / rate) % 1) * 100)).padStart(2, '0')}`;

  /**
   * 設定選取範圍；兩端相同時只移動游標。
   * @param {number} a 一端。
   * @param {number} b 另一端。
   */
  function select(a, b) {
    const max = buf.data.length;
    const [x, y] = [a, b].map((v) => Math.round(Math.max(0, Math.min(max, v)))).sort((p, q) => p - q);
    sel = { a: x, b: y };
    cursor = x;
    render();
  }

  /**
   * 設定顯示範圍。
   * @param {number} start 起點。
   * @param {number} len 長度。
   */
  function setView(start, len) {
    const total = buf.data.length;
    const size = Math.max(Math.min(MIN_VIEW, total), Math.min(total, Math.round(len)));
    view = { start: Math.round(Math.max(0, Math.min(total - size, start))), len: size };
    render();
  }

  /**
   * 以游標或選取範圍為中心縮放。
   * @param {number} factor 顯示長度的倍數。
   */
  function zoom(factor) {
    const mid = sel.b > sel.a ? (sel.a + sel.b) / 2 : cursor;
    const inside = mid >= view.start && mid <= view.start + view.len;
    const center = inside ? mid : view.start + view.len / 2;
    setView(center - ((center - view.start) / view.len) * view.len * factor, view.len * factor);
  }

  /**
   * 捲動到看得見指定範圍。
   * @param {number} a 起點。
   * @param {number} b 終點。
   */
  function reveal(a, b) {
    const len = Math.max(view.len, (b - a) * 1.2);
    if (a < view.start || b > view.start + view.len) setView((a + b) / 2 - len / 2, len);
  }

  /** 更新整個畫面。 */
  function render() {
    if (!buf) return;
    draw();
    const has = sel.b > sel.a;
    $('from').value = (sel.a / rate).toFixed(2);
    $('to').value = (sel.b / rate).toFixed(2);
    $('sel-text').textContent = has ? `已選取 ${((sel.b - sel.a) / rate).toFixed(2)} 秒` : `沒有選取：套用到整段（${clock(buf.data.length)}）`;
    const pan = $('pan');
    pan.max = String(buf.data.length - view.len);
    pan.value = String(view.start);
    pan.disabled = view.len >= buf.data.length;
    $('undo').disabled = !buf.undoStack.length;
    $('redo').disabled = !buf.redoStack.length;
    $('paste').disabled = !clipboard;
    for (const id of ['cut', 'copy', 'delete', 'trim', 'silence', 'zoom-sel']) $(id).disabled = !has;
    $('play').textContent = playing ? '停止' : has ? '播放選取' : '播放';
    $('play').classList.toggle('stop', !!playing);
  }

  /** 繪製波形或聲譜圖、選取範圍、標記與游標。 */
  function draw() {
    const canvas = $('canvas');
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const g = canvas.getContext('2d');
    const css = getComputedStyle(canvas);
    /**
     * 取得 CSS 顏色變數。
     * @param {string} name 變數名稱。
     * @returns {string} 顏色。
     */
    const color = (name) => css.getPropertyValue(name);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    const ruler = 18;
    const band = 8;
    const body = h - ruler - band;
    const per = view.len / w;
    /**
     * 取樣位置換算為橫座標。
     * @param {number} at 取樣位置。
     * @returns {number} 橫座標。
     */
    const toX = (at) => (at - view.start) / per;

    if (gram) drawGram(g, w, ruler, body);
    if (sel.b > sel.a) {
      g.fillStyle = gram ? 'rgba(255,255,255,0.22)' : color('--select');
      g.fillRect(toX(sel.a), ruler, Math.max(1, toX(sel.b) - toX(sel.a)), body);
    }
    if (!gram) {
      const mid = ruler + body / 2;
      const amp = body / 2 - 2;
      for (let x = 0; x < w; x++) {
        const from = Math.floor(view.start + x * per);
        const [lo, hi] = buf.extent(from, Math.max(from + 1, Math.floor(view.start + (x + 1) * per)));
        // 達到最大值（消波）的位置整欄標紅。
        const clipped = lo <= -0.999 || hi >= 0.999;
        g.fillStyle = clipped ? KIND_COLOR.clip : color('--wave');
        const top = clipped ? ruler : mid - Math.min(1, hi) * amp;
        const bottom = clipped ? ruler + body : mid - Math.max(-1, lo) * amp;
        g.fillRect(x, top, 1, Math.max(1, bottom - top));
      }
      g.fillStyle = color('--line');
      g.fillRect(0, mid, w, 0.5);
    }

    // 標記：位置線（點狀結果）與下方色帶（範圍結果）。
    for (const l of labels) {
      const x = toX(l.start);
      const end = toX(l.end);
      if (end < 0 || x > w) continue;
      g.fillStyle = KIND_COLOR[l.kind];
      g.fillRect(x, h - band + 1, Math.max(2, end - x), band - 1);
      if (l.kind === 'beat' || l.kind === 'click') g.fillRect(x, ruler, 1, body);
    }

    // 時間刻度：每格至少 64 px。
    g.fillStyle = color('--muted');
    g.font = '11px -apple-system, sans-serif';
    const steps = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const step = steps.find((s) => (s * rate) / per >= 64) || 600;
    for (let t = Math.ceil(view.start / rate / step) * step; t * rate <= view.start + view.len; t += step) {
      const x = toX(t * rate);
      g.fillRect(x, 0, 1, 5);
      g.fillText(step >= 1 ? formatTime(t + 1e-6) : `${t.toFixed(step < 0.01 ? 3 : step < 0.1 ? 2 : 1)}s`, x + 3, 12);
    }
    g.fillStyle = gram ? '#fff' : color('--text');
    const at = playing ? playing.at : cursor;
    g.fillRect(toX(at) - 1, ruler, 2, body);
  }

  /**
   * 繪製聲譜圖；顯示範圍改變後稍候再重新計算，期間先沿用舊圖。
   * @param {CanvasRenderingContext2D} g 繪圖環境。
   * @param {number} w 寬。
   * @param {number} top 上緣。
   * @param {number} h 高。
   */
  function drawGram(g, w, top, h) {
    const maxHz = Math.min(rate / 2, Number($('max-hz').value));
    const key = [view.start, view.len, maxHz, Math.round(w)].join();
    if (gramCache && gramCache.data === buf.mips) {
      const p = gramCache;
      g.imageSmoothingEnabled = true;
      g.drawImage(p.image, ((p.start - view.start) / view.len) * w, top, (p.len / view.len) * w, h);
    } else {
      g.fillStyle = '#080814';
      g.fillRect(0, top, w, h);
    }
    const stale = !gramCache || gramCache.key !== key || gramCache.data !== buf.mips;
    if (stale && gramWanted !== key) {
      gramWanted = key;
      clearTimeout(gramTimer);
      gramTimer = setTimeout(() => updateGram(key, maxHz, Math.min(480, Math.round(w))), 80);
    }
    g.fillStyle = '#fff';
    g.font = '10px -apple-system, sans-serif';
    for (const hz of [250, 1000, 2000, 4000, 8000, 16000]) {
      if (hz >= maxHz) continue;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) [lo, hi] = gramHz((lo + hi) / 2, maxHz) < hz ? [(lo + hi) / 2, hi] : [lo, (lo + hi) / 2];
      const y = top + h * (1 - lo);
      g.fillRect(0, y, 5, 1);
      g.fillText(hz < 1000 ? `${hz}` : `${hz / 1000}k`, 7, y + 3);
    }
  }

  /**
   * 計算目前顯示範圍的聲譜圖。
   * @param {string} key 顯示條件；計算完時條件已改變則捨棄。
   * @param {number} maxHz 最高頻率。
   * @param {number} cols 欄數。
   */
  async function updateGram(key, maxHz, cols) {
    if (!buf || !gram) {
      gramWanted = '';
      return;
    }
    const rows = 160;
    const { start, len } = view;
    const data = buf.blocks();
    const frames = new Float32Array(cols * GRAM_SIZE);
    for (let c = 0; c < cols; c++) {
      const from = Math.round(start + ((c + 0.5) * len) / cols - GRAM_SIZE / 2);
      const a = Math.max(0, from);
      frames.set(buf.data.subarray(a, Math.max(a, from + GRAM_SIZE)), c * GRAM_SIZE + a - from);
    }
    let cells;
    try {
      cells = await compute('spectrogram', frames, { rows, maxHz });
    } catch {
      return;
    } finally {
      if (gramWanted === key) gramWanted = '';
    }
    if (!buf || data !== buf.mips) return;
    const image = document.createElement('canvas');
    image.width = cols;
    image.height = rows;
    const g = image.getContext('2d');
    const px = g.createImageData(cols, rows);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) px.data.set([...GRAM_COLORS[cells[c * rows + r]], 255], (r * cols + c) * 4);
    }
    g.putImageData(px, 0, 0);
    gramCache = { key, image, start, len, data };
    draw();
  }

  // ---------- 播放 ----------

  /**
   * 播放一段音訊。
   * @param {Float32Array} samples 音訊。
   * @param {number} from 在畫面上的起點（取樣）。
   */
  function play(samples, from) {
    stop();
    if (!samples.length) return;
    const { ctx, analyser } = deps.audio();
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, samples.length, rate);
    source.buffer.copyToChannel(samples, 0);
    source.connect(analyser);
    source.start();
    const wave = new Float32Array(analyser.fftSize);
    let power = 0;
    const begin = ctx.currentTime;
    const me = { at: from, source };
    playing = me;
    source.onended = () => {
      if (playing === me) stop();
    };
    /** 更新播放位置與分貝。 */
    const tick = () => {
      if (playing !== me) return;
      me.at = from + Math.min(samples.length, (ctx.currentTime - begin) * rate);
      if (me.at > view.start + view.len && view.len < buf.data.length) view.start = Math.min(buf.data.length - view.len, Math.round(me.at));
      analyser.getFloatTimeDomainData(wave);
      power += (measure(wave).power - power) * 0.3;
      $('db').textContent = `${formatDb(toDb(Math.sqrt(power)))} dB`;
      $('position').textContent = clock(me.at);
      draw();
      requestAnimationFrame(tick);
    };
    render();
    tick();
  }

  /** 停止播放。 */
  function stop() {
    if (!playing) return;
    const { source } = playing;
    playing = null;
    source.onended = null;
    source.stop();
    source.disconnect();
    $('db').textContent = '';
    $('position').textContent = clock(cursor);
    render();
  }

  /** 播放選取範圍；沒有選取時從游標播到結尾。 */
  function togglePlay() {
    if (playing) {
      stop();
      return;
    }
    const from = sel.b > sel.a ? sel.a : cursor >= buf.data.length - 1 ? 0 : cursor;
    play(buf.data.slice(from, sel.b > sel.a ? sel.b : undefined), from);
  }

  // ---------- 編輯 ----------

  /** 音訊改變後：清除過時的分析結果並修正顯示範圍。 */
  function changed() {
    dirty = true;
    labels = [];
    $('result').textContent = '';
    setView(view.start, view.len);
  }

  /**
   * 取代一段範圍並選取新內容。
   * @param {number} a 起點。
   * @param {number} b 終點。
   * @param {Float32Array} insert 新內容。
   * @returns {boolean} 是否已套用；不允許刪光所有內容。
   */
  function replace(a, b, insert) {
    if (buf.data.length - (b - a) + insert.length < 1) {
      deps.notice('不能刪除全部的聲音。');
      return false;
    }
    stop();
    const whole = a === 0 && b === buf.data.length;
    const showAll = view.len === buf.data.length;
    buf.replace(a, b, insert);
    if (showAll) view = { start: 0, len: buf.data.length };
    sel = whole ? { a: 0, b: 0 } : { a, b: a + insert.length };
    cursor = a;
    changed();
    return true;
  }

  /**
   * 復原或重做。
   * @param {'undo' | 'redo'} what 動作。
   */
  function history(what) {
    stop();
    const showAll = view.len === buf.data.length;
    const range = buf[what]();
    if (!range) return;
    if (showAll) view = { start: 0, len: buf.data.length };
    const whole = range.start === 0 && range.end === buf.data.length;
    sel = whole ? { a: 0, b: 0 } : { a: range.start, b: range.end };
    cursor = range.start;
    changed();
  }

  /** 編輯按鈕的動作。 */
  const EDITS = {
    /** 剪下。 */
    cut() {
      const copied = copyTarget();
      if (replace(sel.a, sel.b, new Float32Array(0))) clipboard = copied;
      render();
    },
    /** 複製。 */
    copy() {
      clipboard = copyTarget();
      deps.notice('已複製選取範圍，在要插入的位置點一下再按「貼上」。');
      render();
    },
    /** 貼上：取代選取範圍，或插入游標位置。 */
    paste: () => replace(cursor, Math.max(cursor, sel.b), clipboard.slice()),
    /** 刪除選取範圍。 */
    delete: () => replace(sel.a, sel.b, new Float32Array(0)),
    /** 只保留選取範圍。 */
    trim: () => replace(0, buf.data.length, copyTarget()),
    /** 將選取範圍變成靜音。 */
    silence: () => replace(sel.a, sel.b, new Float32Array(sel.b - sel.a)),
    undo: () => history('undo'),
    redo: () => history('redo'),
  };

  /**
   * 建立參數輸入欄位。
   * @param {HTMLElement} box 容器。
   * @param {object[]} params 參數定義。
   */
  function buildParams(box, params) {
    box.textContent = '';
    for (const p of params) {
      const label = el('label', p.label);
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', min: p.min, max: p.max, step: p.step, value: p.value, inputMode: p.min < 0 ? 'text' : 'decimal' });
      input.dataset.key = p.key;
      label.append(input);
      box.append(label);
    }
  }

  /**
   * 讀取參數；超出範圍時修正並寫回欄位。
   * @param {HTMLElement} box 容器。
   * @returns {object} 參數。
   */
  function readParams(box) {
    const out = {};
    for (const input of box.querySelectorAll('input')) {
      const v = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : Number(input.defaultValue);
      out[input.dataset.key] = Math.max(Number(input.min), Math.min(Number(input.max), v));
      input.value = String(out[input.dataset.key]);
    }
    return out;
  }

  /** @returns {object} 目前選擇的效果。 */
  const currentEffect = () => EFFECTS.find((e) => e.task === $('effect').value);

  /** 顯示目前效果的說明與參數。 */
  function showEffect() {
    const e = currentEffect();
    $('effect-help').textContent = e.help || '';
    buildParams($('effect-params'), e.params);
    $('profile').hidden = e.task !== 'noise';
  }

  /**
   * 對目標範圍套用效果。
   * @param {string} task 效果。
   * @param {object} params 參數。
   */
  const apply = (task, params) =>
    run(async () => {
      if (task === 'noise') params = { ...params, profile: profile || (await autoProfile()) };
      const { a, b } = target();
      replace(a, b, await compute(task, buf.data.slice(a, b), params));
      deps.notice('已套用，可播放確認；不滿意請按「復原」。');
    });

  /**
   * 沒有手動取樣時，以自動找出的背景段作為噪音樣本。
   * @returns {Promise<Float64Array>} 噪音樣本。
   */
  async function autoProfile() {
    const layers = await compute('splitLayers', buf.data.slice());
    if (!layers) throw new Error('找不到只有噪音的段落，請選取一段噪音並按「取得噪音樣本」');
    const parts = layers.quiet.map((r) => buf.data.subarray(r.start, r.end));
    const joined = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => {
      joined.set(p, at);
      return at + p.length;
    }, 0);
    return compute('noiseProfile', joined);
  }

  // ---------- 分析 ----------

  /**
   * 顯示表格形式的結果。
   * @param {[string, string][]} rows 項目與數值。
   */
  function showTable(rows) {
    const dl = el('dl', '', 'facts');
    for (const [k, v] of rows) dl.append(el('dt', k), el('dd', v));
    $('result').append(dl);
  }

  /**
   * 顯示位置清單並標在波形上；點一筆會選取並捲動到該處。
   * @param {string} title 標題。
   * @param {{start: number, end: number}[]} ranges 位置（相對於 offset）。
   * @param {string} kind 標記種類。
   * @param {number} offset 分析範圍的起點。
   */
  function showRanges(title, ranges, kind, offset) {
    const found = ranges.map((r) => ({ start: r.start + offset, end: r.end + offset, kind }));
    labels.push(...found);
    const box = el('details', '', 'ranges');
    box.open = found.length > 0 && found.length <= 12;
    const summary = el('summary', `${title}：${found.length} 處`);
    summary.style.setProperty('--kind', KIND_COLOR[kind]);
    box.append(summary);
    const list = el('div', '', 'chips');
    for (const r of found.slice(0, 200)) {
      const long = r.end - r.start > rate / 100;
      const btn = el('button', long ? `${clock(r.start)}–${clock(r.end)}` : clock(r.start));
      btn.type = 'button';
      btn.addEventListener('click', () => {
        select(r.start, r.end);
        reveal(r.start, r.end);
        $('canvas').scrollIntoView({ block: 'nearest' });
      });
      list.append(btn);
    }
    if (found.length > 200) list.append(el('p', '只列出前 200 處，全部都已標在波形上。', 'info'));
    box.append(list);
    $('result').append(box);
  }

  /**
   * 繪製頻譜圖，點按可讀取頻率與分貝。
   * @param {{db: Float32Array, binHz: number}} data 頻譜。
   */
  function showSpectrum({ db, binHz }) {
    const canvas = el('canvas', '', 'plot');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '頻譜圖：橫軸為頻率，縱軸為分貝');
    const read = el('p', '點按圖上任一處讀取數值。', 'info');
    $('result').append(canvas, read);
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const left = 30;
    const bottom = 18;
    const lo = 20;
    const hi = Math.min(20000, (db.length - 1) * binHz);
    const css = getComputedStyle(canvas);
    /**
     * 頻率換算為橫座標（對數刻度）。
     * @param {number} hz 頻率。
     * @returns {number} 橫座標。
     */
    const toX = (hz) => left + (Math.log(hz / lo) / Math.log(hi / lo)) * (w - left);
    /**
     * 分貝換算為縱座標（0 到 −110）。
     * @param {number} v 分貝。
     * @returns {number} 縱座標。
     */
    const toY = (v) => (Math.min(0, Math.max(-110, v)) / -110) * (h - bottom - 6) + 6;
    /**
     * 橫座標所在範圍的最大值與頻率。
     * @param {number} x 橫座標。
     * @returns {{hz: number, db: number}} 數值。
     */
    const at = (x) => {
      /**
       * 橫座標換算為頻率。
       * @param {number} p 橫座標。
       * @returns {number} 頻率。
       */
      const toHz = (p) => lo * (hi / lo) ** ((p - left) / (w - left));
      let best = Math.min(db.length - 1, Math.round(toHz(x) / binHz));
      for (let k = Math.ceil(toHz(x - 0.5) / binHz); k <= toHz(x + 0.5) / binHz && k < db.length; k++) if (db[k] > db[best]) best = k;
      return { hz: best * binHz, db: db[best] };
    };
    /**
     * 繪製；mark 為要標示的橫座標。
     * @param {number} [mark] 橫座標。
     */
    const paint = (mark) => {
      const g = canvas.getContext('2d');
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      g.font = '10px -apple-system, sans-serif';
      for (const v of [0, -20, -40, -60, -80, -100]) {
        g.fillStyle = css.getPropertyValue('--line');
        g.fillRect(left, toY(v), w - left, 0.5);
        g.fillStyle = css.getPropertyValue('--muted');
        g.fillText(String(v).replace('-', '−'), 0, toY(v) + 4);
      }
      for (const hz of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
        if (hz >= hi) continue;
        g.fillStyle = css.getPropertyValue('--line');
        g.fillRect(toX(hz), 6, 0.5, h - bottom - 6);
        g.fillStyle = css.getPropertyValue('--muted');
        g.fillText(hz < 1000 ? `${hz}` : `${hz / 1000}k`, toX(hz) - 8, h - 4);
      }
      g.beginPath();
      g.moveTo(left, h - bottom);
      for (let x = left; x <= w; x++) g.lineTo(x, toY(at(x).db));
      g.lineTo(w, h - bottom);
      g.closePath();
      g.fillStyle = css.getPropertyValue('--wave');
      g.globalAlpha = 0.25;
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      for (let x = left; x <= w; x++) g.lineTo(x, toY(at(x).db));
      g.strokeStyle = css.getPropertyValue('--wave');
      g.lineWidth = 1.5;
      g.stroke();
      if (mark) {
        g.fillStyle = css.getPropertyValue('--text');
        g.fillRect(mark, 6, 1, h - bottom - 6);
      }
    };
    /**
     * 讀取指標所在位置。
     * @param {PointerEvent} e 指標事件。
     */
    const pick = (e) => {
      const x = Math.max(left, Math.min(w, e.clientX - canvas.getBoundingClientRect().left));
      const v = at(x);
      read.textContent = `${formatHz(v.hz)}（${noteName(v.hz) || '—'}）：${formatDb(v.db)} dB`;
      paint(x);
    };
    canvas.addEventListener('pointerdown', pick);
    canvas.addEventListener('pointermove', pick);
    paint();
    const csv = el('button', '匯出 CSV');
    csv.type = 'button';
    csv.addEventListener('click', () => {
      const lines = Array.from(db, (v, k) => `${(k * binHz).toFixed(3)},${v.toFixed(2)}`);
      deps.download(new Blob([`Frequency (Hz),Level (dB)\n${lines.join('\n')}\n`], { type: 'text/csv' }), fileName(`${rec.name} 頻譜`, 'csv'));
    });
    $('result').append(csv);
  }

  /**
   * 顯示健檢建議，附一鍵處理的按鈕。
   * @param {string} text 說明。
   * @param {string} [label] 按鈕文字。
   * @param {() => void} [action] 按鈕動作。
   */
  function advise(text, label, action) {
    const box = el('div', '', 'advice');
    box.append(el('p', text));
    if (label) {
      const btn = el('button', label);
      btn.type = 'button';
      btn.addEventListener('click', action);
      box.append(btn);
    }
    $('result').append(box);
  }

  /**
   * 試聽或另存分離出的前景／背景。
   * @param {number} a 範圍起點。
   * @param {number} b 範圍終點。
   */
  function showSeparation(a, b) {
    const box = el('div', '', 'grid');
    const made = {};
    for (const [part, name] of [['front', '前景'], ['back', '背景']]) {
      /**
       * 取得分離結果，只計算一次。
       * @returns {Promise<Float32Array>} 音訊。
       */
      const get = async () => (made[part] ??= await compute('separate', buf.data.slice(a, b), { part }));
      const listen = el('button', `只聽${name}`, 'sign play');
      const store = el('button', `另存${name}`);
      listen.type = 'button';
      store.type = 'button';
      listen.addEventListener('click', async () => {
        // iOS 只允許在點按當下啟動音訊，先啟動再計算。
        deps.audio();
        await run(get);
        if (made[part]) play(made[part], a);
      });
      store.addEventListener('click', () => run(async () => {
        await deps.save(buildRecording(await get(), rate), `${rec.name}（${name}）`);
        deps.notice(`已將${name}另存成新錄音。`);
      }));
      box.append(listen, store);
    }
    $('result').append(box, el('p', '分離適合持續的背景聲，例如風扇、冷氣、車聲與底噪；無法分開同時說話的兩個人。', 'info'));
  }

  /** 分析項目；都只分析目標範圍（a～b）。 */
  const ANALYSES = {
    /** 完整健檢：雜訊、消波、喀聲、前景與背景。 */
    async inspect(x, a, b) {
      const r = await compute('inspect', x);
      const { stats: s, layers, kind } = r;
      showTable([
        ['最大音量', `${formatDb(s.peakDb)} dBFS`],
        ['平均音量（RMS）', `${formatDb(s.rmsDb)} dBFS`],
        ['整體響度', Number.isFinite(s.lufs) ? `${formatDb(s.lufs)} LUFS` : '太短或太小聲'],
        [layers ? '背景雜訊' : '最安靜處', `${formatDb(r.noiseDb)} dBFS`],
        ['前景與背景差距', layers ? `${layers.contrast.toFixed(1)} dB` : '分不出來'],
      ]);
      if (r.clips.length) advise(`有 ${r.clips.length} 處消波（波形上標紅）。消波的聲音無法完全還原，下次錄音請離麥克風遠一點或降低音量。`);
      if (r.clicks.length) advise(`有 ${r.clicks.length} 處疑似喀聲或爆點，可點下方位置，選取後用「靜音」或「刪除」處理。`);
      if (layers && layers.contrast < 20) advise(`背景雜訊偏大（只比前景小 ${layers.contrast.toFixed(0)} dB，建議至少 20 dB）。`, '自動降噪', () => apply('noise', { reduction: 15, sensitivity: 8 }));
      if (kind && kind.hum) advise(`有 ${kind.hum} Hz 電源哼聲（高出周圍 ${kind.humDb.toFixed(0)} dB），通常來自電源或接線。`, '自動降噪', () => apply('noise', { reduction: 20, sensitivity: 8 }));
      if (kind && !kind.hum && kind.rumble > 0.5) advise('背景以低頻為主，可能是風聲、冷氣或桌面震動。', '去除 80 Hz 以下', () => apply('highpass', { hz: 80 }));
      if (kind && kind.hiss > 0.5 && layers.backDb > -60) advise('背景以高頻嘶聲為主，常見於麥克風增益過高。', '自動降噪', () => apply('noise', { reduction: 15, sensitivity: 8 }));
      if (Math.abs(s.dc) > 0.01) advise(`有直流偏移（${Math.abs(s.dc * 100).toFixed(1)}%），剪接處容易有喀聲。`, '移除並正規化', () => apply('normalize', { target: -1 }));
      if (Number.isFinite(s.lufs) && s.lufs < -30 && !r.clips.length) advise('整體音量偏小。', '調到 −16 LUFS', () => apply('loudness', { target: -16 }));
      if (!$('result').querySelector('.advice')) advise('✓ 沒有發現明顯問題。');
      showRanges('消波', r.clips, 'clip', a);
      showRanges('喀聲', r.clicks, 'click', a);
      if (layers) {
        showRanges('前景', layers.front, 'front', a);
        showSeparation(a, b);
      }
    },
    /** 自動找出前景與背景。 */
    async layers(x, a, b) {
      const r = await compute('splitLayers', x);
      if (!r) {
        advise('前景與背景的音量太接近，分不開。可改用「對比」手動指定兩段比較。');
        return;
      }
      showTable([
        ['前景音量', `${formatDb(r.frontDb)} dBFS`],
        ['背景音量', `${formatDb(r.backDb)} dBFS`],
        ['差距', `${r.contrast.toFixed(1)} dB${r.contrast >= 20 ? '（清楚）' : '（偏小，建議 20 dB 以上）'}`],
        ['自動門檻', `${formatDb(r.threshold)} dBFS`],
      ]);
      showSeparation(a, b);
      showRanges('前景', r.front, 'front', a);
      showRanges('背景', r.back, 'back', a);
    },
    /** 頻譜分析。 */
    async spectrum(x) {
      const r = await compute('spectrum', x, { size: Number($('fft').value) });
      showSpectrum(r);
      showTable(r.peaks.map((p, i) => [i ? `第 ${i + 1} 強` : '最強頻率', `${formatHz(p.hz)}・${noteName(p.hz).split(' ')[0] || '—'}・${formatDb(p.db)} dB`]));
    },
    /** 音量統計。 */
    async stats(x) {
      const s = await compute('stats', x);
      showTable([
        ['最大音量（峰值）', `${formatDb(s.peakDb)} dBFS`],
        ['平均音量（RMS）', `${formatDb(s.rmsDb)} dBFS`],
        ['峰值與平均差距', `${s.crest.toFixed(1)} dB`],
        ['整體響度', Number.isFinite(s.lufs) ? `${formatDb(s.lufs)} LUFS` : '太短或太小聲'],
        ['底噪（最安靜 10%）', `${formatDb(s.noiseDb)} dBFS`],
        ['直流偏移', `${Math.abs(s.dc * 100).toFixed(2)}%`],
        ['消波', `${s.clips} 處`],
      ]);
    },
    /** 尋找消波。 */
    async clipping(x, a) {
      showRanges('消波', await compute('findClipping', x), 'clip', a);
    },
    /** 標記有聲段。 */
    async sounds(x, a) {
      showRanges('有聲段', await compute('findSounds', x, readParams($('analysis-params'))), 'sound', a);
    },
    /** 標記靜音段。 */
    async silences(x, a) {
      showRanges('靜音段', await compute('findSilence', x, readParams($('analysis-params'))), 'silence', a);
    },
    /** 尋找節拍。 */
    async beats(x, a) {
      const r = await compute('findBeats', x);
      if (!r) {
        advise('沒有找到明顯的節拍。');
        return;
      }
      showTable([['速度', `${r.bpm.toFixed(1)} BPM`]]);
      showRanges('拍點', r.beats.map((t) => ({ start: t, end: t + 1 })), 'beat', a);
    },
    /** 對比：手動指定前景與背景兩段比較。 */
    async contrast() {
      const box = el('div', '', 'grid');
      const out = el('p', '', 'info');
      /** 更新比較結果。 */
      const show = () => {
        const { front, back } = contrast;
        const text = [front !== undefined && `前景 ${formatDb(front)} dBFS`, back !== undefined && `背景 ${formatDb(back)} dBFS`].filter(Boolean);
        if (text.length === 2) text.push(`差距 ${(front - back).toFixed(1)} dB，${front - back >= 20 ? '✓ 達到' : '✕ 未達'} WCAG 建議的 20 dB`);
        out.textContent = text.join('・') || '選取一段後按上面的按鈕，兩段都設定後會顯示差距。';
      };
      for (const [part, name] of [['front', '前景'], ['back', '背景']]) {
        const btn = el('button', `以選取設為${name}`);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (sel.b <= sel.a) {
            deps.notice('請先在波形上選取一段。');
            return;
          }
          contrast[part] = toDb(Math.sqrt(measure(buf.data.subarray(sel.a, sel.b)).power));
          show();
        });
        box.append(btn);
      }
      show();
      $('result').append(box, out);
    },
  };

  /** 執行目前選擇的分析。 */
  function analyze() {
    const kind = $('analysis').value;
    run(async () => {
      labels = [];
      $('result').textContent = '';
      const { a, b } = target();
      await ANALYSES[kind](buf.data.slice(a, b), a, b);
    });
  }

  /** 依分析項目顯示需要的設定；靜音門檻依這段錄音的前景與背景自動帶入。 */
  async function showAnalysis() {
    const kind = $('analysis').value;
    $('fft-row').hidden = kind !== 'spectrum';
    buildParams($('analysis-params'), kind === 'sounds' || kind === 'silences' ? SILENCE : []);
    const input = $('analysis-params').querySelector('[data-key="threshold"]');
    if (!input || !buf) return;
    const layers = await compute('splitLayers', copyTarget()).catch(() => null);
    if (layers) input.value = String(Math.max(Number(input.min), Math.min(Number(input.max), Math.round(layers.threshold))));
  }

  // ---------- 開啟、儲存與關閉 ----------

  /**
   * 載入錄音的一段。
   * @param {number} index 第幾段（由 0 起）。
   */
  async function load(index) {
    const r = await readWav(rec.wav, index * PART_SECONDS, PART_SECONDS);
    stop();
    part = index;
    rate = r.rate;
    buf = new EditBuffer(r.samples);
    dirty = false;
    profile = null;
    contrast = {};
    labels = [];
    gramCache = null;
    sel = { a: 0, b: 0 };
    cursor = 0;
    view = { start: 0, len: buf.data.length };
    $('result').textContent = '';
    $('position').textContent = clock(0);
    $('profile-state').textContent = '';
    render();
  }

  /** 將目前內容存成新錄音，原錄音不變。 */
  const saveCopy = () =>
    run(async () => {
      const suffix = $('part').options.length > 1 ? ` 第 ${part + 1} 段` : '';
      await deps.save(buildRecording(buf.data, rate), `${rec.name}${suffix}（編輯）`);
      dirty = false;
      close();
    });

  /** 關閉畫面並釋放記憶體。 */
  function close() {
    stop();
    buf = null;
    gramCache = null;
    clearTimeout(gramTimer);
    gramWanted = '';
    if (worker && !jobs.size) {
      worker.terminate();
      worker = null;
    }
    $('screen').hidden = true;
    $('back').hidden = true;
    if (window.history.state === 'editor') window.history.back();
    deps.onClose();
  }

  /** 使用者要求離開：有未儲存的變更時先確認。 */
  async function leave() {
    if (busy || dirty) {
      // 按瀏覽器的返回時已離開這一筆歷程，先放回去，再等使用者決定。
      if (window.history.state !== 'editor') window.history.pushState('editor', '');
      if (busy || document.querySelector('dialog[open]')) return;
      if ((await ask({ title: '變更尚未另存，確定離開？', text: '離開後編輯結果會消失，原錄音不受影響。', ok: '離開', danger: true })) === null) return;
    }
    if (buf) close();
  }

  /** 設定波形上的點按、拖曳選取與調整兩端。 */
  function bindCanvas() {
    const canvas = $('canvas');
    let drag = null;
    /**
     * 指標位置換算為取樣位置。
     * @param {PointerEvent} e 指標事件。
     * @returns {number} 取樣位置。
     */
    const at = (e) => {
      const box = canvas.getBoundingClientRect();
      return view.start + (Math.max(0, Math.min(box.width, e.clientX - box.left)) / box.width) * view.len;
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (busy || !e.isPrimary) return;
      const p = at(e);
      const grab = (18 / canvas.clientWidth) * view.len;
      const has = sel.b > sel.a;
      const near = has && Math.min(Math.abs(p - sel.a), Math.abs(p - sel.b)) < grab;
      // 靠近選取範圍的一端時調整該端，否則從按下的位置開始新的選取。
      drag = { x: e.clientX, anchor: near ? (Math.abs(p - sel.a) < Math.abs(p - sel.b) ? sel.b : sel.a) : p, moved: false, before: sel, near };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || (!drag.moved && Math.abs(e.clientX - drag.x) < 5)) return;
      drag.moved = true;
      select(drag.anchor, at(e));
    });
    canvas.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved) {
        stop();
        select(at(e), at(e));
        $('position').textContent = clock(cursor);
      }
      drag = null;
    });
    canvas.addEventListener('pointercancel', () => {
      if (drag && drag.moved) select(drag.before.a, drag.before.b);
      drag = null;
    });
  }

  /** 綁定所有事件。 */
  function bind() {
    bindCanvas();
    for (const e of EFFECTS) $('effect').append(new Option(e.label, e.task));
    showEffect();
    showAnalysis();
    $('effect').addEventListener('change', showEffect);
    $('analysis').addEventListener('change', showAnalysis);
    $('apply').addEventListener('click', () => apply($('effect').value, readParams($('effect-params'))));
    $('profile-btn').addEventListener('click', () => {
      if (sel.b <= sel.a) {
        deps.notice('請先在波形上選取一段只有噪音的部分。');
        return;
      }
      const seconds = (sel.b - sel.a) / rate;
      run(async () => {
        profile = await compute('noiseProfile', copyTarget());
        $('profile-state').textContent = `已取樣 ${seconds.toFixed(2)} 秒`;
        sel = { a: 0, b: 0 };
      });
    });
    $('analyze').addEventListener('click', analyze);
    for (const [id, action] of Object.entries(EDITS)) {
      $(id).addEventListener('click', () => {
        deps.notice('');
        action();
      });
    }
    $('play').addEventListener('click', togglePlay);
    $('all').addEventListener('click', () => select(0, buf.data.length));
    $('zoom-in').addEventListener('click', () => zoom(0.5));
    $('zoom-out').addEventListener('click', () => zoom(2));
    $('zoom-all').addEventListener('click', () => setView(0, buf.data.length));
    $('zoom-sel').addEventListener('click', () => setView(sel.a - (sel.b - sel.a) * 0.05, (sel.b - sel.a) * 1.1));
    $('pan').addEventListener('input', () => setView(Number($('pan').value), view.len));
    for (const id of ['from', 'to']) $(id).addEventListener('change', () => select(Number($('from').value) * rate, Number($('to').value) * rate));
    for (const mode of ['wave', 'gram']) {
      $(`show-${mode}`).addEventListener('click', () => {
        gram = mode === 'gram';
        $('show-wave').setAttribute('aria-pressed', String(!gram));
        $('show-gram').setAttribute('aria-pressed', String(gram));
        $('max-hz').hidden = !gram;
        if (gram) buf.blocks();
        render();
      });
    }
    $('max-hz').addEventListener('change', render);
    for (const name of ['analysis', 'edit', 'effect']) {
      $(`tab-${name}`).addEventListener('click', () => {
        for (const other of ['analysis', 'edit', 'effect']) {
          $(`tab-${other}`).setAttribute('aria-selected', String(other === name));
          $(`panel-${other}`).hidden = other !== name;
        }
      });
    }
    $('export').addEventListener('click', () => {
      const { a, b } = target();
      deps.download(buildRecording(buf.data.subarray(a, b), rate).wav, fileName(`${rec.name}${sel.b > sel.a ? '（選取）' : '（編輯）'}`, 'wav'));
    });
    $('save').addEventListener('click', saveCopy);
    $('back').addEventListener('click', leave);
    window.addEventListener('popstate', () => {
      if (buf) leave();
    });
    $('part').addEventListener('change', async () => {
      const next = Number($('part').value);
      // 確認前先顯示原本的分段，另存時的名稱才會正確。
      $('part').value = String(part);
      if (dirty && (await ask({ title: '這一段的變更尚未另存，確定切換？', text: '切換後編輯結果會消失，原錄音不受影響。', ok: '切換', danger: true })) === null) return;
      $('part').value = String(next);
      await run(() => load(next));
      // 載入失敗時仍停在原本的分段。
      $('part').value = String(part);
    });
    document.addEventListener('keydown', (e) => {
      if (!buf || busy || document.querySelector('.pf-lock, dialog[open]') || e.target.closest('input, select')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const has = sel.b > sel.a;
      let action = null;
      if (mod && key === 'z') action = e.shiftKey ? EDITS.redo : EDITS.undo;
      else if (mod && key === 'y') action = EDITS.redo;
      else if (mod && key === 'a') action = () => select(0, buf.data.length);
      else if (mod && key === 'c' && has) action = EDITS.copy;
      else if (mod && key === 'x' && has) action = EDITS.cut;
      else if (mod && key === 'v' && clipboard) action = EDITS.paste;
      else if (!mod && (key === 'delete' || key === 'backspace') && has) action = EDITS.delete;
      else if (key === ' ' && !e.target.closest('button, summary')) action = togglePlay;
      if (!action) return;
      e.preventDefault();
      action();
    });
    new ResizeObserver(render).observe($('canvas'));
  }

  bind();
  return {
    /**
     * 開啟一段錄音。
     * @param {object} next 錄音。
     */
    async open(next) {
      rec = next;
      $('name').textContent = rec.name;
      const parts = Math.max(1, Math.ceil(rec.seconds / PART_SECONDS - 0.001));
      $('part').textContent = '';
      for (let i = 0; i < parts; i++) $('part').append(new Option(`第 ${i + 1} 段（${formatTime(i * PART_SECONDS)} 起）`, String(i)));
      $('part-row').hidden = parts < 2;
      await load(0);
      $('screen').hidden = false;
      $('back').hidden = false;
      window.history.pushState('editor', '');
      window.scrollTo(0, 0);
      render();
    },
    stop,
    isDirty: () => dirty || busy,
  };
}
