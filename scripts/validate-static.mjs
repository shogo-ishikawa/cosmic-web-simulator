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
if (!distHtml.includes('GUIDED LAB') || !distHtml.includes('guidedLabSelect')) fail('Guided laboratory UI is missing.');
if (!distHtml.includes('研究用production codeではありません')) fail('Scientific-scope warning is missing from the public page.');

const lessonModule = await import(`${pathToFileURL(resolve(distDir, 'src/education/lessons.js')).href}?validation=${Date.now()}`);
const labs = lessonModule.GUIDED_LABS;
if (!Array.isArray(labs) || labs.length < 15) fail(`Expected at least 15 built guided labs, got ${labs?.length ?? 'none'}`);
const worksheets = await readFile(resolve(root, 'docs/LAB_WORKSHEETS.md'), 'utf8');
const answers = await readFile(resolve(root, 'docs/ANSWER_KEY.md'), 'utf8');
for (const lab of labs) {
  if (!worksheets.includes(lab.title)) fail(`Student worksheet is missing lab: ${lab.title}`);
  if (!answers.includes(lab.title)) fail(`Answer key is missing lab: ${lab.title}`);
}
if (worksheets.includes('解答例')) fail('Student worksheet unexpectedly contains instructor answers.');
if (!answers.includes('模範解答')) fail('Instructor answer key does not contain answers.');

for (const required of [
  'STUDENT_GUIDE.md', 'INSTRUCTOR_GUIDE.md', 'NUMERICAL_METHODS.md', 'PHYSICAL_QUANTITIES.md',
  'SCIENTIFIC_SCOPE.md', 'ARCHITECTURE.md', 'VALIDATION.md', 'REFERENCES.md', 'RELEASE_CHECKLIST.md',
  'LAB_WORKSHEETS.md', 'ANSWER_KEY.md',
]) {
  if (!(await exists(resolve(root, 'docs', required)))) fail(`Required documentation is missing: docs/${required}`);
  if (!(await exists(resolve(distDir, 'docs', required)))) fail(`Built documentation is missing: dist/docs/${required}`);
}

for (const required of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CITATION.cff', 'SECURITY.md', 'CONTRIBUTING.md']) {
  if (!(await exists(resolve(distDir, required)))) fail(`Built top-level release file is missing: dist/${required}`);
}

console.log(`Static contract validation passed: ${ids.length} unique IDs, ${new Set(requiredIds).size} JS bindings, ${numericalTestCount} numerical tests, ${labs.length} guided labs, complete ESM graph, metadata, generated workbooks and Markdown links.`);
