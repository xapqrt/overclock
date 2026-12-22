import * as THREE from 'three/webgpu';
import { diffuseColor, float } from 'three/tsl';

/**
 * Round S: a material for instanced indicator lamps (dock, lift, latch and POST lamps). A plain MeshBasicMaterial writes
 * nothing to the renderer's emissive target, so those lamps got no bloom and were darkened by ambient occlusion on HIGH.
 * Here the per-instance colour (setColorAt) drives the emissive output; the lit diffuse part is kept very dark so the
 * lamp's brightness is the instance colour. `gain` scales the whole lamp.
 * @param {{ gain?: number }} [opts]
 */
export function instancedLampMaterial({ gain = 1 } = {}) {
  // base colour 0.02 (linear): the lit part (instance colour x scene light) stays negligible, and the emissive scales
  // the same product back up by 50, so the lamp shows exactly its instance colour
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  m.color.setRGB(0.02, 0.02, 0.02, THREE.LinearSRGBColorSpace);
  m.emissiveNode = diffuseColor.rgb.mul(float(50 * gain));
  m.envMapIntensity = 0;
  return m;
}
