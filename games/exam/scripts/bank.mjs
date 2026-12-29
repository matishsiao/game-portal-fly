// 題庫產生：從自然探險、社會科學與 data/<科目>/ 讀取題目，組成 src/data/bank-<科目>.json（不進版本控制，不保存第二份來源）。
// 建置、開發伺服器與測試都由 writeBanks() 產生；單獨執行：node scripts/bank.mjs

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UNIT_GROUPS, GROUP_INFO } from '../../science/src/js/science/bank.js';
import { TOPICS, TOPIC_INFO, SUBJECT_INFO } from '../../social/src/js/social/bank.js';
import { assertExtra, compactSvg } from './bank-rules.mjs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('src/data/', ROOT);

/** 產生題庫用到的來源（相對於本遊戲目錄），版本標籤的日期也看這些檔案。 */
export const SOURCES = ['../science/src/data', '../social/src/data', 'data'];

/** 年級的顯示名稱。 */
const GRADE = { 3: '小三', 4: '小四', 5: '小五', 6: '小六', 7: '國一', 8: '國二', 9: '國三' };
/** 自然的學習階段（題庫沒有標年級）。 */
const STAGES = [['easy', '低年級', '小一～小二'], ['medium', '中高年級', '小三～小六'], ['expert', '國中', '國一～國三']];
/** 自己的題庫依年級對應的難度代碼。 */
const GRADE_DIFFICULTY = { 3: 'easy', 4: 'easy', 5: 'medium', 6: 'medium', 7: 'hard', 8: 'hard', 9: 'expert' };
/** 只供題庫自己檢查的欄位，不放進遊戲。 */
const PRIVATE = ['evidence'];
/** 國語題庫的難易（`level` 1～3）對應的深淺（`depth`）；數學題庫直接寫 `depth`。 */
const LEVEL_DEPTH = [undefined, 'basic', 'apply', 'challenge'];
/** 自己出題的科目（`data/<科目>/`）：題目 id 開頭、名稱、圖示與文字排版方式。 */
export const EXTRA = { math: { prefix: 'm', title: '數學', icon: '🔢', format: 'math' }, chinese: { prefix: 'c', title: '國語', icon: '📖', format: 'zhuyin' } };

/**
 * 讀取 JSON。
 * @param {string | URL} path 相對於本遊戲目錄的路徑。
 * @returns {any} 內容。
 */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));

/**
 * 只留下有題目的範圍與年級，並加上版本與題數。
 * @param {object} subject 科目題庫。
 * @returns {object} 科目題庫。
 */
function finish(subject) {
  const counts = {};
  for (const q of subject.questions) counts[q.scope] = (counts[q.scope] || 0) + 1;
  const scopes = subject.scopes.filter((s) => counts[s.id]).map((s) => ({ ...s, count: counts[s.id] }));
  return { v: 1, passages: {}, figures: {}, ...subject, count: subject.questions.length, scopes, levels: subject.levels.filter((l) => scopes.some((s) => s.level === l.id)) };
}

/**
 * 自然：學習階段與單元。
 * @returns {object} 科目題庫。
 */
function scienceBank() {
  const { units } = json('../science/src/data/units.json');
  return finish({
    id: 'science',
    title: '自然',
    icon: '🔬',
    levels: STAGES.map(([id, label, note]) => ({ id, label, note })),
    scopes: UNIT_GROUPS.flatMap((g) => units.filter((u) => u.topic === g).map((u) => ({ id: u.id, level: u.stage, group: GROUP_INFO[g].label, title: u.title, icon: u.icon }))),
    questions: json('../science/src/data/questions.json').questions.map((q) => ({ ...q, id: `science:${q.id}`, subjectId: 'science', level: q.difficulty, scope: q.unit })),
  });
}

/**
 * 社會：年級與主題。
 * @returns {object} 科目題庫。
 */
