import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Populate INTAKE PCB decks and hardware structures with high-density macro components
 * using InstancedMesh and merged geometry so total draw calls stay minimal.
 */
export function buildIntakeRouteHardware(THREE, b, {
  aluMat,
  tinMat,
  goldMat,
  copperMat,
  pbtMat,
  epoxyMat,
  rubberMat,
  warningTex,
  pcbDecks,
  screwSpots,
}) {
  const dummy = new THREE.Object3D();

  // 1. PCB Edge Gold Fingers + SMD 0603 Ceramic Caps, Resistors, SOT-23 ICs & Polymer Caps
  const ceramicMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa4855c,
      roughness: 0.42,
      metalness: 0.05,
    })
  );

  const smdPositions = [];
  const resPositions = [];
  const fingerGeos = [];
  const polyPositions = [];

  for (const deck of pcbDecks) {
    const hw = deck.w * 0.5;
    const hd = deck.d * 0.5;
    const y = deck.topY;

    // Gold ENIG edge-connector fingers along the front (-Z) or side edges
    const fingerCount = Math.max(4, Math.floor((deck.w - 0.8) / 0.36));
    const startX = deck.x - ((fingerCount - 1) * 0.36) * 0.5;
    for (let f = 0; f < fingerCount; f++) {
      const fx = startX + f * 0.36;
      const fg = new THREE.BoxGeometry(0.16, 0.025, 0.34);
      fg.translate(fx, y + 0.014, deck.z - hd + 0.22);
      fingerGeos.push(fg);
    }

    // Neatly aligned rows of 0603 ceramic caps & black resistors flanking the left & right edges
    // (kept near outer edges so the central walkway remains clean and readable)
    const rows = Math.max(2, Math.floor(deck.d / 0.85));
    for (const side of [-1, 1]) {
      const baseX = deck.x + side * (hw - 0.52);
      for (let r = 0; r < rows; r++) {
        const rz = deck.z - hd + 0.65 + r * 0.78;
        if (Math.abs(rz - deck.z) > hd - 0.45) continue;
        if ((r + (side > 0 ? 1 : 0)) % 2 === 0) {
          smdPositions.push({ x: baseX, y, z: rz, rotY: 0 });
          smdPositions.push({ x: baseX - side * 0.36, y, z: rz + 0.18, rotY: 0 });
        } else {
          resPositions.push({ x: baseX, y, z: rz, rotY: Math.PI * 0.5 });
          resPositions.push({ x: baseX - side * 0.34, y, z: rz - 0.16, rotY: 0 });
        }
      }

      // Occasional polymer capacitor can at deck corners
      if (deck.d >= 3.5) {
        polyPositions.push({
          x: deck.x + side * (hw - 0.65),
          y,
          z: deck.z + hd - 0.65,
        });
      }
    }
  }

  b.addMergedGroup(fingerGeos, goldMat, { castShadow: false, receiveShadow: true });

  // 0603 Ceramic Cap: body + 2 silver tinned end-caps (2 InstancedMeshes total)
  if (smdPositions.length) {
    const capBodyGeo = b.trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.11));
    const capEndL = new THREE.BoxGeometry(0.05, 0.095, 0.115);
    capEndL.translate(-0.08, 0, 0);
    const capEndR = new THREE.BoxGeometry(0.05, 0.095, 0.115);
    capEndR.translate(0.08, 0, 0);
    const capEndsGeo = b.trackGeo(mergeGeometries([capEndL.toNonIndexed(), capEndR.toNonIndexed()], false));
    capEndL.dispose();
    capEndR.dispose();

    const bodyInst = new THREE.InstancedMesh(capBodyGeo, ceramicMat, smdPositions.length);
    const endsInst = new THREE.InstancedMesh(capEndsGeo, tinMat, smdPositions.length);
    bodyInst.receiveShadow = true;
    for (let i = 0; i < smdPositions.length; i++) {
      const p = smdPositions[i];
      dummy.position.set(p.x, p.y + 0.048, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      endsInst.setMatrixAt(i, dummy.matrix);
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    endsInst.instanceMatrix.needsUpdate = true;
    b.root.add(bodyInst, endsInst);
  }

  // SMD Black Resistors / SOT-23 ICs (2 InstancedMeshes total)
  if (resPositions.length) {
    const resBodyGeo = b.trackGeo(new THREE.BoxGeometry(0.16, 0.065, 0.10));
    const resEndL = new THREE.BoxGeometry(0.04, 0.068, 0.105);
    resEndL.translate(-0.09, 0, 0);
    const resEndR = new THREE.BoxGeometry(0.04, 0.068, 0.105);
    resEndR.translate(0.09, 0, 0);
    const resEndsGeo = b.trackGeo(mergeGeometries([resEndL.toNonIndexed(), resEndR.toNonIndexed()], false));
    resEndL.dispose();
    resEndR.dispose();

    const rBodyInst = new THREE.InstancedMesh(resBodyGeo, epoxyMat, resPositions.length);
    const rEndsInst = new THREE.InstancedMesh(resEndsGeo, tinMat, resPositions.length);
    for (let i = 0; i < resPositions.length; i++) {
      const p = resPositions[i];
      dummy.position.set(p.x, p.y + 0.035, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      rBodyInst.setMatrixAt(i, dummy.matrix);
      rEndsInst.setMatrixAt(i, dummy.matrix);
    }
    rBodyInst.instanceMatrix.needsUpdate = true;
    rEndsInst.instanceMatrix.needsUpdate = true;
    b.root.add(rBodyInst, rEndsInst);
  }

  // Polymer Capacitors on PCB decks (2 InstancedMeshes: aluminium can + dark sleeve)
  if (polyPositions.length) {
    const canGeo = b.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.42, 14));
    const baseGeo = b.trackGeo(new THREE.BoxGeometry(0.54, 0.07, 0.54));
    const canInst = new THREE.InstancedMesh(canGeo, aluMat, polyPositions.length);
    const baseInst = new THREE.InstancedMesh(baseGeo, pbtMat, polyPositions.length);
    canInst.castShadow = true;
    canInst.receiveShadow = true;
    for (let i = 0; i < polyPositions.length; i++) {
      const p = polyPositions[i];
      dummy.position.set(p.x, p.y + 0.24, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      canInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, p.y + 0.035, p.z);
      dummy.updateMatrix();
      baseInst.setMatrixAt(i, dummy.matrix);
    }
    canInst.instanceMatrix.needsUpdate = true;
    baseInst.instanceMatrix.needsUpdate = true;
    b.root.add(canInst, baseInst);
  }

  // 2. Instanced M3 Pan-Head Mounting Screws + Brass Standoff Collars (2 InstancedMeshes)
  if (screwSpots.length) {
    const head = new THREE.CylinderGeometry(0.14, 0.14, 0.07, 12);
    head.translate(0, 0.04, 0);
    const washer = new THREE.CylinderGeometry(0.20, 0.20, 0.025, 12);
    washer.translate(0, 0.01, 0);
    const screwGeo = b.trackGeo(mergeGeometries([head.toNonIndexed(), washer.toNonIndexed()], false));
    head.dispose();
    washer.dispose();

    const screwInst = new THREE.InstancedMesh(screwGeo, aluMat, screwSpots.length);
    screwInst.receiveShadow = true;
    for (let i = 0; i < screwSpots.length; i++) {
      const s = screwSpots[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.setScalar(s.scale ?? 1.0);
      dummy.updateMatrix();
      screwInst.setMatrixAt(i, dummy.matrix);
    }
    screwInst.instanceMatrix.needsUpdate = true;
    b.root.add(screwInst);
  }

  // 3. Chassis Loom Cable Ties along left & right cable bundles (1 InstancedMesh)
  const tieBand = new THREE.TorusGeometry(0.35, 0.055, 6, 14);
  tieBand.translate(0, 0, 0);
  const tieLock = new THREE.BoxGeometry(0.14, 0.14, 0.16);
  tieLock.translate(0, 0.36, 0);
  const tieGeo = b.trackGeo(mergeGeometries([tieBand.toNonIndexed(), tieLock.toNonIndexed()], false));
  tieBand.dispose();
  tieLock.dispose();

  const tieCount = 16;
  const tieInst = new THREE.InstancedMesh(tieGeo, pbtMat, tieCount);
  let tIdx = 0;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const kz = 28 - k * 18;
      const ky = 14.2 + Math.sin(((34 - kz) / 18) * 1.1) * 0.45;
      dummy.position.set(side * 14.4, ky, kz);
      dummy.rotation.set(0, 0, side * 0.25);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      tieInst.setMatrixAt(tIdx++, dummy.matrix);
    }
  }
  tieInst.instanceMatrix.needsUpdate = true;
  b.root.add(tieInst);

  // 4. Heatsink Canyon Retention Clamps + Spring Screws + Thermal Pad Compression Rim
  const clampGeos = [];
  const springGeos = [];
  for (const [cx, cy, cz] of [
    [-3.1, 4.72, -30.5],
    [3.1, 4.72, -30.5],
    [-3.1, 4.72, -43.5],
    [3.1, 4.72, -43.5],
  ]) {
    const bar = new THREE.BoxGeometry(0.75, 0.14, 1.3);
    bar.translate(cx, cy, cz);
    clampGeos.push(bar);

    const spring = new THREE.CylinderGeometry(0.16, 0.16, 0.38, 10);
    spring.translate(cx, cy + 0.22, cz);
    springGeos.push(spring);

    const cap = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10);
    cap.translate(cx, cy + 0.42, cz);
    clampGeos.push(cap);
  }
  b.addMergedGroup(clampGeos, aluMat, { castShadow: false, receiveShadow: true });
  b.addMergedGroup(springGeos, copperMat, { castShadow: false, receiveShadow: true });

  // Thermal pad perimeter compression bevel + dark TIM grease bead around z = -37
  const timBeadGeos = [];
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.16, 0.08, 14.8);
    rail.translate(side * 3.28, 4.72, -37.0);
    timBeadGeos.push(rail);
  }
  for (const zEnd of [-29.6, -44.4]) {
    const endBead = new THREE.BoxGeometry(6.6, 0.08, 0.16);
    endBead.translate(0, 4.72, zEnd);
    timBeadGeos.push(endBead);
  }
  b.addMergedGroup(timBeadGeos, rubberMat, { castShadow: false, receiveShadow: true });

  // 5. Fictional Warning Stickers (top half of atlas = fan caution; bottom half = hot surface)
  const stickerMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      map: warningTex,
      roughness: 0.46,
      metalness: 0.08,
    })
  );

  const makeDecalQuad = (w, h, vMin, vMax) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uvAttr = g.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      const v = uvAttr.getY(i);
      uvAttr.setY(i, v > 0.5 ? vMax : vMin);
    }
    return g;
  };

  // Sticker 1: Yellow/black CAUTION // FAN on lower-left corner of fan shroud facing spawn
  const fanWarnGeo = makeDecalQuad(2.4, 1.2, 0.5, 1.0);
  fanWarnGeo.translate(-8.2, 2.0, 8.42);

  // Sticker 2: Red/black HOT SURFACE >85C at heatsink canyon entrance left bulkhead
  const hotWarnGeo = makeDecalQuad(2.2, 1.1, 0.0, 0.5);
  hotWarnGeo.rotateY(Math.PI * 0.25);
  hotWarnGeo.translate(-3.4, 6.2, -29.2);

  // Sticker 3: Red/black HOT SURFACE >85C at pre-exit manifold right wall
  const exitWarnGeo = makeDecalQuad(2.4, 1.2, 0.0, 0.5);
  exitWarnGeo.rotateY(-Math.PI * 0.35);
  exitWarnGeo.translate(4.7, 11.4, -101.2);

  b.addMergedGroup([fanWarnGeo, hotWarnGeo, exitWarnGeo], stickerMat, {
    castShadow: false,
    receiveShadow: true,
  });
}
