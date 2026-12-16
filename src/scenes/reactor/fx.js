import * as THREE from 'three';

/**
 * Reactor shaders. All additive with HDR colours so the bloom pass (threshold 0.9) picks them up.
 */

/** The energy core: blue-white plasma (animated interference bands + fresnel). uCalm 0..1 → white, steady. */
export function coreMaterial({ halo = false } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: halo ? THREE.BackSide : THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uCalm: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vP = position;
        vec3 p = position * (1.0 + ${halo ? '0.0' : '0.04 * sin(position.y * 6.0 + uTime * 3.0) * sin(position.x * 5.0 - uTime * 2.0)'});
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uPower; uniform float uCalm;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        float fr = pow(1.0 - ndv, 2.0);
        ${halo ? `
        float a = pow(ndv, 3.0) * 0.35;
        gl_FragColor = vec4(vec3(0.25, 0.6, 1.2) * a * uPower, 1.0);` : `
        float n = sin(vP.x * 7.0 + uTime * 2.3) * sin(vP.y * 8.0 - uTime * 1.9) * sin(vP.z * 6.0 + uTime * 1.4);
        float bands = 0.5 + 0.5 * sin(vP.y * 16.0 - uTime * 5.0 + n * 4.0);
        float wild = mix(1.0, 0.25, uCalm);
        vec3 deep = mix(vec3(0.15, 0.45, 1.3), vec3(1.4, 1.5, 1.6), uCalm);
        vec3 hot = mix(vec3(1.2, 1.9, 2.6), vec3(2.6, 2.6, 2.5), uCalm);
        vec3 col = mix(deep, hot, clamp(fr * 0.8 + bands * 0.35 * wild + n * 0.2 * wild, 0.0, 1.0));
        gl_FragColor = vec4(col * (0.9 + fr * 1.8) * uPower, 1.0);`}
      }`,
  });
}

/** Energy beam / column: pulses travelling along the length, bright core of the cylinder. */
export function beamMaterial({ color = new THREE.Color(0.6, 1.5, 3), speed = 2, alpha = 1 } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha }, uColor: { value: color }, uSpeed: { value: speed } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uAlpha; uniform vec3 uColor; uniform float uSpeed;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float pulse = 0.55 + 0.45 * sin(vUv.y * 46.0 - uTime * uSpeed * 9.0);
        gl_FragColor = vec4(uColor * core * pulse * uAlpha, 1.0);
      }`,
  });
}

/** Translucent energy wall (scan lines + hex-ish shimmer). uAlpha fades it out. */
export function barrierMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        vec2 g = vUv * vec2(9.0, 11.0);
        vec2 f = abs(fract(g + vec2(0.5 * step(1.0, mod(floor(g.y), 2.0)), 0.0)) - 0.5);
        float cell = smoothstep(0.42, 0.5, max(f.x, f.y));
        float scan = 0.5 + 0.5 * sin(vUv.y * 60.0 - uTime * 4.0);
        float edge = smoothstep(0.35, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.4, 0.5, abs(vUv.y - 0.5));
        float a = (0.03 + cell * 0.16 + scan * 0.03 + edge * 0.28) * (0.85 + 0.15 * sin(uTime * 13.0));
        gl_FragColor = vec4(vec3(0.25, 0.65, 1.4) * a * uAlpha, 1.0);
      }`,
  });
}

/** Memory fragments: each names who is speaking. */
const FRAGMENTS = [
  ['MEMORY 0419', 'MARA (AGE 9): DAD, CAN YOU HEAR ME? OVER.'],
  ['MEMORY 1172', 'VOLUNTEER 07: I CAN HEAR MY MOTHER SINGING.'],
  ['MEMORY 0003', 'DR. KESSLER: IT ANSWERS WHEN WE LISTEN.'],
  ['MEMORY 2210', 'ELIAS: TOWER FOUR. ANYONE ON THIS BAND?'],
  ['MEMORY ????', 'UNKNOWN: WE WERE ONLY LISTENING.'],
  ['MEMORY 3001', 'MARA: I CHOSE TO STAY CONNECTED.'],
];

function fragmentAtlas() {
  const W = 1024;
  const CH = 170;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, 512);
  FRAGMENTS.forEach(([head, text], i) => {
    const x = (i % 2) * 512;
    const y = Math.floor(i / 2) * CH;
    g.strokeStyle = 'rgba(150, 215, 255, 0.9)';
    g.lineWidth = 3;
    g.strokeRect(x + 8, y + 8, 496, CH - 16);
    g.fillStyle = 'rgba(60, 140, 220, 0.18)';
    g.fillRect(x + 8, y + 8, 496, CH - 16);
    g.fillStyle = 'rgba(160, 220, 255, 0.95)';
    g.font = '600 22px Rajdhani, sans-serif';
    g.fillText(head, x + 24, y + 40);
    g.fillStyle = '#eaf6ff';
    g.font = '700 30px Rajdhani, sans-serif';
    // two-line wrap
    const words = text.split(' ');
    let line = '';
    let ly = y + 86;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (g.measureText(test).width > 460) {
        g.fillText(line, x + 24, ly);
        line = w;
        ly += 34;
      } else line = test;
    }
    g.fillText(line, x + 24, ly);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Floating holographic memory panels around the core (one instanced draw). They bob, turn to the
 * camera and flicker. update(t, camera, rise): rise > 0 lifts them away (ending B).
 */
export function buildFragments(rand) {
  const n = FRAGMENTS.length;
  const geo = new THREE.PlaneGeometry(1.5, 0.5);
  const cells = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    cells[i * 2] = (i % 2) * 0.5;
    cells[i * 2 + 1] = 1 - (Math.floor(i / 2) + 1) * (170 / 512);
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uMap: { value: fragmentAtlas() }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec2 aCell;
      varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = aCell + uv * vec2(0.5, 170.0 / 512.0);
        vSeed = aCell.x * 7.0 + aCell.y * 13.0;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime;
      varying vec2 vUv; varying float vSeed;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        float scan = 0.7 + 0.3 * step(0.5, fract(vUv.y * 180.0 - uTime * 2.0));
        float flick = 0.75 + 0.25 * sin(uTime * 23.0 + vSeed * 10.0) * sin(uTime * 7.0 + vSeed);
        float drop = step(0.93, fract(sin(floor(uTime * 5.0) + vSeed) * 437.5)) * 0.8;
        gl_FragColor = vec4(c.rgb * vec3(0.55, 0.85, 1.25) * c.a * scan * flick * (1.0 - drop) * 1.4, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const items = FRAGMENTS.map((_, i) => ({
    a: (i / n) * Math.PI * 2 + rand() * 0.5, r: 7.2 + rand() * 3.2, y: 2.2 + rand() * 3.2, s: 0.05 + rand() * 0.05, ph: rand() * 6,
  }));
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const e = new THREE.Euler();
  return {
    mesh,
    update(t, camera, rise = 0) {
      mat.uniforms.uTime.value = t;
      items.forEach((it, i) => {
        const a = it.a + t * it.s;
        p.set(Math.sin(a) * it.r, it.y + Math.sin(t * 0.6 + it.ph) * 0.25 + rise * rise * 0.12, Math.cos(a) * it.r);
        e.set(0, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), Math.sin(t * 0.4 + it.ph) * 0.05);
        q.setFromEuler(e);
        mesh.setMatrixAt(i, m.compose(p, q, s));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
