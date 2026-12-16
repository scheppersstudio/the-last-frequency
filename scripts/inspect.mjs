// node scripts/inspect.mjs <file.glb ...>  — prints meshes, materials, bounds, clips, textures
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const r = doc.getRoot();
  const scene = r.listScenes()[0];
  const b = getBounds(scene);
  const size = b.max.map((v, i) => (v - b.min[i]).toFixed(2));
  console.log(f.split('/').pop(), 'meshes', r.listMeshes().length, 'prims', r.listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0), 'mats', r.listMaterials().length, 'size', size.join('x'),
    'anims', r.listAnimations().map((a) => a.getName()).join(','), 'nodes', r.listNodes().length,
    'tex', r.listTextures().map(t => t.getSize()?.join('x')).join(','));
}