function socialBank() {
  const grades = [3, 4, 5, 6, 7, 8, 9];
  return finish({
    id: 'social',
    title: '社會',
    icon: '🌏',
    levels: grades.map((g) => ({ id: `g${g}`, label: GRADE[g] })),
    scopes: grades.flatMap((g) => TOPICS.map((t) => ({ id: `g${g}-${t}`, level: `g${g}`, group: SUBJECT_INFO[TOPIC_INFO[t].subject].label, title: TOPIC_INFO[t].label, icon: SUBJECT_INFO[TOPIC_INFO[t].subject].icon }))),
    questions: json('../social/src/data/questions.json').questions.map((q) => ({ ...q, id: `social:${q.id}`, subjectId: 'social', level: `g${q.grade}`, scope: `g${q.grade}-${q.topic}` })),
  });
}

/**
 * 自己出題的科目（數學、國語）；格式不合時丟出錯誤，讓建置失敗。
 * @param {string} id 科目代碼。
 * @param {URL} dir 題庫目錄（結尾為斜線）。
 * @returns {object | null} 科目題庫；沒有目錄或沒有題目時為 null。
 */
export function extraBank(id, dir) {
  if (!existsSync(new URL('units.json', dir))) return null;
  /** 讀取檔名符合的檔案，合併指定欄位的陣列。 */
  const merge = (pattern, key) => readdirSync(dir).filter((f) => pattern.test(f)).sort().flatMap((f) => json(new URL(f, dir))[key]);
  const { units } = json(new URL('units.json', dir));
  const raw = merge(/^g\d+(-[a-z0-9-]+)?\.json$/, 'questions');
  if (!raw.length) return null;
  const passages = merge(/^passages(-[a-z0-9-]+)?\.json$/, 'passages');
  const figures = {};
  for (const q of raw) if (q.figure) figures[q.figure.svg] ??= compactSvg(readFileSync(new URL(`figures/${q.figure.svg}.svg`, dir), 'utf8'), q.figure.svg);
  assertExtra(EXTRA[id], units, raw, passages);
  const unitGrade = new Map(units.map((u) => [u.id, u.grade]));
  return finish({
    id,
    title: EXTRA[id].title,
    icon: EXTRA[id].icon,
    format: EXTRA[id].format,
    levels: [...new Set(unitGrade.values())].sort((a, b) => a - b).map((g) => ({ id: `g${g}`, label: GRADE[g] })),
    scopes: units.map((u) => ({ id: u.id, level: `g${u.grade}`, group: u.group, title: u.title, icon: u.icon, ...(u.semester && { semester: u.semester }) })),
    questions: raw.map((q) => ({
      ...Object.fromEntries(Object.entries(q).filter(([k]) => !PRIVATE.includes(k))),
      ...(LEVEL_DEPTH[q.level] && { depth: LEVEL_DEPTH[q.level] }),
      id: `${id}:${q.id}`, subjectId: id, level: `g${q.grade}`, scope: q.unit, difficulty: GRADE_DIFFICULTY[q.grade],
    })),
    passages: Object.fromEntries(passages.map((p) => [p.id, p])),
    figures,
  });
}

/**
 * 產生所有科目的題庫（不寫檔）。
 * @returns {object[]} 依顯示順序的科目題庫。
 */
export function buildBanks() {
  return [...Object.keys(EXTRA).map((id) => extraBank(id, new URL(`data/${id}/`, ROOT))), scienceBank(), socialBank()].filter(Boolean);
}

/**
 * 首頁與選範圍畫面用的索引：各科目的名稱、年級、範圍與題數，不含題目；題目等選了科目才載入。
 * @param {object[]} banks 科目題庫。
 * @returns {{v: number, subjects: object[]}} 索引。
 */
export function bankIndex(banks) {
  return { v: 2, subjects: banks.map(({ questions, passages, figures, v, ...rest }) => rest) };
}

/**
 * 產生題庫並寫入 `src/data/`；沒有變動的檔案不重寫。
 * @returns {object[]} 科目題庫。
 */
export function writeBanks() {
  const banks = buildBanks();
  const files = new Map(banks.map((b) => [`bank-${b.id}.json`, JSON.stringify(b)]));
  files.set('index.json', JSON.stringify(bankIndex(banks)));
  mkdirSync(OUT, { recursive: true });
  for (const old of readdirSync(OUT)) if (!files.has(old)) rmSync(new URL(old, OUT));
  for (const [name, text] of files) {
    const file = new URL(name, OUT);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
  }
  return banks;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const b of writeBanks()) console.log(`${b.title}：${b.questions.length} 題、${b.scopes.length} 個範圍`);
}
