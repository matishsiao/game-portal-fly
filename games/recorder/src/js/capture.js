// 麥克風錄音：以 AudioWorklet 擷取原始取樣（WAV），同時以 MediaRecorder 產生壓縮檔（m4a 等）。

import { measure, toDb, toInt16, wavHeader, downsample, pickFormat, WAVE_POINTS } from './audio.js';

/**
 * 開始錄音。須由使用者點按觸發，會要求麥克風權限。
 * @param {AudioContext} ctx 音訊環境。
 * @param {(level: {peak: number, power: number, seconds: number}) => void} onLevel 每段音訊的音量。
 * @param {() => void} onLost 麥克風中斷（拔除、來電、權限被收回）時呼叫。
 * @returns {Promise<{pause: () => void, resume: () => void, stop: () => Promise<object|null>}>} 錄音控制；stop 回傳錄音內容，沒有錄到聲音時為 null。
 */
export async function startCapture(ctx, onLevel, onLost) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const track = stream.getAudioTracks()[0];
  let node;
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule('js/capture-worklet.js');
    node = new AudioWorkletNode(ctx, 'capture', { numberOfOutputs: 1 });
  } catch (e) {
    track.stop();
    throw e;
  }
  const source = ctx.createMediaStreamSource(stream);
  const chunks = [];
  const levels = [];
  let samples = 0;
  let powerSum = 0;
  let finished = null;
  const drained = new Promise((resolve) => {
    finished = resolve;
  });
  /**
   * 接收一段取樣；'done' 表示已全部送出。
   * @param {MessageEvent} e 訊息事件。
   */
  node.port.onmessage = (e) => {
    if (e.data === 'done') {
      finished();
      return;
    }
    if (!e.data.length) return;
    const { peak, power } = measure(e.data);
    chunks.push(toInt16(e.data));
    levels.push(peak);
    samples += e.data.length;
    powerSum += power * e.data.length;
    onLevel({ peak, power, seconds: samples / ctx.sampleRate });
  };

  const format = window.MediaRecorder ? pickFormat((t) => MediaRecorder.isTypeSupported(t)) : null;
  const parts = [];
  let packer = null;
  let packed = Promise.resolve(null);
  if (format) {
    try {
      packer = new MediaRecorder(stream, { mimeType: format.mime, audioBitsPerSecond: 128000 });
      packed = new Promise((resolve) => {
        let failed = false;
        packer.ondataavailable = (e) => e.data.size && parts.push(e.data);
        packer.onerror = () => {
          failed = true;
        };
        packer.onstop = () => resolve(failed || !parts.length ? null : { blob: new Blob(parts, { type: format.mime.split(';')[0] }), ext: format.ext });
      });
      packer.start(1000);
    } catch {
      // 壓縮錄音無法啟動時只保留 WAV。
      packer = null;
      packed = Promise.resolve(null);
    }
  }
  // 節點須接到輸出才會持續運作；它不產生聲音，不會把麥克風播出來。
  source.connect(node).connect(ctx.destination);
  track.addEventListener('ended', onLost);
  /** 來電等狀況讓音訊環境中斷時視為麥克風中斷。 */
  const onState = () => {
    if (ctx.state !== 'running') onLost();
  };
  ctx.addEventListener('statechange', onState);

  return {
    /** 暫停錄音。 */
    pause() {
      node.port.postMessage('pause');
      if (packer && packer.state === 'recording') packer.pause();
    },
    /** 繼續錄音。 */
    resume() {
      node.port.postMessage('resume');
      if (packer && packer.state === 'paused') packer.resume();
    },
    /**
     * 停止錄音、關閉麥克風並整理錄音內容。
     * @returns {Promise<object|null>} 錄音內容；沒有錄到聲音時為 null。
     */
    async stop() {
      track.removeEventListener('ended', onLost);
      ctx.removeEventListener('statechange', onState);
      node.port.postMessage('stop');
      if (packer && packer.state !== 'inactive') packer.stop();
      // 音訊環境已中斷時不會回覆，最多等 1 秒（壓縮檔 3 秒），保留已收到的部分。
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms, null));
      const [, pack] = await Promise.all([Promise.race([drained, wait(1000)]), Promise.race([packed, wait(3000)])]);
      source.disconnect();
      node.disconnect();
      track.stop();
      if (!samples) return null;
      return {
        seconds: samples / ctx.sampleRate,
        peaks: downsample(levels, WAVE_POINTS).map((p) => Math.round(p * 1000) / 1000),
        maxDb: toDb(levels.reduce((a, b) => Math.max(a, b), 0)),
        avgDb: toDb(Math.sqrt(powerSum / samples)),
        wav: new Blob([wavHeader(samples, ctx.sampleRate), ...chunks], { type: 'audio/wav' }),
        packed: pack,
      };
    },
  };
}

/**
 * 將 WAV 轉成壓縮檔。瀏覽器只能邊播放邊編碼，所以需要與錄音等長的時間；過程不會發出聲音。
 * @param {AudioContext} ctx 音訊環境。
 * @param {Blob} wav WAV 檔。
 * @param {{mime: string, ext: string}} format 格式。
 * @param {(seconds: number) => void} onProgress 已處理的秒數。
 * @returns {{done: Promise<{blob: Blob, ext: string} | null>, cancel: () => void}} 結果（取消時為 null）與取消函式。
 */
export function convert(ctx, wav, format, onProgress) {
  const url = URL.createObjectURL(wav);
  const player = new Audio(url);
  const source = ctx.createMediaElementSource(player);
  const output = ctx.createMediaStreamDestination();
  output.channelCount = 1;
  source.connect(output);
  const packer = new MediaRecorder(output.stream, { mimeType: format.mime, audioBitsPerSecond: 128000 });
  const parts = [];
  let cancelled = false;
  const done = new Promise((resolve, reject) => {
    packer.ondataavailable = (e) => e.data.size && parts.push(e.data);
    packer.onstop = () => resolve(cancelled ? null : { blob: new Blob(parts, { type: format.mime.split(';')[0] }), ext: format.ext });
    packer.onerror = () => reject(new Error('瀏覽器無法編碼'));
    player.onerror = () => reject(new Error('無法讀取錄音'));
    player.ontimeupdate = () => onProgress(player.currentTime);
    player.onended = () => packer.state !== 'inactive' && packer.stop();
    // 切到背景等狀況讓播放中斷時，壓縮檔會不完整，視為失敗。
    player.onpause = () => {
      if (!player.ended && !cancelled) reject(new Error('轉檔時被中斷，請讓畫面保持開啟再試一次'));
    };
    packer.start(1000);
    player.play().catch(reject);
  }).finally(() => {
    player.pause();
    if (packer.state !== 'inactive') packer.stop();
    source.disconnect();
    URL.revokeObjectURL(url);
  });
  return {
    done,
    /** 取消轉檔。 */
    cancel() {
      cancelled = true;
      if (packer.state !== 'inactive') packer.stop();
    },
  };
}
