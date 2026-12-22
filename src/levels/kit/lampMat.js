import * as THREE from 'three/webgpu';
import { diffuseColor, float, uniform, densityFogFactor } from 'three/tsl';

/**
 * Round S: a material for instanced indicator lamps (dock, lift, latch and POST lamps, hold-up rings). A plain
 * MeshBasicMaterial writes nothing to the renderer's emissive target, so those lamps got no bloom and were darkened by
 * ambient occlusion on HIGH. Here the per-instance colour (setColorAt, multiplied into diffuseColor by the node system)
 * drives the emissive output. `gain` scales the whole lamp.
 * Round U: unlit (cheaper, no environment sheen on "off" lamps), and the emissive fades with the scene's exp2 fog,
 * because the emissive target itself is not fogged.
 * @param {{ gain?: number }} [opts]
 */
export function instancedLampMaterial({ gain = 1 } = {}) {
  // base colour 0.02 (linear) keeps the beauty part negligible; the emissive scales the same product back up by 50, so
  // the lamp shows exactly its instance colour
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  m.color.setRGB(0.02, 0.02, 0.02, THREE.LinearSRGBColorSpace);
  m.lights = false;
  const fogD = uniform(0).onObjectUpdate(({ scene }) => scene?.fog?.density ?? 0);
  m.emissiveNode = diffuseColor.rgb.mul(float(50 * gain)).mul(densityFogFactor(fogD).oneMinus());
  return m;
}
