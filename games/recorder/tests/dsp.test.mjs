// 聲音分析、效果與編輯緩衝的單元測試。

import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECTS, spectrum, spectrogram, gramHz, GRAM_SIZE, noteName, stats, loudness, findSilence, findSounds, findClipping, findBeats, noiseProfile, splitLayers, separate, findClicks, inspect } from '../src/js/dsp.js';
import { EditBuffer } from '../src/js/edit.js';
import { measure, buildRecording, readWav, toDb } from '../src/js/audio.js';

const RATE = 48000;
/**
 * 產生正弦波。
 * @param {number} hz 頻率。
 * @param {number} seconds 秒數。
 * @param {number} [amp] 振幅。
 * @returns {Float32Array} 音訊。
 */
const sine = (hz, seconds, amp = 1) => Float32Array.from({ length: seconds * RATE }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
/**
 * 產生固定種子的白噪音。
 * @param {number} seconds 秒數。
 * @param {number} amp 振幅。
 * @returns {Float32Array} 音訊。
 */
function noise(seconds, amp) {
  let s = 1;
  return Float32Array.from({ length: seconds * RATE }, () => {
    s = (s * 48271) % 2147483647;
    return amp * ((2 * s) / 2147483647 - 1);
  });
}
/**
 * 串接音訊。
 * @param {...Float32Array} parts 各段。
 * @returns {Float32Array} 結果。
 */
const join = (...parts) => Float32Array.from(parts.flatMap((p) => [...p]));
/** @returns {number} 音訊的 RMS 分貝。 */
const rms = (x) => toDb(Math.sqrt(measure(x).power));
/** 斷言兩數差距在範圍內。 */
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} 應接近 ${b}`);

test('頻譜：找出頻率、音量與音名', () => {
  const x = sine(440, 1, 0.5).map((v, i) => v + 0.05 * Math.sin((2 * Math.PI * 3000 * i) / RATE));
  const { peaks } = spectrum(x, RATE, { size: 4096 });
  near(peaks[0].hz, 440, 1);
  near(peaks[0].db, -6, 0.5);
  near(peaks[1].hz, 3000, 2);
  near(peaks[1].db, -26, 0.5);
  assert.equal(noteName(440), 'A4');
  assert.equal(noteName(261.63), 'C4');
  assert.equal(noteName(445), 'A4 +20 音分');
  assert.equal(spectrum(new Float32Array(100), RATE, { size: 1024 }).peaks.length, 0);
});

test('聲譜圖：能量落在對應的頻率', () => {
  const rows = 100;
  const g = spectrogram(sine(2000, 1).slice(0, GRAM_SIZE * 2), RATE, { rows, maxHz: 20000 });
  assert.equal(g.length, 200);
  const row = g.subarray(0, rows).indexOf(Math.max(...g.subarray(0, rows)));
  near(gramHz((rows - row - 0.5) / rows, 20000), 2000, 150);
});

test('響度符合 BS.1770：滿刻度 997 Hz 正弦波為 −3.01 LUFS', () => {
  for (const amp of [1, 0.1]) near(loudness(sine(997, 3, amp), RATE), -3.01 + 20 * Math.log10(amp), 0.05);
  assert.equal(loudness(new Float32Array(RATE), RATE), -Infinity);
});

test('音量統計、破音與靜音', () => {
  const s = stats(sine(440, 1, 0.5).map((v) => v + 0.1), RATE);
  near(s.dc, 0.1, 1e-4);
  near(s.peakDb, toDb(0.6), 0.01);
  const x = join(sine(300, 1, 0.5), new Float32Array(RATE), sine(300, 1, 2).map((v) => Math.max(-1, Math.min(1, v))));
  const clips = findClipping(x, RATE);
  assert.equal(clips.length, 1);
  assert.ok(clips[0].start >= 2 * RATE);
  const opt = { threshold: -50, seconds: 0.5 };
  assert.deepEqual(findSilence(x, RATE, opt), [{ start: RATE, end: 2 * RATE }]);
  assert.deepEqual(findSounds(x, RATE, opt), [{ start: 0, end: RATE }, { start: 2 * RATE, end: 3 * RATE }]);
  assert.deepEqual(findSounds(new Float32Array(RATE), RATE, opt), []);
});

test('節拍：120 與 93 BPM 的敲擊聲；持續音與噪音沒有節拍', () => {
  for (const bpm of [120, 93]) {
    const x = new Float32Array(12 * RATE);
    const gap = (60 / bpm) * RATE;
    for (let t = 0.2 * RATE; t < x.length - 5000; t += gap) for (let i = 0; i < 4000; i++) x[Math.round(t) + i] = 0.8 * Math.exp(-i / 800) * Math.sin(i / 8);
    const r = findBeats(x, RATE);
    near(r.bpm, bpm, 1);
    near(r.beats[0], 0.2 * RATE, 0.02 * RATE);
    near(r.beats[10] - r.beats[0], gap * 10, 0.04 * RATE);
  }
  assert.equal(findBeats(sine(200, 5), RATE), null);
  assert.equal(findBeats(noise(6, 0.3), RATE), null);
  assert.equal(findBeats(new Float32Array(RATE), RATE), null);
});

test('降噪：噪音大幅下降，聲音保留', () => {
  const x = join(noise(1, 0.02), sine(1000, 1, 0.5).map((v, i) => v + noise1[i]));
  const y = EFFECTS.noise(x, RATE, { profile: noiseProfile(x.slice(0, RATE)), reduction: 18, sensitivity: 9 });
  assert.equal(y.length, x.length);
  assert.ok(rms(y.slice(4000, 40000)) < rms(x.slice(4000, 40000)) - 14, `${rms(y.slice(4000, 40000))}`);
  near(rms(y.slice(60000, 90000)), -9.03, 0.3);
});
const noise1 = noise(1, 0.02);

test('濾波、音量與淡入淡出', () => {
  assert.ok(rms(EFFECTS.highpass(sine(50, 1), RATE, { hz: 200 }).slice(9600)) < -45);
  near(rms(EFFECTS.highpass(sine(2000, 1), RATE, { hz: 200 }).slice(9600)), -3, 0.1);
  assert.ok(rms(EFFECTS.lowpass(sine(8000, 1), RATE, { hz: 2000 }).slice(9600)) < -45);
  near(rms(EFFECTS.amplify(sine(500, 1, 0.1), RATE, { gain: 6 })), -17, 0.05);
  const n = EFFECTS.normalize(sine(500, 1, 0.1).map((v) => v + 0.2), RATE, { target: -1 });
  near(toDb(measure(n).peak), -1, 0.01);
  near(loudness(EFFECTS.loudness(sine(997, 2, 0.01), RATE, { target: -23 }), RATE), -23, 0.05);
  const f = EFFECTS.fadeOut(EFFECTS.fadeIn(new Float32Array(1000).fill(1)));
  assert.ok(f[0] === 0 && f[999] === 0 && f[500] > 0.24);
  const c = EFFECTS.compress(join(sine(500, 1, 0.9), sine(500, 1, 0.05)), RATE, { threshold: -30, ratio: 4 });
  assert.ok(rms(c.slice(9600, 40000)) - rms(c.slice(70000)) < 14);
});

test('變速：長度正確，不變調維持頻率、變調改變頻率', () => {
  const x = sine(440, 3, 0.5);
  for (const percent of [70, 150]) {
    const t = EFFECTS.tempo(x, RATE, { percent });
    near(t.length, (x.length * 100) / percent, 1);
    near(spectrum(t, RATE, { size: 8192 }).peaks[0].hz, 440, 3);
    near(rms(t.slice(9600, -9600)), rms(x), 0.5);
    const s = EFFECTS.speed(x, RATE, { percent });
    near(spectrum(s, RATE, { size: 8192 }).peaks[0].hz, 4.4 * percent, 3);
  }
});

test('截短靜音只縮短長靜音', () => {
  const x = join(sine(300, 1), new Float32Array(2 * RATE), sine(300, 1), new Float32Array(0.2 * RATE), sine(300, 1));
  near(EFFECTS.truncate(x, RATE, { threshold: -50, seconds: 0.5, keep: 0.3 }).length / RATE, 3.5, 0.03);
});

test('編輯緩衝：取代、復原、重做與縮圖', () => {
  const b = new EditBuffer(Float32Array.of(1, 2, 3, 4, 5));
  b.replace(1, 3, new Float32Array(0));
  b.replace(0, 1, Float32Array.of(9, 9));
  assert.deepEqual([...b.data], [9, 9, 4, 5]);
  assert.deepEqual(b.undo(), { start: 0, end: 1 });
  assert.deepEqual(b.undo(), { start: 1, end: 3 });
  assert.deepEqual([...b.data], [1, 2, 3, 4, 5]);
  assert.equal(b.undo(), null);
  b.redo();
  assert.deepEqual([...b.data], [1, 4, 5]);
  b.replace(0, 1, Float32Array.of(7));
  assert.equal(b.redo(), null);
  const big = new EditBuffer(sine(100, 1, 0.5));
  near(big.extent(0, RATE)[1], 0.5, 1e-3);
  big.replace(0, 10, new Float32Array(10).fill(0.9));
  near(big.extent(0, RATE)[1], 0.9, 1e-6);
});

test('編輯結果可存成 WAV 並讀回指定範圍', async () => {
  const x = sine(440, 1, 0.5);
  const rec = buildRecording(x, 44100);
  near(rec.seconds, RATE / 44100, 1e-6);
  near(rec.maxDb, -6.02, 0.01);
  const all = await readWav(rec.wav);
  assert.equal(all.rate, 44100);
  assert.equal(all.samples.length, x.length);
  const part = await readWav(rec.wav, 0.5, 0.1);
  assert.equal(part.samples.length, 4410);
  near(part.samples[7], x[22057], 1e-4);
});

/**
 * 產生說話般一段一段的聲音，疊上背景聲。
 * @param {Float32Array} back 背景（6 秒）。
 * @returns {Float32Array} 音訊。
 */
const scene = (back) => back.map((v, i) => v + (Math.floor(i / RATE) % 2 ? 0.3 * Math.sin((2 * Math.PI * 700 * i) / RATE) : 0));

test('前景與背景：自動找出段落與音量差', () => {
  const r = splitLayers(scene(noise(6, 0.02)), RATE);
  assert.equal(r.front.length, 3);
  r.front.forEach((f, i) => {
    near(f.start / RATE, 1 + 2 * i, 0.06);
    near(f.end / RATE, 2 + 2 * i, 0.06);
  });
  near(r.frontDb, -13.5, 0.5);
  near(r.backDb, -38.8, 0.5);
  for (const x of [noise(5, 0.2), sine(400, 5, 0.3), new Float32Array(RATE)]) assert.equal(splitLayers(x, RATE), null);
});

test('分離前景與背景：各自保留主要內容，相加還原原音', () => {
  const x = scene(noise(6, 0.02));
  const front = separate(x, RATE, { part: 'front' });
  const back = separate(x, RATE, { part: 'back' });
  near(rms(front.slice(1.2 * RATE, 1.8 * RATE)), -13.5, 0.5);
  assert.ok(rms(front.slice(2.3 * RATE, 2.8 * RATE)) < -65);
  near(rms(back.slice(2.3 * RATE, 2.8 * RATE)), -38.8, 1);
  assert.ok(rms(back.slice(1.2 * RATE, 1.8 * RATE)) < -34);
  near(front[70000] + back[70000], x[70000], 1e-6);
  assert.throws(() => separate(noise(3, 0.1), RATE, { part: 'front' }), /分不開/);
});

test('健檢：辨識哼聲、嘶聲、喀聲與消波', () => {
  const hum = noise(6, 0.001).map((v, i) => v + 0.02 * Math.sin((2 * Math.PI * 60 * i) / RATE) + 0.01 * Math.sin((2 * Math.PI * 180 * i) / RATE));
  assert.equal(inspect(scene(hum), RATE).kind.hum, 60);
  const x = scene(noise(6, 0.02));
  x[30000] += 0.6;
  x.fill(1, 60000, 60010);
  const r = inspect(x, RATE);
  assert.equal(r.kind.hum, 0);
  assert.ok(r.kind.hiss > 0.7);
  assert.equal(r.clips.length, 1);
  assert.ok(r.clicks.some((c) => Math.abs(c.start - 30000) < 5));
  assert.equal(findClicks(scene(noise(6, 0.02)), RATE).length, 0);
  assert.equal(inspect(new Float32Array(RATE), RATE).kind, null);
});
