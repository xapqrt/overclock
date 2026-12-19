/**
 * Macro photoreal silicon chip-package tokens (QFN/BGA hexagonal package)
 * with beveled gold ENIG perimeter contact pads, laser-etched TKN-01 mark,
 * gentle spin/bob, and a crisp specular glint sweep.
 * Rendered via 2 InstancedMeshes (package body + ENIG pads) for minimal draw calls.
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time, uv, float, vec3, sin, smoothstep, fract } from 'three/tsl';

/**
 * Create a crisp laser-etched dark epoxy package texture with TKN-01 marking and pin-1 dot.
 * @returns {THREE.CanvasTexture}
 */
function createChipPackageTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');

  // Matte black mold-compound epoxy base with subtle micro-grain
  g.fillStyle = '#14171c';
  g.fillRect(0, 0, size, size);

  let seed = 48271;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1600; i++) {
    const v = 18 + Math.floor(rnd() * 14);
    g.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }

  // Laser-etched border ring & inner silicon heatspreader outline
  g.strokeStyle = 'rgba(205, 198, 180, 0.35)';
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = 128 + Math.cos(a) * 102;
    const y = 128 + Math.sin(a) * 102;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();

  g.strokeStyle = 'rgba(216, 174, 78, 0.38)';
  g.lineWidth = 2;
  g.strokeRect(72, 72, 112, 112);

  // Pin-1 fiducial dot
  g.fillStyle = '#d8ae4e';
  g.beginPath();
  g.arc(128, 48, 6, 0, Math.PI * 2);
  g.fill();

  // Laser-etched fictional part mark
  g.fillStyle = '#d4cfc2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 28px monospace';
  g.fillText('TKN-01', 128, 112);

  g.fillStyle = '#9aa2ab';
  g.font = '600 14px monospace';
  g.fillText('OVC·QFN24', 128, 144);

  g.fillStyle = '#7b828b';
  g.font = '12px monospace';
  g.fillText('32B // 0.95V', 128, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Normalize a geometry for safe merging (non-indexed, position/normal/uv only).
 * @param {THREE.BufferGeometry} geo
 */
function prepForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  g.deleteAttribute('uv1');
  g.deleteAttribute('tangent');
  return g;
}

/**
 * Build merged dark epoxy package geometry (hexagonal beveled chip body + center slug).
 * Oriented upright in XY plane so rotation.y spins the coin cleanly.
 */
function buildChipBodyGeometry() {
  const parts = [];

  // Hexagonal beveled package core (cylinder rotated so face points +Z/-Z)
  const hexShape = new THREE.Shape();
  const r = 0.31;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();

  const body = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 2,
    curveSegments: 1,
  });
  body.translate(0, 0, -0.044);

  // Planar front/back UVs mapped nicely to the 256x256 etched texture
  const posAttr = body.attributes.position;
  const uvAttr = body.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(i, px / (r * 2.15) + 0.5, py / (r * 2.15) + 0.5);
  }
  uvAttr.needsUpdate = true;
  parts.push(prepForMerge(body));

  // Recessed central substrate backing collar
  const collar = new THREE.CylinderGeometry(0.24, 0.24, 0.094, 6);
  collar.rotateX(Math.PI / 2);
  parts.push(prepForMerge(collar));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Build merged beveled gold ENIG contact pads around the hex perimeter + thin gold trace frame.
 */
