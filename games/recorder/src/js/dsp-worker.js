// 在背景執行分析與效果，避免畫面卡住。

import { EFFECTS, spectrum, spectrogram, stats, findSilence, findSounds, findClipping, findBeats, noiseProfile, splitLayers, separate, inspect } from './dsp.js';

const TASKS = { ...EFFECTS, spectrum, spectrogram, stats, findSilence, findSounds, findClipping, findBeats, noiseProfile, splitLayers, separate, inspect };

/**
 * 執行一項工作並回傳結果。
 * @param {MessageEvent} e 內容為 { id, task, samples, rate, params }。
 */
self.onmessage = (e) => {
  const { id, task, samples, rate, params } = e.data;
  try {
    const result = TASKS[task](samples, rate, params);
    self.postMessage({ id, result }, result && result.buffer ? [result.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: err.message });
  }
};
