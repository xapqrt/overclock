// Server-chassis + datacenter backdrop shared by all zones (see ART_DIRECTION.md).
//
// Usage in a level's build(ctx):
//   const backdrop = addServerBackdrop(ctx, { zone: 'board', center: new THREE.Vector3(0, 0, -60), radius: 110 });
//   update(dt, t): backdrop.update(dt, t);   dispose(): backdrop.dispose();
//
// Visual only, no colliders. Everything here stays outside the play bounds and inside the
// camera far plane (360). Budget: <= 40 draw calls (merged + instanced, zero extra real-time lights).
//
// Layout (top view, -Z is "front" / cold aisle):
//
//   [ cold aisle: opposite 42U rack wall + receding side rows, ladder trays, fiber duct, LED bokeh ]
//   ====================  perforated front grille + chamfered frame  ====================  frontZ
//   |  [fan bulkhead + framed 7-blade server fans + finger guards + clear air baffles]  |
//   |  outer bays (|x| >= 0.78*R): DIMM banks, PCIe risers, PSU, braided cable looms    |
//   |                          level lives in centre                                    |
//   ====================  perforated rear grille + chamfered frame   ====================  rearZ
//   [ hot aisle: dimmer, warmer racks + exhaust vents + warm strips ]

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  makePowderCoatSteelTextures,
  makeHexGrilleTexture,
  makeRackFaceTextures,
  makeRaisedFloorTextures,
  makeBraidedSleeveTextures,
  makeFanHubStickerTexture,
  makeStampedLabelsTexture,
  makeDimmSpreaderTextures,
  makeRiserPcbTexture,
} from './backdropTextures.js';

const ZONE_LOOK = {
  intake: {
    cold: 0xbce6ff,
    coldPower: 1.45,
    coldRackEmissive: 1.25,
    coldFloorEmissive: 0.55,
    warm: 0xffb878,
    warmPower: 0.62,
    warmRackEmissive: 0.40,
    warmFloorEmissive: 0.20,
    coveColor: 0x9ed8ff,
    covePower: 1.05,
    ledMix: [0.46, 0.20, 0.28, 0.06],
    steelTint: 0x8d97a4,
  },
  board: {
    cold: 0xd4ebff,
    coldPower: 1.32,
    coldRackEmissive: 1.18,
    coldFloorEmissive: 0.48,
    warm: 0xffa458,
    warmPower: 0.80,
    warmRackEmissive: 0.48,
    warmFloorEmissive: 0.26,
    coveColor: 0xd8ecff,
    covePower: 0.85,
    ledMix: [0.48, 0.36, 0.11, 0.05],
    steelTint: 0x8a929c,
  },
  finale: {
    cold: 0xfff0d4,
    coldPower: 1.28,
    coldRackEmissive: 1.12,
    coldFloorEmissive: 0.45,
    warm: 0xff9f4a,
    warmPower: 1.0,
    warmRackEmissive: 0.62,
    warmFloorEmissive: 0.32,
    coveColor: 0xffe6b8,
    covePower: 0.95,
    ledMix: [0.38, 0.42, 0.14, 0.06],
    steelTint: 0x969188,
  },
};

// green, amber, blue, red — real server status LED colours
const LED_COLORS = [0x38ff7a, 0xffa424, 0x4aa8ff, 0xff3a2a];

// ---------- geometry batching helpers ----------

function normalizeForMerge(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const posCount = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

class GeometryBatch {
  constructor() {
    /** @type {THREE.BufferGeometry[]} */
    this.geos = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  /** Add a geometry transformed by position/rotation/scale (consumes nothing; callers can reuse base geos). */
  add(baseGeo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = normalizeForMerge(baseGeo);
    this._e.set(rx, ry, rz);
    this._q.setFromEuler(this._e);
    this._p.set(x, y, z);
    this._s.set(sx, sy, sz);
    this._m.compose(this._p, this._q, this._s);
    g.applyMatrix4(this._m);
    this.geos.push(g);
  }

  addMatrix(baseGeo, matrix) {
    const g = normalizeForMerge(baseGeo);
    g.applyMatrix4(matrix);
    this.geos.push(g);
  }

  /** Merge all accumulated geometries into one Mesh; returns null if empty. */
  build(material, track, name) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    if (!merged) return null;
    track(merged);
    const mesh = new THREE.Mesh(merged, material);
    if (name) mesh.name = name;
    return mesh;
  }

  /** Merge without creating a mesh (for InstancedMesh). */
  buildGeometry(track) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    if (!merged) return null;
    track(merged);
    return merged;
  }
}

function remapUV(geo, u0, v0, u1, v1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const uv = g.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    uv.needsUpdate = true;
  }
  return g;
}

function makeRoundedRectShape(w, h, r) {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Curved, swept, twisted PBT server fan blade (extruded scimitar airfoil).
 */
function makeFanBladeGeometry(R) {
  const shape = new THREE.Shape();
  shape.moveTo(R * 0.27, -R * 0.11);
  shape.quadraticCurveTo(R * 0.56, -R * 0.27, R * 0.87, -R * 0.12);
  shape.quadraticCurveTo(R * 0.94, -R * 0.02, R * 0.90, R * 0.10);
  shape.quadraticCurveTo(R * 0.68, R * 0.24, R * 0.27, R * 0.11);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: R * 0.024,
    bevelEnabled: true,
    bevelSize: R * 0.008,
    bevelThickness: R * 0.008,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.translate(0, 0, -R * 0.012);

  // progressive pitch twist + gentle aerodynamic camber from root to tip
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = Math.max(0, Math.min(1, (v.x - R * 0.25) / (R * 0.68)));
    const pitch = 0.66 - t * 0.30; // steeper near hub, flatter near tip like a real static-pressure fan
    const sweep = Math.sin(t * Math.PI) * R * 0.045;
    const ny = v.y * Math.cos(pitch) - v.z * Math.sin(pitch) + sweep;
    const nz = v.y * Math.sin(pitch) + v.z * Math.cos(pitch);
    p.setXYZ(i, v.x, ny, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Combined static server fan frame: square rounded outer frame, inner venturi bore,
 * 4 corner mounting screw holes, and 4 curved rear stator struts.
 */
function makeFanFrameGeometry(fanR, depth) {
  const half = fanR * 1.07;
  const outer = makeRoundedRectShape(half * 2, half * 2, fanR * 0.16);
  // central circular venturi bore
  const bore = new THREE.Path();
  bore.absarc(0, 0, fanR * 0.96, 0, Math.PI * 2, true);
  outer.holes.push(bore);
  // 4 corner screw mounting holes
  const holeOff = half - fanR * 0.13;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const h = new THREE.Path();
      h.absarc(sx * holeOff, sy * holeOff, fanR * 0.055, 0, Math.PI * 2, true);
      outer.holes.push(h);
    }
  }
  const body = new THREE.ExtrudeGeometry(outer, {
    depth,
    bevelEnabled: true,
    bevelSize: fanR * 0.015,
    bevelThickness: fanR * 0.015,
    bevelSegments: 1,
    curveSegments: 24,
  });
  body.translate(0, 0, -depth / 2);

  const batch = new GeometryBatch();
  batch.add(body);
  body.dispose();

  // subtle rear stator motor mount disc + 4 angled stator struts behind the blades
  const statorHub = new THREE.CylinderGeometry(fanR * 0.30, fanR * 0.30, depth * 0.22, 20);
  batch.add(statorHub, 0, 0, -depth * 0.36, Math.PI / 2, 0, 0);
  statorHub.dispose();

  const strutGeo = new THREE.BoxGeometry(fanR * 0.72, fanR * 0.055, depth * 0.16);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * (Math.PI / 2);
    batch.add(strutGeo, Math.cos(a) * fanR * 0.62, Math.sin(a) * fanR * 0.62, -depth * 0.36, 0, 0, a + 0.14);
  }
  strutGeo.dispose();

  const dummyTrack = (x) => x;
  return batch.buildGeometry(dummyTrack);
}

