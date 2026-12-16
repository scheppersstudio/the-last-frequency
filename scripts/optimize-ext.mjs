// node scripts/optimize-ext.mjs [pine_01 car_cadillac ...]
// Free Sketchfab models used by the forest and the held items:
// public/assets/models/ext/<name>.glb -> public/assets/models/<name>.glb
// Same pipeline as optimize.mjs (gltf-transform optimize: meshopt geometry, WebP textures ≤1024 px),
// then a budgeted meshopt simplify only if a file is over its triangle cap (trees ≤30k).
// Trees: every alpha (leaf) primitive is moved onto the dominant leaf material and every opaque one
// onto the dominant bark material (what the game draws anyway), then unused textures are pruned
// (conifer_01 drops 6 of its 7 leaf textures: less to download and decode at load).
// The facility models in ext/ (scifi_lab, scifi_corridor, reactor_core_ext) are not touched here.
import { statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const root = resolve(import.meta.dirname, '..');
const src = resolve(root, 'public/assets/models/ext');
const out = resolve(root, 'public/assets/models');
const CAPS = {
  pine_01: 30000, spruce_01: 30000, conifer_01: 30000, dead_tree_01: 30000, dead_pine_01: 30000,
  stump_01: 8000, fallen_spruce: 14000, car_cadillac: 16000, cabin_wood: 10000, tower: 16000,
  gun_emitter: 9000, radio_prc152: 4000, flashlight: 2000, military_crate: 4000,
};
const TREES = new Set(['pine_01', 'spruce_01', 'conifer_01', 'dead_tree_01', 'dead_pine_01']);
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CAPS);

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const tris = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
const cli = resolve(root, 'node_modules/@gltf-transform/cli/bin/cli.js');

let failed = 0;
for (const name of names) {
  const input = join(src, `${name}.glb`), output = join(out, `${name}.glb`);
  const res = spawnSync(process.execPath, [cli, 'optimize', input, output, '--compress', 'meshopt',
    '--texture-compress', 'webp', '--texture-size', '1024', '--simplify', 'false'], { stdio: 'pipe' });
  if (res.status !== 0) {
    failed++;
    console.error(`[optimize-ext] FAILED ${name}\n${res.stderr}`);
    continue;
  }
  const doc = await io.read(output);
  if (TREES.has(name)) {
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
    const count = (p) => (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
    for (const alpha of [true, false]) {
      const group = prims.filter((p) => (p.getMaterial()?.getAlphaMode() !== 'OPAQUE') === alpha);
      const byMat = new Map();
      for (const p of group) byMat.set(p.getMaterial(), (byMat.get(p.getMaterial()) ?? 0) + count(p));
      const main = [...byMat].sort((a, b) => b[1] - a[1])[0]?.[0];
      for (const p of group) p.setMaterial(main);
    }
    await doc.transform(prune());
  }
  const before = Math.round(tris(doc)), cap = CAPS[name] ?? 4000;
  if (before > cap) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: cap / before, error: 0.01 }));
  if (before > cap || TREES.has(name)) await io.write(output, doc);
  const kb = (p) => (statSync(p).size / 1024).toFixed(0);
  console.log(`[optimize-ext] ${name}: ${before}${before > cap ? ` -> ${Math.round(tris(doc))}` : ''} tris (cap ${cap}), ${kb(input)} KB -> ${kb(output)} KB`);
}
process.exit(failed ? 1 : 0);
