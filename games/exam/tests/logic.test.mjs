// 純邏輯：數值比較與數字鍵盤、文字排版、組卷與分關、錯題複習的日期。
import test from 'node:test';
import assert from 'node:assert/strict';
import { entryText, judgeNumber, parseNumber, pressKey, sameValue } from '../src/js/exam/number.js';
import { esc, isPunctuation, passageHtml, plainText, richText } from '../src/js/exam/text.js';
import { dueQuestions, pickExam, pickReview, stageSizes } from '../src/js/exam/pick.js';
import { addDays, dateKey, isDue, nextReview } from '../src/js/exam/srs.js';
import { extra, real, seeded } from './helpers.mjs';

/** 測試用的今天。 */
const TODAY = '2026-12-25';

test('數值以有理數比較，不受小數誤差影響', () => {
  for (const [a, b] of [['3.50', '3.5'], ['1 1/2', '3/2'], ['0.3', '3/10'], ['4/2', '2'], ['007', '7']]) assert.ok(sameValue(a, b), `${a} 等於 ${b}`);
  for (const [a, b] of [['0.1', '0.11'], ['1/3', '0.333'], ['1/0', '1'], ['', '0']]) assert.ok(!sameValue(a, b), `${a} 不等於 ${b}`);
  assert.equal(parseNumber('1/0'), null);
  assert.equal(parseNumber('-3'), null);
});

test('最簡分數：沒約分不算答錯；假分數與帶分數都接受', () => {
  const q = { input: 'fraction', accept: 'simplest', answer: '2 1/4' };
  assert.deepEqual(['2 1/4', '9/4', '2 2/8', '18/8', '1 5/4', '2 1/3'].map((t) => judgeNumber(q, t)), ['correct', 'correct', 'form', 'form', 'form', 'wrong']);
  assert.equal(judgeNumber({ input: 'fraction', answer: '1/2' }, '2/4'), 'correct');
});

test('輸入格：還沒填完整時沒有答案', () => {
  assert.equal(entryText(['3.', '', ''], 'decimal'), null);
  assert.equal(entryText(['', '3', '4'], 'fraction'), '3/4');
  assert.equal(entryText(['1', '3', '4'], 'fraction'), '1 3/4');
  assert.equal(entryText(['1', '3', ''], 'fraction'), null);
  assert.equal(entryText(['', '3', '0'], 'fraction'), null);
  assert.equal(entryText(['5', '', ''], 'fraction'), '5');
});

test('數字鍵盤：小數點、開頭的 0、位數上限、刪除與清除', () => {
  /** 依序按鍵。 */
  const type = (keys, input) => keys.reduce((e, k) => pressKey(e, 0, k, input) || e, ['', '', ''])[0];
  assert.equal(type(['.', '5', '.', '2'], 'decimal'), '0.52');
  assert.equal(type(['.', '5'], 'integer'), '5');
  assert.equal(type(['0', '5'], 'integer'), '5');
  assert.equal(type([...'1234567890'], 'integer'), '123456789');
  assert.equal(type([...'12345'], 'fraction'), '1234');
  assert.equal(type(['1', '2', 'back'], 'integer'), '1');
  assert.equal(type(['1', '2', 'clear'], 'integer'), '');
});

test('排版：跳脫 HTML、直式分數與注音；其他科目的斜線與大括號不變', () => {
  assert.equal(esc('<b a="1">&'), '&lt;b a=&quot;1&quot;&gt;&amp;');
  assert.equal(richText('1/2 {x}'), '1/2 {x}');
  assert.match(richText('長 1又3/4 公尺', 'math'), /aria-label="1又4分之3".*<span>3<\/span><span>4<\/span>/);
  assert.equal(richText('2026/12/25', 'math'), '2026/12/25');
  assert.equal(plainText('1又3/4 和 1/2', 'math'), '1又4分之3 和 2分之1');
  // 要填的空格也排成直式，並讀得出分子與分母。
  assert.match(richText('2/3 ＝ □/15', 'math'), /aria-label="3分之2".*aria-label="15分之□"/);
  assert.match(richText('2又□/6', 'math'), /aria-label="2又6分之□"/);
  assert.equal(plainText('△/4、13/□', 'math'), '4分之△、□分之13');
  const html = richText('{的|˙ㄉㄜ}{蝶|ㄉㄧㄝˊ}', 'zhuyin');
  assert.match(html, /的<span class="zy-col"><i class="zy-light">˙<\/i><i>ㄉ<\/i><i>ㄜ<\/i>/);
  assert.match(html, /<i>ㄝ<b>ˊ<\/b><\/i>/);
  assert.equal(plainText('{蝴|ㄏㄨˊ}{蝶|ㄉㄧㄝˊ}飛', 'zhuyin'), '蝴蝶飛');
});

test('短文：詩歌保留換行與分節並列出作者，其他文體一段一個段落', () => {
  assert.equal(passageHtml({ genre: 'poem', author: '宋．某人', text: '一\n二\n\n三' }), '<p class="passage-author">宋．某人</p><p class="stanza">一<br>二</p><p class="stanza">三</p>');
  assert.equal(passageHtml({ genre: 'story', text: '一\n二' }), '<p>一</p><p>二</p>');
});

test('選項都是標點符號時才放大', () => {
  assert.equal(isPunctuation(['，', '、', '；', '……'].map((text) => ({ text }))), true);
  assert.equal(isPunctuation(['辨', '辯', '瓣', '辦'].map((text) => ({ text }))), false);
});

