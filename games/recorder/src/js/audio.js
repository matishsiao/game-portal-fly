// 錄音的純邏輯：分貝計算、WAV 編碼、波形取樣、格式選擇與檔名。

/** 分貝顯示下限（dBFS）；完全無聲也以此表示。 */
export const DB_FLOOR = -90;
/** 音量表左端的分貝數（dBFS）。 */
export const METER_FLOOR = -60;

/**
 * 計算一段音訊的峰值與平方平均。
 * @param {Float32Array} samples 取樣值（-1～1）。
 * @returns {{peak: number, power: number}} 峰值，以及平方的平均值。
 */
export function measure(samples) {
  let peak = 0;
  let sum = 0;
  for (const s of samples) {
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sum += s * s;
  }
  return { peak, power: samples.length ? sum / samples.length : 0 };
}

/**
 * 將振幅換算為 dBFS（0 為數位音訊的最大音量）。
 * @param {number} amplitude 振幅 0～1。
 * @returns {number} 分貝，介於 DB_FLOOR 與 0 之間。
 */
export function toDb(amplitude) {
  if (!(amplitude > 0)) return DB_FLOOR;
  return Math.min(0, Math.max(DB_FLOOR, 20 * Math.log10(amplitude)));
}

/**
 * 分貝在音量表上的位置。
 * @param {number} db dBFS。
 * @returns {number} 0～1。
 */
export function meterRatio(db) {
  return Math.min(1, Math.max(0, 1 - db / METER_FLOOR));
}

/**
 * 分貝的顯示文字。
 * @param {number} db dBFS。
 * @returns {string} 例如「−23.4」；低於下限為「−∞」。
 */
export function formatDb(db) {
  if (db <= DB_FLOOR) return '−∞';
  return db.toFixed(1).replace(/^-0\.0$/, '0.0').replace('-', '−');
}

/**
 * 將浮點取樣轉為 16 位元整數，超出範圍時截斷。
 * @param {Float32Array} samples 取樣值。
 * @returns {Int16Array} 16 位元取樣。
 */
export function toInt16(samples) {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = Math.round(s < 0 ? s * 32768 : s * 32767);
  }
  return out;
}

/**
 * 產生單聲道 16 位元 PCM 的 WAV 檔頭（44 位元組）。
 * @param {number} sampleCount 取樣數。
 * @param {number} sampleRate 取樣率（Hz）。
 * @returns {ArrayBuffer} 檔頭。
 */
export function wavHeader(sampleCount, sampleRate) {
  const view = new DataView(new ArrayBuffer(44));
  const bytes = sampleCount * 2;
  /**
   * 寫入 ASCII 標記。
   * @param {number} offset 位置。
   * @param {string} text 標記。
   */
  const tag = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes, true);
  return view.buffer;
}

/**
 * 將逐段峰值縮成固定數量以內的波形，每格取該範圍的最大值。
 * @param {number[]} levels 逐段峰值。
 * @param {number} count 最多格數。
 * @returns {number[]} 波形。
 */
export function downsample(levels, count) {
  if (levels.length <= count) return [...levels];
  return Array.from({ length: count }, (_, i) => {
    let max = 0;
    const end = Math.floor(((i + 1) * levels.length) / count);
    for (let j = Math.floor((i * levels.length) / count); j < end; j++) if (levels[j] > max) max = levels[j];
    return max;
  });
}

/**
 * 選擇壓縮格式：優先 m4a（AAC），其次為瀏覽器支援的其他格式。
 * @param {(type: string) => boolean} isSupported 通常為 MediaRecorder.isTypeSupported。
 * @returns {{mime: string, ext: string} | null} 格式；都不支援時為 null。
 */
export function pickFormat(isSupported) {
  const formats = [
    { mime: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mime: 'audio/webm;codecs=opus', ext: 'webm' },
    { mime: 'audio/mp4', ext: 'm4a' },
    { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  return formats.find((f) => isSupported(f.mime)) || null;
}

/**
 * 將秒數格式化為 mm:ss，超過 1 小時為 h:mm:ss。
 * @param {number} seconds 秒數。
 * @returns {string} 時間字串。
 */
export function formatTime(seconds) {
  const total = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(total / 3600);
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

/**
 * 將檔案大小格式化為 KB 或 MB。
 * @param {number} bytes 位元組數。
 * @returns {string} 大小文字。
 */
export function formatSize(bytes) {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

/**
 * 依時間產生預設名稱（不含冒號，可直接當檔名）。
 * @param {Date} d 時間。
 * @returns {string} 例如「錄音 2026-12-25 140305」。
 */
export function defaultName(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `錄音 ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/**
 * 由錄音名稱產生安全的檔名。
 * @param {string} name 錄音名稱。
 * @param {string} ext 副檔名。
 * @returns {string} 檔名。
 */
export function fileName(name, ext) {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  return `${safe || '錄音'}.${ext}`;
}

/** 存檔波形的最多格數。 */
export const WAVE_POINTS = 600;

/**
 * 由整段取樣建立錄音內容（WAV、波形與音量），供編輯結果與匯入的音檔使用。
 * @param {Float32Array} samples 取樣值。
 * @param {number} rate 取樣率。
 * @returns {{seconds: number, peaks: number[], maxDb: number, avgDb: number, wav: Blob, packed: null}} 錄音內容。
 */
export function buildRecording(samples, rate) {
  const levels = [];
  for (let i = 0; i < samples.length; i += 1024) levels.push(measure(samples.subarray(i, i + 1024)).peak);
  const { peak, power } = measure(samples);
  return {
    seconds: samples.length / rate,
    peaks: downsample(levels, WAVE_POINTS).map((p) => Math.round(p * 1000) / 1000),
    maxDb: toDb(peak),
    avgDb: toDb(Math.sqrt(power)),
    wav: new Blob([wavHeader(samples.length, rate), toInt16(samples)], { type: 'audio/wav' }),
    packed: null,
  };
}

/**
 * 讀取本程式產生的 WAV（單聲道 16 位元）的一段。
 * @param {Blob} wav WAV 檔。
 * @param {number} [from=0] 起點秒數。
 * @param {number} [seconds=Infinity] 最多讀取秒數。
 * @returns {Promise<{samples: Float32Array, rate: number}>} 取樣值與取樣率。
 */
export async function readWav(wav, from = 0, seconds = Infinity) {
  const rate = new DataView(await wav.slice(0, 44).arrayBuffer()).getUint32(24, true);
  const start = 44 + Math.round(from * rate) * 2;
  const end = Math.min(wav.size, start + Math.round(seconds * rate) * 2);
  const ints = new Int16Array(await wav.slice(start, end).arrayBuffer());
  return { samples: Float32Array.from(ints, (v) => v / (v < 0 ? 32768 : 32767)), rate };
}
