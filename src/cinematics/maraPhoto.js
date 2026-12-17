import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { normalizeObject } from '../core/normalize.js';
import { fixClipUnits } from '../enemies/Echo.js';

/**
 * C2: the photo of Mara clipped to the car's sun visor. Rendered once from mara.glb (warm key,
 * head and shoulders, Idle pose) into a canvas, then printed as a faded, creased snapshot with
 * "MARA — 2045" written on the border. Until it is ready (or without the model) a blank print shows.
 */
const W = 360;
const H = 440;

export function photoTexture() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  printBorder(c.getContext('2d'), null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let pending = null;
/** Renders the portrait into tex (once). Safe to call repeatedly; never throws. */
export function developPhoto(game, tex) {
  pending ??= (async () => {
    try {
      const gltf = await game.loader.tryGLB('assets/models/mara.glb');
      if (!gltf) return;
      const pixels = portrait(game.renderer.renderer, gltf);
      printBorder(tex.image.getContext('2d'), pixels);
      tex.needsUpdate = true;
    } catch (e) {
      console.warn('[photo] portrait skipped:', e?.message);
    }
  })();
  return pending;
}

const PW = 300;
const PH = 330;

function portrait(renderer, gltf) {
  fixClipUnits(gltf);
  const model = cloneSkinned(gltf.scene);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x6d6a5c);
  const meshes = [];
  model.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  const visual = normalizeObject(model, { height: 1 }, 1.65);
  visual.rotation.y = -Math.PI / 2 + 0.35; // Tripo bipeds face +X; a little three-quarter
  scene.add(visual);
  const idle = gltf.animations.find((cl) => /idle/i.test(cl.name));
  if (idle) {
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(idle).play();
    mixer.update(0.8);
  }
  scene.updateMatrixWorld(true);
  for (const m of meshes) m.skeleton.update();
  // a summer afternoon: warm key from the left, sky fill, a bright edge
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a5440, 1.6));
  const key = new THREE.DirectionalLight(0xffe0b0, 2.6);
  key.position.set(-2, 2.5, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 1.2);
  rim.position.set(2, 2, -2);
  scene.add(rim);
  const cam = new THREE.PerspectiveCamera(24, PW / PH, 0.1, 20);
  cam.position.set(0.15, 1.52, 1.75);
  cam.lookAt(0, 1.43, 0);

  const target = new THREE.WebGLRenderTarget(PW, PH, { samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const prev = renderer.getRenderTarget();
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, cam);
  const buf = new Uint8Array(PW * PH * 4);
  renderer.readRenderTargetPixels(target, 0, 0, PW, PH, buf);
  renderer.setRenderTarget(prev);
  renderer.toneMapping = tone;
  target.dispose();
  // flip (GL rows are bottom-up)
  const img = new ImageData(PW, PH);
  for (let y = 0; y < PH; y++) img.data.set(buf.subarray((PH - 1 - y) * PW * 4, (PH - y) * PW * 4), y * PW * 4);
  return img;
}

/** White border, faded colours, a crease and a corner bent back, handwriting on the bottom. */
function printBorder(g, pixels) {
  g.fillStyle = '#e9e2cf';
  g.fillRect(0, 0, W, H);
  const x0 = 30;
  const y0 = 28;
  if (pixels) {
    const tmp = document.createElement('canvas');
    tmp.width = PW;
    tmp.height = PH;
    tmp.getContext('2d').putImageData(pixels, 0, 0);
    g.filter = 'sepia(0.35) saturate(0.8) contrast(0.92) brightness(1.05)';
    g.drawImage(tmp, x0, y0);
    g.filter = 'none';
  } else {
    g.fillStyle = '#5d5a50';
    g.fillRect(x0, y0, PW, PH);
  }
  // fade towards the edges, like a print kept in the sun
  const v = g.createRadialGradient(x0 + PW / 2, y0 + PH / 2, PH * 0.3, x0 + PW / 2, y0 + PH / 2, PH * 0.75);
  v.addColorStop(0, 'rgba(255,240,210,0)');
  v.addColorStop(1, 'rgba(255,236,200,0.35)');
  g.fillStyle = v;
  g.fillRect(x0, y0, PW, PH);
  // crease across one corner
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x0, y0 + PH * 0.72);
  g.lineTo(x0 + PW * 0.42, y0 + PH);
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.moveTo(x0 + 2, y0 + PH * 0.72 + 2);
  g.lineTo(x0 + PW * 0.42 + 2, y0 + PH + 2);
  g.stroke();
  // handwriting
  g.fillStyle = '#2b3550';
  g.font = 'italic 34px "Segoe Script", "Bradley Hand", cursive';
  g.textAlign = 'center';
  g.fillText('Mara — 2045', W / 2, H - 28);
  // grime
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(90,70,40,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}
