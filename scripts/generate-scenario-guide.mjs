import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENARIO_GUIDES } from '../dist/src/education/scenarioGuides.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = resolve(root, 'docs');
await mkdir(docs, { recursive: true });

const lines = [
  '# Cosmic Web Simulator v1.0.1 — シナリオ解説',
  '',
  '> アプリ内の「このシミュレーションの基礎」と同じtyped catalogueから自動生成しています。設問集ではなく、各計算を読むための基礎知識・数値手法・観察点・適用限界をまとめた資料です。',
  '',
  '## 共通の読み方',
  '',
  '- 画面の見た目だけでなく、保存量、時間刻み、解像度、境界条件、終了条件を確認してください。',
  '- 比較ではseed、box、表示条件を揃え、変更する変数を一つに絞ってください。',
  '- 教育用modelの結果を実天体へ直接外挿せず、各項目の「適用限界」を確認してください。',
  '',
];

for (const [index, guide] of SCENARIO_GUIDES.entries()) {
  lines.push(`## ${index + 1}. ${guide.title}`, '');
  lines.push(`- **分野:** ${guide.category}`);
  lines.push(`- **engine / scenario:** \`${guide.engine}\` / \`${guide.scenario}\``);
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
