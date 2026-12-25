// 計算機核心的單元測試。

import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, press, display } from '../src/js/calc.js';

/**
 * 依序按鍵並回傳算式。
 * @param {string[]} keys 按鍵。
 * @param {object} [start] 起始狀態。
 * @returns {string} 算式。
 */
const type = (keys, start = { expr: '', done: false }) => keys.reduce(press, start).expr;

test('四則運算、優先順序、括號與浮點誤差', () => {
  const cases = {
    '1+2*3': 7, '(1+2)*3': 9, '10-4-3': 3, '100/10/2': 5, '0.1+0.2': 0.3, '100-99.9': 0.1, '4.35*100': 435,
    '-5+3': -2, '2*(-3': -6, '((2+3)*2': 10, '999999999999999+1': 1e15, '1/3*3': 1, '2*-3': -6,
  };
  for (const [expr, value] of Object.entries(cases)) assert.deepEqual(evaluate(expr), { ok: true, value }, expr);
});

test('百分比依手機計算機慣例', () => {
  for (const [expr, value] of Object.entries({ '50%': 0.5, '200+10%': 220, '200-10%': 180, '200*10%': 20, '200+10%*2': 200.2 })) {
    assert.equal(evaluate(expr).value, value, expr);
  }
});

test('錯誤：除以 0、算式不完整、數字太大', () => {
  assert.equal(evaluate('5/0').error, '不能除以 0');
  assert.equal(evaluate('5/(2-2)').error, '不能除以 0');
  for (const e of ['', '5+', '(', '()', 'abc', '1)2']) assert.equal(evaluate(e).ok, false, e);
  assert.equal(evaluate('1e+300*1e+300').error, '數字太大');
});

test('按鍵：前導零、小數點、替換運算子、自動補乘號', () => {
  assert.equal(type(['0', '0', '5']), '5');
  assert.equal(type(['.', '5', '.', '2']), '0.52');
  assert.equal(type(['5', '+', '*', '3']), '5*3');
  assert.equal(type(['*', '5']), '5');
  assert.equal(type(['-', '+', '5']), '-5');
  assert.equal(type(['2', '(', '3', ')', ')', '4']), '2*(3)*4');
  assert.equal(type(['%', '5', '%']), '5%');
  assert.equal(type([...'1234567890123456']), '123456789012345');
});

test('按鍵：正負號切換、退格與接續結果', () => {
  assert.equal(type(['5', 'neg']), '(-5');
  assert.equal(type(['5', 'neg', 'neg']), '5');
  assert.equal(type(['8', '-', '5', 'neg']), '8-(-5');
  assert.equal(type(['8', '*', 'neg', '2']), '8*(-2');
  assert.equal(type(['8', '*', 'neg', 'back']), '8*');
  assert.equal(type(['neg'], { expr: '-7', done: true }), '7');
  assert.equal(type(['3'], { expr: '42', done: true }), '3');
  assert.equal(type(['+', '3'], { expr: '42', done: true }), '42+3');
  assert.equal(type(['back'], { expr: '1e+21', done: true }), '');
  assert.equal(evaluate(type(['*', '2'], { expr: '1e+21', done: true })).value, 2e21);
});

test('顯示：千分位與運算符號', () => {
  assert.equal(display('1234567.8912*-3/2'), '1,234,567.8912×−3÷2');
  assert.equal(display('1.5e-7'), '1.5e-7');
});
