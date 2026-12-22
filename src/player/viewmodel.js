/**
 * OVERCLOCK — first-person drone viewmodel.
 *
 * The drone's own body, seen the way AAA first-person games show hands and a weapon:
 * two small machined manipulator arms in the lower corners and the front lip of the
 * chassis along the bottom edge of the frame, with tiny screws, status LEDs and cables.
 *
 * Rendering notes (these are the constraints that shaped the code):
 * - The rig is a child of the gameplay camera, so it inherits bob, dip, shake, roll and
 *   the FOV kick for free; `update()` adds only *relative* motion (springs, bob, gestures).
 * - depthTest/depthWrite are off and renderOrder is high. The camera sits inside the player
 *   capsule, so a wall can legitimately be closer than the arms — depth testing would let
 *   the world slice through them. Painter's order replaces it, far→near:
 *   lip aluminium (10) → black anodized (11) → arm aluminium (12) → LEDs (13/14).
 * - Everything is merged per material: 5 draw calls for the whole rig.
 * - Materials are clones of the shared hardware library (brushed aluminium / dark chassis)
 *   so the arms pick up the same anisotropic streaks and surface grain as the world.
 * - FOV is compensated non-uniformly in X and Y only (never in Z), so the arms keep the
 *   same screen size at every FOV and the same distance from the lens — and therefore the
 *   same depth-of-field blur.
 */

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getSharedMaterials } from '../render/materials.js';
import { createHeatLabelTexture, heatLabelCount } from './heatLabel.js';

/** The FOV the rig was authored at; FOV compensation is relative to this. */
const BASE_FOV = 75;
/** Aspect the rig was authored at (16:9). */
const BASE_ASPECT = 16 / 9;
/** Each arm is authored at full size, then shrunk about its shoulder to sit small in the corner. */
const ARM_SCALE = 0.74;
/**
 * Height of the chassis lip below the lens. The baseline (-0.478) put a full-width bright rail across the bottom
 * ~9 % of the frame, under the temperature gauge (docs/ART_DIRECTION.md issue 2). Lower = thinner sliver.
 */
const LIP_Y = -0.506;

const ORDER_LIP = 10;
const ORDER_BLACK = 11;
const ORDER_ALU = 12;
const ORDER_LED_GREEN = 13;
const ORDER_LED_AMBER = 14;
const ORDER_LABEL = 12.5; // round S: after the aluminium, before the LEDs

// Vertex-colour tints (multipliers on the shared material's base colour).
const TINT = {
  alu: 0xd9dde0,
  aluBright: 0xffffff,
  aluDark: 0xa4abb1,
  aluShadow: 0x2c3034, // dark inlay drawn with the aluminium mesh (grooves, screw slots)
  screw: 0xe6e9ec,
  steel: 0xc4cacf,
  black: 0xffffff,
  blackSoft: 0xd9dde0,
  rubber: 0xb4b9bd,
  copper: 0xc98a52,
};

const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

/** Shortest signed angle, so a yaw wrap (π → -π) does not fire a fake whip. */
function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Build the merged geometry for the rig.
 * Parts are appended far→near inside each material so painter's order stays correct.
 * @param {any} THREE
 */
