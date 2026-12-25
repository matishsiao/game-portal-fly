// 聲音分析與效果的運算（純邏輯，單聲道 Float32Array），由 dsp-worker.js 在背景執行。

import { measure, toDb } from './audio.js';

// ---------- 傅立葉轉換 ----------

/**
 * 建立固定長度的 FFT。
 * @param {number} n 長度（2 的次方）。
 * @returns {(re: Float64Array, im: Float64Array) => void} 就地轉換的函式。
 */
export function createFft(n) {
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  const rev = new Uint32Array(n);
  for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  return (re, im) => {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let k = 0; k < half; k++) {
          const c = cos[k * step];
          const s = sin[k * step];
          const p = i + k;
          const q = p + half;
          const x = re[q] * c + im[q] * s;
          const y = im[q] * c - re[q] * s;
          re[q] = re[p] - x;
          im[q] = im[p] - y;
          re[p] += x;
          im[p] += y;
        }
      }
    }
  };
}

/**
 * 產生週期性 Hann 窗。
 * @param {number} n 長度。
 * @returns {Float64Array} 窗函數。
 */
const hann = (n) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/**
 * 逐窗計算功率頻譜（重疊一半），音訊比一個窗短時補零。
 * @param {Float32Array} x 音訊。
 * @param {number} size FFT 長度。
 * @param {(power: Float64Array) => void} each 每個窗的功率（size / 2 + 1 格，滿刻度正弦波為 1）。
 */
function eachPower(x, size, each) {
  const fft = createFft(size);
  const win = hann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const power = new Float64Array(size / 2 + 1);
  // Hann 窗總和為 size / 2；正弦波的能量分在正負頻率，所以振幅為 2 / (size / 2)。
  const scale = (4 / size) ** 2;
  for (let at = 0; at === 0 || at + size <= x.length; at += size / 2) {
    for (let i = 0; i < size; i++) re[i] = (at + i < x.length ? x[at + i] : 0) * win[i];
    im.fill(0);
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) power[k] = (re[k] ** 2 + im[k] ** 2) * scale;
    each(power);
  }
}

// ---------- 分析 ----------

/**
 * 頻率對應的音名（A4 = 440 Hz）。
 * @param {number} hz 頻率。
 * @returns {string} 例如「A4 +3 音分」。
 */
export function noteName(hz) {
  if (!(hz > 16)) return '';
  const midi = 69 + 12 * Math.log2(hz / 440);
  const near = Math.round(midi);
  const cents = Math.round((midi - near) * 100);
  const name = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][((near % 12) + 12) % 12];
  return `${name}${Math.floor(near / 12) - 1}${cents ? ` ${cents > 0 ? '+' : '−'}${Math.abs(cents)} 音分` : ''}`;
}

/**
 * 頻譜分析：所有窗的平均頻譜與最強的幾個頻率。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{size: number}} opt FFT 長度。
 * @returns {{db: Float32Array, binHz: number, peaks: {hz: number, db: number}[]}} 各頻率的分貝與最多 5 個峰值（由強到弱）。
 */
export function spectrum(x, rate, { size }) {
  const sum = new Float64Array(size / 2 + 1);
  let count = 0;
  eachPower(x, size, (p) => {
    for (let k = 0; k < p.length; k++) sum[k] += p[k];
    count++;
  });
  const db = Float32Array.from(sum, (v) => Math.max(-120, 10 * Math.log10(v / count + 1e-30)));
  const binHz = rate / size;
  const peaks = [];
  for (let k = 2; k < db.length - 1; k++) {
    if (db[k] <= db[k - 1] || db[k] < db[k + 1] || db[k] < -90 || k * binHz < 20) continue;
    // 以相鄰三格的拋物線估計真正的峰值位置。
    const [a, b, c] = [db[k - 1], db[k], db[k + 1]];
    const shift = (0.5 * (a - c)) / (a - 2 * b + c);
    peaks.push({ hz: (k + shift) * binHz, db: b - 0.25 * (a - c) * shift });
  }
  peaks.sort((a, b) => b.db - a.db);
  return { db, binHz, peaks: peaks.slice(0, 5) };
}

