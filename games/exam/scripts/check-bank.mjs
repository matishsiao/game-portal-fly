// 題庫與組卷檢查：重新產生題庫（格式不合時失敗），列出各科目與年級的題數，並對每個年級的各種題數實際組卷。
// 用法：node scripts/check-bank.mjs

import { writeBanks, EXTRA } from './bank.mjs';
import { createBank } from '../src/js/exam/bank.js';
import { MIN_SIZE, SIZES, STAGE } from '../src/js/exam/config.js';
import { pickExam } from '../src/js/exam/pick.js';

/** 自己出題的科目，每個單元至少幾題。 */
const MIN_UNIT = 10;
/** 每種組合組卷幾次。 */
const ROUNDS = 40;
/** 閱讀題組放不下時，題數最多可以少幾題。 */
const MAX_SHORT = 3;

const bank = createBank(writeBanks());
const errors = [];
console.log('科目\t年級\t範圍\t題數\t選擇\t排序\t分類\t填數字');
for (const subject of bank.subjects) {
  for (const level of subject.levels) {
    const scopes = bank.scopesOf(subject.id, level.id);
    const questions = bank.inScopes(subject.id, scopes.map((s) => s.id));
    const counts = ['choice', 'order', 'sort', 'number'].map((t) => questions.filter((q) => q.type === t).length);
    console.log([subject.title, level.label, scopes.length, questions.length, ...counts].join('\t'));
    if (questions.length < MIN_SIZE) errors.push(`${subject.title}${level.label}：不到 ${MIN_SIZE} 題，無法組卷`);
    if (EXTRA[subject.id]) for (const s of scopes) if (bank.inScopes(subject.id, [s.id]).length < MIN_UNIT) errors.push(`${subject.title}「${s.title}」不到 ${MIN_UNIT} 題`);
    // 全部範圍與每一個單獨的範圍都組卷。
    for (const pool of [questions, ...scopes.map((s) => bank.inScopes(subject.id, [s.id]))]) {
      for (const size of SIZES) {
        const want = Math.min(size, pool.length);
        const short = pool.some((q) => q.passage) ? MAX_SHORT : 0;
        for (let i = 0; i < (pool === questions ? ROUNDS : 4); i++) {
          const { ids, stages } = pickExam({ questions: pool, size, today: '2026-01-01' });
          if (ids.length > want || ids.length < want - short || new Set(ids).size !== ids.length) errors.push(`${subject.title}${level.label} ${size} 題：組出 ${ids.length} 題`);
          if (stages.reduce((a, b) => a + b, 0) !== ids.length || stages.some((n) => n > STAGE.max)) errors.push(`${subject.title}${level.label} ${size} 題：分關不合 ${stages}`);
        }
      }
    }
  }
}
for (const e of new Set(errors)) console.log(`✕ ${e}`);
if (errors.length) process.exit(1);
console.log(`檢查通過（${bank.questions.length} 題）`);