function buildGeometry(THREE) {
  /** @type {any[]} */ const lipGeos = [];
  /** @type {any[]} */ const blackGeos = [];
  /** @type {any[]} */ const aluGeos = [];
  /** @type {any[]} */ const greenGeos = [];
  /** @type {any[]} */ const amberGeos = [];

  let seed = 0x9e3779b9;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const UP = new THREE.Vector3(0, 1, 0);

  /** @param {any[]} list @param {any} geo */
  function add(list, geo, color, tint = 0.04) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv1');
    g.deleteAttribute('tangent');
    const c = new THREE.Color(color);
    const k = 1 + (rnd() * 2 - 1) * tint; // per-part brightness variation: machined parts are never identical
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r * k;
      arr[i * 3 + 1] = c.g * k;
      arr[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    list.push(g);
  }

  /** position + euler (YXZ) → matrix */
  function M(px, py, pz, rx = 0, ry = 0, rz = 0) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
  }

  function box(list, w, h, d, m, color, opts = {}) {
    const r = Math.max(0.0008, Math.min(w, h, d) * (opts.bevel ?? 0.18));
    const g = new RoundedBoxGeometry(w, h, d, opts.seg ?? 1, r);
    g.applyMatrix4(m);
    add(list, g, color, opts.tint);
  }

  /** cylinder along local +Y, then transformed */
  function cyl(list, rTop, rBottom, h, seg, m, color, opts = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, Boolean(opts.open));
    g.applyMatrix4(m);
    add(list, g, color, opts.tint);
  }

  /** rod between two points, oriented along the segment */
  function rod(list, a, b, rA, rB, seg, color, opts = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (!(len > 1e-5)) return;
    const g = new THREE.CylinderGeometry(rB, rA, len, seg, 1, false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
    g.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
    add(list, g, color, opts.tint);
  }

  /** cable / wire */
  function cable(list, pts, radius, color, opts = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const g = new THREE.TubeGeometry(curve, opts.segs ?? 16, radius, opts.radial ?? 5, false);
    add(list, g, color, opts.tint ?? 0.015);
  }

  /** slotted screw head sitting on a surface (n = outward normal) */
  function screw(list, px, py, pz, nx, ny, nz, r, color = TINT.screw) {
    const dir = new THREE.Vector3(nx, ny, nz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    const headH = r * 0.6;
    const head = new THREE.CylinderGeometry(r, r * 0.88, headH, 10, 1, false);
    head.applyQuaternion(q);
    head.translate(px + dir.x * headH * 0.34, py + dir.y * headH * 0.34, pz + dir.z * headH * 0.34);
    add(list, head, color, 0.02);
    // slot — a dark inlay drawn right after the head so it always reads
    const slot = new THREE.BoxGeometry(r * 1.72, r * 0.26, r * 0.3);
    slot.applyQuaternion(q);
    slot.translate(px + dir.x * headH * 0.7, py + dir.y * headH * 0.7, pz + dir.z * headH * 0.7);
    add(list, slot, TINT.aluShadow, 0.02);
  }

  // ---------------------------------------------------------------- chassis lip
  // A straight machined edge across the bottom of the frame: brushed plate, a raised
  // rail that catches the key light, a shadow gap, screws and status LEDs.
  const lipM = M(0, LIP_Y, -0.525, 0.56, 0, 0);
  const onLip = (m) => lipM.clone().multiply(m);

  box(lipGeos, 1.95, 0.076, 0.19, lipM, TINT.alu, { bevel: 0.2, seg: 2 });
  // raised front rail (bright machined edge)
  box(lipGeos, 1.95, 0.019, 0.044, onLip(M(0, 0.043, -0.088)), TINT.alu, { bevel: 0.34, seg: 2 }); // was aluBright: a hot white band on every frame
  // shadow gap between rail and plate
  box(lipGeos, 1.86, 0.009, 0.013, onLip(M(0, 0.039, -0.055)), TINT.aluShadow, { bevel: 0.3 });
  // machined inlay tracks on the plate sliver that peeks below the rail
  box(lipGeos, 1.58, 0.004, 0.0045, onLip(M(0, 0.0390, -0.0575)), TINT.aluShadow, { bevel: 0.4 });
  box(lipGeos, 1.26, 0.004, 0.0045, onLip(M(0, 0.0390, -0.0505)), TINT.aluShadow, { bevel: 0.4 });
  // machined end caps
  for (const sx of [-1, 1]) {
    box(lipGeos, 0.028, 0.062, 0.175, onLip(M(sx * 0.965, 0.004, 0.0)), TINT.aluDark, { bevel: 0.3, seg: 2 });
  }
  // Slotted screws sit on the TOP FACE of the rail: it is tilted toward the lens, so it is the
  // machined band the camera actually sees (the plate top sits below the bottom frame edge).
  const railTop = onLip(M(0, 0.0525, -0.088));
  const railUp = new THREE.Vector3(0, 1, 0).transformDirection(railTop);
  for (const x of [-0.60, -0.44, 0.0, 0.44, 0.60]) {
    const p = new THREE.Vector3(x, 0, 0).applyMatrix4(railTop);
    screw(lipGeos, p.x, p.y, p.z, railUp.x, railUp.y, railUp.z, 0.0054);
  }

  // status LEDs set into that rail face: green PWR (left) + amber data activity (right)
  for (const spec of [
    { x: -0.30, amber: false },
    { x: 0.30, amber: true },
  ]) {
    box(lipGeos, 0.038, 0.003, 0.030, onLip(M(spec.x, 0.0520, -0.088)), TINT.aluDark, { bevel: 0.3 });
    box(lipGeos, 0.032, 0.007, 0.024, onLip(M(spec.x, 0.0535, -0.088)), TINT.aluShadow, { bevel: 0.35 });
    // lens sits proud of the bezel and is drawn after the aluminium (own LED mesh, order 13/14)
    box(spec.amber ? amberGeos : greenGeos, 0.018, 0.006, 0.011, onLip(M(spec.x, 0.0595, -0.088)), 0xffffff, { bevel: 0.4, tint: 0 });
  }

  // ---------------------------------------------------------------- manipulator arms
  /**
   * @param {number} sx -1 left, +1 right (outward direction)
   * @param {any} sh shoulder @param {any} el elbow @param {any} wr wrist
   * @param {'pincer'|'driver'} tool
   */
  function buildArm(sx, sh, el, wr, tool) {
    /** @type {any[]} */ const alu = [];
    /** @type {any[]} */ const black = [];
    /** @type {any[]} */ const green = [];
    /** @type {any[]} */ const amber = [];

    // shoulder: matte black anodized housing with a machined cap
    box(black, 0.092, 0.078, 0.086, M(sh.x, sh.y, sh.z), TINT.black, { bevel: 0.3, seg: 2, tint: 0.08 });
    box(black, 0.102, 0.014, 0.096, M(sh.x, sh.y - 0.036, sh.z), TINT.blackSoft, { bevel: 0.3, seg: 2 });
    box(alu, 0.068, 0.011, 0.064, M(sh.x, sh.y + 0.045, sh.z), TINT.alu, { bevel: 0.3, seg: 2 });
    // housing screws
    screw(alu, sh.x - 0.020, sh.y + 0.051, sh.z, 0, 1, 0, 0.0042);
    screw(alu, sh.x + 0.020, sh.y + 0.051, sh.z, 0, 1, 0, 0.0042);
    screw(alu, sh.x, sh.y - 0.006, sh.z + 0.0435, 0, 0, 1, 0.0046);

    // upper link: aluminium tube butting the housing
    const upDir = new THREE.Vector3().subVectors(el, sh).normalize();
    const upStart = new THREE.Vector3().copy(sh).addScaledVector(upDir, 0.050);
    rod(alu, upStart, el, 0.0135, 0.0112, 12, TINT.alu);
    // machined collar at the housing exit
    cyl(alu, 0.0158, 0.0158, 0.012, 12, M(upStart.x, upStart.y, upStart.z)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(UP, upDir.clone()),
      )), TINT.aluDark, { tint: 0.02 });

    // elbow: dark hub with a steel pin
    cyl(alu, 0.0195, 0.0195, 0.026, 14, M(el.x, el.y, el.z, 0, Math.PI / 2, 0), TINT.aluShadow);
    cyl(alu, 0.0118, 0.0118, 0.034, 12, M(el.x, el.y, el.z, 0, Math.PI / 2, 0), TINT.steel);
    screw(alu, el.x, el.y, el.z + 0.0175, 0, 0, 1, 0.0042);

    // forearm
    const foreDir = new THREE.Vector3().subVectors(wr, el).normalize();
    const foreStart = new THREE.Vector3().copy(el).addScaledVector(foreDir, 0.022);
    const foreEnd = new THREE.Vector3().copy(wr).addScaledVector(foreDir, -0.017);
    rod(alu, foreStart, foreEnd, 0.0108, 0.0088, 10, TINT.alu);
    // rubber boot over the forearm root
    cyl(black, 0.0128, 0.0128, 0.014, 10, M(foreStart.x, foreStart.y, foreStart.z)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(UP, foreDir.clone()),
      )), TINT.rubber, { tint: 0.02 });

    // wrist block + collar
    box(alu, 0.032, 0.030, 0.032, M(wr.x, wr.y, wr.z), TINT.steel, { bevel: 0.32, seg: 2 });
    box(alu, 0.036, 0.007, 0.036, M(wr.x, wr.y + 0.017, wr.z), TINT.alu, { bevel: 0.3, seg: 2 });
    screw(alu, wr.x, wr.y - 0.016, wr.z + 0.017, 0, 0, 1, 0.0038);
    // status LED set into the camera-facing (+Z) face of the wrist block, in a dark bezel
    // (top faces point away from the lens — the rig sits below the camera, so +Z is what reads)
    box(alu, 0.013, 0.0085, 0.0025, M(wr.x, wr.y + 0.001, wr.z + 0.0162), TINT.aluShadow, { bevel: 0.3 });
    box(tool === 'pincer' ? amber : green, 0.0078, 0.0048, 0.0036, M(wr.x, wr.y + 0.001, wr.z + 0.0172), 0xffffff, { bevel: 0.4, tint: 0 });

    if (tool === 'pincer') {
      // open two-finger gripper
      box(alu, 0.030, 0.019, 0.026, M(wr.x + sx * 0.004, wr.y + 0.004, wr.z - 0.024), TINT.alu, { bevel: 0.3, seg: 2 });
      for (const f of [-1, 1]) {
        box(alu, 0.0065, 0.030, 0.0085,
          M(wr.x + sx * 0.004 + f * 0.0115, wr.y + 0.024, wr.z - 0.034, 0.16, 0, -f * 0.20),
          TINT.aluBright, { bevel: 0.35 });
        box(alu, 0.0055, 0.010, 0.0075,
          M(wr.x + sx * 0.004 + f * 0.0165, wr.y + 0.040, wr.z - 0.037, 0.16, 0, -f * 0.20),
          TINT.aluShadow, { bevel: 0.35 });
      }
    } else {
      // hex driver: shaft along the forearm, rubber grip band, dark bit
      const tip = new THREE.Vector3().copy(wr).addScaledVector(foreDir, 0.062);
      const shaftStart = new THREE.Vector3().copy(wr).addScaledVector(foreDir, 0.014);
      rod(alu, shaftStart, tip, 0.0072, 0.0062, 10, TINT.steel);
      cyl(black, 0.0092, 0.0092, 0.016, 10, M(wr.x + foreDir.x * 0.020, wr.y + foreDir.y * 0.020, wr.z + foreDir.z * 0.020)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(
          new THREE.Quaternion().setFromUnitVectors(UP, foreDir.clone()),
        )), TINT.rubber, { tint: 0.02 });
      rod(alu, new THREE.Vector3().copy(tip).addScaledVector(foreDir, -0.006), tip, 0.0034, 0.0030, 6, TINT.aluShadow);
    }

    // power cable: shoulder → out of frame at the bottom corner
    cable(black, [
      [sh.x + sx * 0.012, sh.y - 0.048, sh.z + 0.006],
      [sh.x + sx * 0.048, sh.y - 0.090, sh.z - 0.010],
      [sh.x + sx * 0.105, sh.y - 0.150, sh.z - 0.034],
      [sh.x + sx * 0.170, sh.y - 0.220, sh.z - 0.060],
    ], 0.0056, TINT.rubber, { segs: 14, radial: 5 });
    // strain relief where the cable leaves the housing
    box(black, 0.014, 0.020, 0.014, M(sh.x + sx * 0.014, sh.y - 0.052, sh.z + 0.004), TINT.blackSoft, { bevel: 0.35 });

    // Shrink the whole arm about its shoulder so it sits small in the corner while the
    // shoulder mount stays put on the chassis lip.
    const shrink = new THREE.Matrix4()
      .makeTranslation(sh.x, sh.y, sh.z)
      .multiply(new THREE.Matrix4().makeScale(ARM_SCALE, ARM_SCALE, ARM_SCALE))
      .multiply(new THREE.Matrix4().makeTranslation(-sh.x, -sh.y, -sh.z));
    for (const g of alu) { g.applyMatrix4(shrink); aluGeos.push(g); }
    for (const g of black) { g.applyMatrix4(shrink); blackGeos.push(g); }
    for (const g of green) { g.applyMatrix4(shrink); greenGeos.push(g); }
    for (const g of amber) { g.applyMatrix4(shrink); amberGeos.push(g); }
  }

  buildArm(
    -1,
    new THREE.Vector3(-0.392, -0.286, -0.398),
    new THREE.Vector3(-0.298, -0.226, -0.410),
    new THREE.Vector3(-0.230, -0.178, -0.438),
    'pincer',
  );
  buildArm(
    1,
    new THREE.Vector3(0.388, -0.298, -0.396),
    new THREE.Vector3(0.288, -0.246, -0.412),
    new THREE.Vector3(0.206, -0.208, -0.440),
    'driver',
  );

  // Round R: the heat label lies flat on the chassis lip's front rail, left of centre, where the status LEDs are seen
  const label = new THREE.PlaneGeometry(0.07, 0.0175);
  label.applyMatrix4(onLip(M(-0.15, 0.0534, -0.088, -Math.PI / 2, 0, 0)));

  return {
    label,
    lip: mergeGeometries(lipGeos, false),
    black: mergeGeometries(blackGeos, false),
    alu: mergeGeometries(aluGeos, false),
    green: mergeGeometries(greenGeos, false),
    amber: mergeGeometries(amberGeos, false),
  };
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @returns {{ update: (dt:number, playerState?:any) => void, setVisible: (v:boolean) => void, dispose: () => void, object: any }}
 */
