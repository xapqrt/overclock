import * as THREE from 'three/webgpu';
import { attribute, time, uv, fract, smoothstep, float, vec3, mix, step, sin, exp, positionView, positionWorld, texture, uniform } from 'three/tsl';
import { microSurface } from '../../render/microSurface.js';
import { createChipAtlas, createSilkAtlas, createSleeveAtlas, createMaskTexture, createStripTexture, createDieTexture, createBrushedTexture } from './atlas.js';

/**
 * Materials owned by the kit. Shared materials from render/materials.js are used where they exist;
 * these cover things the shared set does not (atlas-textured parts, solder-mask, LEDs, the die).
 * Every material / texture is registered with `track` so the level can free them.
 *
 * Art direction v2 (ART_DIRECTION.md): real hardware photographed. Matte black epoxy, glossy solder mask,
 * gold ENIG pads, tiny diegetic status LEDs. No neon, no windows, no glowing roads.
 */
export function createKitMaterials(track, { fogDensity = 0.004, env = null } = {}) {
  const chipAtlas = createChipAtlas(8);
  const silkAtlas = createSilkAtlas();
  const sleeveAtlas = createSleeveAtlas();
  const maskTex = createMaskTexture();
  const stripTex = createStripTexture();
  const dieTex = createDieTexture();
  const brushTex = createBrushedTexture();
  [chipAtlas.texture, sleeveAtlas.texture, maskTex, stripTex, dieTex, brushTex].forEach((t) => track.tex(t));
  track.dispose(() => silkAtlas.dispose());

  const std = (opts) => track.mat(new THREE.MeshStandardMaterial({ vertexColors: true, ...opts }));
  // node material + world-space micro-surface (mould grain, dust, smudges): src/render/microSurface.js
  const micro = (opts, ms = {}) => microSurface(track.mat(new THREE.MeshStandardNodeMaterial({ vertexColors: true, ...opts })), ms);

  // fog attenuation so distant emissives (LEDs) fade with the haze instead of blooming through it
  const fogAtt = exp(positionView.z.mul(positionView.z).mul(-fogDensity * fogDensity));

  const mats = {
    // matte black epoxy (chips), ceramic (SMD), ferrite, rubber
    // moulded epoxy / PA66 nylon: EDM-textured, so broad sheen breaks up; tops collect dust
    mold: micro({ color: 0x17191e, roughness: 0.62, metalness: 0.04 }, { range: 0.2, dust: 0.3, smudge: 0.14, bump: 0.0045 }),
    // round H, 6: ceramic and ferrite are dielectrics (no metalness); MLCC bodies are a lighter tan
    ceramic: micro({ color: 0x1b1d21, roughness: 0.6, metalness: 0.0 }, { range: 0.14, dust: 0.25, bump: 0.004, scale: 3 }),
    tan: micro({ color: 0x8a6a46, roughness: 0.66, metalness: 0.0 }, { range: 0.14, dust: 0.25, bump: 0.004, scale: 3 }),
    ferrite: micro({ color: 0x3a3c42, roughness: 0.68, metalness: 0.05 }, { range: 0.22, dust: 0.22, smudge: 0.1, bump: 0.01, scale: 2.2 }),
    // amber moulded tantalum / polymer can body (it was the MLCC tan and read as a cardboard box)
    tant: micro({ color: 0x9a6a24, roughness: 0.5, metalness: 0.0 }, { range: 0.14, dust: 0.2, bump: 0.004, scale: 3 }),
    // round H, 3: tinned SMD terminations are satin silver; the mirror solder only reflected the dark room
    tin: micro({ color: 0xaeb3b8, roughness: 0.5, metalness: 0.85, ...(env ? { envMap: env, envMapIntensity: 0.7 } : {}) }, { range: 0.2, dust: 0.15, bump: 0.002, scale: 4 }),
    rubber: micro({ color: 0x0c0d10, roughness: 0.84, metalness: 0.0 }, { range: 0.08, dust: 0.12, bump: 0.004 }),
    chipTop: std({
      map: chipAtlas.texture,
      roughness: 0.62, // round H, 4: matte epoxy like the mould, so laser marking doesn't sheen like a sticker
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    silk: std({
      map: silkAtlas.texture,
      alphaTest: 0.38,
      roughness: 0.7,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    ink: std({ color: 0xe8e4d6, roughness: 0.75, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    alu: std({ color: 0xc9d0d6, map: brushTex, roughnessMap: brushTex, roughness: 0.5, metalness: 0.92 }),
    sleeve: std({ map: sleeveAtlas.texture, roughness: 0.3, metalness: 0.12 }),
    // glossy solder mask: street floor + raised "under-mask" traces
    mask: micro({ color: 0xc0d2c4, map: maskTex, roughness: 0.44, metalness: 0.1, ...(env ? { envMap: env, envMapIntensity: 0.38 } : {}) }, { range: 0.12, dust: 0.3, smudge: 0.16, bump: 0.003, scale: 0.9 }),
    // round H, 7: lacquer over copper is not metal; a lighter green so the raised traces read under the mask
    maskTrace: std({ color: 0x1d4a33, roughness: 0.24, metalness: 0.0, ...(env ? { envMap: env, envMapIntensity: 0.4 } : {}) }),
    // realism pass 2: lit (not flat unlit black), so a recess catches a faint sheen from the lamps above
    hole: track.mat(new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 0.85, metalness: 0.0 })), // round I, 3: darker than the housing
    lint: std({ color: 0x8b8a84, roughness: 0.95, metalness: 0.0 }),
  };

  // --- the die: mirror silicon with a thin-film rainbow sheen and a very faint shimmer ---
  {
    const m = track.mat(
      new THREE.MeshPhysicalNodeMaterial({
        // round H, 2: the dark die-shot map as albedo made a 0.1 % mirror; silicon reflects about a third. The die
        // shot still shows through the emissive node below.
        color: 0x9da3ab,
        metalness: 1.0,
        roughness: 0.15,
        ...(env ? { envMap: env, envMapIntensity: 1.0 } : {}),
        iridescence: 0.8,
        iridescenceIOR: 1.85,
        iridescenceThicknessMinimum: 220,
        iridescenceThicknessMaximum: 560,
      }),
    );
    const band = smoothstep(float(0.7), float(1.0), sin(positionWorld.y.mul(0.35).add(positionWorld.x.mul(0.2)).sub(time.mul(0.45))).mul(0.5).add(0.5));
    // die-shot structure shows faintly, with a slow activity shimmer travelling across it
    m.emissiveNode = texture(dieTex).rgb.mul(vec3(0.45, 0.7, 1.0)).mul(float(0.18).add(band.mul(0.4))); // round I: the reflection leads, the die shot glows under it
    mats.die = m;
  }

  // --- the route trace: an exposed copper test strip with a faint travelling glow (gameplay readability) ---
  {
    const m = track.mat(new THREE.MeshStandardNodeMaterial({ color: 0x5a3a1c, metalness: 0.95, roughness: 0.28 }));
    m.vertexColors = true;
    const pulse = attribute('aPulse', 'vec2');
    const tint = attribute('color', 'vec3');
    const period = float(11.0);
    const ph = fract(uv().x.div(period).sub(time.mul(pulse.y).div(period)).add(pulse.x));
    const head = smoothstep(0.7, 1.0, ph);
    const glow = float(0.12).add(head.mul(head).mul(1.9));
    // Round M: power-on sweep. traceBoot is metres along the trace (1e4 = steady state). Ahead of it the trace is
    // dim; a bright front runs along it, so the whole route lights up from the connector to the die.
    const boot = uniform(1e4);
    const lit = step(uv().x, boot);
    const front = smoothstep(boot.sub(4), boot, uv().x).mul(lit);
    m.emissiveNode = tint.mul(glow.mul(mix(float(0.15), float(1.0), lit)).add(front.mul(3.0))); // round W: the renderer fogs the emissive target now
    mats.trace = m;
    mats.traceBoot = boot;
  }

  // --- status LEDs: tiny emissive parts, optionally blinking (aPulse = phase, rate Hz; rate 0 = steady) ---
  const ledMat = (rgb, intensity) => {
    const m = track.mat(new THREE.MeshStandardNodeMaterial({ color: 0x0a0a0a, roughness: 0.25, metalness: 0.0 }));
    const p = attribute('aPulse', 'vec2');
    const on = step(float(0.5), fract(time.mul(p.y).add(p.x)));
    const blink = mix(float(1.0), float(0.18).add(on.mul(0.82)), step(float(0.01), p.y));
    m.emissiveNode = vec3(...rgb).mul(blink).mul(intensity); // round W: fogged by the renderer
    return m;
  };
  mats.ledGreen = ledMat([0.12, 1.0, 0.35], 3.4);
  mats.ledAmber = ledMat([1.0, 0.55, 0.08], 3.4);
  mats.ledRed = ledMat([1.0, 0.1, 0.06], 3.8);
  mats.ledCyan = ledMat([0.35, 0.9, 1.0], 3.0);

  return { mats, atlases: { chip: chipAtlas, silk: silkAtlas, sleeve: sleeveAtlas }, stripTex, fogAtt };
}

