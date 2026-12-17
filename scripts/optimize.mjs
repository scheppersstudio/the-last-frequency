// npm run optimize   [-- radio.glb pine_01 ...] [--force]
// One pipeline for every source model:
//   public/assets/models/raw/*.glb  (Tripo / generated)      ─┐
//   public/assets/models/ext/*.glb  (free Sketchfab, CREDITS) ─┴─> public/assets/models/*.glb (runtime folder)
// The game only loads public/assets/models/*.glb; raw/ and ext/ are excluded from the manifest and dist/.
//  1. gltf-transform optimize: meshopt geometry, textures ≤1024 px (less for big environments) as WebP
//     (its own error-based simplify is off; step 3 does a budgeted one).
//  2. Trees (ext): every alpha (leaf) primitive goes onto the dominant leaf material and every opaque one
//     onto the dominant bark material, unused textures pruned.
//  3. Budgeted simplify (meshoptimizer) towards a per-asset triangle target; skinned meshes never go
//     below 8k. LODS adds simplified copies (scifi_lab_lod1.glb) with the same node layout.
//  4. Merges raw/ASSETS-BATCH*.md tables into CREDITS.md (scripts/credits.mjs).
// Outputs newer than their source are skipped unless --force (or the file is named).
// OPT_RAW / OPT_OUT env vars override the folders (one source folder; used for testing the pipeline).
import { readdirSync, mkdirSync, statSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { mergeBatchCredits } from './credits.mjs';

const root = resolve(import.meta.dirname, '..');
const models = resolve(root, 'public/assets/models');
const SOURCES = process.env.OPT_RAW ? [resolve(process.env.OPT_RAW)] : [join(models, 'raw'), join(models, 'ext')];
const outDir = process.env.OPT_OUT ? resolve(process.env.OPT_OUT) : models;
mkdirSync(outDir, { recursive: true });

/** Triangle targets by file name (first match wins). */
const TARGETS = [
  // free Sketchfab models (ext/)
  [/^(pine_01|spruce_01|conifer_01|dead_tree_01|dead_pine_01)\b/i, 30000],
  [/^stump_01/i, 8000],
  [/^fallen_spruce/i, 14000],
  [/^car_cadillac/i, 16000],
  [/^cabin_wood/i, 10000],
  [/^tower/i, 16000],
  [/^gun_emitter/i, 9000],
  [/^gun_cannon/i, 9000],
  [/^radio_prc152/i, 4000],
  [/^military_crate/i, 4000],
  [/^flashlight/i, 2000],
  [/^scifi_lab_lod1/i, 12000],
  [/^scifi_lab/i, 42000],
  [/^scifi_corridor/i, 14000],
  [/^reactor_core_ext/i, 16000],
  // Tripo / generated (raw/)
  [/^arm_glove/i, 4000],
  [/^(radio|handheld_radio)/i, 3000],
  [/^emitter/i, 3000],
  [/^car/i, 5000],
  [/^tree_dead/i, 5000],
  [/^rock/i, 2000],
  [/^cabin/i, 8000],
  [/^(echo|listener|brute|crawler|lost|mara|character|elias)/i, 10000],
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
const TREES = /^(pine_01|spruce_01|conifer_01|dead_tree_01|dead_pine_01)\.glb$/i;
const texSizeFor = (file) => TEX_SIZES.find(([re]) => re.test(file))?.[1] ?? 1024;
const DEFAULT_TARGET = 4000; // any other prop
const SKINNED_FLOOR = 8000;
const targetFor = (file) => TARGETS.find(([re]) => re.test(file))?.[1] ?? DEFAULT_TARGET;

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--')).map((a) => (a.toLowerCase().endsWith('.glb') ? a : `${a}.glb`));

/** file -> source path (ext/ wins over raw/ on a name clash, with a warning). */
const jobs = new Map();
for (const dir of SOURCES) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir)) {
    if (!f.toLowerCase().endsWith('.glb') || (only.length && !only.includes(f))) continue;
    if (jobs.has(f)) console.warn(`[optimize] ${f} exists in two source folders; using ${dir}`);
    jobs.set(f, join(dir, f));
  }
}

