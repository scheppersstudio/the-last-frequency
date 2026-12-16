// npm run optimize
// public/assets/models/raw/*.glb -> public/assets/models/*.glb
// meshopt geometry compression, textures resized to max 1024 and re-encoded as WebP.
import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const rawDir = resolve(root, 'public/assets/models/raw');
const outDir = resolve(root, 'public/assets/models');
mkdirSync(outDir, { recursive: true });

const only = process.argv.slice(2); // optional: npm run optimize -- radio.glb
const files = readdirSync(rawDir)
  .filter((f) => f.toLowerCase().endsWith('.glb'))
  .filter((f) => only.length === 0 || only.includes(f));

if (files.length === 0) {
  console.log('[optimize] no .glb files in public/assets/models/raw/');
  process.exit(0);
}

const cli = resolve(root, 'node_modules/@gltf-transform/cli/bin/cli.js');
let failed = 0;
for (const file of files) {
  const input = join(rawDir, file);
  const output = join(outDir, file);
  const args = [
    cli, 'optimize', input, output,
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', '1024',
  ];
  console.log(`[optimize] ${file}`);
  const res = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (res.status !== 0) {
    failed++;
    console.error(`[optimize] FAILED: ${file}`);
    continue;
  }
  const kb = (p) => (statSync(p).size / 1024).toFixed(0);
  console.log(`[optimize] ${file}: ${kb(input)} KB -> ${kb(output)} KB`);
}
process.exit(failed ? 1 : 0);
