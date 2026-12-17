import { Uniform } from 'three';
import { Effect, BlendFunction } from 'postprocessing';

const frag = /* glsl */ `
uniform float uMax;
uniform float uDebug;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // NaN fails every comparison; +Inf / huge values are what a half-float target holds past 65504
  bool bad = any(notEqual(c, c)) || any(greaterThan(c, vec3(60000.0)));
  c = any(notEqual(c, c)) ? vec3(0.0) : clamp(c, vec3(0.0), vec3(uMax));
  outputColor = (bad && uDebug > 0.5) ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(c, inputColor.a);
}`;

/**
 * Runs right after the scene render, before bloom: replaces NaN with black and clamps HDR values.
 * One NaN / Inf pixel (a specular highlight a few cm from the flashlight overflows the half-float
 * buffer) is spread by bloom's mip chain into a large black square ("black rectangle while
 * scanning": the raised radio sits right in the flashlight beam). `debug = true` paints such
 * pixels red instead.
 */
export class SafeColorEffect extends Effect {
  constructor({ max = 256 } = {}) {
    super('SafeColorEffect', frag, {
      blendFunction: BlendFunction.SET,
      uniforms: new Map([['uMax', new Uniform(max)], ['uDebug', new Uniform(0)]]),
    });
  }

  set debug(v) {
    this.uniforms.get('uDebug').value = v ? 1 : 0;
  }
}
