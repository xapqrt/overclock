// Per-zone "product photo" look: procedural studio IBL + grade + bloom + lens settings.
//
// Usage from a level's build(ctx):
//   import { applyZoneLook } from '../render/zoneLook.js';
//   const look = applyZoneLook(ctx, 'intake');            // env + grade + lens only
//   const look = applyZoneLook(ctx, 'board', { lights: true }); // also adds a key + rim light rig
//   dispose(): look.dispose();                            // removes the rig lights (if any)
//
// The look stays active until another applyZoneLook call. See src/render/README.md.

import * as THREE from 'three/webgpu';

/**
 * Softbox layout of the studio environment (world space, viewed from the origin).
 * -Z is the front of the chassis / cold aisle, +Y is up.
 * @typedef {Object} StudioEnv
 * @property {number[]} key       linear RGB of the big key softbox (upper front-left)
 * @property {number} keyPower
 * @property {number[]} rim       linear RGB of the rim strips behind the subject
 * @property {number} rimPower
 * @property {number[]} top       overhead light-bar colour (long strip, gives line highlights on brushed metal)
 * @property {number} topPower
 * @property {number} fill        ambient level of the walls (keep tiny: low ambient = deep contrast)
 * @property {number[][]} accents small coloured LED dots that show up as sparkles in reflections
 */

/** @type {Record<string, any>} */
export const ZONE_LOOKS = {
  intake: {
    env: {
      key: [0.78, 0.88, 1.0], keyPower: 16,
      rim: [0.62, 0.86, 1.0], rimPower: 7,
      top: [0.85, 0.93, 1.0], topPower: 6,
      fill: 0.012,
      accents: [[0.35, 0.9, 1.0], [0.35, 0.9, 1.0], [0.3, 1.0, 0.5]],
    },
    envIntensity: 0.9,
    exposure: 1.0,
    grade: { shadow: [0.86, 0.98, 1.1], highlight: [1.0, 1.0, 1.0], saturation: 0.9 }, // round I: cold steel
    bloom: { strength: 0.42, radius: 0.28, threshold: 0.95 },
    aperture: 0.18,
    vignette: 0.24,
    chroma: 0.12,
    lights: { key: 0xdcebff, keyIntensity: 1.8, keyDir: [-0.45, 1.0, -0.7], rim: 0xa8dcff, rimIntensity: 2.2, rimDir: [0.35, 0.55, 1.0], ambient: 0.06 },
  },
  board: {
    env: {
      key: [0.9, 0.95, 1.0], keyPower: 14,
      rim: [1.0, 0.82, 0.6], rimPower: 5,
      top: [0.9, 0.95, 1.0], topPower: 5,
      fill: 0.01,
      accents: [[0.3, 1.0, 0.45], [1.0, 0.62, 0.15], [0.3, 1.0, 0.45], [1.0, 0.62, 0.15]],
    },
    envIntensity: 0.85,
    exposure: 1.0,
    grade: { shadow: [0.88, 1.03, 0.98], highlight: [1.05, 1.0, 0.92], saturation: 0.95 }, // round I: PCB green
    bloom: { strength: 0.46, radius: 0.3, threshold: 0.92 },
    aperture: 0.16,
    vignette: 0.22,
    chroma: 0.12,
    lights: { key: 0xe8f1ff, keyIntensity: 1.6, keyDir: [-0.5, 1.0, -0.6], rim: 0xffc890, rimIntensity: 1.8, rimDir: [0.4, 0.5, 1.0], ambient: 0.05 },
  },
  finale: {
    env: {
      key: [1.0, 0.93, 0.8], keyPower: 15,
      rim: [1.0, 0.9, 0.7], rimPower: 7,
      top: [1.0, 0.95, 0.86], topPower: 6,
      fill: 0.012,
      accents: [[1.0, 0.85, 0.55], [1.0, 0.85, 0.55], [0.6, 0.8, 1.0]],
    },
    envIntensity: 0.9,
    exposure: 1.02,
    grade: { shadow: [0.97, 0.96, 1.04], highlight: [1.08, 1.0, 0.86], saturation: 1.0 }, // round I: warm gold
    bloom: { strength: 0.5, radius: 0.32, threshold: 0.92 },
    aperture: 0.16,
    vignette: 0.22,
    chroma: 0.12,
    lights: { key: 0xfff0dc, keyIntensity: 1.8, keyDir: [-0.4, 1.0, -0.5], rim: 0xffe0b0, rimIntensity: 2.0, rimDir: [0.3, 0.6, 1.0], ambient: 0.05 },
  },
};

/**
 * Build the tiny studio scene that PMREMGenerator.fromScene() turns into the IBL.
 * Only MeshBasicMaterial quads with HDR colours, so it renders in well under a millisecond, once per zone.
 * @param {StudioEnv} env
 */
