import { Uniform } from 'three';
import { Effect, EffectAttribute } from 'postprocessing';

const frag = /* glsl */ `
uniform float uLevel;
uniform float uTime;
uniform float uInterf;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // occasional horizontal glitch band (scanner only)
  float band = step(0.985 - uInterf * 0.12, hash(vec2(floor(uv.y * 40.0), floor(uTime * 12.0))));
  vec2 st = uv + vec2(band * 0.004 * uLevel, 0.0);

  // Chromatic aberration only towards the screen edges (always on, light), more while scanning.
  vec2 dc = uv - 0.5;
  float edgeK = smoothstep(0.25, 0.75, length(dc));
  vec2 off = dc * (0.0035 * edgeK + 0.0016 * uLevel);
  vec3 c;
  c.r = texture2D(inputBuffer, st + off).r;
  c.g = texture2D(inputBuffer, st).g;
  c.b = texture2D(inputBuffer, st - off).b;

  // Colour grade (linear, after tone mapping): teal shadows, slightly warm highlights, contrast.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float sh = 1.0 - smoothstep(0.0, 0.3, l);
  float hi = smoothstep(0.25, 0.9, l);
  c *= mix(vec3(1.0), vec3(0.84, 1.0, 1.14), sh);
  c *= mix(vec3(1.0), vec3(1.07, 1.0, 0.9), hi);
  c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(1.13));

  // Scanner: ~40 % of the old overlay. Light blue tint + faint scanlines + thin blue edges.
  l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 tint = vec3(0.62, 0.86, 1.0) * (pow(l, 0.85) * 1.4 + 0.02);
  c = mix(c, tint, 0.33 * uLevel);
  float scan = 0.95 + 0.05 * sin(gl_FragCoord.y * 1.9 + uTime * 6.0);
  c *= mix(1.0, scan, uLevel);
  c += (hash(uv * 512.0 + uTime) - 0.5) * (0.012 + uInterf * 0.1) * uLevel;
  vec2 e = abs(dc) * 2.0;
  float m = max(e.x, e.y);
  float line = smoothstep(0.986, 0.991, m) * (1.0 - smoothstep(0.994, 0.998, m));
  c += vec3(0.3, 0.62, 1.0) * (line * 0.5 + smoothstep(0.9, 1.0, m) * 0.04) * uLevel;

  outputColor = vec4(c, inputColor.a);
}`;

/**
 * Final colour pass, always on: grade (teal shadows / warm highlights / contrast) + edge-only
 * chromatic aberration, plus the radio-scanner look (tint, faint scanlines, thin blue edges,
 * glitch bands) scaled by `level`.
 */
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