const cli = resolve(root, 'node_modules/@gltf-transform/cli/bin/cli.js');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const primTris = (p) => (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3;

function countTriangles(doc) {
  let tris = 0;
  let skinned = false;
  const skinnedMeshes = new Set();
  for (const node of doc.getRoot().listNodes()) if (node.getSkin() && node.getMesh()) skinnedMeshes.add(node.getMesh());
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue; // TRIANGLES only
      tris += primTris(prim);
      if (skinnedMeshes.has(mesh) || prim.getAttribute('JOINTS_0')) skinned = true;
    }
  }
  return { tris: Math.round(tris), skinned };
}

/** Trees: one leaf material + one bark material (what the game draws anyway), prune the rest. */
async function mergeTreeMaterials(doc) {
  const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
  for (const alpha of [true, false]) {
    const group = prims.filter((p) => (p.getMaterial()?.getAlphaMode() !== 'OPAQUE') === alpha);
    const byMat = new Map();
    for (const p of group) byMat.set(p.getMaterial(), (byMat.get(p.getMaterial()) ?? 0) + primTris(p));
    const main = [...byMat].sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const p of group) p.setMaterial(main);
  }
  await doc.transform(prune());
}

async function postProcess(path, file) {
  const doc = await io.read(path);
  let dirty = false;
  if (TREES.test(file)) {
    await mergeTreeMaterials(doc);
    dirty = true;
  }
  const before = countTriangles(doc);
  const target = before.skinned ? Math.max(SKINNED_FLOOR, targetFor(file)) : targetFor(file);
  let now = before.tris;
  if (before.tris > target) {
    // Vertex ratio ≈ triangle ratio; one corrective pass if the first lands too high.
    let ratio = target / before.tris;
    for (let pass = 0; pass < 2 && now > target * 1.1; pass++) {
      await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: pass ? 0.05 : 0.01, lockBorder: false }));
      now = countTriangles(doc).tris;
      ratio = Math.min(1, ratio * (target / now));
    }
    dirty = true;
  }
  if (dirty) await io.write(path, doc);
  console.log(`[optimize] ${file}: ${before.tris}${now !== before.tris ? ` -> ${now}` : ''} tris (target ${target}${before.skinned ? ', skinned' : ''})`);
}

const kb = (p) => (statSync(p).size / 1024).toFixed(0);
const upToDate = (input, output) => existsSync(output) && statSync(output).mtimeMs >= statSync(input).mtimeMs;

let failed = 0;
let skipped = 0;
if (jobs.size === 0) console.log(`[optimize] no .glb files in ${SOURCES.join(', ')}`);
for (const [file, input] of jobs) {
  const output = join(outDir, file);
  if (!force && !only.length && upToDate(input, output)) {
    skipped++;
    continue;
  }
  const cmd = [cli, 'optimize', input, output, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(texSizeFor(file)), '--simplify', 'false'];
  console.log(`[optimize] ${file}`);
  const res = spawnSync(process.execPath, cmd, { stdio: 'pipe' });
  if (res.status !== 0) {
    failed++;
    console.error(`[optimize] FAILED: ${file}\n${res.stderr}`);
    continue;
  }
  try {
    await postProcess(output, file);
  } catch (err) {
    failed++;
    console.error(`[optimize] post-process FAILED: ${file}: ${err.message}`);
  }
  for (const lod of LODS[file] ?? []) {
    const lodPath = join(outDir, lod);
    copyFileSync(output, lodPath);
    try {
      await postProcess(lodPath, lod);
    } catch (err) {
      failed++;
      console.error(`[optimize] LOD FAILED: ${lod}: ${err.message}`);
    }
  }
  console.log(`[optimize] ${file}: ${kb(input)} KB -> ${kb(output)} KB`);
}
if (skipped) console.log(`[optimize] ${skipped} up-to-date file(s) skipped (--force to redo)`);

if (!process.env.OPT_OUT) mergeBatchCredits(join(models, 'raw'), resolve(root, 'CREDITS.md'));
process.exit(failed ? 1 : 0);
