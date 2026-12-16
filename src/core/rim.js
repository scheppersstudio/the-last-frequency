import * as THREE from 'three';

/**
 * Moon rim light: a fresnel edge term added to MeshStandardMaterials so tree trunks,
 * rocks and the tower get a cold silver outline, strongest when backlit by the moon.
 * The uniforms are shared (Environment updates the view-space moon direction).
 */
export const RIM = {
  uRimDir: { value: new THREE.Vector3(0, 0, -1) },
  uRimColor: { value: new THREE.Color(0x9fb8e8) },
  uRimStrength: { value: 0 },
};

export function addRim(material) {
  if (material.userData.rim) return material;
  material.userData.rim = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    prev?.call(material, shader, r);
    Object.assign(shader.uniforms, RIM);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimDir; uniform vec3 uRimColor; uniform float uRimStrength;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 rimV = normalize(vViewPosition);
        float rimF = pow(1.0 - saturate(dot(normal, rimV)), 3.0);
        float rimBack = saturate(dot(-rimV, uRimDir) * 0.5 + 0.5);
        totalEmissiveRadiance += uRimColor * rimF * (0.2 + 0.8 * rimBack * rimBack) * uRimStrength;
      }`);
  };
  material.customProgramCacheKey = () => 'rim';
  material.needsUpdate = true;
  return material;
}
