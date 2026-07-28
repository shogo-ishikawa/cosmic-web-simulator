import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENARIO_GUIDES } from '../dist/src/education/scenarioGuides.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = resolve(root, 'docs');
await mkdir(docs, { recursive: true });

const lines = [
  '# シナリオ解説',
  '',
  '各シミュレーションの物理的背景、使用する数値手法、観察すべき量、結果の読み方、適用限界をまとめています。アプリでシナリオを選ぶと、同じ内容が画面下部に表示されます。',
  '',
  '## 共通の読み方',
  '',
  '- 画像だけでなく、保存量、時間刻み、解像度、境界条件、終了条件を確認してください。',
  '- 比較ではseed、box、表示条件を揃え、変更する変数を一つに絞ってください。',
  '- 教育用モデルの結果を実天体へ直接外挿せず、各項目の「適用限界」を確認してください。',
  '',
  '## 収録シナリオ',
  '',
  '| # | シナリオ | 分野 |',
  '|---:|---|---|',
  ...SCENARIO_GUIDES.map((guide, index) => `| ${index + 1} | ${guide.title} | ${guide.category} |`),
  '',
];

for (const [index, guide] of SCENARIO_GUIDES.entries()) {
  lines.push(`## ${index + 1}. ${guide.title}`, '');
  lines.push(`- **分野:** ${guide.category}`);
  lines.push(`- **概要:** ${guide.summary}`, '');
  lines.push('### 基礎知識', '', ...guide.foundations.map((item) => `- ${item}`), '');
  lines.push('### 数値計算', '', ...guide.numerics.map((item) => `- ${item}`), '');
  lines.push('### 何を見るか', '', ...guide.observations.map((item) => `- ${item}`), '');
  lines.push('### 結果の読み方', '', ...guide.interpretation.map((item) => `- ${item}`), '');
  lines.push('### 適用限界', '', ...guide.limitations.map((item) => `- ${item}`), '');
  lines.push(`### キーワード\n\n${guide.keyTerms.map((term) => `\`${term}\``).join(' · ')}`, '', '---', '');
}

await writeFile(resolve(docs, 'SCENARIO_GUIDE.md'), lines.join('\n'), 'utf8');
console.log(`Generated scenario guide for ${SCENARIO_GUIDES.length} public simulations.`);