export function buildStudioScene(env) {
  const scene = new THREE.Scene();
  const disposables = [];
  const hdr = (rgb, power) => {
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    m.color.setRGB(rgb[0] * power, rgb[1] * power, rgb[2] * power, THREE.LinearSRGBColorSpace);
    disposables.push(m);
    return m;
  };
  const quad = (w, h, mat, pos, lookAt = [0, 0, 0]) => {
    const g = new THREE.PlaneGeometry(w, h);
    disposables.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    scene.add(mesh);
    return mesh;
  };

  // dark room shell: near-black walls, a slightly lighter floor bounce (chassis floor pan)
  const roomGeo = new THREE.BoxGeometry(30, 18, 30);
  disposables.push(roomGeo);
  const wallMat = hdr([0.55, 0.6, 0.68], env.fill);
  wallMat.side = THREE.BackSide;
  const room = new THREE.Mesh(roomGeo, wallMat);
  room.position.y = 3;
  scene.add(room);
  quad(28, 28, hdr([0.6, 0.62, 0.66], env.fill * 1.6), [0, -5.9, 0], [0, 10, 0]);

  // key: large soft rectangle, high front-left (~55° elevation, like an overhead product softbox) so
  // grazing reflections on glossy boards stay dark and only edges / curved parts pick it up
  quad(8, 6, hdr(env.key, env.keyPower), [-4.5, 10, -5]);
  // secondary small hard key (gives the crisp specular "pip" on solder balls and edges)
  quad(1.6, 1.2, hdr(env.key, env.keyPower * 2.2), [-2.5, 9, -3.5]);
  // overhead light bar along the chassis axis (long thin highlights on brushed alu / heat pipes)
  const bar = quad(0.7, 16, hdr(env.top, env.topPower), [0, 8.9, 0]);
  bar.rotation.set(Math.PI / 2, 0, 0);
  // rim strips behind the subject and to the sides
  quad(1.2, 9, hdr(env.rim, env.rimPower), [3, 3, 9]);
  quad(1.0, 8, hdr(env.rim, env.rimPower * 0.7), [-9, 2, 4]);
  quad(1.0, 8, hdr(env.rim, env.rimPower * 0.55), [9, 2, -2]);
  // faint cold-aisle glow through the front grille (low, wide)
  quad(20, 3, hdr(env.key, env.keyPower * 0.012), [0, 0.5, -14]);

  // tiny diegetic LED accents (reflection sparkles)
  const dotGeo = new THREE.PlaneGeometry(0.22, 0.22);
  disposables.push(dotGeo);
  env.accents.forEach((rgb, i) => {
    const a = (i / Math.max(1, env.accents.length)) * Math.PI * 2 + 0.6;
    const m = new THREE.Mesh(dotGeo, hdr(rgb, 22));
    m.position.set(Math.cos(a) * 12, 0.5 + (i % 2) * 1.6, Math.sin(a) * 12);
    m.lookAt(0, 0, 0);
    scene.add(m);
  });

  return {
    scene,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Apply a zone's product-photo look. Safe to call repeatedly (env maps are cached per zone).
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {'intake'|'board'|'finale'} zoneId
 * @param {{ lights?: boolean, overrides?: Partial<typeof ZONE_LOOKS.board> }} [opts]
 *   lights: also add a non-shadowed key + rim directional pair and a very low ambient (opt-in, levels own lights).
 *   overrides: shallow-merged over the zone preset (e.g. { exposure: 1.1, aperture: 1.4 }).
 * @returns {{ dispose: () => void, look: any }}
 */
export function applyZoneLook(ctx, zoneId, opts = {}) {
  const ctrl = ctx.scene?.userData?.renderCtrl;
  const base = ZONE_LOOKS[zoneId] ?? ZONE_LOOKS.board;
  const look = { ...base, ...(opts.overrides || {}) };
  if (ctrl?.applyLook) ctrl.applyLook(zoneId, look);

  /** @type {THREE.Object3D[]} */
  const added = [];
  if (opts.lights) {
    const L = look.lights;
    const key = new THREE.DirectionalLight(L.key, L.keyIntensity);
    key.position.set(L.keyDir[0], L.keyDir[1], L.keyDir[2]).multiplyScalar(50);
    const rim = new THREE.DirectionalLight(L.rim, L.rimIntensity);
    rim.position.set(L.rimDir[0], L.rimDir[1], L.rimDir[2]).multiplyScalar(50);
    const amb = new THREE.AmbientLight(0xbfd0e0, L.ambient);
    key.name = 'zoneLook.key';
    rim.name = 'zoneLook.rim';
    amb.name = 'zoneLook.ambient';
    added.push(key, rim, amb);
    for (const o of added) ctx.scene.add(o);
  }

  return {
    look,
    dispose() {
      for (const o of added) {
        ctx.scene.remove(o);
        /** @type {any} */ (o).dispose?.();
      }
      added.length = 0;
    },
  };
}