export function createViewmodel(ctx) {
  const { THREE, camera, scene } = ctx;

  const geos = buildGeometry(THREE);

  // Clones of the shared hardware materials: same brushed-aluminium streaks and chassis
  // grain as the world, but depth-tested off and tinted per part via vertex colours.
  const shared = getSharedMaterials().materials;
  const matAlu = shared.aluminiumBrushed.clone();
  matAlu.vertexColors = true;
  matAlu.depthTest = false;
  matAlu.depthWrite = false;
  matAlu.side = THREE.FrontSide;

  const matBlack = shared.darkChassis.clone();
  matBlack.vertexColors = true;
  matBlack.color.setHex(0x1b1f23); // matte black anodized: knock the plate texture down to near-black
  matBlack.roughness = 0.72;
  matBlack.metalness = 0.72;
  matBlack.depthTest = false;
  matBlack.depthWrite = false;

  /** @param {number} hex @param {number} base */
  function makeLedMaterial(hex, base) {
    return new THREE.MeshStandardMaterial({
      color: 0x050607,
      emissive: hex,
      emissiveIntensity: base,
      roughness: 0.32,
      metalness: 0.0,
      depthTest: false,
      depthWrite: false,
    });
  }
  // ACES desaturates emissives above ~1.5 to white, and bloom only kicks in past ~0.85
  // luminance: these bases keep green/green-cyan and keep amber a saturated orange dot.
  const LED_GREEN_BASE = 1.5;
  const LED_AMBER_BASE = 1.3;
  const matLedGreen = makeLedMaterial(0x34ff8c, LED_GREEN_BASE);
  const matLedAmber = makeLedMaterial(0xff8a1e, LED_AMBER_BASE);

  const rig = new THREE.Group();
  rig.name = 'drone-viewmodel';
  rig.matrixAutoUpdate = true;

  /** @type {any[]} */
  const meshes = [];
  /** @param {any} geo @param {any} mat @param {number} order @param {string} name */
  function addMesh(geo, mat, order, name) {
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.frustumCulled = false; // camera-locked and always on screen; never let a stale bound cull it
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    rig.add(mesh);
    meshes.push(mesh);
    return mesh;
  }

  addMesh(geos.lip, matAlu, ORDER_LIP, 'viewmodel-lip');
  addMesh(geos.black, matBlack, ORDER_BLACK, 'viewmodel-black');
  addMesh(geos.alu, matAlu, ORDER_ALU, 'viewmodel-alu');
  addMesh(geos.green, matLedGreen, ORDER_LED_GREEN, 'viewmodel-led-green');
  addMesh(geos.amber, matLedAmber, ORDER_LED_AMBER, 'viewmodel-led-amber');

  // Round R: a heat label on the chassis lip. It records the hottest the drone has been on this attempt, dot by dot,
  // and clears only when an attempt starts (level:start covers retries, which reuse this viewmodel).
  const heatLabel = createHeatLabelTexture(THREE, 0);
  const matHeatLabel = new THREE.MeshStandardMaterial({
    map: heatLabel.texture,
    roughness: 0.82,
    metalness: 0,
    depthTest: false,
    depthWrite: false,
  });
  addMesh(geos.label, matHeatLabel, ORDER_LABEL, 'viewmodel-heat-label');
  let heatPeak = 45;
  const offLabelStart = ctx.bus?.on?.('level:start', () => {
    heatPeak = 45;
    heatLabel.draw(0);
  });

  // A camera is not normally in the scene graph; a camera child only renders if it is.
  if (!camera.parent) scene.add(camera);
  camera.add(rig);
  rig.visible = false;

  const S = {
    t: 0,
    // gait
    bobPhase: 0,
    bobAmp: 0,
    air: 0,
    // camera-relative inertia
    lagYaw: 0,
    lagYawV: 0,
    lagPitch: 0,
    lagPitchV: 0,
    lagX: 0,
    lagXV: 0,
    // gestures
    lift: 0,
    liftV: 0,
    dip: 0,
    dipV: 0,
    tuck: 0,
    push: 0,
    pushV: 0,
    pound: false,
    // fit
    fovScale: 1,
    aspectScale: 1,
    // tracking
    prevYaw: null,
    prevPitch: 0,
    prevVx: 0,
    prevVy: 0,
    prevVz: 0,
    prevGrounded: true,
    init: false,
  };

  /**
   * @param {number} dt
   * @param {any} [playerState] the player controller (position/velocity/yaw/pitch/grounded/dashBlurRatio)
   * @param {{ temp?: number, throttled?: boolean }} [heatState] optional thermal state for diegetic arm LEDs
   */
  function update(dt, playerState, heatState) {
    const d = clamp(dt, 0, 0.05);
    S.t += d;

    const p = playerState || {};
    const vel = p.velocity;
    const vx = finite(vel?.x);
    const vy = finite(vel?.y);
    const vz = finite(vel?.z);
    const yaw = finite(p.yaw, S.prevYaw ?? 0);
    const pitch = finite(p.pitch, S.prevPitch);
    const grounded = Boolean(p.grounded);
    const horiz = Math.hypot(vx, vz);
    const invDt = d > 1e-4 ? 1 / d : 0;

    if (!S.init) {
      S.init = true;
      S.prevYaw = yaw;
      S.prevPitch = pitch;
      S.prevVx = vx;
      S.prevVy = vy;
      S.prevVz = vz;
      S.prevGrounded = grounded;
    }

    // ---------------- read the controller ----------------
    // Public fields give yaw/pitch/grounded/velocity/isDashing/dashBlurRatio. Everything
    // else (jump, wall jump, landing, pound) is derived from velocity deltas, so the
    // viewmodel needs no extra contract on the controller.
    const dVx = vx - S.prevVx;
    const dVz = vz - S.prevVz;
    const dVy = vy - S.prevVy;
    const yawRate = invDt > 0 ? clamp(angleDelta(yaw, S.prevYaw) * invDt, -14, 14) : 0;
    const pitchRate = invDt > 0 ? clamp((pitch - S.prevPitch) * invDt, -14, 14) : 0;

    const dash = clamp(finite(p.dashBlurRatio, p.isDashing ? 1 : 0), 0, 1);
    S.tuck += (dash - S.tuck) * Math.min(1, d * (dash > S.tuck ? 26 : 9));

    // ground pound: the controller drops at -32 m/s with no other state exposed
    const wasPounding = S.pound;
    S.pound = !grounded && vy < -18;

    // landing: dip proportional to impact (pound gets the big one)
    if (grounded && !S.prevGrounded) {
      const impact = clamp(Math.abs(S.prevVy) / 14, 0, 1);
      S.dipV += 22 * impact + (wasPounding ? 18 : 0);
    }
    // jump / double jump: upward velocity kick
    if (!grounded && dVy > 4 && vy > 3) {
      S.liftV += 16 + Math.min(8, vy * 0.75);
    }
    // wall jump: big instant lateral kick while rising
    const lateralKick = Math.hypot(dVx, dVz);
    if (!grounded && dVy > 3 && lateralKick > 3.0 && S.tuck < 0.25) {
      S.pushV -= 20 * Math.sign(dVx || 1);
    }

    // ---------------- springs ----------------
    // Inertia: the rig trails the camera's rotation (arms have mass).
    const targetLagYaw = clamp(-yawRate * 0.011, -0.075, 0.075);
    const targetLagPitch = clamp(-pitchRate * 0.010, -0.06, 0.06);
    S.lagYawV += ((targetLagYaw - S.lagYaw) * 120 - S.lagYawV * 16) * d;
    S.lagYaw += S.lagYawV * d;
    S.lagPitchV += ((targetLagPitch - S.lagPitch) * 120 - S.lagPitchV * 16) * d;
    S.lagPitch += S.lagPitchV * d;
    // lateral swing from turning: the rig leans out of the turn
    const targetLagX = clamp(yawRate * 0.0045, -0.02, 0.02);
    S.lagXV += ((targetLagX - S.lagX) * 90 - S.lagXV * 15) * d;
    S.lagX += S.lagXV * d;

    S.liftV += ((0 - S.lift) * 190 - S.liftV * 17) * d;
    S.lift += S.liftV * d;
    S.dipV += ((0 - S.dip) * 210 - S.dipV * 19) * d;
    S.dip += S.dipV * d;
    S.pushV += ((0 - S.push) * 150 - S.pushV * 16) * d;
    S.push += S.pushV * d;

    // ---------------- gait ----------------
    if (grounded) {
      S.bobPhase += horiz * d * 1.7;
      S.bobAmp += (clamp(horiz / 8.8, 0, 1) - S.bobAmp) * Math.min(1, d * 9);
    } else {
      S.bobAmp += (0 - S.bobAmp) * Math.min(1, d * 5);
    }
    S.air += ((grounded ? 0 : 1) - S.air) * Math.min(1, d * 7);
    const bobY = Math.sin(S.bobPhase * 2) * 0.0105 * S.bobAmp;
    const bobX = Math.cos(S.bobPhase) * 0.0062 * S.bobAmp;
    const bobRoll = Math.cos(S.bobPhase) * 0.013 * S.bobAmp;

    const rise = clamp(vy / 11, 0, 1) * S.air;
    const fall = clamp(-vy / 30, 0, 1) * S.air;

    // idle breathing — the drone is alive even when standing still
    const breathe = Math.sin(S.t * 1.55) * 0.6 + Math.sin(S.t * 0.73 + 1.7) * 0.4;
    const idleDrift = Math.sin(S.t * 0.41);

    // ---------------- compose ----------------
    // Everything is relative to the camera: 0 = the authored pose.
    const px = bobX + S.lagX + S.push * 0.030;
    const py =
      bobY +
      breathe * 0.0024 +
      S.lift * 0.030 -
      S.dip * 0.060 +
      rise * 0.009 * S.air -
      fall * 0.013 * S.air -
      S.tuck * 0.020;
    const pz = S.tuck * 0.055 + fall * 0.010 * S.air;

    const rx =
      S.lagPitch * 0.85 +
      S.lift * 0.095 -
      S.dip * 0.095 -
      S.tuck * 0.135 +
      rise * 0.045 * S.air -
      fall * 0.035 * S.air;
    const ry = S.lagYaw * 0.9 - S.push * 0.030;
    const rz = bobRoll + idleDrift * 0.006 + S.push * 0.060;

    rig.position.set(finite(px), finite(py), finite(pz));
    rig.rotation.set(finite(rx), finite(ry), finite(rz));

    // ---------------- fit: FOV + aspect ----------------
    // Non-uniform in X/Y only: keeps the arms the same screen size at every FOV while
    // their distance from the lens (and so their depth-of-field blur) never changes.
    const fov = clamp(finite(camera.fov, BASE_FOV), 40, 130);
    const halfTan = Math.tan((fov * Math.PI) / 360);
    const baseTan = Math.tan((BASE_FOV * Math.PI) / 360);
    const targetFovScale = clamp(halfTan / baseTan, 0.85, 1.9);
    const aspect = clamp(finite(camera.aspect, BASE_ASPECT), 0.4, 4);
    const targetAspectScale = clamp(aspect / BASE_ASPECT, 0.62, 1.5);
    S.fovScale += (targetFovScale - S.fovScale) * Math.min(1, d * 8);
    S.aspectScale += (targetAspectScale - S.aspectScale) * Math.min(1, d * 8);
    rig.scale.set(S.fovScale * S.aspectScale, S.fovScale, 1);

    // status LEDs react diegetically to GPU temperature & throttle (Dead Space rule)
    const tempC = finite(heatState?.temp, 45);
    const throttled = Boolean(heatState?.throttled) || tempC >= 90;
    if (tempC > heatPeak) {
      heatPeak = tempC;
      heatLabel.draw(heatLabelCount(heatPeak)); // redraws only when a dot changes
    }
    const pulse = 0.8 + Math.sin(S.t * 3.1) * 0.14 + Math.sin(S.t * 11.7) * 0.06;
    if (throttled) {
      const stutter = Math.sin(S.t * 31.0) > -0.25 ? 1.55 : 0.35;
      matLedGreen.emissive.setHex(0xff3b2f);
      matLedAmber.emissive.setHex(0xff3b2f);
      matLedGreen.emissiveIntensity = LED_GREEN_BASE * 1.45 * stutter;
      matLedAmber.emissiveIntensity = LED_AMBER_BASE * 1.6 * stutter;
    } else if (tempC >= 78) {
      const warn = clamp((tempC - 78) / 12, 0, 1);
      const fastPulse = 0.72 + Math.sin(S.t * (7 + warn * 9)) * 0.36;
      matLedGreen.emissive.setHex(warn > 0.5 ? 0xff7a20 : 0xffb020);
      matLedAmber.emissive.setHex(0xff6b1e);
      matLedGreen.emissiveIntensity = LED_GREEN_BASE * (0.9 + warn * 0.5) * fastPulse;
      matLedAmber.emissiveIntensity = LED_AMBER_BASE * (1.0 + warn * 0.65) * fastPulse;
    } else {
      const led = clamp(pulse, 0.4, 1.2);
      matLedGreen.emissive.setHex(0x38ff9c);
      matLedAmber.emissive.setHex(0xffb020);
      matLedGreen.emissiveIntensity = LED_GREEN_BASE * led;
      matLedAmber.emissiveIntensity = LED_AMBER_BASE * clamp(pulse * 0.9 + Math.sin(S.t * 5.3) * 0.18, 0.35, 1.25);
    }

    // ---------------- remember ----------------
    S.prevYaw = yaw;
    S.prevPitch = pitch;
    S.prevVx = vx;
    S.prevVy = vy;
    S.prevVz = vz;
    S.prevGrounded = grounded;
  }

  function setVisible(v) {
    rig.visible = Boolean(v);
  }

  function dispose() {
    rig.removeFromParent();
    for (const m of meshes) m.geometry?.dispose();
    meshes.length = 0;
    matHeatLabel.dispose();
    offLabelStart?.();
    heatLabel.texture.dispose();
    matAlu.dispose();
    matBlack.dispose();
    matLedGreen.dispose();
    matLedAmber.dispose();
  }

  return { update, setVisible, dispose, object: rig };
}
