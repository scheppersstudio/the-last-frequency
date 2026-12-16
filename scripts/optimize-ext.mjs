// Kept for old habits: `node scripts/optimize-ext.mjs [pine_01 ...]` now runs the unified pipeline
// (scripts/optimize.mjs handles models/raw AND models/ext). Without names it re-optimises everything.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const names = process.argv.slice(2);
const res = spawnSync(process.execPath, [resolve(import.meta.dirname, 'optimize.mjs'), ...(names.length ? names : ['--force'])], { stdio: 'inherit' });
process.exit(res.status ?? 1);
