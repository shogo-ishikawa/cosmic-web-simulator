import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dist = resolve(root, 'dist');
await mkdir(dist, { recursive: true });
await cp(resolve(root, 'public'), dist, { recursive: true });
for (const file of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CITATION.cff', 'SECURITY.md', 'CONTRIBUTING.md']) {
  await cp(resolve(root, file), resolve(dist, file));
}
await cp(resolve(root, 'docs'), resolve(dist, 'docs'), { recursive: true });
console.log(`Static files copied to ${dist}`);
