import { Uniform } from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

const frag = /* glsl */ `
uniform float uLevel;
uniform float uTime;
uniform float uInterf;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // occasional horizontal glitch band
  float band = step(0.985 - uInterf * 0.12, hash(vec2(floor(uv.y * 40.0), floor(uTime * 12.0))));
  vec2 st = uv + vec2(band * 0.006 * uLevel, 0.0);
  float off = (0.0018 + 0.0022 * length(uv - 0.5)) * uLevel;
  vec3 c;
  c.r = texture2D(inputBuffer, st + vec2(off, 0.0)).r;
  c.g = texture2D(inputBuffer, st).g;
  c.b = texture2D(inputBuffer, st - vec2(off, 0.0)).b;

  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 tint = vec3(0.62, 0.86, 1.0) * (pow(l, 0.85) * 1.5 + 0.035);
  c = mix(c, tint, 0.82 * uLevel);

  float scan = 0.88 + 0.12 * sin(gl_FragCoord.y * 1.9 + uTime * 6.0);
  float roll = 0.96 + 0.04 * sin(uv.y * 9.0 - uTime * 2.3);
  c *= mix(1.0, scan * roll, uLevel);
  c += (hash(uv * 512.0 + uTime) - 0.5) * (0.03 + uInterf * 0.12) * uLevel;

  // edge glow
  vec2 e = abs(uv - 0.5) * 2.0;
  float edge = smoothstep(0.82, 1.0, max(e.x, e.y));
  c += vec3(0.25, 0.55, 0.85) * edge * 0.22 * uLevel;

  outputColor = vec4(c, inputColor.a);
}`;

/** Blue-white radio-scanner look: tint, scanlines, chromatic offset, glitch bands. */
export class ScannerEffect extends Effect {
  constructor() {
    super('ScannerEffect', frag, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['uLevel', new Uniform(0)], ['uTime', new Uniform(0)], ['uInterf', new Uniform(0)]]),
    });
  }

  get level() {
    return this.uniforms.get('uLevel').value;
  }

  set level(v) {
    this.uniforms.get('uLevel').value = v;
  }

  set interference(v) {
    this.uniforms.get('uInterf').value = v;
  }

  update(renderer, inputBuffer, dt) {
    this.uniforms.get('uTime').value += dt ?? 0.016;
  }
}
