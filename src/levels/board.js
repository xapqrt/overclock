import { instancedLampMaterial } from './kit/lampMat.js';
import { createLevelBuilder } from './levelUtils.js';
import { addServerBackdrop } from './env/backdrop.js';
import { buildDeadDrone, buildAssetSticker } from './zones/storyProps.js';
import {
  createKit,
  vramChip,
  electrolyticCap,
  polymerCap,
  inductor,
  heatsinkTower,
  connectorHousing,
  gpuPackage,
  edgeFingers,
  mountingHole,
  silkLabel,
  silkOutline,
  vias,
  smdArray,
  ledBank,
  goldPads,
  underMaskTraces,
  routeTrace,
  streetFloor,
  lintFibres,
  routeThrough,
  route45,
  rng,
  bevelBox,
  xf,
  mergeAll,
} from './kit/index.js';

/**
 * BOARD CITY — the GPU's board at bug scale, photographed like a product shot (ART_DIRECTION.md).
 * Street = glossy solder mask. Route = tall real components (connector, polymer cap, choke, can caps,
 * HBM stack, VRM heatsink, power connector) ending on the GPU socket under the mirror die.
 */

const STREET = -3.5; // top of the PCB
const KILL_Y = -2.2; // capsule centre: touching the street relocates the player

// walkable tops (y of the surface the player stands on)
const TOP = {
  pier: 0.0,
  r1: 0.9,
  r2: 1.8,
  r3: 2.6,
  ferry1: 2.6,
  court: 2.8,
  cap1: 4.0,
  sink: 5.2,
  cap2: 6.4,
  over: 6.4,
  ferry2: 6.4,
  island: 6.8,
  ferry3: 6.8,
  plaza: 7.0,
};

// (z, top of the nearest walkable surface): the title camera glides a fixed height above the route
const TITLE_PROFILE = [
  [62, 0.0], [54, 0.0], [45, 0.9], [38.5, 1.8], [31, 2.6], [16, 2.6], [-3, 2.8], [-14.5, 4.0], [-24.5, 5.2], [-35, 6.4],
  [-46, 6.4], [-56, 6.4], [-65, 6.8], [-82, 6.8], [-100, 7.0],
];
function routeTopAt(z) {
  const P = TITLE_PROFILE;
  if (z >= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) {
    if (z >= P[i][0]) {
      const k = (z - P[i][0]) / (P[i - 1][0] - P[i][0]);
      const s = k * k * (3 - 2 * k);
      return P[i][1] + (P[i - 1][1] - P[i][1]) * s;
    }
  }
  return P[P.length - 1][1];
}

/**
 * Title screen live camera drift over Board City: a slow macro "slider" shot, gliding along the route a couple of
 * metres above the component tops and looking sideways across the board (PCB, solder balls, silkscreen, bokeh beyond).
 * @param {number} t elapsed seconds
 * @returns {{ position: [number, number, number], target: [number, number, number] }}
 */
export function titleCameraPose(t) {
  const z = -22 + Math.sin(t * 0.0225) * 66;
  const x = -1.0 + Math.sin(t * 0.047) * 1.4;
  const y = routeTopAt(z) + 3.3 + Math.sin(t * 0.09) * 0.3;
  return {
    position: [x, y, z],
    target: [x + 13 + Math.sin(t * 0.031) * 4, y - 3.4 + Math.sin(t * 0.07) * 0.5, z - 8 + Math.sin(t * 0.05) * 5],
  };
}

export const titleCamera = titleCameraPose;