/**
 * Brushed stainless wire finger guard (concentric rings + 4 diagonal wire arms + screw eye tabs).
 */
function makeFingerGuardGeometry(fanR) {
  const batch = new GeometryBatch();
  const wireR = Math.max(0.14, fanR * 0.014);
  for (const frac of [0.34, 0.56, 0.78, 0.96]) {
    const ring = new THREE.TorusGeometry(fanR * frac, wireR, 6, 36);
    batch.add(ring, 0, 0, (1 - frac) * fanR * 0.02);
    ring.dispose();
  }
  // 4 diagonal wire arms reaching out to corner screws
  const armLen = fanR * 1.32;
  const armGeo = new THREE.CylinderGeometry(wireR * 1.1, wireR * 1.1, armLen, 6);
  const eyeGeo = new THREE.TorusGeometry(fanR * 0.07, wireR * 1.1, 6, 12);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * (Math.PI / 2);
    batch.add(armGeo, Math.cos(a) * armLen * 0.48, Math.sin(a) * armLen * 0.48, fanR * 0.022, 0, 0, a - Math.PI / 2);
    batch.add(eyeGeo, Math.cos(a) * fanR * 1.31, Math.sin(a) * fanR * 1.31, 0);
  }
  armGeo.dispose();
  eyeGeo.dispose();
  return batch.buildGeometry((x) => x);
}

/**
 * Sheet-metal fan-wall bulkhead with clean circular cutouts for each fan.
 */