/** 聲譜圖每欄使用的取樣數。 */
export const GRAM_SIZE = 2048;

/**
 * 聲譜圖縱軸位置對應的頻率（mel 刻度，接近人耳對音高的感覺）。
 * @param {number} ratio 由下到上 0～1。
 * @param {number} maxHz 最高頻率。
 * @returns {number} 頻率。
 */
export const gramHz = (ratio, maxHz) => 700 * (10 ** (ratio * Math.log10(1 + maxHz / 700)) - 1);

/**
 * 聲譜圖。
 * @param {Float32Array} frames 每欄 GRAM_SIZE 個取樣，依序相接。
 * @param {number} rate 取樣率。
 * @param {{rows: number, maxHz: number}} opt 縱向格數與最高頻率。
 * @returns {Uint8Array} 逐欄由上（高頻）到下的強度，0 為 −100 dB 以下、255 為 −10 dB 以上。
 */
export function spectrogram(frames, rate, { rows, maxHz }) {
  const cols = frames.length / GRAM_SIZE;
  const out = new Uint8Array(cols * rows);
  const edges = Array.from({ length: rows + 1 }, (_, r) => (gramHz(r / rows, maxHz) * GRAM_SIZE) / rate);
  for (let c = 0; c < cols; c++) {
    eachPower(frames.subarray(c * GRAM_SIZE, (c + 1) * GRAM_SIZE), GRAM_SIZE, (p) => {
      for (let r = 0; r < rows; r++) {
        let max = 0;
        for (let k = Math.round(edges[r]); k <= Math.max(Math.round(edges[r]), Math.floor(edges[r + 1])) && k < p.length; k++) max = Math.max(max, p[k]);
        out[c * rows + rows - 1 - r] = Math.max(0, Math.min(255, ((10 * Math.log10(max + 1e-30) + 100) / 90) * 255));
      }
    });
  }
  return out;
}

/**
 * 分段計算平方平均。
 * @param {Float32Array} x 音訊。
 * @param {number} size 每段取樣數。
 * @returns {Float64Array} 各段的平方平均。
 */
function blockPower(x, size) {
  return Float64Array.from({ length: Math.ceil(x.length / size) }, (_, i) => measure(x.subarray(i * size, (i + 1) * size)).power);
}

/**
 * 尋找靜音段。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{threshold: number, seconds: number}} opt 低於此分貝（RMS）且至少持續此秒數。
 * @returns {{start: number, end: number}[]} 靜音段（取樣位置）。
 */
export function findSilence(x, rate, { threshold, seconds }) {
  const size = Math.max(1, Math.round(rate / 100));
  const limit = 10 ** (threshold / 10);
  const power = blockPower(x, size);
  const out = [];
  let from = -1;
  for (let i = 0; i <= power.length; i++) {
    const quiet = i < power.length && power[i] < limit;
    if (quiet && from < 0) from = i;
    if (!quiet && from >= 0) {
      const range = { start: from * size, end: Math.min(x.length, i * size) };
      if (range.end - range.start >= seconds * rate) out.push(range);
      from = -1;
    }
  }
  return out;
}

/**
 * 尋找有聲段：靜音段以外的部分。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{threshold: number, seconds: number}} opt 靜音的條件。
 * @returns {{start: number, end: number}[]} 有聲段。
 */
export function findSounds(x, rate, opt) {
  const out = [];
  let at = 0;
  for (const s of [...findSilence(x, rate, opt), { start: x.length, end: x.length }]) {
    if (s.start > at) out.push({ start: at, end: s.start });
    at = s.end;
  }
  return out;
}

/**
 * 尋找破音：連續 3 個以上取樣達到最大值；相距 50 毫秒內的合併為一處。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {{start: number, end: number}[]} 破音位置。
 */
