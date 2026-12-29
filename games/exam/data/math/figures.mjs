// 依 figures/specs.json 的參數重新產生 figures/*.svg，並移除沒有參數的舊圖。
// 用法：node games/exam/data/math/figures.mjs

import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { figureSvg } from './lib/figures.mjs';

const DIR = new URL('figures/', import.meta.url);
const specs = JSON.parse(readFileSync(new URL('specs.json', DIR), 'utf8'));
for (const f of readdirSync(DIR)) if (f.endsWith('.svg') && !specs[f.slice(0, -4)]) unlinkSync(new URL(f, DIR));
for (const [name, spec] of Object.entries(specs)) writeFileSync(new URL(`${name}.svg`, DIR), figureSvg(spec));
console.log(`已產生 ${Object.keys(specs).length} 張附圖`);
