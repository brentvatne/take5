// Downloads Sequential's Take 5 User's Guide and extracts its text for check-help.ts.
// The PDF and text stay out of git (Sequential's copyright), like Fixtures/Factory.
// Usage: bun fetch-manual.ts   (needs pdftotext from poppler: brew install poppler)
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const url = 'https://sequential.com/wp-content/uploads/2026/01/Take-5-Users-Guide-v2_3.pdf';
const dir = resolve(import.meta.dir, '.manual');
const pdf = resolve(dir, 'guide.pdf');
const text = resolve(dir, 'guide-flow.txt');

await mkdir(dir, { recursive: true });
console.log(`Downloading ${url}`);
const response = await fetch(url);
if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
await Bun.write(pdf, await response.arrayBuffer());

console.log(`Extracting text to ${text}`);
const extract = Bun.spawnSync(['pdftotext', pdf, text], { stderr: 'inherit' });
if (extract.exitCode !== 0) throw new Error(`pdftotext exited with ${extract.exitCode}`);
console.log('Done. Run: bun check-help.ts');
