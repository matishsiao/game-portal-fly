// 錄音純邏輯的單元測試。

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  measure, toDb, meterRatio, formatDb, toInt16, wavHeader, downsample, pickFormat, formatTime, formatSize, defaultName, fileName, DB_FLOOR,
} from '../src/js/audio.js';

test('分貝：滿刻度方波 0 dBFS、正弦波約 −3 dBFS、無聲為下限', () => {
  assert.equal(toDb(Math.sqrt(measure(new Float32Array(100).fill(1)).power)), 0);
  const sine = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000));
  const m = measure(sine);
  assert.ok(Math.abs(toDb(Math.sqrt(m.power)) + 3.01) < 0.01);
  assert.ok(m.peak > 0.999);
  assert.equal(toDb(0), DB_FLOOR);
  assert.equal(toDb(NaN), DB_FLOOR);
  assert.deepEqual(measure(new Float32Array(0)), { peak: 0, power: 0 });
});

test('分貝顯示與音量表位置', () => {
  assert.equal(formatDb(-23.44), '−23.4');
  assert.equal(formatDb(-0.01), '0.0');
  assert.equal(formatDb(DB_FLOOR), '−∞');
  assert.deepEqual([0, -30, -60, -90].map(meterRatio), [1, 0.5, 0, 0]);
});

test('16 位元轉換會截斷超出範圍的值', () => {
  assert.deepEqual([...toInt16(Float32Array.of(0, 1, -1, 2, -2))], [0, 32767, -32768, 32767, -32768]);
});

test('WAV 檔頭符合單聲道 16 位元 PCM', () => {
  const buf = Buffer.from(wavHeader(48000, 48000));
  assert.equal(buf.length, 44);
  assert.equal(buf.toString('latin1', 0, 4) + buf.toString('latin1', 8, 16) + buf.toString('latin1', 36, 40), 'RIFFWAVEfmt data');
  assert.equal(buf.readUInt32LE(4), 36 + 96000);
  assert.deepEqual([buf.readUInt16LE(20), buf.readUInt16LE(22), buf.readUInt32LE(24), buf.readUInt32LE(28), buf.readUInt16LE(32), buf.readUInt16LE(34)], [1, 1, 48000, 96000, 2, 16]);
  assert.equal(buf.readUInt32LE(40), 96000);
});

test('波形縮減保留每格最大值', () => {
  assert.deepEqual(downsample([1, 5, 2, 3, 9, 4], 3), [5, 3, 9]);
  assert.deepEqual(downsample([1, 2], 10), [1, 2]);
  assert.equal(Math.max(...downsample(Array.from({ length: 1001 }, (_, i) => i), 600)), 1000);
});

test('壓縮格式優先 m4a（AAC），不支援時改用其他格式', () => {
  assert.equal(pickFormat(() => true).ext, 'm4a');
  assert.equal(pickFormat((t) => !t.includes('mp4a')).ext, 'webm');
  assert.equal(pickFormat((t) => t === 'audio/mp4').ext, 'm4a');
  assert.equal(pickFormat(() => false), null);
});

test('時間、大小、名稱與檔名', () => {
  assert.deepEqual([0, 65.9, 3661, NaN].map(formatTime), ['00:00', '01:05', '1:01:01', '00:00']);
  assert.deepEqual([10, 96044, 5760044].map(formatSize), ['1 KB', '96 KB', '5.8 MB']);
  assert.equal(defaultName(new Date(2026, 0, 2, 3, 4, 5)), '錄音 2026-01-02 030405');
  assert.equal(fileName('會議 1/2: "A"', 'wav'), '會議 1_2_ _A_.wav');
  assert.equal(fileName('...', 'm4a'), '錄音.m4a');
});
