// npm run optimize   [-- radio.glb car.glb ...]
// public/assets/models/raw/*.glb -> public/assets/models/*.glb
//  1. gltf-transform optimize: meshopt geometry compression, textures ≤1024 px as WebP
//     (its own error-based simplify is off; step 2 does a budgeted one).
//  2. Budgeted simplify (meshoptimizer) towards a per-asset triangle target:
//     ratio = target / current, skipped when already under. Skinned meshes never go below 8k.
//     LODS adds simplified copies (scifi_lab_lod1.glb) with the same node layout.
//  3. Merges raw/ASSETS-BATCH*.md tables into CREDITS.md (scripts/credits.mjs).
// OPT_RAW / OPT_OUT env vars override the folders (used for testing the pipeline).
import { readdirSync, mkdirSync, statSync, copyFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { mergeBatchCredits } from './credits.mjs';

const root = resolve(import.meta.dirname, '..');
const rawDir = process.env.OPT_RAW ? resolve(process.env.OPT_RAW) : resolve(root, 'public/assets/models/raw');
const outDir = process.env.OPT_OUT ? resolve(process.env.OPT_OUT) : resolve(root, 'public/assets/models');
mkdirSync(outDir, { recursive: true });

/** Triangle targets by file name (first match wins). */
const TARGETS = [
  // free Sketchfab environment pieces (models/ext): OPT_RAW=public/assets/models/ext
  [/^scifi_lab_lod1/i, 12000],
  [/^scifi_lab/i, 42000],
  [/^scifi_corridor/i, 14000],
  [/^reactor_core_ext/i, 16000],
  [/^(radio|handheld_radio)/i, 3000],
  [/^emitter/i, 3000],
  [/^car/i, 5000],
  [/^tree_dead/i, 5000],
  [/^rock/i, 2000],
  [/^cabin/i, 8000],
  [/^(echo|listener|lost|mara|character|elias)/i, 10000],
  [/^(facility|reactor|prop)/i, 4000],
  [/^(access_card|warning_sign)/i, 600],
  [/^(cable_bundle|pipes|server_rack|containment_tube|lab_table|terminal)/i, 2500],
  [/^(generator|freq_console|door_security|machinery_hanging|control_panel)/i, 4000],
];
/** Max texture size by file name (default 1024). Big multi-material environments get less. */
const TEX_SIZES = [
  [/^scifi_lab/i, 512],
  [/^(scifi_corridor|reactor_core_ext)/i, 512],
];
/** Extra lower-detail copies written next to an optimised file (same mesh/node layout). */
const LODS = { 'scifi_lab.glb': ['scifi_lab_lod1.glb'] };
const texSizeFor = (file) => TEX_SIZES.find(([re]) => re.test(file))?.[1] ?? 1024;
const DEFAULT_TARGET = 4000; // any other prop
const SKINNED_FLOOR = 8000;
const targetFor = (file) => TARGETS.find(([re]) => re.test(file))?.[1] ?? DEFAULT_TARGET;

const only = process.argv.slice(2);
const files = readdirSync(rawDir)
  .filter((f) => f.toLowerCase().endsWith('.glb'))
  .filter((f) => only.length === 0 || only.includes(f));

const cli = resolve(root, 'node_modules/@gltf-transform/cli/bin/cli.js');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

function countTriangles(doc) {
  let tris = 0;
  let skinned = false;
  const skinnedMeshes = new Set();
  for (const node of doc.getRoot().listNodes()) if (node.getSkin() && node.getMesh()) skinnedMeshes.add(node.getMesh());
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue; // TRIANGLES only
      const n = prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION')?.getCount() ?? 0;
      tris += n / 3;
      if (skinnedMeshes.has(mesh) || prim.getAttribute('JOINTS_0')) skinned = true;
    }
  }
  return { tris: Math.round(tris), skinned };
}

async function budgetSimplify(path, file) {
  const doc = await io.read(path);
  const before = countTriangles(doc);
  const target = before.skinned ? Math.max(SKINNED_FLOOR, targetFor(file)) : targetFor(file);
  if (before.tris <= target) {
    console.log(`[optimize] ${file}: ${before.tris} tris (target ${target}) — no simplify`);
    return;
  }
  // Vertex ratio ≈ triangle ratio; one corrective pass if the first lands too high.
  let ratio = target / before.tris;
  let now = before.tris;
  for (let pass = 0; pass < 2 && now > target * 1.1; pass++) {
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: pass ? 0.05 : 0.01, lockBorder: false }));
    now = countTriangles(doc).tris;
    ratio = Math.min(1, ratio * (target / now));
  }
  await io.write(path, doc);
  console.log(`[optimize] ${file}: ${before.tris} -> ${now} tris (target ${target}${before.skinned ? ', skinned' : ''})`);
}

let failed = 0;
if (files.length === 0) console.log(`[optimize] no .glb files in ${rawDir}`);
for (const file of files) {
  const input = join(rawDir, file);
  const output = join(outDir, file);
  const args = [cli, 'optimize', input, output, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(texSizeFor(file)), '--simplify', 'false'];
  console.log(`[optimize] ${file}`);
  const res = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (res.status !== 0) {
    failed++;
    console.error(`[optimize] FAILED: ${file}`);
    continue;
  }
  try {
    await budgetSimplify(output, file);
  } catch (err) {
    failed++;
    console.error(`[optimize] simplify FAILED: ${file}: ${err.message}`);
  }
  for (const lod of LODS[file] ?? []) {
    const lodPath = join(outDir, lod);
    copyFileSync(output, lodPath);
    try {
      await budgetSimplify(lodPath, lod);
    } catch (err) {
      failed++;
      console.error(`[optimize] LOD FAILED: ${lod}: ${err.message}`);
    }
  }
  const kb = (p) => (statSync(p).size / 1024).toFixed(0);
  console.log(`[optimize] ${file}: ${kb(input)} KB -> ${kb(output)} KB`);
}

if (!process.env.OPT_OUT) mergeBatchCredits(rawDir, resolve(root, 'CREDITS.md'));
process.exit(failed ? 1 : 0);