test('組卷：有標深淺時由基本排到較難', () => {
  const deep = real.subject('science').questions.filter((q) => q.level === 'easy').map((q, i) => ({ ...q, depth: ['challenge', 'basic', 'apply'][i % 3] }));
  const by = new Map(deep.map((q) => [q.id, ['basic', 'apply', 'challenge'].indexOf(q.depth)]));
  const depths = pickExam({ questions: deep, size: 24, today: TODAY, rng: seeded(3) }).ids.map((id) => by.get(id));
  assert.deepEqual(depths, depths.slice().sort());
  assert.ok(new Set(depths).size > 1);
});

test('分關：8、16、24、32 題各為 1、3、4、5 關，每關 5～8 題', () => {
  assert.deepEqual([8, 16, 24, 32].map((n) => stageSizes(n).length), [1, 3, 4, 5]);
  for (let n = 5; n <= 32; n++) {
    const sizes = stageSizes(n);
    assert.equal(sizes.reduce((a, b) => a + b, 0), n);
    assert.ok(sizes.every((x) => x <= 8 && x >= (n === 9 ? 4 : 5)), `${n} 題分成 ${sizes}`);
  }
});

test('組卷：只出勾選的範圍、題數平均、同一重點不重複、排序與分類不超過三分之一', () => {
  const scopes = real.scopesOf('science', 'expert').slice(0, 5).map((s) => s.id);
  for (let seed = 0; seed < 30; seed++) {
    const { ids } = pickExam({ questions: real.inScopes('science', scopes), size: 24, today: TODAY, rng: seeded(seed) });
    const qs = ids.map(real.lookup);
    const counts = scopes.map((s) => qs.filter((q) => q.scope === s).length);
    assert.equal(counts.reduce((a, b) => a + b, 0), 24, '沒有其他範圍的題目');
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `各範圍題數 ${counts}`);
    assert.ok(qs.filter((q) => q.type !== 'choice').length <= 8);
    // 範圍夠多時，同一個知識重點只出 1 題。
    const wide = pickExam({ questions: real.subject('science').questions.filter((q) => q.level === 'expert'), size: 24, today: TODAY, rng: seeded(seed) }).ids;
    assert.equal(new Set(wide.map((id) => real.lookup(id).card)).size, 24);
  }
});

test('組卷：題目不足時有幾題出幾題；到期與答錯過的優先，今天答過的最後', () => {
  const pool = real.inScopes('science', ['e-body']);
  assert.equal(pickExam({ questions: pool, size: 32, today: TODAY }).ids.length, pool.length);
  const [due, missed, tried, seen] = pool.map((q) => q.id);
  const record = {
    [due]: { seen: 1, last: 5, review: true, box: 1, due: TODAY },
    [missed]: { seen: 1, last: 5, review: true, box: 1, due: '2026-12-28' },
    [seen]: { seen: 3, last: 5, review: false, box: 0, due: null },
  };
  for (let seed = 0; seed < 20; seed++) {
    const { ids } = pickExam({ questions: pool, size: 5, record, today: TODAY, tried: [tried], rng: seeded(seed) });
    assert.ok(ids.includes(due) && ids.includes(missed) && !ids.includes(tried) && !ids.includes(seen), ids.join());
  }
});

test('閱讀題組：整組一起出、依題庫順序、在同一關；放不下時不拆開', () => {
  const pool = extra.subject('chinese').questions;
  const group = ['chinese:c4-001', 'chinese:c4-002', 'chinese:c4-003'];
  for (let seed = 0; seed < 20; seed++) {
    const { ids, stages } = pickExam({ questions: pool, size: 8, today: TODAY, rng: seeded(seed) });
    const at = ids.indexOf(group[0]);
    assert.deepEqual(ids.slice(at, at + 3), group);
    assert.equal(stages.reduce((a, b) => a + b, 0), ids.length);
    const small = pickExam({ questions: pool, size: 2, today: TODAY, rng: seeded(seed) }).ids;
    assert.ok(small.every((id) => !group.includes(id)));
  }
});

test('錯題複習：間隔 1、3、7、14、30 天，之後移出；又錯就從頭開始', () => {
  let r = { review: false, box: 0, due: null };
  assert.deepEqual(nextReview(r, true, TODAY), r, '沒錯過的題目不進入複習');
  r = nextReview(r, false, TODAY);
  let day = TODAY;
  for (const gap of [1, 3, 7, 14, 30]) {
    assert.equal(r.due, addDays(day, gap));
    assert.ok(!isDue(r, day) && isDue(r, r.due));
    assert.deepEqual(nextReview(r, true, day), r, '還沒到期就答對不提前');
    day = r.due;
    r = nextReview(r, true, day);
  }
  assert.deepEqual(r, { review: false, box: 0, due: null });
  assert.equal(nextReview({ review: true, box: 4, due: TODAY }, false, TODAY).box, 1);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.match(dateKey(), /^\d{4}-\d{2}-\d{2}$/);
});

test('錯題複習組卷：滿 3 題才開始，最多 16 題，到期最久的優先，可混合科目', () => {
  const qs = [...real.subject('science').questions.slice(0, 12), ...real.subject('social').questions.slice(0, 12)];
  const record = Object.fromEntries(qs.map((q, i) => [q.id, { review: true, box: 1, due: addDays(TODAY, -i) }]));
  const { ids } = pickReview({ questions: real.questions, record, today: TODAY, rng: seeded(1) });
  assert.equal(ids.length, 16);
  assert.ok(!ids.includes(qs[0].id) && ids.includes(qs[23].id));
  assert.equal(dueQuestions(real.questions, record, TODAY)[0].id, qs[23].id);
  const few = Object.fromEntries(Object.entries(record).slice(0, 2));
  assert.deepEqual(pickReview({ questions: real.questions, record: few, today: TODAY }).ids, []);
});