const boardLevel = {
  id: 'board',
  title: 'BOARD CITY',
  titleCamera: titleCameraPose,
  titleCameraPose,

  async build(ctx) {
    const { THREE, RAPIER, world } = ctx;
    const V = THREE.Vector3;
    const b = createLevelBuilder(ctx);
    const root = b.root;
    const kit = createKit(ctx, { root, fogDensity: 0.0042, baseY: STREET });
    const R = rng(20261219);

    // ---- atmosphere: dim teal-grey hardware haze, never a black void ----
    ctx.scene.background = new THREE.Color(0x0b1210);
    ctx.scene.fog = new THREE.FogExp2(0x0c1513, 0.0042);

    // ---- lighting: product-photo key + rim, low ambient ----
    const lights = [];
    const hemi = new THREE.HemisphereLight(0x9ab4c4, 0x16110d, 0.8);
    const key = new THREE.DirectionalLight(0xe8f2ff, 3.6);
    key.position.set(-30, 66, 44);
    key.target.position.set(0, 0, -30);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 190;
    key.shadow.camera.left = -95;
    key.shadow.camera.right = 95;
    key.shadow.camera.top = 95;
    key.shadow.camera.bottom = -95;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.05;
    const rim = new THREE.DirectionalLight(0xffd9b4, 1.7);
    rim.position.set(34, 26, -150);
    rim.target.position.set(0, 2, -40);
    root.add(hemi, key, key.target, rim, rim.target);
    lights.push(key, rim);
    const spawnLight = new THREE.PointLight(0xfff0dc, 26, 34, 1.6);
    spawnLight.position.set(-3, 7, 52);
    const courtLight = new THREE.PointLight(0xcfe6ff, 30, 40, 1.6);
    courtLight.position.set(2, 9, -4);
    root.add(spawnLight, courtLight);
    lights.push(spawnLight, courtLight);

    const backdrop = addServerBackdrop(ctx, { zone: 'board', center: new V(0, 0, -40), radius: 140 });

    // ================================================================
    // 1. THE ROUTE (walkable, with colliders)
    // ================================================================
    const blockers = [];
    const block = (x, z, hw, hd, m = 2.5) => blockers.push({ x0: x - hw - m, x1: x + hw + m, z0: z - hd - m, z1: z + hd + m });
    const free = (x, z, hw, hd) => !blockers.some((q) => x + hw > q.x0 && x - hw < q.x1 && z + hd > q.z0 && z - hd < q.z1);
    const hOf = (top) => top - STREET;

    // spawn: 8-pin power connector housing at the card edge
    kit.place(connectorHousing(kit, { w: 10, d: 10, h: hOf(TOP.pier), pins: 8, legend: 'PCIE-8P', glow: 'gold' }), { x: 0, y: STREET, z: 54 });
    block(0, 54, 5, 5, 3);
    // step 1..3: polymer cap, choke, can capacitor
    kit.place(polymerCap(kit, { w: 4.6, d: 3.8, h: hOf(TOP.r1), label: '470', glow: 'gold' }), { x: -1.8, y: STREET, z: 45 });
    kit.place(inductor(kit, { w: 4.8, d: 4.8, h: hOf(TOP.r2), label: 'R47', glow: 'gold' }), { x: 2.0, y: STREET, z: 38.5 });
    kit.place(electrolyticCap(kit, { r: 2.6, h: hOf(TOP.r3), variant: 0, glow: 'gold', yaw: 1.2 }), { x: 0, y: STREET, z: 31 });
    block(-1.8, 45, 2.3, 1.9);
    block(2, 38.5, 2.4, 2.4);
    block(0, 31, 2.6, 2.6);
    // HBM courtyard (checkpoint 1)
    kit.place(vramChip(kit, { w: 13, d: 11, h: hOf(TOP.court), variant: 1, glow: 'gold', stack: 4, seed: 3 }), { x: 0, y: STREET, z: -3 });
    block(0, -3, 6.5, 5.5);
    // can, VRM heatsink, tall can
    kit.place(electrolyticCap(kit, { r: 3.0, h: hOf(TOP.cap1), variant: 1, glow: 'gold', yaw: 2.4 }), { x: -3.5, y: STREET, z: -14.5 });
    kit.place(heatsinkTower(kit, { w: 6.6, d: 7.0, h: hOf(TOP.sink), fins: 11, glow: 'gold' }), { x: 2.4, y: STREET, z: -24.5 });
    kit.place(electrolyticCap(kit, { r: 3.3, h: hOf(TOP.cap2), variant: 2, glow: 'gold', yaw: 0.4 }), { x: 4.2, y: STREET, z: -35 });
    block(-3.5, -14.5, 3, 3);
    block(2.4, -24.5, 3.3, 3.5);
    block(4.2, -35, 3.3, 3.3);
    // overpass: wide power connector (checkpoint 2)
    kit.place(connectorHousing(kit, { w: 9.5, d: 8.4, h: hOf(TOP.over), pins: 12, legend: '12V-2x6', glow: 'gold' }), { x: 0, y: STREET, z: -46 });
    block(0, -46, 4.8, 4.2);
    // mid-bus can island
    kit.place(electrolyticCap(kit, { r: 3.2, h: hOf(TOP.island), variant: 3, glow: 'gold', yaw: 4.0 }), { x: 0, y: STREET, z: -65 });
    block(0, -65, 3.2, 3.2);
    // GPU module plaza (exit): substrate front edge at z = -95.5
    const PLAZA_D = 40;
    const plazaZ = -95.5 - PLAZA_D / 2;
    kit.place(gpuPackage(kit, { w: 34, d: PLAZA_D, h: hOf(TOP.plaza), dieW: 24, dieD: 20, dieH: 20, dieZ: -9 }), { x: 0, y: STREET, z: plazaZ });
    block(0, plazaZ, 17, 20, 3);

    // ---- moving platforms ("bus shuttles"): aluminium carrier, gold rim, blinking green LEDs ----
    const bodies = [];
    function makeShuttle({ w, d, top, x, z }) {
      const h = 0.7;
      const grp = new THREE.Group();
      grp.add(kit.mesh(bevelBox(w, h, d, 0.14), kit.m.alu, { cast: true }));
      const rim = [
        xf(bevelBox(w + 0.04, 0.1, 0.14, 0.03), 0, h / 2 - 0.04, -d / 2 + 0.2),
        xf(bevelBox(w + 0.04, 0.1, 0.14, 0.03), 0, h / 2 - 0.04, d / 2 - 0.2),
        xf(bevelBox(0.14, 0.1, d - 0.4, 0.03), -w / 2 + 0.2, h / 2 - 0.04, 0),
        xf(bevelBox(0.14, 0.1, d - 0.4, 0.03), w / 2 - 0.2, h / 2 - 0.04, 0),
      ];
      grp.add(kit.mesh(mergeAll(rim), kit.m.gold));
      const leds = ledBank(kit, {
        items: [-1, 0, 1].map((i) => ({ x: i * 1.1, z: d / 2 - 0.55, y: h / 2, color: 'green', rate: 1.4 + i * 0.35, phase: i * 0.3 })),
      });
      grp.add(leds.object3D);
      kit.bake({ src: grp, target: grp });
      grp.position.set(x, top - h / 2, z);
      root.add(grp);
      // Kinematic carrier: the player controller carries riders along the queued pose (prePhysicsStep) and keeps
      // them in its frame through jumps, so a kinematic body gives exact, drift-free riding.
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, top - h / 2, z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setFriction(0.9), body);
      bodies.push(body);
      const baseY = top - h / 2;
      const kinT = { x: 0, y: 0, z: 0 };
      return {
        setPose(nx, nz) {
          grp.position.x = nx;
          grp.position.z = nz;
          kinT.x = nx; // round S: one scratch object, no allocation per frame
          kinT.y = baseY;
          kinT.z = nz;
          body.setNextKinematicTranslation(kinT);
        },
      };
    }
    const ferry1 = makeShuttle({ w: 4.6, d: 4.6, top: TOP.ferry1, x: 0, z: 16 });
    const ferry2 = makeShuttle({ w: 4.8, d: 5.0, top: TOP.ferry2, x: 0, z: -56 });
    const ferry3 = makeShuttle({ w: 4.6, d: 5.2, top: TOP.ferry3, x: 0, z: -73.8 });
    // Round N: dock lights. A lamp pair on each landing edge the shuttles serve turns amber as a shuttle closes in and
    // green while it's at its nearest, like a bus request/grant signal, so the timing of the jump can be read.
    const DOCKS = [
      // [dock edge z, deck top, ferry, ferry z-centre fn, ferry depth, +1 if the dock is on the ferry's +z side]
      // round O: lamps sit on the deck (lampZ/lampY/rot), the round cans' lamps on their gold glow ring
      { z: 28.43, y: TOP.r3, d: 4.6, side: 1, f: (t) => 16 + Math.sin(t * 0.65) * 8.5, lampZ: 28.93, lampY: 2.69, rot: 0.525, depth: 0.18 },
      { z: 2.5, y: TOP.court, d: 4.6, side: -1, f: (t) => 16 + Math.sin(t * 0.65) * 8.5, lampZ: 1.75, lampY: TOP.court + 0.03, rot: 0 },
      { z: -68.17, y: TOP.island, d: 5.2, side: 1, f: (t) => -82 + Math.cos(t * 0.75) * 8.2, lampZ: -67.69, lampY: 6.89, rot: 0.42, depth: 0.18 },
      { z: -95.5, y: TOP.plaza, d: 5.2, side: -1, f: (t) => -82 + Math.cos(t * 0.75) * 8.2, lampZ: -95.85, lampY: TOP.plaza + 0.03, rot: 0 },
    ];
    const gapOf = (dk, t) => (dk.side > 0 ? dk.z - (dk.f(t) + dk.d / 2) : dk.f(t) - dk.d / 2 - dk.z);
    for (const dk of DOCKS) {
      let min = Infinity;
      for (let i = 0; i < 400; i++) min = Math.min(min, gapOf(dk, i * 0.05));
      dk.minGap = min;
    }
    const dockLamps = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.32, 0.05, 0.2),
      instancedLampMaterial(), // round S: lit into the emissive target, so the lamps bloom
      DOCKS.length * 2,
    );
    {
      const m4 = new THREE.Matrix4();
      DOCKS.forEach((dk, i) => {
        for (const s of [0, 1]) {
          const x = s ? 1.2 : -1.2;
          m4.makeRotationY(s ? -dk.rot : dk.rot);
          if (dk.depth) m4.multiply(new THREE.Matrix4().makeScale(1, 1, dk.depth / 0.2));
          m4.setPosition(x, dk.lampY, dk.lampZ);
          dockLamps.setMatrixAt(i * 2 + s, m4);
        }
      });
    }
    root.add(dockLamps);
    const dockCol = new THREE.Color();
    const dockState = new Int8Array(DOCKS.length).fill(-1);
    function updateDocks(t) {
      // round P: plain loop, and the colour buffer is only re-uploaded when a lamp changes state
      let changed = false;
      for (let i = 0; i < DOCKS.length; i++) {
        const dk = DOCKS[i];
        const g = gapOf(dk, t);
        const v = g <= dk.minGap + 0.7 ? 2 : g <= dk.minGap + 4 && gapOf(dk, t + 0.1) < g ? 1 : 0;
        if (v === dockState[i]) continue;
        dockState[i] = v;
        changed = true;
        if (v === 2) dockCol.setRGB(0.25, 3.0, 0.7);
        else if (v === 1) dockCol.setRGB(3.0, 1.55, 0.2);
        else dockCol.setRGB(0.05, 0.05, 0.05);
        dockLamps.setColorAt(i * 2, dockCol);
        dockLamps.setColorAt(i * 2 + 1, dockCol);
      }
      if (changed) dockLamps.instanceColor.needsUpdate = true;
    }
    updateDocks(0);

    block(0, 16, 2.4, 9, 2);
    block(0, -56, 6.4, 2.6, 2);
    block(0, -82, 2.4, 8.4, 2);

    // ================================================================
    // 2. THE STREET (visual)
    // ================================================================
    const FLOOR_W = 190;
    const FLOOR_Z0 = 90;
    const FLOOR_Z1 = -190;
    const floor = streetFloor(kit, { w: FLOOR_W, d: FLOOR_Z0 - FLOOR_Z1, seg: 120, tile: 24 });
    kit.place(floor, { x: 0, y: STREET, z: (FLOOR_Z0 + FLOOR_Z1) / 2, collide: false });
    // the street is solid: touching it relocates the player to the last checkpoint (killY sits just above it)
    {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, STREET - 1, (FLOOR_Z0 + FLOOR_Z1) / 2));
      world.createCollider(RAPIER.ColliderDesc.cuboid(FLOOR_W / 2, 1, (FLOOR_Z0 - FLOOR_Z1) / 2), body);
      bodies.push(body);
    }

    // ---- under-mask trace bundles (buses run towards the die, like length-matched memory lanes) ----
    const maskPaths = [];
    function bundle(x0, z0, x1, z1, lanes, spacing, width = 0.3) {
      for (let i = 0; i < lanes; i++) {
        const off = (i - (lanes - 1) / 2) * spacing;
        const a = [x0 + off, z0];
        const bpt = [x1 + off * 0.6, z1];
        maskPaths.push({ pts: route45(a, bpt, i % 3 === 0), width });
      }
    }
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1;
      const x0 = side * (14 + R() * 30);
      const z0 = 70 - k * 17 + R() * 6;
      bundle(x0, z0, side * (5 + R() * 6), z0 - 22 - R() * 14, 8 + Math.floor(R() * 8), 0.62, 0.28);
    }
    // fan-in lanes towards the GPU module
    for (let i = -14; i <= 14; i++) {
      maskPaths.push({ pts: routeThrough([[i * 1.3, -92], [i * 1.9, -80], [i * 3.2, -62]]), width: 0.3 });
    }
    // serpentine length-matching meanders (hallmark of DDR routing)
    for (let k = 0; k < 10; k++) {
      const sx = (k % 2 ? 1 : -1) * (12 + k * 3.1);
      const sz = 62 - k * 21;
      const pts = [[sx, sz]];
      for (let m = 0; m < 6; m++) pts.push([sx + (m % 2 ? 0 : 2.6), sz - 1.2 - m * 1.2], [sx + (m % 2 ? 0 : 2.6), sz - 2.4 - m * 1.2]);
      maskPaths.push({ pts: routeThrough(pts), width: 0.26 });
    }
    kit.place(underMaskTraces(kit, { paths: maskPaths, height: 0.05 }), { x: 0, y: STREET, z: 0, collide: false });

    // ---- the route trace: exposed copper strip with a faint pulse, guiding the player ----
    const routePts = [
      [0, 62], [0, 49], [-1.8, 45], [2, 38.5], [0, 31], [0, 26], [0, 7], [0, 2], [0, -3], [-3.5, -14.5], [2.4, -24.5], [4.2, -35], [0, -46],
      [0, -56], [0, -65], [0, -82], [0, -95.5], [0, -108],
    ];
    const routeLine = routeThrough(routePts);
    kit.place(routeTrace(kit, { paths: [{ pts: routeLine, width: 0.7 }], height: 0.09 }), { x: 0, y: STREET, z: 0, collide: false });
    /** Distance along the route trace (its u) of the point nearest to (x, z). */
    function routeU(x, z) {
      let best = Infinity;
      let bestU = 0;
      let acc = 0;
      for (let i = 1; i < routeLine.length; i++) {
        const [ax, az] = routeLine[i - 1];
        const [bx, bz] = routeLine[i];
        const dx = bx - ax;
        const dz = bz - az;
        const len2 = dx * dx + dz * dz;
        const len = Math.sqrt(len2);
        const k = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
        const ex = ax + dx * k - x;
        const ez = az + dz * k - z;
        const d2 = ex * ex + ez * ez;
        if (d2 < best) {
          best = d2;
          bestU = acc + len * k;
        }
        acc += len;
      }
      return bestU;
    }
    // shuttle rails
    kit.place(
      routeTrace(kit, {
        paths: [
          // round O: u0 = the main route's length where each rail starts, so the power-on front reaches them in order
          { pts: [[-0.9, 25], [-0.9, 7]], width: 0.22, speed: 3, u0: 40.2 },
          { pts: [[0.9, 25], [0.9, 7]], width: 0.22, speed: 3, u0: 40.2 },
          { pts: [[-3.8, -54.4], [3.8, -54.4]], width: 0.22, speed: 3, u0: 126 },
          { pts: [[-3.8, -57.6], [3.8, -57.6]], width: 0.22, speed: 3, u0: 126 },
          { pts: [[-0.9, -72.6], [-0.9, -90]], width: 0.22, speed: 3, u0: 144.1 },
          { pts: [[0.9, -72.6], [0.9, -90]], width: 0.22, speed: 3, u0: 144.1 },
        ],
        height: 0.06,
      }),
      { x: 0, y: STREET, z: 0, collide: false },
    );

    // ---- dense decor placement ----
    const decorChips = [];
    const tryPlace = (hw, hd, region, attempts = 40) => {
      for (let i = 0; i < attempts; i++) {
        const x = region.x0 + R() * (region.x1 - region.x0);
        const z = region.z0 + R() * (region.z1 - region.z0);
        if (free(x, z, hw, hd)) return [x, z];
      }
      return null;
    };
    const mirrorRegion = (x0, x1, z0, z1) => {
      const s = R() < 0.5 ? 1 : -1;
      return { x0: Math.min(s * x0, s * x1), x1: Math.max(s * x0, s * x1), z0, z1 };
    };
    const place = (prop, x, z, yaw = 0) => kit.place(prop, { x, y: STREET, z, yaw, collide: false });
    const silkNames = ['C107', 'R42', 'U3', 'L12', 'D7', 'Q5', 'TP4', 'FB9', 'C220', 'R118', 'U12', 'J4', 'C54', 'R7', 'L3', 'U21', 'C301', 'R260', 'FB2', 'D14'];
    let silkIdx = 0;
    const silkNear = (x, z, size = 1.6, yaw = 0) => {
      const t = silkNames[silkIdx++ % silkNames.length];
      place(silkLabel(kit, { text: t, size }), x, z, yaw);
    };

    // low BGA memory chips, etched tops seen from the route (ring around the GPU module + along the route)
    for (let i = 0; i < 26; i++) {
      const w = 8 + R() * 5;
      const d = 7.5 + R() * 4;
      const h = 2.6 + R() * 1.1;
      const region = i < 14 ? mirrorRegion(13, 40, 66, -88) : mirrorRegion(10, 30, -92, -150);
      const p = tryPlace(w / 2 + 1, d / 2 + 1, region);
      if (!p) continue;
      const yaw = R() < 0.5 ? 0 : Math.PI;
      // decor chips sit 13-40 m off the route: their perimeter solder balls were ~600 spheres each and unreadable from the path (review A, 8)
      place(vramChip(kit, { w, d, h, variant: Math.floor(R() * 8), seed: i + 1, stack: 0, balls: false }), p[0], p[1], yaw);
      block(p[0], p[1], w / 2, d / 2, 0.6);
      decorChips.push({ x: p[0], z: p[1], w, d });
      place(silkOutline(kit, { w: w + 1.6, d: d + 1.6 }), p[0], p[1]);
      silkNear(p[0] + w / 2 + 0.6, p[1] - d / 2 - 1.8, 1.4);
    }
    // gold pad fields in front of chips
    {
      const items = [];
      for (const c of decorChips) {
        const n = Math.floor(c.w / 1.2);
        for (let i = 0; i < n; i++) items.push({ x: c.x - c.w / 2 + 0.8 + i * 1.2, z: c.z + c.d / 2 + 1.3, w: 0.7, d: 0.55 });
        for (let i = 0; i < n; i++) items.push({ x: c.x - c.w / 2 + 0.8 + i * 1.2, z: c.z - c.d / 2 - 1.3, w: 0.7, d: 0.55 });
      }
      kit.place(goldPads(kit, { items }), { x: 0, y: STREET, z: 0, collide: false });
    }

    // can capacitor banks (tall silhouettes with printed sleeves) along both flanks
    // round Q: every can's top is recorded for the BROWNOUT hold-up rings (route cans first)
    const capTops = [
      [0, 31, 2.6, TOP.r3],
      [-3.5, -14.5, 3.0, TOP.cap1],
      [4.2, -35, 3.3, TOP.cap2],
      // round S: not the island can: D-04 lies across its top, and that can is dead anyway
    ];
    for (let i = 0; i < 28; i++) {
      const r = 1.7 + R() * 1.5;
      const h = 4.6 + R() * 5.4;
      const region = mirrorRegion(15, 46, 70, -140);
      const p = tryPlace(r + 0.8, r + 0.8, region);
      if (!p) continue;
      place(electrolyticCap(kit, { r, h, variant: Math.floor(R() * 4), yaw: R() * 6.28 }), p[0], p[1]);
      capTops.push([p[0], p[1], r, STREET + h]);
      block(p[0], p[1], r, r, 0.5);
      if (R() < 0.45) silkNear(p[0] + r + 1.9, p[1] + 0.2, 1.3, Math.PI / 2);
    }
    // Round Q: bulk-capacitor hold-up. When BROWNOUT cuts the rail, the board runs on what its cans have stored: a ring on
    // every can top glows amber and fades as the charge drains (about the length of the blackout), so the cans read as
    // a countdown; they flash once as the rail comes back, then go dark. One draw call, hidden outside the event.
    const HOLD_COL = new THREE.Color(0xff8420);
    const holdRings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.62, 0.74, 40).rotateX(-Math.PI / 2),
      instancedLampMaterial(), // round S: emissive, so the rings bloom
      capTops.length,
    );
    {
      const m4 = new THREE.Matrix4();
      capTops.forEach(([x, z, r, y], i) => {
        m4.makeScale(r, 1, r).setPosition(x, y + 0.045, z);
        holdRings.setMatrixAt(i, m4);
        holdRings.setColorAt(i, HOLD_COL);
      });
    }
    holdRings.visible = false;
    holdRings.frustumCulled = false;
    root.add(holdRings);
    let holdT = -1; // < 0: hidden
    let holdFlash = 0;
    const offHoldDark = ctx.bus.on('brownout:dark', () => {
      holdT = 0;
      holdFlash = 0;
      paintHold(2.2);
      holdRings.visible = true;
    });
    const offHoldPower = ctx.bus.on('brownout:power', (d) => {
      if (holdT < 0) return;
      if (d?.calm) holdOff(); // round S: REDUCE FLASHING: no flash, the rings just go out
      else holdFlash = 0.15;
    });
    const holdCol = new THREE.Color();
    let holdLevel = -1;
    function paintHold(k) {
      const q = Math.round(Math.log(Math.max(k, 1e-3)) * 40) / 40; // round U: ~2.5% steps, smooth down to the floor
      if (q === holdLevel) return;
      holdLevel = q;
      holdCol.copy(HOLD_COL).multiplyScalar(Math.exp(q));
      for (let i = 0; i < capTops.length; i++) holdRings.setColorAt(i, holdCol);
      holdRings.instanceColor.needsUpdate = true;
    }
    const holdOff = () => {
      holdT = -1;
      holdFlash = 0;
      holdRings.visible = false;
    };
    const offHoldEnd = ctx.bus.on('event:end', (d) => {
      if (d?.zone === 'board' && d.aborted) holdOff();
    });
    const offHoldStart = ctx.bus.on('level:start', holdOff);
    function updateHold(dt) {
      if (holdT < 0) return;
      if (holdFlash > 0) {
        holdFlash -= dt;
        paintHold(1.5);
        if (holdFlash <= 0) holdOff();
        return;
      }
      holdT += dt;
      // round S: drains over the whole blackout (floor reached at its 7 s length), so the last seconds still count down
      paintHold(2.2 * Math.max(0.1, 1 - holdT / 7.0) ** 1.4);
    }

    // polymer caps and chokes (VRM phases) in neat rows
    for (let row = 0; row < 7; row++) {
      const side = row % 2 ? 1 : -1;
      const z0 = 56 - row * 24;
      const x0 = side * (12 + (row % 3) * 2.2);
      for (let i = 0; i < 6; i++) {
        const x = x0 + side * i * 5.6;
        const z = z0;
        if (!free(x, z, 2.6, 2.6)) continue;
        const useChoke = row % 2 === 0;
        const prop = useChoke
          ? inductor(kit, { w: 4.4 + R() * 0.6, d: 4.4 + R() * 0.6, h: 3 + R() * 1.8, label: ['R22', 'R33', 'R47', '1R0'][i % 4] })
          : polymerCap(kit, { w: 4.6, d: 3.6, h: 2.8 + R() * 1.2, label: ['470', '220', '680'][i % 3] });
        place(prop, x, z, 0);
        block(x, z, 2.5, 2.4, 0.4);
      }
      silkNear(x0 + side * 12, z0 + 3.6, 1.5);
    }
    // VRM heatsink slabs and a distant power connector (flanks, far from the route)
    for (const [x, z, w, d, h] of [
      [-38, -70, 12, 18, 12.5],
      [38, -52, 12, 16, 11.5],
      [-40, 10, 11, 14, 10.5],
      [40, 28, 10, 16, 9.5],
    ]) {
      if (!free(x, z, w / 2, d / 2)) continue;
      place(heatsinkTower(kit, { w, d, h, fins: 14 }), x, z, Math.PI / 2);
      block(x, z, d / 2, w / 2, 1);
    }
    place(connectorHousing(kit, { w: 14, d: 10, h: 8, pins: 12, legend: '12V-2x6' }), 52, -20);
    place(connectorHousing(kit, { w: 12, d: 9, h: 7, pins: 8, legend: 'PCIE-8P' }), -52, -92);
    block(52, -20, 7, 5, 1);
    block(-52, -92, 6, 4.5, 1);

    // dense SMD arrays across the street (0402/0603-style passives)
    for (let i = 0; i < 70; i++) {
      const cols = 6 + Math.floor(R() * 10);
      const rows = 3 + Math.floor(R() * 5);
      const hw = (cols * 3.1) / 2;
      const hd = (rows * 2.0) / 2;
      const p = tryPlace(hw + 0.5, hd + 0.5, { x0: -64, x1: 64, z0: -150, z1: 80 });
      if (!p) continue;
      place(smdArray(kit, { cols, rows, kind: R() < 0.55 ? 'res' : 'cap', seed: i + 11, scale: 1 }), p[0], p[1], R() < 0.5 ? 0 : Math.PI / 2);
      block(p[0], p[1], hw, hd, 0.3);
      if (R() < 0.5) silkNear(p[0] - hw + 0.4, p[1] + hd + 1.6, 1.1);
    }

    // vias: scattered fields + dense grids beside the die module
    {
      const pts = [];
      for (let i = 0; i < 900; i++) {
        const x = (R() - 0.5) * 120;
        const z = 80 - R() * 230;
        if (free(x, z, 0.3, 0.3)) pts.push([x, z]);
      }
      for (let gx = -16; gx <= 16; gx += 2) for (let gz = -88; gz >= -94; gz -= 1.8) pts.push([gx, gz]);
      kit.place(vias(kit, { points: pts }), { x: 0, y: STREET, z: 0, collide: false });
    }

    // board-edge details at the spawn: PCIe fingers, mounting holes, big silkscreen legends
    place(edgeFingers(kit, { count: 22, pitch: 0.85, w: 0.55 }), 0, 66);
    place(edgeFingers(kit, { count: 12, pitch: 0.85, w: 0.55 }), 12, 66);
    for (const [x, z] of [[-18, 62], [18, 62], [-44, -30], [44, -112], [-30, -150]]) place(mountingHole(kit, { r: 2.3 }), x, z);
    place(silkLabel(kit, { text: 'GPU-NODE REV 4.2', size: 2.6 }), -14, 57, 0);
    place(silkLabel(kit, { text: 'VRAM BANK A', size: 2.2 }), -26, 6, Math.PI / 2);
    place(silkLabel(kit, { text: 'VRM PHASE 1-8', size: 2.2 }), 26, 6, -Math.PI / 2);
    place(silkLabel(kit, { text: 'DIE-CORE 1.05V', size: 2.8 }), 0, -92.8, 0);

    // status LEDs at the route nodes + along the board edge (green PWR, amber activity, one red fault)
    {
      const items = [];
      const row = (x0, z0, n, color, rate) => {
        for (let i = 0; i < n; i++) items.push({ x: x0 + i * 2.1, z: z0, color, rate: rate ? rate * (1 + (i % 3) * 0.37) : 0, phase: (i * 0.23) % 1 });
      };
      row(-12, 60, 4, 'green', 0);
      row(-3.2, 60, 4, 'amber', 1.3);
      items.push({ x: 7, z: 60, color: 'red', rate: 0.5, phase: 0.1 });
      row(-20, -90.6, 5, 'amber', 2.1);
      row(11, -90.6, 3, 'green', 0);
      row(7, 4.5, 3, 'amber', 0.9);
      row(-9, -48, 3, 'green', 0);
      kit.place(ledBank(kit, { items, size: 1.0 }), { x: 0, y: STREET, z: 0, collide: false });
    }

    // decoupling-cap fields and legends on the GPU module substrate (visual only, kept out of the walking lane)
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        kit.place(smdArray(kit, { cols: 4, rows: 6, kind: 'cap', seed: 90 + k + (side > 0 ? 5 : 0), scale: 1, pitchX: 3.0 }), {
          x: side * 13.3,
          y: STREET + hOf(TOP.plaza),
          z: plazaZ + 6 - k * 9,
          yaw: Math.PI / 2,
          collide: false,
        });
      }
    }
    kit.place(silkLabel(kit, { text: 'GPU MODULE SXM', size: 2.2 }), { x: -8, y: TOP.plaza, z: -97.6, collide: false });
    kit.place(
      ledBank(kit, { size: 0.55, items: [-2, -1, 0, 1, 2].map((i) => ({ x: i * 2.2, y: 0, z: 0, color: i === 2 ? 'red' : i % 2 ? 'amber' : 'green', rate: i === 2 ? 0.5 : i % 2 ? 1.7 : 0, phase: i * 0.21 })) }),
      { x: 8, y: TOP.plaza, z: -97.6, collide: false },
    );

    // lint fibres lying across the street
    place(lintFibres(kit, { count: 60, area: { x0: -50, x1: 50, z0: -130, z1: 70 }, y: 0, seed: 7 }), 0, 0);

    // ---- merge everything static into a handful of draw calls ----
    kit.bake({ grime: true });

    // dust motes catching the key light
    const motes = b.addFloatingMotes({
      count: 150,
      bounds: { minX: -30, maxX: 30, minY: -2, maxY: 14, minZ: -112, maxZ: 62 },
      color: 0xdfe6ee,
      size: 0.035,
    });

    // ================================================================
    // 3. HANDLE
    // ================================================================
    // Story props (docs/ENVIRONMENTAL_STORYTELLING.md): D-03 on the court, D-04 on the island, Maren's repair note
    const storyTextures = [];
    for (const d of [
      buildDeadDrone(THREE, b, { position: new V(-3.4, TOP.court + 0.06, -0.8), yaw: 0.6, tilt: 0.25, tag: 'D-03' }),
      buildDeadDrone(THREE, b, { position: new V(1.7, TOP.island + 0.06, -63.6), yaw: -1.1, tilt: 0.5, tag: 'D-04' }),
    ]) storyTextures.push(...d.userData.textures);
    const holtNote = buildAssetSticker(THREE, b, {
      position: new V(-3.5, TOP.cap1 + 0.012, -13.3),
      yaw: 0.3,
      width: 1.3,
      lines: ['C114 REPLACED · M. HOLT', 'keep it running. it matters.', 'job 1142 · do not cancel'],
    });
    storyTextures.push(...holtNote.userData.textures);

    // Round M: the power rail energises at the zone start and again when BROWNOUT's power comes back: a bright front
    // runs along the copper route traces (34 m/s), so the route is shown in the first seconds
    const traceBoot = kit.m.traceBoot;
    const offBootStart = ctx.bus.on('level:start', (d) => {
      if (d?.id === 'board' && traceBoot) {
        railHold = false;
        traceBoot.value = 0;
      }
    });
    // round Q: the copper goes dark with the blackout and stays dark (railHold) until the rails come back; the front then
    // restarts 8 m behind the drone (round P) at the moment the lights return, not 0.85 s later at the event's end
    let railHold = false;
    const offBootDark = ctx.bus.on('brownout:dark', () => {
      if (!traceBoot) return;
      railHold = true;
      traceBoot.value = 0;
    });
    const offBootPower = ctx.bus.on('brownout:power', (d) => {
      railHold = false;
      if (traceBoot) traceBoot.value = d?.at ? Math.max(0, routeU(d.at.x, d.at.z) - 8) : 0;
    });
    const offBootAbort = ctx.bus.on('event:end', (d) => {
      if (d?.zone !== 'board' || !railHold) return;
      railHold = false; // aborted mid-blackout (respawn, retry): power straight back
      if (traceBoot) traceBoot.value = 1e4;
    });

    function update(dt, t) {
      if (traceBoot && !railHold && traceBoot.value < 1e3) traceBoot.value = traceBoot.value + 34 * dt > 400 ? 1e4 : traceBoot.value + 34 * dt;
      ferry1.setPose(0, 16 + Math.sin(t * 0.65) * 8.5);
      updateDocks(t);
      updateHold(dt);
      ferry2.setPose(Math.sin(t * 0.85) * 3.8, -56);
      ferry3.setPose(0, -82 + Math.cos(t * 0.75) * 8.2);
      motes.update(t);
      backdrop.update?.(dt, t);
    }

    const above = 1.05; // collectible hover height over a surface
    const level = {
      id: 'board',
      title: 'BOARD CITY',
      titleCamera: titleCameraPose,
      spawn: new V(0, TOP.pier + 0.85, 55.0),
      spawnYaw: 0,
      killY: KILL_Y,
      tokens: [
        new V(-1.8, TOP.r1 + above, 45),
        new V(2.0, TOP.r2 + above, 38.5),
        new V(0, TOP.r3 + above, 31),
        new V(0, TOP.ferry1 + above + 0.3, 16),
        new V(0, TOP.court + above, -3),
        new V(-3.5, TOP.cap1 + above, -14.5),
        new V(2.4, TOP.sink + above, -24.5),
        new V(4.2, TOP.cap2 + above, -35),
        new V(-2.5, TOP.over + above, -46),
        new V(0, TOP.ferry2 + above + 0.3, -56),
        new V(0, TOP.island + above, -65),
        new V(0, TOP.plaza + above, -100),
      ],
      coolers: [
        new V(3.6, TOP.court + above, -3),
        new V(4.2, TOP.cap2 + above, -36.8),
        new V(2.8, TOP.over + above, -46),
        new V(-5, TOP.plaza + above, -103),
      ],
      checkpoints: [new V(0, TOP.court + 0.45, 1.5), new V(0, TOP.over + 0.45, -46)], // review A: cp 1 was 1.6 m from the court bug
      enemySpawns: [
        { type: 'bug', position: new V(0, TOP.court, -4.5), patrol: [new V(-4, TOP.court, -4.5), new V(4, TOP.court, -4.5)] },
        { type: 'bug', position: new V(2.4, TOP.sink, -24.5), patrol: [new V(0.8, TOP.sink, -24.5), new V(4.0, TOP.sink, -24.5)] },
        // review A: was 2.0 m from checkpoint 2; round P: inward, capped and lifted over the socket field so it stays on the deck
        { type: 'leak', position: new V(-2.4, TOP.over, -48.4), maxRadius: 1.6, lift: 0.14 },
        { type: 'bitflip', position: new V(0, TOP.island, -65) },
        { type: 'bug', position: new V(0, TOP.plaza, -102), patrol: [new V(-6, TOP.plaza, -102), new V(6, TOP.plaza, -102)] },
        { type: 'leak', position: new V(4.5, TOP.plaza, -100) },
      ],
      interactables: [
        {
          // Round 11: BOARD CITY's cap bank. Discharge heat at the court, ride the sled over cap row 1, the heat sink
          // and cap row 2 to the overpass (skips three tokens and the sink cooler; the long way is the safe way).
          kind: 'capBank',
          id: 'board.capbank',
          position: new V(3.6, TOP.court, -7.0),
          yaw: -0.4,
          plate: new V(0, TOP.court, -7.5),
          plateSize: 1.8,
          charge: 22,
          target: new V(-1.0, TOP.over, -43.5),
          apexAbove: 2.6,
        },
        { kind: 'record', id: 'board.record2', title: 'HOLT · VOICE MEMO 2', position: new V(3.3, TOP.court, -0.4), yaw: -Math.PI / 2 },
        { kind: 'record', id: 'board.record3', title: 'HOLT · VOICE MEMO 3', position: new V(-4.6, TOP.plaza, -95.5), yaw: Math.PI / 2 },
      ],
      storyAnchors: [
        { id: 'board.drone03', position: new V(-2.4, TOP.court + 0.8, -1.5), radius: 4.2 },
        { id: 'board.note', position: new V(-3.0, TOP.cap1 + 0.8, -13.6), radius: 3.6 },
        { id: 'board.drone04', position: new V(1.0, TOP.island + 0.8, -63.0), radius: 4.2 },
      ],
      // Rubber duck: left edge of the island, off the line, looking at the route
      duck: { position: new V(-3.0, TOP.island, -66.0), yaw: -Math.PI / 2 },
      exit: { position: new V(0, TOP.plaza + 0.55, -112.0), radius: 2.1 },
      heatRate: 1.35,
      update,
      dispose() {
        dockLamps.geometry.dispose();
        dockLamps.material.dispose();
        holdRings.geometry.dispose();
        holdRings.material.dispose();
        offHoldDark();
        offHoldPower();
        offHoldEnd();
        offHoldStart();
        offBootStart();
        offBootPower();
        offBootDark();
        offBootAbort();
        backdrop.dispose?.();
        for (const l of lights) l.dispose?.();
        for (const body of bodies) {
          try {
            if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
          } catch {
            /* world already cleared */
          }
        }
        bodies.length = 0;
        kit.dispose();
        for (const tx of storyTextures) tx.dispose();
        b.dispose();
      },
    };
    return level;
  },
};

export default boardLevel;