function buildEnigPadsGeometry() {
  const parts = [];
  const hexRadius = 0.315;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  // 3 beveled gold contact pads on each of the 6 hex sides (18 pads total)
  for (let side = 0; side < 6; side++) {
    const angle = (side / 6) * Math.PI * 2;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const tx = -ny;
    const ty = nx;
    // Distance from center to hex flat edge midpoint
    const apothem = hexRadius * Math.cos(Math.PI / 6);

    for (let p = -1; p <= 1; p++) {
      const offsetAlongEdge = p * 0.088;
      // Beveled gold pad wrap around top/edge/bottom
      const pad = new THREE.BoxGeometry(0.044, 0.052, 0.104);
      pos.set(nx * (apothem + 0.008) + tx * offsetAlongEdge, ny * (apothem + 0.008) + ty * offsetAlongEdge, 0);
      euler.set(0, 0, angle - Math.PI / 2);
      q.setFromEuler(euler);
      m.compose(pos, q, scl);
      pad.applyMatrix4(m);
      parts.push(prepForMerge(pad));
    }
  }

  // Thin hexagonal gold bond-frame ring on both faces for silhouette readability
  const frontRing = new THREE.TorusGeometry(0.285, 0.011, 6, 6);
  frontRing.rotateZ(Math.PI / 6);
  frontRing.translate(0, 0, 0.042);
  parts.push(prepForMerge(frontRing));

  const backRing = new THREE.TorusGeometry(0.285, 0.011, 6, 6);
  backRing.rotateZ(Math.PI / 6);
  backRing.translate(0, 0, -0.042);
  parts.push(prepForMerge(backRing));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Create token manager for a level.
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {import('three').Vector3[]} positions
 */
export function createTokens(ctx, positions = []) {
  const { scene } = ctx;
  const group = new THREE.Group();
  scene.add(group);

  const count = positions.length;
  const chipTex = createChipPackageTexture();
  const bodyGeo = buildChipBodyGeometry();
  const padsGeo = buildEnigPadsGeometry();

  // Dark epoxy chip body with subtle laser-etched sheen
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: chipTex,
    roughness: 0.48,
    metalness: 0.12,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });

  // Beveled gold ENIG contact pads with TSL specular glint sweep + warm readable glow
  const padsMat = new THREE.MeshStandardNodeMaterial({
    color: 0xe3b857,
    metalness: 0.96,
    roughness: 0.2,
  });
  // Periodic diagonal glint sweep across the ENIG pads (zero divisions, NaN-safe)
  const sweepPhase = fract(time.mul(0.45));
  const diag = uv().x.add(uv().y).mul(0.5);
  const glintBand = smoothstep(0.0, 0.08, diag.sub(sweepPhase).add(0.08))
    .mul(smoothstep(0.16, 0.08, diag.sub(sweepPhase).add(0.08)));
  const breathe = sin(time.mul(2.8)).mul(0.15).add(0.85);
  padsMat.emissiveNode = vec3(0.95, 0.72, 0.22).mul(float(0.38).mul(breathe).add(glintBand.mul(1.25)));

  let bodyInst = null;
  let padsInst = null;

  if (count > 0) {
    bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    padsInst = new THREE.InstancedMesh(padsGeo, padsMat, count);
    bodyInst.frustumCulled = false;
    padsInst.frustumCulled = false;
    group.add(bodyInst, padsInst);
  }

  const items = positions.map((pos, idx) => ({
    basePos: pos.clone(),
    curPos: pos.clone(),
    collected: false,
    phase: idx * 0.9,
    rotY: idx * 0.65,
  }));

  // Pre-allocated scratch transforms (zero per-frame allocations)
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyEuler = new THREE.Euler();
  const dummyScale = new THREE.Vector3(1, 1, 1);
  const zeroScale = new THREE.Vector3(0, 0, 0);
  const dummyMat = new THREE.Matrix4();

  function syncInstance(i, scaleVec) {
    if (!bodyInst || !padsInst) return;
    const item = items[i];
    dummyEuler.set(0.14 * Math.sin(item.rotY * 0.5 + item.phase), item.rotY, 0);
    dummyQuat.setFromEuler(dummyEuler);
    dummyMat.compose(item.curPos, dummyQuat, scaleVec);
    bodyInst.setMatrixAt(i, dummyMat);
    padsInst.setMatrixAt(i, dummyMat);
  }

  for (let i = 0; i < count; i++) {
    syncInstance(i, dummyScale);
  }
  if (bodyInst && padsInst) {
    bodyInst.instanceMatrix.needsUpdate = true;
    padsInst.instanceMatrix.needsUpdate = true;
  }

  let collectedCount = 0;

  /**
   * Animate tokens and check proximity collection.
   * @param {number} dt
   * @param {number} t
   * @param {import('three').Vector3} playerPos
   * @returns {import('three').Vector3[]} Newly collected token positions
   */
  function update(dt, t, playerPos) {
    const newlyCollected = [];
    if (count === 0) return newlyCollected;

    const pickupRadiusSq = 1.4 * 1.4;
    let dirty = false;

    for (let i = 0; i < count; i++) {
      const item = items[i];
      if (item.collected) continue;

      item.rotY += dt * 2.4;
      item.curPos.set(
        item.basePos.x,
        item.basePos.y + Math.sin(t * 3.1 + item.phase) * 0.13,
        item.basePos.z,
      );

      if (item.curPos.distanceToSquared(playerPos) <= pickupRadiusSq) {
        item.collected = true;
        collectedCount++;
        syncInstance(i, zeroScale);
        newlyCollected.push(item.curPos.clone());
        dirty = true;
      } else {
        syncInstance(i, dummyScale);
        dirty = true;
      }
    }

    if (dirty && bodyInst && padsInst) {
      bodyInst.instanceMatrix.needsUpdate = true;
      padsInst.instanceMatrix.needsUpdate = true;
    }

    return newlyCollected;
  }

  function reset() {
    collectedCount = 0;
    for (let i = 0; i < count; i++) {
      items[i].collected = false;
      items[i].curPos.copy(items[i].basePos);
      syncInstance(i, dummyScale);
    }
    if (bodyInst && padsInst) {
      bodyInst.instanceMatrix.needsUpdate = true;
      padsInst.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(group);
    bodyGeo.dispose();
    padsGeo.dispose();
    chipTex.dispose();
    bodyMat.dispose();
    padsMat.dispose();
  }

  return {
    update,
    reset,
    dispose,
    get collected() {
      return collectedCount;
    },
    get total() {
      return items.length;
    },
  };
}
