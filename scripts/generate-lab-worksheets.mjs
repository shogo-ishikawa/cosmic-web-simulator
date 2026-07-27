import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDED_LABS } from '../dist/src/education/lessons.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docs = resolve(root, 'docs');
await mkdir(docs, { recursive: true });

const worksheet = [
  '# Cosmic Web Simulator v1.0 — Guided Lab Worksheets',
  '',
  '> このファイルはアプリ内のguided lab定義から自動生成されています。設定値はアプリの「推奨設定を読み込む」で再現できます。',
  '',
  '## 共通の実験記録',
  '',
  '1. 実験名、seed、粒子数またはcell数、時間刻み、solverを記録する。',
  '2. 初期状態と終了状態のPNGを保存する。',
  '3. 主要診断量をCSVへ出力し、設定JSONも保存する。',
  '4. 「見た目」だけで結論を出さず、保存量・解像度・時間刻み・終了条件を確認する。',
  '',
];
const answers = [
  '# Cosmic Web Simulator v1.0 — Instructor Answer Key',
  '',
  '> 模範解答は一例です。学生の観察条件、数値誤差、表現の妥当性を踏まえて評価してください。',
  '',
];

for (const [index, lab] of GUIDED_LABS.entries()) {
  worksheet.push(`## ${index + 1}. ${lab.title}`, '');
  worksheet.push(`- **分野:** ${lab.category}`);
  worksheet.push(`- **難度:** ${lab.level}`);
  worksheet.push(`- **目安:** ${lab.estimatedMinutes}分`);
  worksheet.push(`- **到達目標:** ${lab.objective}`, '');
  worksheet.push('### 背景', '', ...lab.background.map((item) => `- ${item}`), '');
  worksheet.push('### 手順', '', ...lab.procedure.map((item, i) => `${i + 1}. ${item}`), '');
  worksheet.push('### 観察チェック', '', ...lab.observationChecklist.map((item) => `- [ ] ${item}`), '');
  worksheet.push('### 比較条件', '', ...lab.variants.map((variant) => `- **${variant.label}:** ${variant.description}`), '');
  worksheet.push('### 設問', '');
  for (const [qIndex, question] of lab.questions.entries()) {
    worksheet.push(`${qIndex + 1}. ${question.prompt}`);
    worksheet.push(`   - ヒント: ${question.hint}`);
    worksheet.push('   - 回答: ', '');
  }
  worksheet.push('### 適用範囲・注意', '', ...lab.limitations.map((item) => `- ${item}`), '');
  worksheet.push('### 自由記述', '', '- 観察結果:', '', '- 数値誤差・不確かさ:', '', '- 改善案:', '', '---', '');

  answers.push(`## ${index + 1}. ${lab.title}`, '');
  for (const [qIndex, question] of lab.questions.entries()) {
    answers.push(`### 問${qIndex + 1}`, '', `**設問:** ${question.prompt}`, '', `**模範解答:** ${question.answer}`, '');
  }
  answers.push('---', '');
}

await writeFile(resolve(docs, 'LAB_WORKSHEETS.md'), worksheet.join('\n'), 'utf8');
await writeFile(resolve(docs, 'ANSWER_KEY.md'), answers.join('\n'), 'utf8');
console.log(`Generated ${GUIDED_LABS.length} lab worksheets and answer key.`);
