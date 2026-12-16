// node scripts/rename-clips.mjs <file.glb> Name1 Name2 ...
// Renames the glTF animations of a GLB in order (Tripo exports use default names).
// With only a file argument it just lists the clips. Reads/writes meshopt-compressed GLBs.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [file, ...names] = process.argv.slice(2);
if (!file) { console.error('usage: rename-clips.mjs <file.glb> [names...]'); process.exit(1); }
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file);
const anims = doc.getRoot().listAnimations();
const fmt = (a) => `${a.getName()} (${a.listChannels().length} ch)`;
console.log('before:', anims.map(fmt).join(' | '));
if (names.length) {
  if (names.length !== anims.length) { console.error(`expected ${anims.length} names, got ${names.length}`); process.exit(1); }
  anims.forEach((a, i) => a.setName(names[i]));
  await io.write(file, doc);
  console.log('after: ', doc.getRoot().listAnimations().map(fmt).join(' | '));
}
