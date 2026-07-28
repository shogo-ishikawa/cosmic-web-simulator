import { readFile, access, readdir } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const publicDir = resolve(root, 'public');
const distDir = resolve(root, 'dist');

function fail(message) { throw new Error(message); }
function matches(text, regexp) { return Array.from(text.matchAll(regexp)); }

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

const publicHtml = await readFile(resolve(publicDir, 'index.html'), 'utf8');
const distHtml = await readFile(resolve(distDir, 'index.html'), 'utf8');
const mainTs = await readFile(resolve(root, 'src/main.ts'), 'utf8');
const testsTs = await readFile(resolve(root, 'tests/run-tests.ts'), 'utf8');
const readme = await readFile(resolve(root, 'README.md'), 'utf8');
const validationDocument = await readFile(resolve(root, 'docs/VALIDATION.md'), 'utf8');
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const packageLock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'));
const citation = await readFile(resolve(root, 'CITATION.cff'), 'utf8');

const ids = matches(publicHtml, /\bid="([^"]+)"/g).map((match) => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) fail(`Duplicate HTML id(s): ${[...new Set(duplicates)].join(', ')}`);

const requiredIds = matches(mainTs, /element<[^>]+>\('([^']+)'\)/g).map((match) => match[1]);
const missingIds = [...new Set(requiredIds)].filter((id) => !ids.includes(id));
if (missingIds.length) fail(`src/main.ts references missing HTML id(s): ${missingIds.join(', ')}`);

for (const match of matches(publicHtml, /(?:href|src)="\.\/([^"]+)"/g)) {
  const relative = match[1];
  if (relative.startsWith('src/')) continue; // compiled into dist by TypeScript
  const sourcePath = relative.startsWith('docs/') ? resolve(root, relative) : resolve(publicDir, relative);
  if (!(await exists(sourcePath))) fail(`Missing public asset: ${relative}`);
}

for (const match of matches(distHtml, /(?:href|src)="\.\/([^"]+)"/g)) {
  const relative = match[1];
  if (!(await exists(resolve(distDir, relative)))) fail(`Missing built asset: dist/${relative}`);
}

const distMain = resolve(distDir, 'src/main.js');
if (!(await exists(distMain))) fail('dist/src/main.js is missing; run npm run build first.');

async function validateModule(file, visited = new Set()) {
  const normalized = resolve(file);
  if (visited.has(normalized)) return;
  visited.add(normalized);
  const text = await readFile(normalized, 'utf8');
  const specifiers = [
    ...matches(text, /(?:from\s+|import\s*)['"](\.[^'"]+\.js)['"]/g).map((match) => match[1]),
    ...matches(text, /new URL\(['"](\.[^'"]+\.js)['"],\s*import\.meta\.url\)/g).map((match) => match[1]),
  ];
  for (const specifier of specifiers) {
    const target = resolve(dirname(normalized), specifier);
    if (!(await exists(target))) fail(`Broken module reference ${specifier} in ${normalized.replace(root, '.')}`);
    await validateModule(target, visited);
  }
}
await validateModule(distMain);

async function collectMarkdown(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const output = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) output.push(...await collectMarkdown(path));
    else if (extname(entry.name).toLowerCase() === '.md') output.push(path);
  }
  return output;
}