export function findClipping(x, rate) {
  const out = [];
  let run = 0;
  for (let i = 0; i <= x.length; i++) {
    if (i < x.length && Math.abs(x[i]) >= 0.999) {
      run++;
      continue;
    }
    if (run >= 3) {
      const last = out[out.length - 1];
      if (last && i - run - last.end < rate * 0.05) last.end = i;
      else out.push({ start: i - run, end: i });
    }
    run = 0;
  }
  return out;
}

/**
 * 套用二階濾波器。
 * @param {Float32Array} x 音訊。
 * @param {number[]} c 係數 [b0, b1, b2, a1, a2]。
 * @returns {Float32Array} 濾波結果。
 */
function biquad(x, [b0, b1, b2, a1, a2]) {
  const out = new Float32Array(x.length);
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + z1;
    z1 = b1 * x[i] - a1 * y + z2;
    z2 = b2 * x[i] - a2 * y;
    out[i] = y;
  }
  return out;
}

/**
 * 整體響度（ITU-R BS.1770，單聲道）。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {number} LUFS；太短或太小聲時為 −Infinity。
 */
export function loudness(x, rate) {
  // K 加權：高頻提升後接高通。
  let k = Math.tan((Math.PI * 1681.974450955533) / rate);
  let q = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const shelf = [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
  k = Math.tan((Math.PI * 38.13547087602444) / rate);
  q = 0.5003270373238773;
  a0 = 1 + k / q + k * k;
  const y = biquad(biquad(x, shelf), [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]);
  // 400 毫秒的區塊，每 100 毫秒一個。
  const hop = Math.round(rate / 10);
  const small = blockPower(y.subarray(0, Math.floor(y.length / hop) * hop), hop);
  let blocks = [];
  for (let i = 0; i + 4 <= small.length; i++) blocks.push((small[i] + small[i + 1] + small[i + 2] + small[i + 3]) / 4);
  /**
   * 平方平均換算為 LUFS。
   * @param {number} p 平方平均。
   * @returns {number} LUFS。
   */
  const lufs = (p) => -0.691 + 10 * Math.log10(p);
  /** @returns {number} 目前保留區塊的平均功率。 */
  const mean = () => blocks.reduce((a, b) => a + b, 0) / blocks.length;
  blocks = blocks.filter((p) => lufs(p) > -70);
  if (!blocks.length) return -Infinity;
  const gate = lufs(mean()) - 10;
  blocks = blocks.filter((p) => lufs(p) > gate);
  return lufs(mean());
}

/**
 * 音量統計。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {{peakDb: number, rmsDb: number, crest: number, lufs: number, noiseDb: number, dc: number, clips: number}} 峰值、RMS、峰值與 RMS 的差、響度、底噪（最安靜的 10% 段落）、直流偏移與破音處數。
 */
export function stats(x, rate) {
  const { peak, power } = measure(x);
  const blocks = blockPower(x, Math.max(1, Math.round(rate / 20))).sort();
  const peakDb = toDb(peak);
  const rmsDb = toDb(Math.sqrt(power));
  return {
    peakDb,
    rmsDb,
    crest: peakDb - rmsDb,
    lufs: loudness(x, rate),
    noiseDb: toDb(Math.sqrt(blocks[Math.floor(blocks.length / 10)])),
    dc: x.reduce((a, b) => a + b, 0) / x.length,
    clips: findClipping(x, rate).length,
  };
}

/**
 * 尋找節拍：以能量突然增加的時間點做自相關，估計 60～180 BPM 的速度與拍點。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {{bpm: number, beats: number[]} | null} 速度與拍點（取樣位置）；沒有明顯節拍時為 null。
 */
export function findBeats(x, rate) {
  const hop = Math.round(rate / 200);
  const fps = rate / hop;
  const level = blockPower(x, hop).map((p) => Math.log(p + 1e-6));
  const flux = level.map((v, i) => (i ? Math.max(0, v - level[i - 1]) : 0));
  const mean = flux.reduce((a, b) => a + b, 0) / flux.length;
  const onset = flux.map((v) => v - mean);
  /**
   * 指定間隔的自相關（容許前後各一格的誤差）。
   * @param {number} lag 間隔（格）。
   * @returns {number} 每格平均相關值。
   */
  const corr = (lag) => {
    let sum = 0;
    const end = onset.length - lag - 1;
    for (let i = 1; i < end; i++) sum += onset[i] * (onset[i + lag] + 0.5 * (onset[i + lag - 1] + onset[i + lag + 1]));
    return end > 1 ? sum / end : 0;
  };
  const energy = corr(0);
  const minLag = Math.floor((fps * 60) / 180);
  const maxLag = Math.ceil((fps * 60) / 60);
  if (onset.length < maxLag * 3 || !(energy > 1e-9)) return null;
  const scores = new Map();
  for (let lag = minLag; lag <= maxLag; lag++) scores.set(lag, corr(lag));
  const best = Math.max(...scores.values());
  if (best < energy * 0.15) return null;
  // 兩倍間隔的相關值通常也很高，取接近最高分中最短的間隔。
  let lag = [...scores.keys()].find((l) => scores.get(l) >= best * 0.85 && scores.get(l) >= (scores.get(l - 1) ?? 0) && scores.get(l) >= (scores.get(l + 1) ?? 0));
  // 以多倍間隔細修速度。
  const times = Math.max(1, Math.min(8, Math.floor(onset.length / lag / 2)));
  let fine = { lag, score: -Infinity };
  for (let l = Math.round((lag - 0.6) * times); l <= (lag + 0.6) * times; l++) {
    const score = corr(l);
    if (score > fine.score) fine = { lag: l / times, score };
  }
  lag = fine.lag;
  let phase = { at: 0, score: -Infinity };
  for (let p = 0; p < lag; p++) {
    let score = 0;
    for (let t = p; t < onset.length; t += lag) score += onset[Math.round(t)] || 0;
    if (score > phase.score) phase = { at: p, score };
  }
  const beats = [];
  for (let t = phase.at; t < onset.length; t += lag) beats.push(Math.round(t * hop));
  return { bpm: (fps * 60) / lag, beats };
}

// ---------- 效果 ----------

/**
 * 逐點乘上增益。
 * @param {Float32Array} x 音訊。
 * @param {(i: number) => number} gain 各點的增益。
 * @returns {Float32Array} 結果。
 */
const scaleBy = (x, gain) => x.map((v, i) => v * gain(i));

/**
 * 四階 Butterworth 濾波（每八度 24 dB）。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {number} hz 截止頻率。
 * @param {boolean} high true 為高通，false 為低通。
 * @returns {Float32Array} 結果。
 */
function butterworth(x, rate, hz, high) {
  const w = (2 * Math.PI * Math.min(hz, rate * 0.49)) / rate;
  const cos = Math.cos(w);
  let out = x;
  for (const q of [0.5411961, 1.3065630]) {
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b = high ? (1 + cos) / 2 : (1 - cos) / 2;
    out = biquad(out, [b / a0, ((high ? -2 : 2) * b) / a0, b / a0, (-2 * cos) / a0, (1 - alpha) / a0]);
  }
  return out;
}

/** 降噪使用的 FFT 長度。 */
const NOISE_SIZE = 2048;

/**
 * 取得噪音樣本的平均功率頻譜。
 * @param {Float32Array} x 只有噪音的音訊。
 * @returns {Float64Array} 各頻率的平均功率。
 */
export function noiseProfile(x) {
  const sum = new Float64Array(NOISE_SIZE / 2 + 1);
  let count = 0;
  eachPower(x, NOISE_SIZE, (p) => {
    for (let k = 0; k < p.length; k++) sum[k] += p[k];
    count++;
  });
  return sum.map((v) => v / count);
}

/**
 * 降噪：各頻率低於噪音門檻時衰減；增益在時間與頻率上平滑，減少殘留的水聲。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{profile: Float64Array, reduction: number, sensitivity: number}} opt 噪音樣本、衰減量（dB）與靈敏度（門檻高於噪音平均的 dB）。
 * @returns {Float32Array} 結果。
 */
function reduceNoise(x, rate, { profile, reduction, sensitivity }) {
  const n = NOISE_SIZE;
  const hop = n / 4;
  const bins = n / 2 + 1;
  const fft = createFft(n);
  const win = hann(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const floor = 10 ** (-reduction / 20);
  const limit = profile.map((p) => (p * 10 ** (sensitivity / 10)) / (4 / n) ** 2);
  const held = new Float64Array(bins).fill(floor);
  const target = new Float64Array(bins);
  const out = new Float32Array(x.length);
  for (let at = -n + hop; at < x.length; at += hop) {
    for (let i = 0; i < n; i++) re[i] = (x[at + i] || 0) * win[i];
    im.fill(0);
    fft(re, im);
    for (let k = 0; k < bins; k++) target[k] = re[k] ** 2 + im[k] ** 2 > limit[k] ? 1 : floor;
    for (let k = 0; k < bins; k++) {
      const near = (target[Math.max(0, k - 1)] + 2 * target[k] + target[Math.min(bins - 1, k + 1)]) / 4;
      // 聲音出現時立即打開，消失時逐步關閉。
      held[k] = Math.max(near, floor, held[k] * 0.7);
      re[k] *= held[k];
      im[k] *= held[k];
      if (k && k < n / 2) {
        re[n - k] = re[k];
        im[n - k] = -im[k];
      }
    }
    // 交換實部與虛部即為反轉換；Hann 窗平方在重疊 4 次時總和為 1.5。
    fft(im, re);
    for (let i = Math.max(0, -at); i < n && at + i < x.length; i++) out[at + i] += (re[i] * win[i]) / (n * 1.5);
  }
  return out;
}

/**
 * 改變速度但維持音高（WSOLA）：每段在附近尋找與前一段最能接合的位置再重疊相加。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{percent: number}} opt 速度百分比，100 為原速。
 * @returns {Float32Array} 結果。
 */
function changeTempo(x, rate, { percent }) {
  const speed = percent / 100;
  const half = Math.round(rate * 0.02);
  const seek = Math.round(rate * 0.01);
  const total = Math.round(x.length / speed);
  if (speed === 1 || x.length < half * 4) return x.slice();
  const win = hann(half * 2);
  const out = new Float32Array(total);
  let from = 0;
  for (let at = -half; at < total; at += half) {
    const ideal = Math.round((at + half) * speed) - half;
    if (at > -half) {
      // 前一段自然延續的位置就是最理想的接合內容。
      const natural = from + half;
      /**
       * 候選位置與理想內容的相似度（只比較每 4 個取樣）。
       * @param {number} p 候選位置。
       * @returns {number} 正規化相關值。
       */
      const score = (p) => {
        let dot = 0;
        let energy = 1e-9;
        for (let i = 0; i < half; i += 4) {
          const v = x[p + i] || 0;
          dot += v * (x[natural + i] || 0);
          energy += v * v;
        }
        return dot / Math.sqrt(energy);
      };
      let best = { p: ideal, s: score(ideal) };
      /**
       * 在範圍內以固定間隔尋找更好的位置。
       * @param {number} center 中心。
       * @param {number} reach 前後範圍。
       * @param {number} step 間隔。
       */
      const search = (center, reach, step) => {
        for (let p = center - reach; p <= center + reach; p += step) {
          const s = score(p);
          if (s > best.s) best = { p, s };
        }
      };
      search(ideal, seek, 6);
      search(best.p, 5, 1);
      from = best.p;
    } else from = ideal;
    for (let i = Math.max(0, -at); i < half * 2 && at + i < total; i++) out[at + i] += (x[from + i] || 0) * win[i];
  }
  return out;
}

// ---------- 前景／背景與完整健檢 ----------

/** 前景與背景平均音量至少相差此分貝，才視為分得開。 */
const MIN_CONTRAST = 6;

/**
 * 依音量自動區分前景（說話、樂器等主要聲音）與背景。門檻由音量分布決定（Otsu 法），不需先設定。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {{threshold: number, frontDb: number, backDb: number, contrast: number, front: {start: number, end: number}[], back: {start: number, end: number}[], quiet: {start: number, end: number}[]} | null}
 *   門檻、前景與背景音量（RMS）、差距、各段位置，以及避開前景邊緣的背景段（供取噪音樣本）；分不開時為 null。
 */
export function splitLayers(x, rate) {
  const size = Math.max(1, Math.round(rate / 20));
  const db = [...blockPower(x, size)].map((p) => Math.max(-75, 10 * Math.log10(p + 1e-12)));
  const sorted = [...db].sort((a, b) => a - b);
  const total = db.reduce((a, b) => a + b, 0);
  let best = { score: 0, threshold: 0, gap: 0 };
  let sum = 0;
  for (let i = 1; i < sorted.length; i++) {
    sum += sorted[i - 1];
    const gap = (total - sum) / (sorted.length - i) - sum / i;
    const score = i * (sorted.length - i) * gap * gap;
    if (score > best.score) best = { score, gap, threshold: (sorted[i - 1] + sorted[i]) / 2 };
  }
  if (best.gap < MIN_CONTRAST) return null;
  const loud = db.map((v) => v > best.threshold);
  /**
   * 把過短的連續區間併入前後。
   * @param {boolean} value 要處理的狀態。
   * @param {number} min 最短格數。
   */
  const merge = (value, min) => {
    for (let i = 0; i < loud.length; ) {
      let j = i;
      while (j < loud.length && loud[j] === loud[i]) j++;
      if (loud[i] === value && j - i < min && i > 0 && j < loud.length) loud.fill(!value, i, j);
      i = j;
    }
  };
  merge(false, 6);
  merge(true, 2);
  /**
   * 將符合條件的連續格轉為取樣範圍。
   * @param {(i: number) => boolean} test 條件。
   * @returns {{start: number, end: number}[]} 範圍。
   */
  const ranges = (test) => {
    const out = [];
    loud.forEach((_, i) => {
      if (!test(i)) return;
      const last = out[out.length - 1];
      if (last && last.end === i * size) last.end = Math.min(x.length, (i + 1) * size);
      else out.push({ start: i * size, end: Math.min(x.length, (i + 1) * size) });
    });
    return out;
  };
  const front = ranges((i) => loud[i]);
  const back = ranges((i) => !loud[i]);
  if (!front.length || !back.length) return null;
  const inner = ranges((i) => !loud[i] && !loud[i - 1] && !loud[i + 1]);
  const quiet = inner.length ? inner : back;
  const frontDb = toDb(Math.sqrt(measure(gather(x, front)).power));
  const backDb = toDb(Math.sqrt(measure(gather(x, quiet)).power));
  return { threshold: best.threshold, frontDb, backDb, contrast: frontDb - backDb, front, back, quiet };
}

/**
 * 把多個範圍的音訊接在一起。
 * @param {Float32Array} x 音訊。
 * @param {{start: number, end: number}[]} ranges 範圍。
 * @returns {Float32Array} 結果。
 */
function gather(x, ranges) {
  const out = new Float32Array(ranges.reduce((n, r) => n + r.end - r.start, 0));
  let at = 0;
  for (const r of ranges) {
    out.set(x.subarray(r.start, r.end), at);
    at += r.end - r.start;
  }
  return out;
}

/**
 * 分離前景或背景的聲音：以自動找出的背景段學習背景的頻率特徵，前景為去除背景後的聲音，背景為剩下的部分。
 * 適合持續的背景聲（風扇、冷氣、車聲、底噪），無法分開同時說話的兩個人。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @param {{part: 'front' | 'back'}} opt 要取得的部分。
 * @returns {Float32Array} 結果。
 */
export function separate(x, rate, { part }) {
  const layers = splitLayers(x, rate);
  if (!layers) throw new Error('前景與背景的音量太接近，分不開');
  const front = reduceNoise(x, rate, { profile: noiseProfile(gather(x, layers.quiet)), reduction: 36, sensitivity: 9 });
  return part === 'front' ? front : x.map((v, i) => v - front[i]);
}

/**
 * 尋找喀聲（爆點）：極短、變化量遠大於前後 10 毫秒的突波。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {{start: number, end: number}[]} 位置。
 */
export function findClicks(x, rate) {
  const size = Math.round(rate / 100);
  const diff = x.map((v, i) => (i > 1 ? v - 2 * x[i - 1] + x[i - 2] : 0));
  const power = blockPower(diff, size);
  const out = [];
  for (let b = 0; b < power.length; b++) {
    const { peak } = measure(diff.subarray(b * size, (b + 1) * size));
    if (peak < 0.02) continue;
    const at = b * size + diff.subarray(b * size, (b + 1) * size).findIndex((v) => Math.abs(v) === peak);
    // 排除突波本身前後 0.5 毫秒，與周圍的變化量比較。
    const skip = Math.round(rate / 2000);
    const around = Math.sqrt((measure(diff.subarray(Math.max(0, at - size), Math.max(0, at - skip))).power + measure(diff.subarray(at + skip, at + size)).power) / 2);
    if (peak < around * 12) continue;
    const last = out[out.length - 1];
    if (!last || at - last.end > size) out.push({ start: at, end: at + 1 });
  }
  return out;
}

/**
 * 檢查噪音的種類。
 * @param {Float32Array} x 只有背景的音訊。
 * @param {number} rate 取樣率。
 * @returns {{hum: number, humDb: number, hiss: number, rumble: number}} 電源哼聲頻率（50、60，沒有為 0）與高出周圍的分貝、4 kHz 以上與 100 Hz 以下（不含哼聲）的功率比例。
 */
export function noiseKind(x, rate) {
  const size = 16384;
  const { db, binHz } = spectrum(x, rate, { size });
  /**
   * 某頻率高出附近中位數的分貝。
   * @param {number} hz 頻率。
   * @returns {number} 分貝。
   */
  const rise = (hz) => {
    const k = Math.round(hz / binHz);
    const around = [...db.subarray(Math.max(1, k - 8), k - 2), ...db.subarray(k + 3, k + 9)].sort((a, b) => a - b);
    return Math.max(db[k - 1], db[k], db[k + 1]) - around[around.length >> 1];
  };
  let hum = 0;
  let humDb = 0;
  // 資料太短時頻率解析度不足，不判斷哼聲。
  for (const base of x.length >= size ? [50, 60] : []) {
    const rises = [1, 2, 3, 4].map((m) => rise(base * m)).filter((v) => v > 12);
    const score = rises.reduce((a, b) => a + b, 0);
    if (rises.length >= 2 && score > humDb) [hum, humDb] = [base, score];
  }
  // 太小聲的哼聲聽不到，不回報。
  if (hum && Math.max(...[1, 2, 3, 4].map((m) => db[Math.round((hum * m) / binHz)])) < -65) hum = 0;
  humDb = hum ? Math.max(...[1, 2, 3, 4].map((m) => rise(hum * m))) : 0;
  let total = 1e-30;
  let high = 0;
  let low = 0;
  db.forEach((v, k) => {
    const hz = k * binHz;
    if (hz < 10) return;
    const p = 10 ** (v / 10);
    total += p;
    if (hz > 4000) high += p;
    if (hz < 100 && !(hum && Math.abs(hz - hum) < 6)) low += p;
  });
  return { hum, humDb, hiss: high / total, rumble: low / total };
}

/**
 * 完整健檢：音量、消波、喀聲、前景與背景、噪音種類，一次完成。
 * @param {Float32Array} x 音訊。
 * @param {number} rate 取樣率。
 * @returns {object} 各項結果。
 */
export function inspect(x, rate) {
  const layers = splitLayers(x, rate);
  let quiet = layers && layers.quiet;
  if (!quiet) {
    // 分不出前景時，以最安靜的 10% 段落代表噪音。
    const size = Math.max(1, Math.round(rate / 20));
    const power = blockPower(x, size);
    const order = [...power.keys()].sort((a, b) => power[a] - power[b]).slice(0, Math.max(1, Math.ceil(power.length / 10)));
    quiet = order.sort((a, b) => a - b).map((b) => ({ start: b * size, end: Math.min(x.length, (b + 1) * size) }));
  }
  const noise = gather(x, quiet);
  return {
    stats: stats(x, rate),
    clips: findClipping(x, rate),
    clicks: findClicks(x, rate),
    layers,
    noiseDb: toDb(Math.sqrt(measure(noise).power)),
    // 只有真的分出背景時，才能判斷噪音種類；否則取到的可能是主要聲音。
    kind: layers ? noiseKind(noise, rate) : null,
  };
}

/** 效果清單：函式接受音訊、取樣率與參數，回傳新的音訊（長度可不同）。 */
export const EFFECTS = {
  /** 放大或縮小。 */
  amplify: (x, rate, { gain }) => scaleBy(x, () => 10 ** (gain / 20)),
  /** 正規化：移除直流偏移，並把峰值調到指定分貝。 */
  normalize(x, rate, { target }) {
    const dc = x.reduce((a, b) => a + b, 0) / x.length;
    const y = x.map((v) => v - dc);
    const { peak } = measure(y);
    return peak > 0 ? scaleBy(y, () => 10 ** (target / 20) / peak) : y;
  },
  /** 響度正規化：調到指定 LUFS，但峰值不超過 −1 dBFS。 */
  loudness(x, rate, { target }) {
    const now = loudness(x, rate);
    if (!Number.isFinite(now)) return x.slice();
    const gain = Math.min(10 ** ((target - now) / 20), 10 ** (-1 / 20) / measure(x).peak);
    return scaleBy(x, () => gain);
  },
  /** 淡入。 */
  fadeIn: (x) => scaleBy(x, (i) => i / x.length),
  /** 淡出。 */
  fadeOut: (x) => scaleBy(x, (i) => 1 - (i + 1) / x.length),
  /** 降噪。 */
  noise: reduceNoise,
  /** 高通：去除低頻。 */
  highpass: (x, rate, { hz }) => butterworth(x, rate, hz, true),
  /** 低通：去除高頻。 */
  lowpass: (x, rate, { hz }) => butterworth(x, rate, hz, false),
  /** 壓縮：降低大聲的部分，再把峰值調到 −1 dBFS。 */
  compress(x, rate, { threshold, ratio }) {
    const attack = Math.exp(-1 / (rate * 0.005));
    const release = Math.exp(-1 / (rate * 0.15));
    const limit = 10 ** (threshold / 20);
    let env = 0;
    const y = x.map((v) => {
      const a = Math.abs(v);
      env = a + (env - a) * (a > env ? attack : release);
      return env > limit ? v * (env / limit) ** (1 / ratio - 1) : v;
    });
    const { peak } = measure(y);
    return peak > 0 ? scaleBy(y, () => 10 ** (-1 / 20) / peak) : y;
  },
  /** 截短靜音：超過 seconds 的靜音縮短為 keep 秒。 */
  truncate(x, rate, { threshold, seconds, keep }) {
    const parts = [];
    let at = 0;
    for (const s of findSilence(x, rate, { threshold, seconds: Math.max(seconds, keep) })) {
      const half = Math.round((keep * rate) / 2);
      parts.push(x.subarray(at, s.start + half));
      at = Math.max(s.start + half, s.end - half);
    }
    parts.push(x.subarray(at));
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let to = 0;
    for (const p of parts) {
      out.set(p, to);
      to += p.length;
    }
    return out;
  },
  /** 變速不變調。 */
  tempo: changeTempo,
  /** 變速變調：重新取樣，加速時先濾掉會失真的高頻。 */
  speed(x, rate, { percent }) {
    const speed = percent / 100;
    const src = speed > 1 ? butterworth(x, rate, (rate * 0.45) / speed, false) : x;
    return Float32Array.from({ length: Math.max(1, Math.round(x.length / speed)) }, (_, i) => {
      const p = i * speed;
      const k = Math.floor(p);
      const a = src[Math.min(k, src.length - 1)];
      return a + (src[Math.min(k + 1, src.length - 1)] - a) * (p - k);
    });
  },
  /** 倒轉。 */
  reverse: (x) => x.slice().reverse(),
};