function makeBulkheadGeometry(W, H, fanCenters, fanR, thickness) {
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, H);
  shape.lineTo(-W / 2, H);
  shape.closePath();

  for (const f of fanCenters) {
    const hole = new THREE.Path();
    hole.absarc(f.localX, f.localY, fanR * 0.96, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 24,
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * Clear translucent polycarbonate airflow shroud hood (curved quarter-arch shell).
 * Local space: (0,0) = wall-ceiling corner, +X goes inward toward center, -Y goes downward along wall.
 */
function makeBaffleSegmentGeometry(width, height, depth) {
  const t = Math.max(0.55, Math.min(1.1, width * 0.04));
  const segs = 14;
  const shape = new THREE.Shape();
  // outer curve from ceiling inward edge (width, 0) down to wall edge (0, -height)
  shape.moveTo(width, 0);
  for (let i = 1; i <= segs; i++) {
    const a = (i / segs) * (Math.PI / 2);
    shape.lineTo(Math.cos(a) * width, -Math.sin(a) * height);
  }
  // inner return curve (thin clear wall thickness)
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * (Math.PI / 2);
    shape.lineTo(Math.cos(a) * (width - t), -Math.sin(a) * (height - t));
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    bevelSegments: 1,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

// ---------- main API ----------

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ zone: 'intake'|'board'|'finale', center?: THREE.Vector3, radius?: number,
 *           floorY?: number, height?: number, lid?: boolean, fanWall?: boolean }} opts
 */
export function addServerBackdrop(ctx, opts) {
  const { scene } = ctx;
  const look = ZONE_LOOK[opts.zone] ?? ZONE_LOOK.board;
  const c = opts.center ?? new THREE.Vector3();
  const R = Math.min(opts.radius ?? 110, 140);
  const floorY = opts.floorY ?? c.y - 6;
  const H = opts.height ?? R * 0.75;
  const halfD = R * 1.3;
  const W = R * 2;
  const D = halfD * 2;
  const frontZ = c.z - halfD;
  const rearZ = c.z + halfD;
  const hasLid = opts.lid !== false;
  const hasFanWall = opts.fanWall !== false;

  const root = new THREE.Group();
  root.name = 'server-backdrop';
  scene.add(root);

  const disposables = [];
  const track = (x) => (disposables.push(x), x);

  // ---------- procedural textures ----------
  const steelTex = makePowderCoatSteelTextures();
  track(steelTex.map); track(steelTex.roughnessMap); track(steelTex.bumpMap);

  const grilleAlpha = track(makeHexGrilleTexture());
  grilleAlpha.repeat.set(Math.round(R / 5.5), Math.round(H / 5.5));

  const coldRackTex = makeRackFaceTextures({ mode: 'cold', tint: look.cold, seed: 202 });
  track(coldRackTex.map); track(coldRackTex.emissiveMap); track(coldRackTex.roughnessMap);

  const hotRackTex = makeRackFaceTextures({ mode: 'hot', tint: look.warm, seed: 404 });
  track(hotRackTex.map); track(hotRackTex.emissiveMap); track(hotRackTex.roughnessMap);

  const coldFloorTex = makeRaisedFloorTextures({ mode: 'cold', tint: look.cold });
  track(coldFloorTex.map); track(coldFloorTex.emissiveMap);

  const hotFloorTex = makeRaisedFloorTextures({ mode: 'hot', tint: look.warm });
  track(hotFloorTex.map); track(hotFloorTex.emissiveMap);

  const sleeveTex = makeBraidedSleeveTextures();
  track(sleeveTex.map); track(sleeveTex.bumpMap);

  const hubStickerTex = track(makeFanHubStickerTexture());
  const labelsTex = track(makeStampedLabelsTexture());

  const dimmTex = makeDimmSpreaderTextures();
  track(dimmTex.map); track(dimmTex.bumpMap);

  const riserTex = track(makeRiserPcbTexture());

  // ---------- materials (strictly no extra real-time lights) ----------
  const matSteel = track(new THREE.MeshStandardMaterial({
    color: look.steelTint,
    map: steelTex.map,
    roughnessMap: steelTex.roughnessMap,
    bumpMap: steelTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.62,
    metalness: 0.56,
    side: THREE.DoubleSide,
  }));

  const matDarkMetal = track(new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    roughness: 0.52,
    metalness: 0.68,
    side: THREE.DoubleSide,
  }));

  const matHardware = track(new THREE.MeshStandardMaterial({
    color: 0xaeb7c2,
    roughness: 0.28,
    metalness: 0.88,
    side: THREE.DoubleSide,
  }));

  const matLabels = track(new THREE.MeshStandardMaterial({
    map: labelsTex,
    roughness: 0.48,
    metalness: 0.24,
    emissive: 0x1e242c,
    emissiveMap: labelsTex,
    emissiveIntensity: 0.08,
  }));

  const matDimm = track(new THREE.MeshStandardMaterial({
    map: dimmTex.map,
    bumpMap: dimmTex.bumpMap,
    bumpScale: 0.18,
    roughness: 0.36,
    metalness: 0.72,
  }));

  const matRiser = track(new THREE.MeshStandardMaterial({
    map: riserTex,
    roughness: 0.42,
    metalness: 0.2,
  }));

  const matBaffle = track(new THREE.MeshPhysicalMaterial({
    color: 0xd8e8f8,
    roughness: 0.16,
    metalness: 0.04,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    clearcoat: 1.0,
    clearcoatRoughness: 0.14,
    side: THREE.DoubleSide,
  }));

  const matSleeve = track(new THREE.MeshStandardMaterial({
    map: sleeveTex.map,
    bumpMap: sleeveTex.bumpMap,
    bumpScale: 0.22,
    roughness: 0.82,
    metalness: 0.06,
  }));

  const matZipTie = track(new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.48,
    metalness: 0.05,
  }));

  const matGrille = track(new THREE.MeshStandardMaterial({
    color: 0x353b44,
    roughness: 0.44,
    metalness: 0.74,
    alphaMap: grilleAlpha,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  }));

  const matFanPlastic = track(new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.48,
    metalness: 0.06,
    side: THREE.DoubleSide,
  }));

  const matHubSticker = track(new THREE.MeshStandardMaterial({
    map: hubStickerTex,
    emissive: 0xffffff,
    emissiveMap: hubStickerTex,
    emissiveIntensity: 0.24,
    roughness: 0.36,
    metalness: 0.34,
  }));

  const matRackCold = track(new THREE.MeshStandardMaterial({
    map: coldRackTex.map,
    emissive: 0xffffff,
    emissiveMap: coldRackTex.emissiveMap,
    emissiveIntensity: look.coldRackEmissive,
    roughnessMap: coldRackTex.roughnessMap,
    roughness: 0.65,
    metalness: 0.42,
    side: THREE.DoubleSide,
  }));

  const matRackHot = track(new THREE.MeshStandardMaterial({
    map: hotRackTex.map,
    emissive: 0xffffff,
    emissiveMap: hotRackTex.emissiveMap,
    emissiveIntensity: look.warmRackEmissive,
    roughnessMap: hotRackTex.roughnessMap,
    roughness: 0.72,
    metalness: 0.35,
    side: THREE.DoubleSide,
  }));

  const matFloorCold = track(new THREE.MeshStandardMaterial({
    map: coldFloorTex.map,
    emissive: 0xffffff,
    emissiveMap: coldFloorTex.emissiveMap,
    emissiveIntensity: look.coldFloorEmissive,
    roughness: 0.55,
    metalness: 0.25,
    side: THREE.DoubleSide,
  }));

  const matFloorHot = track(new THREE.MeshStandardMaterial({
    map: hotFloorTex.map,
    emissive: 0xffffff,
    emissiveMap: hotFloorTex.emissiveMap,
    emissiveIntensity: look.warmFloorEmissive,
    roughness: 0.65,
    metalness: 0.2,
    side: THREE.DoubleSide,
  }));

  const matFiberDuct = track(new THREE.MeshStandardMaterial({
    color: 0xc9961d,
    emissive: look.cold,
    emissiveIntensity: 0.14,
    roughness: 0.42,
    metalness: 0.08,
  }));

  const matColdLights = track(new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: look.cold,
    emissiveIntensity: look.coldPower,
    roughness: 1,
  }));

  const matHotLights = track(new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: look.warm,
    emissiveIntensity: look.warmPower,
    roughness: 1,
  }));

  const matCoveLights = track(new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: look.coveColor,
    emissiveIntensity: look.covePower,
    roughness: 1,
  }));

  // ---------- geometry batches (1 draw call per batch!) ----------
  const bSteel = new GeometryBatch();
  const bDark = new GeometryBatch();
  const bHw = new GeometryBatch();
  const bLabels = new GeometryBatch();
  const bDimm = new GeometryBatch();
  const bRiser = new GeometryBatch();
  const bBaffle = new GeometryBatch();
  const bSleeve = new GeometryBatch();
  const bZip = new GeometryBatch();
  const bGrille = new GeometryBatch();
  const bFanFrame = new GeometryBatch();
  const bRackCold = new GeometryBatch();
  const bRackHot = new GeometryBatch();
  const bFloorCold = new GeometryBatch();
  const bFloorHot = new GeometryBatch();
  const bFiber = new GeometryBatch();
  const bColdL = new GeometryBatch();
  const bHotL = new GeometryBatch();
  const bCove = new GeometryBatch();

  // Reusable primitive geometries
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const nutGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.45, 6);
  const screwGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.35, 10);
  const slotScrewGeo = new THREE.BoxGeometry(0.85, 0.14, 0.14);
  const labelQuad = new THREE.PlaneGeometry(1, 1);

  // =========================================================================
  // 1. CHASSIS SHELL: powder-coated steel, pressed ribs, crossbeams, PEM nuts
  // =========================================================================
  bSteel.add(unitPlane, c.x, floorY, c.z, -Math.PI / 2, 0, 0, W, D, 1);                  // floor pan
  bSteel.add(unitPlane, c.x - R, floorY + H / 2, c.z, 0, Math.PI / 2, 0, D, H, 1);       // left wall
  bSteel.add(unitPlane, c.x + R, floorY + H / 2, c.z, 0, -Math.PI / 2, 0, D, H, 1);      // right wall
  if (hasLid) {
    bSteel.add(unitPlane, c.x, floorY + H, c.z, Math.PI / 2, 0, 0, W, D, 1);             // top lid
  }

  // Side wall pressed U-channel ribs (flanged wider profile catches specular highlights cleanly)
  const ribCount = 7;
  for (const side of [-1, 1]) {
    const wx = c.x + side * (R - 0.9);
    // lower & upper horizontal chassis rails
    bSteel.add(unitBox, c.x + side * (R - 1.8), floorY + 2.2, c.z, 0, 0, 0, 3.6, 4.4, D);
    bSteel.add(unitBox, c.x + side * (R - 2.0), floorY + H - 2.2, c.z, 0, 0, 0, 4.0, 4.4, D);
    // mid horizontal stiffening bead
    bSteel.add(unitBox, c.x + side * (R - 0.7), floorY + H * 0.56, c.z, 0, 0, 0, 1.4, 2.2, D - 4);
    bDark.add(unitBox, c.x + side * (R - 0.55), floorY + H * 0.56 - 1.5, c.z, 0, 0, 0, 1.1, 0.8, D - 4);

    // vertical pressed ribs + flange + PEM nuts along each rib
    for (let i = 0; i < ribCount; i++) {
      const z = rearZ - 14 - (i / (ribCount - 1)) * (D - 28);
      bSteel.add(unitBox, wx, floorY + H * 0.5, z, 0, 0, 0, 2.2, H - 5, 4.8);
      bSteel.add(unitBox, c.x + side * (R - 2.1), floorY + H * 0.5, z, 0, 0, 0, 1.0, H - 5, 2.4);
      // corner gussets joining vertical rib to lid & floor
      bDark.add(unitBox, c.x + side * (R - 3.6), floorY + H - 4.2, z, 0, 0, side * 0.55, 4.5, 4.0, 2.2);
      bDark.add(unitBox, c.x + side * (R - 3.6), floorY + 4.2, z, 0, 0, -side * 0.55, 4.5, 4.0, 2.2);
      // hex screws & PEM nuts along rib
      for (const yf of [0.14, 0.34, 0.56, 0.76, 0.90]) {
        const y = floorY + H * yf;
        bHw.add(nutGeo, c.x + side * (R - 2.65), y, z, 0, 0, Math.PI / 2, 1.1, 1.0, 1.1);
      }
    }

    // row of PEM nuts along upper & lower flange rails
    for (let i = 0; i < 16; i++) {
      const z = rearZ - 10 - (i / 15) * (D - 20);
      bHw.add(screwGeo, c.x + side * (R - 3.6), floorY + 2.2, z, 0, 0, Math.PI / 2, 0.95, 1.0, 0.95);
      bHw.add(screwGeo, c.x + side * (R - 3.9), floorY + H - 2.2, z, 0, 0, Math.PI / 2, 0.95, 1.0, 0.95);
    }
  }

  // Ceiling structural crossbeams & recessed lighting coves (eliminates flat dark box lid!)
  if (hasLid) {
    const beamCount = 7;
    for (let i = 0; i < beamCount; i++) {
      const z = rearZ - 14 - (i / (beamCount - 1)) * (D - 28);
      bSteel.add(unitBox, c.x, floorY + H - 2.0, z, 0, 0, 0, W - 4, 3.4, 3.6);
      bDark.add(unitBox, c.x, floorY + H - 3.9, z, 0, 0, 0, W - 8, 1.0, 5.2);
      // ceiling crossbeam fasteners
      for (let xFrac = -0.85; xFrac <= 0.86; xFrac += 0.34) {
        bHw.add(nutGeo, c.x + xFrac * R, floorY + H - 4.4, z, 0, 0, 0, 1.1, 0.9, 1.1);
      }
    }
    // longitudinal ceiling spine rails + twin slim recessed LED light bars (zone-tinted, restrained)
    for (const side of [-1, 1]) {
      const lx = c.x + side * (R * 0.62);
      bDark.add(unitBox, lx, floorY + H - 1.6, c.z, 0, 0, 0, 5.0, 2.2, D - 10);
      bCove.add(unitBox, lx, floorY + H - 2.8, c.z, 0, 0, 0, 2.0, 0.5, D - 24);
      // inner structural spine beam
      bSteel.add(unitBox, c.x + side * (R * 0.24), floorY + H - 1.2, c.z, 0, 0, 0, 3.2, 2.0, D - 6);
    }
  }

  // Thick chamfered bezel frames around front & rear perforated grilles
  for (const [gz, dir] of [[frontZ, 1], [rearZ, -1]]) {
    const fz = gz + dir * 1.1;
    // top/bottom/left/right structural posts
    bDark.add(unitBox, c.x, floorY + 2.4, fz, 0, 0, 0, W, 4.8, 3.2);
    bDark.add(unitBox, c.x, floorY + H - 2.4, fz, 0, 0, 0, W, 4.8, 3.2);
    bDark.add(unitBox, c.x - R + 2.4, floorY + H / 2, fz, 0, 0, 0, 4.8, H, 3.2);
    bDark.add(unitBox, c.x + R - 2.4, floorY + H / 2, fz, 0, 0, 0, 4.8, H, 3.2);
    // vertical mullion bars across wide grille for realistic rigidity
    for (const frac of [-0.5, 0, 0.5]) {
      bDark.add(unitBox, c.x + frac * R, floorY + H / 2, fz, 0, 0, 0, 2.0, H - 6, 1.8);
    }
    // screws along top/bottom grille frame
    for (let k = -6; k <= 6; k++) {
      const sx = c.x + (k / 6) * (R - 10);
      bHw.add(screwGeo, sx, floorY + 2.4, fz + dir * 1.7, Math.PI / 2, 0, 0, 0.9, 1.0, 0.9);
      bHw.add(screwGeo, sx, floorY + H - 2.4, fz + dir * 1.7, Math.PI / 2, 0, 0, 0.9, 1.0, 0.9);
    }
  }

  // Perforated hex grilles (front + rear)
  bGrille.add(unitPlane, c.x, floorY + H / 2, frontZ, 0, 0, 0, W, H, 1);
  bGrille.add(unitPlane, c.x, floorY + H / 2, rearZ, 0, Math.PI, 0, W, H, 1);
  // thin backlit cold-aisle seam glow under the front grille edge
  bColdL.add(unitPlane, c.x, floorY + 0.9, frontZ - 1.2, 0, 0, 0, W, 1.8, 1);

  // =========================================================================
  // 2. CHASSIS INTERIOR BAYS (strictly |x| >= 0.78*R, visual only, off play path)
  // =========================================================================
  const bayInset = Math.min(18, R * 0.16);
  const sideWallInner = R - 1.5;

  // --- 2a. Stamped fictional labels on walls & PSU ---
  const gPsuLabel = remapUV(labelQuad, 0.0, 0.5, 0.5, 1.0);
  const gAssetLabel = remapUV(labelQuad, 0.5, 0.5, 1.0, 1.0);
  const gAirflowLabel = remapUV(labelQuad, 0.0, 0.25, 0.5, 0.5);
  const gAirflowLabelFlip = remapUV(labelQuad, 0.0, 0.0, 0.5, 0.25);
  const gEsdLabel = remapUV(labelQuad, 0.5, 0.0, 1.0, 0.5);

  for (const side of [-1, 1]) {
    const lx = c.x + side * (R - 2.65);
    const ry = -side * (Math.PI / 2);
    // airflow stencil ALWAYS points from front fan wall (-Z) toward rear exhaust (+Z) with readable text
    const afGeo = side < 0 ? gAirflowLabelFlip : gAirflowLabel;
    bLabels.add(afGeo, lx, floorY + H * 0.68, frontZ + D * 0.24, 0, ry, 0, 28, 8.5, 1);
    bLabels.add(afGeo, lx, floorY + H * 0.68, frontZ + D * 0.62, 0, ry, 0, 28, 8.5, 1);
    // asset tag & ESD warning mid-wall
    bLabels.add(gAssetLabel, lx, floorY + H * 0.44, frontZ + D * 0.36, 0, ry, 0, 22, 11, 1);
    bLabels.add(gEsdLabel, lx, floorY + H * 0.44, frontZ + D * 0.72, 0, ry, 0, 22, 11, 1);
  }

  // --- 2b. Dual-redundant PSU blocks (rear left & right corners, outside play area) ---
  const psuW = Math.max(11, R * 0.11);
  const psuH = Math.max(16, H * 0.25);
  const psuD = Math.max(30, D * 0.18);
  const psuZ = rearZ - psuD * 0.5 - 10;
  const psuLeds = [];

  for (const side of [-1, 1]) {
    const px = c.x + side * (sideWallInner - psuW * 0.5);
    const py = floorY + psuH * 0.5 + 2.5;
    // main PSU steel enclosure
    bDark.add(unitBox, px, py, psuZ, 0, 0, 0, psuW, psuH, psuD);
    // inner recessed seam bezel dividing dual hot-swap PSU modules
    bSteel.add(unitBox, px - side * (psuW * 0.5 + 0.15), py, psuZ, 0, 0, 0, 0.3, psuH - 1.2, psuD - 1.2);
    bDark.add(unitBox, px - side * (psuW * 0.5 + 0.35), py, psuZ, 0, 0, 0, 0.25, 0.8, psuD - 2);
    // PSU spec nameplate on inner face facing the play area
    bLabels.add(gPsuLabel, px - side * (psuW * 0.5 + 0.52), py + psuH * 0.12, psuZ, 0, -side * Math.PI / 2, 0, psuD * 0.56, psuH * 0.46, 1);
    // brushed grab handle & release latch tab on front edge facing -Z
    const handleZ = psuZ - psuD * 0.5 - 0.8;
    bHw.add(unitBox, px, py + psuH * 0.22, handleZ, 0, 0, 0, psuW * 0.62, 1.0, 1.4);
    bHw.add(unitBox, px - psuW * 0.26, py + psuH * 0.22, handleZ + 0.7, 0, 0, 0, 0.9, 1.0, 1.6);
    bHw.add(unitBox, px + psuW * 0.26, py + psuH * 0.22, handleZ + 0.7, 0, 0, 0, 0.9, 1.0, 1.6);
    // modular output sockets on front face
    for (let s = 0; s < 3; s++) {
      bZip.add(unitBox, px - side * 1.2, py - psuH * 0.22, handleZ + 0.8, 0, 0, 0, 2.8, 2.6, 1.6);
      bHw.add(screwGeo, px + side * (psuW * 0.34), py - psuH * 0.35 + s * (psuH * 0.32), handleZ + 0.6, Math.PI / 2, 0, 0, 0.85, 1.0, 0.85);
    }
    // tiny PSU OK LED (added to green LED InstancedMesh)
    psuLeds.push({ x: px - side * (psuW * 0.5 + 0.6), y: py + psuH * 0.36, z: psuZ - psuD * 0.38, b: 0.72, gi: 0 });
  }

  // --- 2c. Row of DIMM slots with ribbed RAM heat spreaders (both outer bays) ---
  const dimmBaseX = R - Math.min(13, R * 0.115);
  const dimmCount = 12;
  const dimmSpanZ = D * 0.32;
  const dimmStartZ = c.z - dimmSpanZ * 0.5 - 6;
  const dimmY = floorY + 8.5;

  for (const side of [-1, 1]) {
    const bankX = c.x + side * dimmBaseX;
    // side-shelf riser tray holding the DIMM bank (keeps off play path at |x| >= 0.78*R)
    bDark.add(unitBox, c.x + side * (R - bayInset * 0.55), floorY + 4.2, dimmStartZ + dimmSpanZ * 0.5, 0, 0, 0, bayInset * 1.1, 2.2, dimmSpanZ + 14);
    // angled standoffs supporting tray
    for (let st = 0; st < 4; st++) {
      const sz = dimmStartZ + (st / 3) * dimmSpanZ;
      bSteel.add(unitBox, c.x + side * (R - bayInset * 0.45), floorY + 2.1, sz, 0, 0, 0, 2.4, 4.2, 2.0);
    }
    for (let i = 0; i < dimmCount; i++) {
      const dz = dimmStartZ + (i / (dimmCount - 1)) * dimmSpanZ;
      // dark molded DIMM socket base
      bDark.add(unitBox, bankX, dimmY - 2.2, dz, 0, 0, 0, 14.5, 2.0, 2.1);
      // bright silver/grey ejector latches at both ends
      bHw.add(unitBox, bankX - 7.8, dimmY - 1.2, dz, 0, 0, side * 0.25, 1.3, 3.8, 1.8);
      bHw.add(unitBox, bankX + 7.8, dimmY - 1.2, dz, 0, 0, -side * 0.25, 1.3, 3.8, 1.8);
      // ribbed anodized gunmetal RAM heat spreader standing upright
      bDimm.add(unitBox, bankX, dimmY + 3.4, dz, 0, 0, 0, 13.8, 9.2, 1.35);
      // brushed top bevel rail catching the overhead key light
      bHw.add(unitBox, bankX, dimmY + 8.1, dz, 0, 0, 0, 13.6, 0.55, 1.5);
    }
  }

  // --- 2d. PCIe risers & expansion cards (mid-rear flanking bays) ---
  const riserStartZ = c.z + dimmSpanZ * 0.36;
  const riserCount = 4;
  for (const side of [-1, 1]) {
    const rx = c.x + side * (R - Math.min(12.5, R * 0.105));
    for (let i = 0; i < riserCount; i++) {
      const rz = riserStartZ + i * 11.5;
      // PCB riser card
      bRiser.add(unitBox, rx, floorY + 12.5, rz, 0, 0, 0, 14.0, 15.0, 0.7);
      // PCIe x16 molded slot housing on bottom edge
      bDark.add(unitBox, rx, floorY + 4.8, rz, 0, 0, 0, 15.2, 2.6, 2.2);
      // brushed steel retention bracket & thumbscrew against the chassis wall
      bHw.add(unitBox, c.x + side * (R - 2.4), floorY + 12.5, rz, 0, 0, 0, 1.1, 18.0, 2.8);
      bHw.add(screwGeo, c.x + side * (R - 3.2), floorY + 21.0, rz, 0, 0, Math.PI / 2, 1.0, 1.4, 1.0);
      // subtle top reinforcement lip
      bHw.add(unitBox, rx, floorY + 20.1, rz, 0, 0, 0, 13.8, 0.7, 1.2);
    }
  }

  // --- 2e. Clear polycarbonate airflow baffles (curved quarter-arch hood hugging upper corners) ---
  const baffleW = Math.min(20, R * 0.17);
  const baffleH = Math.min(22, H * 0.29);
  const baffleD = D * 0.56;
  const baffleSegGeo = makeBaffleSegmentGeometry(baffleW, baffleH, baffleD);
  const baffleRibGeo = makeBaffleSegmentGeometry(baffleW + 0.6, baffleH + 0.6, 1.4);
  for (const side of [-1, 1]) {
    const bx = c.x + side * (R - 1.5);
    const by = floorY + H - 1.8;
    const bz = frontZ + 14 + baffleD * 0.5;
    const bry = side > 0 ? Math.PI : 0;
    bBaffle.add(baffleSegGeo, bx, by, bz, 0, bry, 0, 1, 1, 1);
    // matched curved polycarbonate stiffening ribs hugging the exact hood arch
    for (let k = 0; k < 5; k++) {
      const rz = frontZ + 18 + (k / 4) * (baffleD - 8);
      bBaffle.add(baffleRibGeo, bx, by, rz, 0, bry, 0, 1, 1, 1);
    }
  }
  baffleSegGeo.dispose();
  baffleRibGeo.dispose();

  // --- 2f. Braided cable looms with zip ties & molded connectors ---
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const rad = 1.15 + k * 0.28;
      const baseX = c.x + side * (R - 4.0 - k * 3.1);
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const frac = i / 10;
        const z = rearZ - 8 - frac * (D - 22);
        const yLift = floorY + 2.6 + k * 1.15 + (k === 2 ? Math.sin(frac * Math.PI) * 5.2 : Math.sin(i * 0.8 + k) * 0.7);
        const xSway = Math.sin(i * 1.25 + k * 1.1) * 1.1;
        pts.push(new THREE.Vector3(baseX + xSway, yLift, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 64, rad, 8, false);
      bSleeve.add(tube);
      tube.dispose();

      // zip ties cinched neatly along the cable loom
      const tieGeo = new THREE.TorusGeometry(rad * 1.07, rad * 0.16, 6, 12);
      const up = new THREE.Vector3(0, 0, 1);
      const q = new THREE.Quaternion();
      const mat = new THREE.Matrix4();
      const scl = new THREE.Vector3(1, 1, 1.35);
      for (let t = 0.08; t <= 0.92; t += 0.14) {
        const pos = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        q.setFromUnitVectors(up, tan);
        mat.compose(pos, q, scl);
        bZip.addMatrix(tieGeo, mat);
      }
      tieGeo.dispose();

      // molded multi-pin connector housings at both ends
      for (const endT of [0.02, 0.98]) {
        const pos = curve.getPointAt(endT);
        bZip.add(unitBox, pos.x, pos.y, pos.z, 0, 0, 0, rad * 2.5, rad * 2.3, 4.4);
        bHw.add(unitBox, pos.x - side * (rad * 1.3), pos.y, pos.z, 0, 0, 0, 0.45, rad * 1.5, 2.2);
      }
    }
    // vertical power trunk cable dropping down from PSU front toward mid chassis loom
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c.x + side * (sideWallInner - psuW * 0.6), floorY + psuH * 0.4, psuZ - psuD * 0.5 - 1.5),
      new THREE.Vector3(c.x + side * (sideWallInner - psuW * 0.8), floorY + psuH * 0.28, psuZ - psuD * 0.5 - 12),
      new THREE.Vector3(c.x + side * (R - 7.5), floorY + 5.2, psuZ - psuD * 0.5 - 24),
    ]);
    const pTube = new THREE.TubeGeometry(pCurve, 24, 1.5, 8, false);
    bSleeve.add(pTube);
    pTube.dispose();
  }

  // =========================================================================
  // 3. FAN WALL: perforated bulkhead, real framed fans, 7 blades, finger guards
  // =========================================================================
  let fanRotorMesh = null;
  let fanStickerMesh = null;
  /** @type {{ x: number, y: number, z: number, speed: number, angle: number }[]} */
  const fanStates = [];

  if (hasFanWall) {
    const fanR = Math.min(H * 0.32, R / 5.9);
    const fanZ = frontZ + 9.5;
    const frameDepth = fanR * 0.34;
    const stepX = fanR * 2.24;
    const count = Math.max(4, Math.floor((W - 20) / stepX));
    const spanW = (count - 1) * stepX;
    const fanY = floorY + fanR + 4.5;

    const fanCenters = [];
    for (let i = 0; i < count; i++) {
      const localX = -spanW / 2 + i * stepX;
      fanCenters.push({ localX, localY: fanY - floorY, x: c.x + localX, y: fanY });
    }

    // Sheet-metal bulkhead wall spanning across lower chassis behind fans
    const bulkheadH = fanR * 2.36;
    const bulkheadGeo = makeBulkheadGeometry(W - 4, bulkheadH, fanCenters, fanR, 2.0);
    bSteel.add(bulkheadGeo, c.x, floorY + 0.5, fanZ - frameDepth * 0.45);
    bulkheadGeo.dispose();
    // top folded lip along bulkhead
    bDark.add(unitBox, c.x, floorY + bulkheadH + 0.8, fanZ - frameDepth * 0.45, 0, 0, 0, W - 4, 1.8, 4.4);
    // bulkhead mounting screws
    for (let sx = -W * 0.46; sx <= W * 0.47; sx += W * 0.115) {
      bHw.add(screwGeo, c.x + sx, floorY + bulkheadH + 0.8, fanZ + 1.8, Math.PI / 2, 0, 0, 0.9, 1.0, 0.9);
    }

    // Static frames + corner screws + brushed stainless finger guards
    const frameGeo = makeFanFrameGeometry(fanR, frameDepth);
    const guardGeo = makeFingerGuardGeometry(fanR);
    const half = fanR * 1.07;
    const screwOff = half - fanR * 0.13;

    for (let i = 0; i < count; i++) {
      const f = fanCenters[i];
      bFanFrame.add(frameGeo, f.x, f.y, fanZ);
      bHw.add(guardGeo, f.x, f.y, fanZ + frameDepth * 0.58);
      // 4 bright corner screw heads locking fan + finger guard
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          bHw.add(screwGeo, f.x + sx * screwOff, f.y + sy * screwOff, fanZ + frameDepth * 0.60, Math.PI / 2, 0, 0, fanR * 0.085, 1.2, fanR * 0.085);
          bHw.add(slotScrewGeo, f.x + sx * screwOff, f.y + sy * screwOff, fanZ + frameDepth * 0.68, 0, 0, 0.45, fanR * 0.08, fanR * 0.02, 0.5);
        }
      }
      fanStates.push({
        x: f.x,
        y: f.y,
        z: fanZ + frameDepth * 0.04,
        speed: 4.2 + (i % 3) * 0.95 + (i % 2) * 0.35,
        angle: i * 0.72,
      });
    }
    frameGeo.dispose();
    guardGeo.dispose();

    // Instanced spinning rotor (hub + 7 curved scimitar blades merged into ONE draw call!)
    const rotorBatch = new GeometryBatch();
    const hubGeo = new THREE.CylinderGeometry(fanR * 0.31, fanR * 0.33, frameDepth * 0.48, 24);
    rotorBatch.add(hubGeo, 0, 0, 0, Math.PI / 2, 0, 0);
    hubGeo.dispose();
    const bladeGeo = makeFanBladeGeometry(fanR);
    for (let b = 0; b < 7; b++) {
      rotorBatch.add(bladeGeo, 0, 0, 0, 0, 0, (b / 7) * Math.PI * 2);
    }
    bladeGeo.dispose();
    const rotorMerged = rotorBatch.buildGeometry(track);

    fanRotorMesh = new THREE.InstancedMesh(rotorMerged, matFanPlastic, count);
    fanRotorMesh.name = 'backdrop-fan-rotors';
    fanRotorMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fanRotorMesh.frustumCulled = false;
    root.add(fanRotorMesh);

    // Instanced circular hub stickers spinning synchronously (1 draw call!)
    const stickerGeo = track(new THREE.CircleGeometry(fanR * 0.27, 24));
    fanStickerMesh = new THREE.InstancedMesh(stickerGeo, matHubSticker, count);
    fanStickerMesh.name = 'backdrop-fan-stickers';
    fanStickerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    fanStickerMesh.frustumCulled = false;
    root.add(fanStickerMesh);
  }

  // =========================================================================
  // 4. DATACENTER BEYOND THE GRILLES (cold aisle front, hot aisle rear)
  // =========================================================================
  const leds = [...psuLeds];

  const buildAisle = (zFace, facing, isCold) => {
    const rackBatch = isCold ? bRackCold : bRackHot;
    const floorBatch = isCold ? bFloorCold : bFloorHot;
    const lightBatch = isCold ? bColdL : bHotL;
    const brightness = isCold ? 1.0 : 0.65;

    // Keep opposite rack wall safely inside camera far plane (360) from play area
    const safeDepth = Math.min(96, Math.max(54, 342 - (halfD + R * 0.6)));
    const zRack = zFace + facing * safeDepth;
    const rackW = 30;
    const rackH = Math.min(220, H * 2.55);
    const baseY = floorY - H * 0.42;
    const faceRy = facing < 0 ? 0 : Math.PI;
    const aisleSpanW = W * 2.6;
    const rackCount = Math.ceil(aisleSpanW / rackW);

    // 4a. Opposite wall of 42U racks (zero gaps anywhere!)
    for (let i = 0; i < rackCount; i++) {
      const rx = c.x - (rackCount * rackW) / 2 + (i + 0.5) * rackW;
      // dark cabinet carcass
      bDark.add(unitBox, rx, baseY + rackH / 2, zRack + facing * 18, 0, 0, 0, rackW, rackH, 36);
      // detailed front face (or rear exhaust face in hot aisle)
      rackBatch.add(unitPlane, rx, baseY + rackH / 2, zRack, 0, faceRy, 0, rackW - 1.2, rackH, 1);

      // drive/status LEDs aligned cleanly with rack right-edge control panels & NVMe bays
      const slots = isCold ? 32 : 16;
      const dx = facing < 0 ? 1 : -1;
      for (let s = 0; s < slots; s++) {
        if (Math.random() < (isCold ? 0.14 : 0.35)) continue;
        const ly = baseY + (s + 0.5) * (rackH / slots);
        if (ly < floorY - 12 || ly > floorY + H + 36) continue;
        const r1 = Math.random();
        const gi1 = pickLedGroup(r1, look.ledMix);
        leds.push({ x: rx + dx * (rackW / 2 - 2.8), y: ly, z: zRack - facing * 0.55, b: brightness * (isCold ? 1.15 : 0.72), gi: gi1 });
        if (isCold && Math.random() < 0.78) {
          leds.push({ x: rx + dx * (rackW / 2 - 5.2), y: ly, z: zRack - facing * 0.55, b: brightness * 0.95, gi: 1 });
        }
        if (isCold && Math.random() < 0.62) {
          leds.push({
            x: rx - dx * (rackW / 2 - 5 - Math.random() * 14),
            y: ly,
            z: zRack - facing * 0.55,
            b: brightness * 0.82,
            gi: pickLedGroup(Math.random(), look.ledMix),
          });
        }
      }
    }

    // 4b. Receding side rows of racks flanking the left & right corridor walls (true perspective depth!)
    const rowCols = Math.max(2, Math.floor((safeDepth - 14) / rackW));
    const corridorHalfX = W * 0.68;
    for (const side of [-1, 1]) {
      const faceX = c.x + side * corridorHalfX;
      const sideRy = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      for (let r = 0; r < rowCols; r++) {
        const rz = zFace + facing * (18 + (r + 0.5) * rackW);
        bDark.add(unitBox, faceX + side * 16, baseY + rackH / 2, rz, 0, 0, 0, 32, rackH, rackW);
        rackBatch.add(unitPlane, faceX, baseY + rackH / 2, rz, 0, sideRy, 0, rackW - 1.2, rackH, 1);

        // LEDs on receding side rows
        const slots = isCold ? 18 : 8;
        for (let s = 0; s < slots; s++) {
          if (Math.random() < 0.28) continue;
          const ly = baseY + (s + 0.5) * (rackH / slots);
          if (ly < floorY - 8 || ly > floorY + H + 28) continue;
          leds.push({
            x: faceX - side * 0.55,
            y: ly,
            z: rz + (Math.random() - 0.5) * (rackW * 0.72),
            b: brightness * 0.9,
            gi: pickLedGroup(Math.random(), look.ledMix),
          });
        }
      }
    }

    // 4c. Raised perforated floor tiles
    const floorMidZ = (zFace + zRack) * 0.5;
    floorBatch.add(unitPlane, c.x, baseY, floorMidZ, -Math.PI / 2, 0, 0, aisleSpanW, safeDepth + 24, 1);

    // 4d. Overhead steel ladder racks + rungs + yellow industrial fiber-optic raceway duct
    const trayY = floorY + H * (isCold ? 0.80 : 0.84);
    const trayZ = zFace + facing * (safeDepth * 0.36);
    // ladder side rails
    bDark.add(unitBox, c.x, trayY, trayZ - 5.5, 0, 0, 0, aisleSpanW, 2.2, 1.4);
    bDark.add(unitBox, c.x, trayY, trayZ + 5.5, 0, 0, 0, aisleSpanW, 2.2, 1.4);
    // cross rungs
    const rungCount = 26;
    for (let k = 0; k < rungCount; k++) {
      const rx = c.x - aisleSpanW * 0.48 + (k / (rungCount - 1)) * aisleSpanW * 0.96;
      bDark.add(unitBox, rx, trayY - 0.4, trayZ, 0, 0, 0, 1.2, 1.0, 11.2);
    }
    // vertical suspension rods holding ladder tray up
    for (let k = -4; k <= 4; k++) {
      bHw.add(unitBox, c.x + k * (R * 0.55), trayY + 18, trayZ - 5.2, 0, 0, 0, 0.75, 36, 0.75);
      bHw.add(unitBox, c.x + k * (R * 0.55), trayY + 18, trayZ + 5.2, 0, 0, 0, 0.75, 36, 0.75);
    }

    // iconic industrial yellow fiber-optic raceway duct (cold aisle only for maximum contrast)
    if (isCold) {
      const ductY = floorY + H * 0.72;
      const ductZ = zFace + facing * (safeDepth * 0.28);
      bFiber.add(unitBox, c.x, ductY, ductZ, 0, 0, 0, aisleSpanW, 3.2, 5.2);
      // subtle recessed channel shadow strip on front of duct
      bDark.add(unitBox, c.x, ductY + 0.9, ductZ - facing * 2.7, 0, 0, 0, aisleSpanW, 0.8, 0.4);
      // vertical drop-outs heading down into rack tops
      for (let k = -3; k <= 3; k++) {
        bFiber.add(unitBox, c.x + k * 60, ductY + 1.5, ductZ + facing * 12, 0, 0, 0, 3.0, 2.2, 24);
      }
    }

    // 4e. Segmented ceiling LED linear troffers (dark gaps between fixtures, positioned cleanly so racks show!)
    const stripRows = 3;
    for (let i = 0; i < stripRows; i++) {
      const t = (i + 0.55) / stripRows;
      const sz = zFace + facing * (20 + t * (safeDepth - 28));
      const sy = floorY + H * (0.94 + t * 0.16);
      const fixtures = 7;
      const pitch = aisleSpanW / fixtures;
      for (let f = 0; f < fixtures; f++) {
        const fx = c.x - aisleSpanW * 0.5 + (f + 0.5) * pitch;
        bDark.add(unitBox, fx, sy + 1.0, sz, 0, 0, 0, pitch * 0.72, 1.2, 4.2);
        lightBatch.add(unitBox, fx, sy, sz, 0, 0, 0, pitch * 0.62, 0.85, 2.6);
      }
    }
    // longitudinal cold/hot aisle perspective light ribbons pointing away from camera
    for (const frac of [-0.42, 0, 0.42]) {
      const sx = c.x + frac * W;
      lightBatch.add(unitBox, sx, floorY + H * 0.94, zFace + facing * (safeDepth * 0.5), 0, 0, 0, 2.2, 0.8, safeDepth - 14);
    }
  };

  buildAisle(frontZ - 3.5, -1, true);  // cold aisle beyond front grille
  buildAisle(rearZ + 3.5, 1, false);  // hot aisle beyond rear grille

  // Clean up temporary reusable base geometries
  unitBox.dispose();
  unitPlane.dispose();
  nutGeo.dispose();
  screwGeo.dispose();
  slotScrewGeo.dispose();
  labelQuad.dispose();
  gPsuLabel.dispose();
  gAssetLabel.dispose();
  gAirflowLabel.dispose();
  gAirflowLabelFlip.dispose();
  gEsdLabel.dispose();

  // ---------- finalize merged meshes (strictly 1 draw call each) ----------
  const addMerged = (batch, mat, name) => {
    const m = batch.build(mat, track, name);
    if (m) root.add(m);
    return m;
  };

  addMerged(bSteel, matSteel, 'backdrop-chassis-steel');
  addMerged(bDark, matDarkMetal, 'backdrop-dark-metal');
  addMerged(bHw, matHardware, 'backdrop-brushed-hardware');
  addMerged(bLabels, matLabels, 'backdrop-stamped-labels');
  addMerged(bDimm, matDimm, 'backdrop-dimm-banks');
  addMerged(bRiser, matRiser, 'backdrop-pcie-risers');
  addMerged(bBaffle, matBaffle, 'backdrop-clear-baffles');
  addMerged(bSleeve, matSleeve, 'backdrop-cable-looms');
  addMerged(bZip, matZipTie, 'backdrop-zip-ties');
  addMerged(bGrille, matGrille, 'backdrop-perforated-grilles');
  addMerged(bFanFrame, matFanPlastic, 'backdrop-fan-frames');
  addMerged(bRackCold, matRackCold, 'backdrop-racks-cold');
  addMerged(bRackHot, matRackHot, 'backdrop-racks-hot');
  addMerged(bFloorCold, matFloorCold, 'backdrop-floor-cold');
  addMerged(bFloorHot, matFloorHot, 'backdrop-floor-hot');
  addMerged(bFiber, matFiberDuct, 'backdrop-fiber-raceway');
  addMerged(bColdL, matColdLights, 'backdrop-cold-lights');
  addMerged(bHotL, matHotLights, 'backdrop-hot-lights');
  addMerged(bCove, matCoveLights, 'backdrop-chassis-coves');

  // ---------- status LEDs: 1 InstancedMesh per color (green/amber/blue/red) ----------
  const ledGeo = track(new THREE.CircleGeometry(0.78, 12));
  const ledGroups = LED_COLORS.map((col) => ({ col, items: [] }));
  for (const l of leds) {
    ledGroups[Math.min(3, Math.max(0, l.gi))].items.push(l);
  }
  const ledMeshes = [];
  const m4 = new THREE.Matrix4();
  const qRot = new THREE.Quaternion();
  const eRot = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScl = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  for (const g of ledGroups) {
    if (!g.items.length) continue;
    const mat = track(new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: g.col,
      emissiveIntensity: g.col === 0xffa424 ? 11.5 : 10.0,
      roughness: 1,
      side: THREE.DoubleSide,
    }));
    const mesh = new THREE.InstancedMesh(ledGeo, mat, g.items.length);
    mesh.name = `backdrop-leds-${g.col.toString(16)}`;
    g.items.forEach((l, i) => {
      // Orient LEDs cleanly facing inward along corridor / back at center
      const ry = Math.abs(l.x - c.x) > W * 0.52 ? (l.x < c.x ? Math.PI / 2 : -Math.PI / 2) : 0;
      l.ry = ry;
      eRot.set(0, ry, 0);
      qRot.setFromEuler(eRot);
      vPos.set(l.x, l.y, l.z);
      vScl.set(l.b, l.b, l.b);
      m4.compose(vPos, qRot, vScl);
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    ledMeshes.push({
      mesh,
      items: g.items,
      on: g.items.map(() => true),
      rate: g.col === 0xffa424 ? 0.28 : g.col === 0xff3a2a ? 0.08 : 0.045,
    });
  }

  // Record exact backdrop mesh/draw-call count for diagnostics
  let meshCount = 0;
  root.traverse((o) => { if (o.isMesh) meshCount++; });
  root.userData.drawCalls = meshCount;

  // Helper to update fan rotor transforms
  const syncFans = () => {
    if (!fanRotorMesh || !fanStickerMesh) return;
    for (let i = 0; i < fanStates.length; i++) {
      const f = fanStates[i];
      eRot.set(0, 0, f.angle);
      qRot.setFromEuler(eRot);
      vPos.set(f.x, f.y, f.z);
      vScl.set(1, 1, 1);
      m4.compose(vPos, qRot, vScl);
      fanRotorMesh.setMatrixAt(i, m4);

      vPos.set(f.x, f.y, f.z + Math.max(0.8, (Math.min(H * 0.32, R / 5.9)) * 0.095));
      m4.compose(vPos, qRot, vScl);
      fanStickerMesh.setMatrixAt(i, m4);
    }
    fanRotorMesh.instanceMatrix.needsUpdate = true;
    fanStickerMesh.instanceMatrix.needsUpdate = true;
  };
  syncFans();

  let blinkClock = 0;
  return {
    root,
    update(dt) {
      if (fanRotorMesh) {
        for (const f of fanStates) f.angle += dt * f.speed;
        syncFans();
      }
      blinkClock += dt;
      if (blinkClock < 0.075) return;
      blinkClock = 0;
      for (const L of ledMeshes) {
        const n = Math.max(1, Math.floor(L.items.length * L.rate * 0.28));
        for (let k = 0; k < n; k++) {
          const i = (Math.random() * L.items.length) | 0;
          L.on[i] = !L.on[i];
          const l = L.items[i];
          if (L.on[i]) {
            eRot.set(0, l.ry || 0, 0);
            qRot.setFromEuler(eRot);
            vPos.set(l.x, l.y, l.z);
            vScl.set(l.b, l.b, l.b);
            m4.compose(vPos, qRot, vScl);
            L.mesh.setMatrixAt(i, m4);
          } else {
            L.mesh.setMatrixAt(i, zero);
          }
        }
        L.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(root);
      if (fanRotorMesh) fanRotorMesh.dispose();
      if (fanStickerMesh) fanStickerMesh.dispose();
      for (const L of ledMeshes) L.mesh.dispose();
      for (const d of disposables) d.dispose?.();
    },
  };
}

function pickLedGroup(r, mix) {
  let acc = 0;
  for (let i = 0; i < mix.length; i++) {
    acc += mix[i];
    if (r <= acc) return i;
  }
  return 0;
}