const markdownFiles = [resolve(root, 'README.md'), ...await collectMarkdown(resolve(root, 'docs'))];
for (const markdownFile of markdownFiles) {
  const text = await readFile(markdownFile, 'utf8');
  for (const match of matches(text, /\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = match[1].trim().replace(/^<|>$/g, '');
    if (!raw || raw.startsWith('#') || /^(?:https?:|mailto:|data:)/i.test(raw)) continue;
    const withoutFragment = raw.split('#', 1)[0];
    if (!withoutFragment) continue;
    const target = resolve(dirname(markdownFile), decodeURIComponent(withoutFragment));
    if (!(await exists(target))) fail(`Broken Markdown link ${raw} in ${markdownFile.replace(root, '.')}`);
  }
}

if (packageLock.version !== packageJson.version || packageLock.packages?.['']?.version !== packageJson.version) {
  fail(`package-lock version does not match package.json ${packageJson.version}`);
}
if (!citation.includes(`version: ${packageJson.version}`)) fail(`CITATION.cff does not contain version ${packageJson.version}`);
if (!publicHtml.includes(`v${packageJson.version}`)) fail(`index.html does not display package version ${packageJson.version}`);
const numericalTestCount = matches(testsTs, /\n\s*name: '[^']+',/g).length;
if (!readme.includes(`自動試験は${numericalTestCount}件`)) fail(`README.md does not report the current ${numericalTestCount}-test suite.`);
if (!validationDocument.includes(`**${numericalTestCount}件**`)) fail(`docs/VALIDATION.md does not report the current ${numericalTestCount}-test suite.`);
if (!distHtml.includes('data-engine="mesh"')) fail('Moving-mesh engine tab is missing from the built application.');
if (!distHtml.includes('SIMULATION GUIDE') || !distHtml.includes('scenarioGuideContent')) fail('Scenario-guide UI is missing.');
if (!distHtml.includes('研究用途の高精度計算コードではありません')) fail('Scientific-scope warning is missing from the public page.');

const guideModule = await import(`${pathToFileURL(resolve(distDir, 'src/education/scenarioGuides.js')).href}?validation=${Date.now()}`);
const guides = guideModule.SCENARIO_GUIDES;
const configModule = await import(`${pathToFileURL(resolve(distDir, 'src/core/config.js')).href}?validation=${Date.now()}`);
const expectedGuideCount = configModule.N_BODY_SCENARIOS.length + configModule.SPH_SCENARIOS.length + configModule.MESH_SCENARIOS.length;
if (!Array.isArray(guides) || guides.length !== expectedGuideCount) {
  fail(`Expected ${expectedGuideCount} built scenario guides, got ${guides?.length ?? 'none'}`);
}
const guideKeys = guides.map((guide) => `${guide.engine}/${guide.scenario}`);
if (new Set(guideKeys).size !== guideKeys.length) fail('Built scenario-guide keys are not unique.');
const scenarioGuideDocument = await readFile(resolve(root, 'docs/SCENARIO_GUIDE.md'), 'utf8');
for (const guide of guides) {
  if (!scenarioGuideDocument.includes(guide.title)) fail(`Generated scenario guide is missing: ${guide.title}`);
  if (!Array.isArray(guide.foundations) || guide.foundations.length < 3) fail(`Scenario guide lacks foundations: ${guide.title}`);
  if (!Array.isArray(guide.limitations) || guide.limitations.length < 2) fail(`Scenario guide lacks limitations: ${guide.title}`);
}
if (!scenarioGuideDocument.includes('宇宙論的重力多体系計算')) fail('Requested cosmology title is missing from the generated scenario guide.');

for (const required of [
  'STUDENT_GUIDE.md', 'INSTRUCTOR_GUIDE.md', 'NUMERICAL_METHODS.md', 'PHYSICAL_QUANTITIES.md',
  'SCIENTIFIC_SCOPE.md', 'ARCHITECTURE.md', 'VALIDATION.md', 'REFERENCES.md', 'RELEASE_CHECKLIST.md',
  'SCENARIO_GUIDE.md', 'INDEX.md',
]) {
  if (!(await exists(resolve(root, 'docs', required)))) fail(`Required documentation is missing: docs/${required}`);
  if (!(await exists(resolve(distDir, 'docs', required)))) fail(`Built documentation is missing: dist/docs/${required}`);
}


const publicFacingDocuments = [
  resolve(root, 'README.md'),
  resolve(root, 'docs/STUDENT_GUIDE.md'),
  resolve(root, 'docs/INSTRUCTOR_GUIDE.md'),
  resolve(root, 'docs/SCENARIO_GUIDE.md'),
  resolve(root, 'docs/NUMERICAL_METHODS.md'),
  resolve(root, 'docs/PHYSICAL_QUANTITIES.md'),
  resolve(root, 'docs/SCIENTIFIC_SCOPE.md'),
  resolve(root, 'docs/LECTURE_IDEAS.md'),
];
const internalNarrativePhrases = [
  'v1.0.1の主要変更',
  'Guided Lab',
  '旧称',
  '改称しました',
  '廃止しました',
  'typed catalogue',
  'engine / scenario',
];
for (const document of publicFacingDocuments) {
  const content = await readFile(document, 'utf8');
  for (const phrase of internalNarrativePhrases) {
    if (content.includes(phrase)) {
      fail(`Public-facing documentation contains internal release narrative "${phrase}" in ${document.replace(root, '.')}`);
    }
  }
}
if (!readme.includes('## すぐに試す') || !readme.includes('## 基本的な使い方')) {
  fail('README.md is missing the task-oriented getting-started structure.');
}

for (const required of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CITATION.cff', 'SECURITY.md', 'CONTRIBUTING.md']) {
  if (!(await exists(resolve(distDir, required)))) fail(`Built top-level release file is missing: dist/${required}`);
}

console.log(`Static contract validation passed: ${ids.length} unique IDs, ${new Set(requiredIds).size} JS bindings, ${numericalTestCount} numerical tests, ${guides.length} scenario guides, complete ESM graph, metadata, generated scenario documentation and Markdown links.`);
