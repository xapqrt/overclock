import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Create a realistic swept, twisted, cambered molded PBT axial fan blade BufferGeometry
 * oriented for a vertical fan spinning around the Z-axis.
 * Local space:
 *   Y: radial span (-span/2 at root .. +span/2 at tip)
 *   X: chord (-chord/2 at leading edge .. +chord/2 at trailing edge)
 *   Z: airflow thickness (+Z faces spawn / intake side, -Z faces heatsink / exhaust side)
 */
export function createCurvedFanBladeGeometry(THREE, {
  span = 5.8,
  chordRoot = 1.65,
  chordMid = 2.45,
  chordTip = 1.95,
  thickness = 0.20,
  spanSegs = 16,
  chordSegs = 16,
} = {}) {
  const ringVerts = chordSegs;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= spanSegs; i++) {
    const u = i / spanSegs;
    const y = (u - 0.5) * span;

    const chord =
      u < 0.62
        ? chordRoot + (chordMid - chordRoot) * Math.sin((u / 0.62) * (Math.PI * 0.5))
        : chordMid + (chordTip - chordMid) * ((u - 0.62) / 0.38);
    // Forward-swept scimitar profile along -X (direction of rotation)
    const sweepX = -Math.sin(u * Math.PI * 0.85) * 0.68 + u * 0.32;
    // Twist pitch from steeper root (~32 deg) to flatter tip (~16 deg)
    const pitch = THREE.MathUtils.lerp(0.56, 0.28, u);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const thick = thickness * (1.0 - 0.42 * u);
    const camber = 0.20 * (1.0 - 0.25 * u);

    for (let j = 0; j < ringVerts; j++) {
      const theta = (j / ringVerts) * Math.PI * 2;
      const cNorm = 0.5 * Math.cos(theta); // -0.5 leading edge .. +0.5 trailing edge
      const tNorm = Math.sin(theta);
      const leTaper = 0.62 + 0.38 * (1.0 - (cNorm + 0.5));
      const lx = cNorm * chord;
      const lz =
        tNorm * thick * 0.5 * leTaper +
        camber * (1.0 - 4.0 * cNorm * cNorm);

      // Pitch chord into Z so leading edge (-X) tilts toward +Z (intake) and catches backlight rim
      const rx = lx * cosP - lz * sinP + sweepX;
      const rz = -lx * sinP + lz * cosP;

      positions.push(rx, y, rz);
      uvs.push(cNorm + 0.5, u);
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    const row0 = i * ringVerts;
    const row1 = (i + 1) * ringVerts;
    for (let j = 0; j < ringVerts; j++) {
      const jNext = (j + 1) % ringVerts;
      const a = row0 + j;
      const b = row0 + jNext;
      const c = row1 + jNext;
      const d = row1 + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const rootCenterIdx = positions.length / 3;
  positions.push(0, -span * 0.5, 0.06);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringVerts; j++) {
    const jNext = (j + 1) % ringVerts;
    indices.push(rootCenterIdx, j, jNext);
  }

  const tipCenterIdx = positions.length / 3;
  const lastRow = spanSegs * ringVerts;
  positions.push(-0.24, span * 0.5, 0.04);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringVerts; j++) {
    const jNext = (j + 1) % ringVerts;
    indices.push(tipCenterIdx, lastRow + jNext, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Molded stiffening rib / aerodynamic lip along the fan blade leading edge (matte PBT).
 */
export function createBladeEdgeLipGeometry(THREE, { span = 5.6, chordRoot = 1.65, chordMid = 2.45, chordTip = 1.95 } = {}) {
  const pts = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * span;
    const chord =
      u < 0.62
        ? chordRoot + (chordMid - chordRoot) * Math.sin((u / 0.62) * (Math.PI * 0.5))
        : chordMid + (chordTip - chordMid) * ((u - 0.62) / 0.38);
    const sweepX = -Math.sin(u * Math.PI * 0.85) * 0.68 + u * 0.32;
    const pitch = THREE.MathUtils.lerp(0.56, 0.28, u);
    const lx = -0.49 * chord;
    const lz = 0.02;
    const rx = lx * Math.cos(pitch) - lz * Math.sin(pitch) + sweepX;
    const rz = -lx * Math.sin(pitch) + lz * Math.cos(pitch);
    pts.push(new THREE.Vector3(rx, y, rz));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 16, 0.042, 6, false);
}

/**
 * Thin dusty accumulation ribbon hugging the blade leading edge (catches backlight rim).
 */
export function createBladeLeadingDustGeometry(THREE, { span = 5.4, chordRoot = 1.65, chordMid = 2.45, chordTip = 1.95 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * span;
    const chord =
      u < 0.62
        ? chordRoot + (chordMid - chordRoot) * Math.sin((u / 0.62) * (Math.PI * 0.5))
        : chordMid + (chordTip - chordMid) * ((u - 0.62) / 0.38);
    const sweepX = -Math.sin(u * Math.PI * 0.85) * 0.68 + u * 0.32;
    const pitch = THREE.MathUtils.lerp(0.56, 0.28, u);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    // Strip wrapping slightly from leading edge (-0.505*chord) back onto suction side (-0.32*chord)
    for (const [sIdx, cNorm, zOff] of [
      [0, -0.505, 0.055],
      [1, -0.34, 0.145],
    ]) {
      const lx = cNorm * chord;
      const rx = lx * cosP - zOff * sinP + sweepX;
      const rz = -lx * sinP + zOff * cosP;
      positions.push(rx, y, rz);
      uvs.push(u, sIdx);
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 3;
    const d = a + 2;
    indices.push(a, b, c, a, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export const createBladeEdgeStripGeometry = createBladeEdgeLipGeometry;

/**
 * Build the vertical giant server fan assembly:
 * - Static motor stator housing + 5 swept rear stator struts
 * - Exposed dual ball-bearing race with 18 chrome balls
 * - Rotating front hub cap + KESTREL THERMAL KT-12038-HS label + machined retaining bezel
 * - Molded PBT venturi shroud with square flange, 4 screw bosses, M4 hex bolts, 8 EPDM rubber anti-vibration mounts
 * - 4-pin PWM power cable routed along a strut through a strain-relief grommet to a 4-pin PCB header
 */
export function buildFanHubAndShroud(THREE, b, {
  center,
  hubRadius = 2.25,
  boreRadius = 8.45,
  pbtMat,
  chassisMat,
  aluMat,
  solderMat,
  copperMat,
  goldMat,
  rubberMat,
  stickerTex,
  connectorPos = new THREE.Vector3(3.1, 4.62, 16.0),
}) {
  const { x, y, z } = center;

  // 1. Static rear motor barrel & 5 swept stator struts behind the blades
  const motorBarrel = new THREE.Mesh(
    b.trackGeo(new THREE.CylinderGeometry(hubRadius * 0.96, hubRadius * 0.98, 2.2, 32)),
    pbtMat
  );
  motorBarrel.rotation.x = Math.PI / 2;
  motorBarrel.position.set(x, y, z - 0.65);
  motorBarrel.castShadow = true;
  motorBarrel.receiveShadow = true;
  b.root.add(motorBarrel);

  const strutGeos = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.35;
    const p0 = new THREE.Vector3(
      x + Math.cos(a) * (hubRadius * 0.85),
      y + Math.sin(a) * (hubRadius * 0.85),
      z - 1.45
    );
    const pMid = new THREE.Vector3(
      x + Math.cos(a + 0.24) * ((hubRadius + boreRadius) * 0.5),
      y + Math.sin(a + 0.24) * ((hubRadius + boreRadius) * 0.5),
      z - 1.52
    );
    const p1 = new THREE.Vector3(
      x + Math.cos(a + 0.42) * (boreRadius + 0.15),
      y + Math.sin(a + 0.42) * (boreRadius + 0.15),
      z - 1.42
    );
    const curve = new THREE.CatmullRomCurve3([p0, pMid, p1]);
    const tube = new THREE.TubeGeometry(curve, 14, 0.26, 6, false);
    strutGeos.push(tube);
  }
  b.addMergedGroup(strutGeos, pbtMat, { castShadow: true, receiveShadow: true });

  // 2. Rotating front impeller hub group (so hub sticker & bearing collar rotate slowly with blades)
  const rotorHubGroup = new THREE.Group();
  rotorHubGroup.position.set(x, y, z);
  b.root.add(rotorHubGroup);

  const hubCap = new THREE.Mesh(
    b.trackGeo(new THREE.CylinderGeometry(hubRadius, hubRadius * 1.03, 1.45, 36)),
    pbtMat
  );
  hubCap.rotation.x = Math.PI / 2;
  hubCap.position.z = 0.22;
  hubCap.castShadow = true;
  hubCap.receiveShadow = true;
  rotorHubGroup.add(hubCap);

  // Molded front hub bevel step
  const hubStep = new THREE.Mesh(
    b.trackGeo(new THREE.CylinderGeometry(hubRadius * 0.88, hubRadius * 0.98, 0.28, 36)),
    pbtMat
  );
  hubStep.rotation.x = Math.PI / 2;
  hubStep.position.z = 0.96;
  rotorHubGroup.add(hubStep);

  // Exposed dual ball-bearing race around hub perimeter (facing +Z)
  const raceZ = 1.04;
  const innerRace = new THREE.Mesh(
    b.trackGeo(new THREE.TorusGeometry(hubRadius * 0.78, 0.09, 10, 32)),
    aluMat
  );
  innerRace.position.z = raceZ;
  const outerRace = new THREE.Mesh(
    b.trackGeo(new THREE.TorusGeometry(hubRadius * 0.90, 0.09, 10, 32)),
    pbtMat
  );
  outerRace.position.z = raceZ;
  rotorHubGroup.add(innerRace, outerRace);

  const ballGeos = [];
  const ballCount = 18;
  for (let i = 0; i < ballCount; i++) {
    const a = (i / ballCount) * Math.PI * 2;
    const bg = new THREE.SphereGeometry(0.11, 10, 8);
    bg.translate(Math.cos(a) * (hubRadius * 0.84), Math.sin(a) * (hubRadius * 0.84), raceZ + 0.02);
    ballGeos.push(bg);
  }
  const normalizedBalls = ballGeos.map((g) => (g.index ? g.toNonIndexed() : g));
  const mergedBalls = mergeGeometries(normalizedBalls, false);
  ballGeos.forEach((g) => g.dispose());
  normalizedBalls.forEach((g) => g.dispose());
  b.trackGeo(mergedBalls);
  const ballMesh = new THREE.Mesh(mergedBalls, solderMat);
  rotorHubGroup.add(ballMesh);

  // Upright foil sticker disc facing +Z: KESTREL THERMAL · KT-12038-HS
  const stickerMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      map: stickerTex,
      metalness: 0.28,
      roughness: 0.44,
    })
  );
  const stickerMesh = new THREE.Mesh(
    b.trackGeo(new THREE.CircleGeometry(hubRadius * 0.72, 36)),
    stickerMat
  );
  stickerMesh.position.z = raceZ + 0.08;
  stickerMesh.receiveShadow = true;
  rotorHubGroup.add(stickerMesh);

  const bezelRing = new THREE.Mesh(
    b.trackGeo(new THREE.TorusGeometry(hubRadius * 0.735, 0.055, 8, 36)),
    aluMat // round W: it spins, so the world-up dust film would slide around it
  );
  bezelRing.position.z = raceZ + 0.07;
  rotorHubGroup.add(bezelRing);

  // 3. Venturi bellmouth shroud (axis along Z, facing spawn)
  const shroudPts = [
    new THREE.Vector2(boreRadius + 0.05, -2.0),
    new THREE.Vector2(boreRadius, -0.35),
    new THREE.Vector2(boreRadius + 0.28, 0.75),
    new THREE.Vector2(boreRadius + 0.95, 1.45),
    new THREE.Vector2(boreRadius + 1.55, 1.15),
    new THREE.Vector2(boreRadius + 1.45, -2.0),
  ];
  const shroudGeo = b.trackGeo(new THREE.LatheGeometry(shroudPts, 48));
  shroudGeo.rotateX(Math.PI / 2);
  const shroudMesh = new THREE.Mesh(shroudGeo, pbtMat);
  shroudMesh.position.set(x, y, z);
  shroudMesh.castShadow = true;
  shroudMesh.receiveShadow = true;
  b.root.add(shroudMesh);

  // Outer square mounting flange framing the circular bore with 4 corner screw bosses
  const frameHalf = boreRadius + 1.85;
  const cornerCoords = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const flangeGeos = [];
  const bossGeos = [];
  const boltGeos = [];
  const rubberGeos = [];

  for (const [sx, sy] of cornerCoords) {
    // Triangular/chamfered corner gusset block connecting circular ring to square corner
    const cx = x + sx * (frameHalf - 1.35);
    const cy = y + sy * (frameHalf - 1.35);
    const gusset = new THREE.BoxGeometry(2.7, 2.7, 3.2);
    gusset.translate(cx, cy, z - 0.35);
    flangeGeos.push(gusset);

    // Molded cylindrical screw boss on each corner
    const bx = x + sx * (frameHalf - 1.05);
    const by = y + sy * (frameHalf - 1.05);
    const boss = new THREE.CylinderGeometry(0.95, 1.1, 3.5, 16);
    boss.rotateX(Math.PI / 2);
    boss.translate(bx, by, z - 0.3);
    bossGeos.push(boss);

    // Front & rear ribbed EPDM rubber anti-vibration mounts at each corner
    for (const rz of [z + 1.42, z - 1.98]) {
      const pad = new THREE.CylinderGeometry(1.06, 1.06, 0.34, 16);
      pad.rotateX(Math.PI / 2);
      pad.translate(bx, by, rz);
      rubberGeos.push(pad);

      const groove = new THREE.TorusGeometry(1.04, 0.08, 6, 18);
      groove.translate(bx, by, rz);
      rubberGeos.push(groove);
    }

    // M4 stainless hex socket bolt + washer at each corner boss
    const washer = new THREE.CylinderGeometry(0.56, 0.56, 0.1, 16);
    washer.rotateX(Math.PI / 2);
    washer.translate(bx, by, z + 1.6);
    boltGeos.push(washer);

    const head = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 6);
    head.rotateX(Math.PI / 2);
    head.translate(bx, by, z + 1.74);
    boltGeos.push(head);
  }

  // Side mounting rails + top/bottom tie flanges around shroud perimeter
  for (const side of [-1, 1]) {
    const vRail = new THREE.BoxGeometry(1.1, frameHalf * 2, 3.1);
    vRail.translate(x + side * (frameHalf - 0.55), y, z - 0.35);
    flangeGeos.push(vRail);

    const hRail = new THREE.BoxGeometry(frameHalf * 2, 1.1, 3.1);
    hRail.translate(x, y + side * (frameHalf - 0.55), z - 0.35);
    flangeGeos.push(hRail);
  }

  // Extra perimeter M4 flange bolts along the venturi ring
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const hg = new THREE.CylinderGeometry(0.16, 0.16, 0.16, 6);
    hg.rotateX(Math.PI / 2);
    hg.translate(x + Math.cos(a) * (boreRadius + 1.05), y + Math.sin(a) * (boreRadius + 1.05), z + 1.44);
    boltGeos.push(hg);
  }

  b.addMergedGroup(flangeGeos, pbtMat, { castShadow: true, receiveShadow: true });
  b.addMergedGroup(bossGeos, pbtMat, { castShadow: true, receiveShadow: true });
  b.addMergedGroup(rubberGeos, rubberMat, { castShadow: false, receiveShadow: true });
  b.addMergedGroup(boltGeos, aluMat, { castShadow: false, receiveShadow: true });

  // Side SECC bulkhead panels sealing the fan wall to the chassis walls (left/right of shroud)
  const bulkheadGeos = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.BoxGeometry(5.6, 23.0, 2.4);
    wing.translate(x + side * (frameHalf + 2.8), 9.0, z - 0.5);
    bulkheadGeos.push(wing);
  }
  b.addMergedGroup(bulkheadGeos, chassisMat, { castShadow: false, receiveShadow: true });

  // 4. Fan Power Cable with Strain-Relief Grommet, Cable Ties & 4-Pin PWM Connector
  const cableStart = new THREE.Vector3(x + 1.6, y - 1.4, z - 1.35);
  const strutExit = new THREE.Vector3(x + 6.8, y - 5.8, z - 1.25);
  const grommetPos = new THREE.Vector3(x + 8.6, y - 6.6, z + 0.9);
  const drapeMid = new THREE.Vector3(connectorPos.x + 2.2, connectorPos.y + 0.55, connectorPos.z - 1.8);
  const plugBack = new THREE.Vector3(connectorPos.x, connectorPos.y + 0.35, connectorPos.z - 0.48);

  const cableCurve = new THREE.CatmullRomCurve3([
    cableStart,
    strutExit,
    grommetPos,
    drapeMid,
    plugBack,
  ]);
  const cableGeo = b.trackGeo(new THREE.TubeGeometry(cableCurve, 44, 0.16, 8, false));
  const cableMesh = new THREE.Mesh(cableGeo, pbtMat);
  cableMesh.castShadow = true;
  b.root.add(cableMesh);

  // Strain-relief rubber grommet where cable exits shroud
  const grommet = new THREE.Mesh(
    b.trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 0.48, 12)),
    rubberMat
  );
  grommet.rotation.x = Math.PI / 2;
  grommet.position.copy(grommetPos);
  b.root.add(grommet);

  // 3 Nylon cable ties along the power cable
  const tieGeos = [];
  for (const tFrac of [0.56, 0.72, 0.88]) {
    const pt = cableCurve.getPointAt(tFrac);
    const tan = cableCurve.getTangentAt(tFrac);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
    const band = new THREE.CylinderGeometry(0.20, 0.20, 0.12, 10);
    band.applyQuaternion(q);
    band.translate(pt.x, pt.y, pt.z);
    tieGeos.push(band);

    const head = new THREE.BoxGeometry(0.16, 0.16, 0.18);
    head.applyQuaternion(q);
    head.translate(pt.x, pt.y + 0.18, pt.z);
    tieGeos.push(head);
  }
  b.addMergedGroup(tieGeos, pbtMat, { castShadow: false, receiveShadow: true });

  // 4 discrete conductor wires entering back of 4-pin PWM plug + keyed connector housing + 4 gold header pins
  const wireMats = [pbtMat, copperMat, goldMat, aluMat];
  for (let w = 0; w < 4; w++) {
    const wx = connectorPos.x + (w - 1.5) * 0.16;
    const wCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(plugBack.x + (w - 1.5) * 0.05, plugBack.y, plugBack.z - 0.15),
      new THREE.Vector3(wx, connectorPos.y + 0.30, connectorPos.z - 0.15),
      new THREE.Vector3(wx, connectorPos.y + 0.24, connectorPos.z),
    ]);
    const wMesh = new THREE.Mesh(b.trackGeo(new THREE.TubeGeometry(wCurve, 10, 0.045, 6, false)), wireMats[w]);
    b.root.add(wMesh);
  }

  // Keyed 4-pin connector housing + PCB header shroud + 4 gold pins
  const plugHousing = new THREE.Mesh(
    b.trackGeo(new THREE.BoxGeometry(0.82, 0.34, 0.42)),
    pbtMat
  );
  plugHousing.position.set(connectorPos.x, connectorPos.y + 0.24, connectorPos.z + 0.06);
  plugHousing.castShadow = true;
  b.root.add(plugHousing);

  const headerBase = new THREE.Mesh(
    b.trackGeo(new THREE.BoxGeometry(0.92, 0.10, 0.48)),
    aluMat
  );
  headerBase.position.set(connectorPos.x, connectorPos.y + 0.05, connectorPos.z + 0.06);
  b.root.add(headerBase);

  const pinGeos = [];
  for (let w = 0; w < 4; w++) {
    const pg = new THREE.BoxGeometry(0.05, 0.28, 0.05);
    pg.translate(connectorPos.x + (w - 1.5) * 0.16, connectorPos.y + 0.24, connectorPos.z + 0.18);
    pinGeos.push(pg);
  }
  b.addMergedGroup(pinGeos, goldMat, { castShadow: false, receiveShadow: true });

  return { rotorHubGroup };
}

/**
 * Create a single beveled heatsink fin BufferGeometry using ExtrudeGeometry
 * with top airflow notches & zipper-fin folded tabs so cold-white light catches sharp edges.
 */
export function createBeveledFinGeometry(THREE, {
  width = 8.4,
  height = 15.0,
  thickness = 0.22,
  bevel = 0.085,
} = {}) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh - 1.1);
  shape.lineTo(hw - 1.0, hh);
  shape.lineTo(1.5, hh);
  shape.lineTo(1.1, hh - 0.55);
  shape.lineTo(-1.1, hh - 0.55);
  shape.lineTo(-1.5, hh);
  shape.lineTo(-hw + 1.0, hh);
  shape.lineTo(-hw, hh - 1.1);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/**
 * Build curved nickel-plated copper heat-pipe U-bends & shiny soldered fin-joint collars
 * flanking the Heatsink Fin Canyon.
 */
export function buildHeatPipeUBendsAndSolder(THREE, b, {
  nickelMat,
  solderMat,
  copperMat,
  startZ = -30.5,
  stepZ = 9.2,
  count = 4,
}) {
  const pipeGeos = [];
  const solderGeos = [];
  const brazedGeos = [];

  for (let i = 0; i < count; i++) {
    const z0 = startZ - i * stepZ;
    const z1 = z0 - 4.4;
    for (const side of [-1, 1]) {
      const innerX = side * 3.1;
      const outerX = side * 7.8;
      const lowY = 4.1 + (i % 2) * 0.8;
      const highY = 12.1 + (i % 2) * 1.1;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(outerX, lowY, z0),
        new THREE.Vector3(innerX + side * 0.6, lowY + 0.4, z0),
        new THREE.Vector3(innerX, (lowY + highY) * 0.5, (z0 + z1) * 0.5),
        new THREE.Vector3(innerX + side * 0.6, highY - 0.4, z1),
        new THREE.Vector3(outerX, highY, z1),
      ]);
      pipeGeos.push(new THREE.TubeGeometry(curve, 24, 0.36, 12, false));

      for (const [fx, fy, fz] of [
        [side * 3.7, lowY + 0.25, z0],
        [side * 5.6, lowY + 0.1, z0],
        [side * 3.7, highY - 0.25, z1],
        [side * 5.6, highY - 0.1, z1],
      ]) {
        const sg = new THREE.CylinderGeometry(0.47, 0.53, 0.34, 12);
        sg.rotateZ(Math.PI / 2);
        sg.translate(fx, fy, fz);
        solderGeos.push(sg);
      }

      const cap = new THREE.CylinderGeometry(0.32, 0.36, 0.42, 10);
      cap.rotateZ(Math.PI / 2);
      cap.translate(outerX + side * 0.2, lowY, z0);
      brazedGeos.push(cap);
    }
  }

  b.addMergedGroup(pipeGeos, nickelMat, { castShadow: true, receiveShadow: true });
  b.addMergedGroup(solderGeos, solderMat, { castShadow: false, receiveShadow: true });
  b.addMergedGroup(brazedGeos, copperMat, { castShadow: false, receiveShadow: true });
}

/**
 * Build enclosing 4U server-chassis interior hardware with perforated/open rear & vent bays
 * so datacenter racks & blinking LEDs from backdrop.js appear as defocused bokeh behind the hardware.
 */
export function buildServerChassisShell(THREE, b, {
  chassisMat,
  pbtMat,
  aluMat,
  cyanLedMat,
  amberLedMat,
}) {
  const shellGeos = [];
  const ribGeos = [];
  const cableGeos = [];
  // Round H, 1: UVs scaled to each face's size (one panel every 8 m with the texture's repeat of 3); they were one
  // tile per ~55 m, which with fully metallic steel read as black voids
  const TILE = 24;
  const boxUV = (geo, w, h, d) => {
    const uv = geo.getAttribute('uv');
    const s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, -x, +y, -y, +z, -z
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, uv.getX(i) * (s[f][0] / TILE), uv.getY(i) * (s[f][1] / TILE));
      }
    }
    return geo;
  };
  const shellMat = b.trackMat(chassisMat.clone());
  // round U: the painted shell is not part of the dust film: drop the chassis nodes so its own values apply
  shellMat.colorNode = null;
  shellMat.roughnessNode = null;
  shellMat.metalnessNode = null;
  shellMat.metalness = 0.0; // round I, B1: ~12 % albedo painted steel
  shellMat.roughness = 0.6;
  shellMat.color.setRGB(2.2, 2.3, 2.5);

  for (const side of [-1, 1]) {
    const wall = boxUV(new THREE.BoxGeometry(1.4, 24.0, 166.0), 1.4, 24, 166);
    wall.translate(side * 16.5, 9.5, -38.0);
    shellGeos.push(wall);

    for (let z = 34; z >= -114; z -= 14) {
      const rib = new THREE.BoxGeometry(0.7, 22.0, 0.9);
      rib.translate(side * 15.6, 9.5, z);
      ribGeos.push(rib);
    }

    // Braided power/fan cable loom along side chassis channel (y = 13.8, high enough to never bisect first frame)
    const cablePts = [];
    for (let k = 0; k <= 8; k++) {
      const kz = 34 - k * 18;
      const ky = 14.2 + Math.sin(k * 1.1) * 0.45;
      cablePts.push(new THREE.Vector3(side * 14.4, ky, kz));
    }
    const cCurve = new THREE.CatmullRomCurve3(cablePts);
    cableGeos.push(new THREE.TubeGeometry(cCurve, 36, 0.32, 8, false));
  }

  // Chassis bottom deck floor at y = -3.4
  const floor = boxUV(new THREE.BoxGeometry(34.0, 1.0, 166.0), 34, 1, 166);
  floor.translate(0, -3.9, -38.0);
  shellGeos.push(floor);

  // Overhead chassis top plate with large cold-aisle vent bay behind the fan (z = 6 .. -26)
  const frontCeil = boxUV(new THREE.BoxGeometry(34.0, 1.2, 26.0), 34, 1.2, 26);
  frontCeil.translate(0, 20.6, 20.0);
  shellGeos.push(frontCeil);

  const rearCeil = boxUV(new THREE.BoxGeometry(34.0, 1.2, 92.0), 34, 1.2, 92);
  rearCeil.translate(0, 20.6, -74.0);
  shellGeos.push(rearCeil);

  // Slotted chassis vent louver blades across the cold-aisle key-light bay (z = 5 .. -25)
  // Kept dark steel (shellGeos) so they never blow out into bright white bars behind the fan
  for (let lz = 4; lz >= -24; lz -= 4.0) {
    const slat = new THREE.BoxGeometry(31.5, 0.35, 0.9);
    slat.rotateX(0.36);
    slat.translate(0, 20.2, lz);
    shellGeos.push(slat);
  }

  // Rear perforated frame pillars (leave center/upper bays open so datacenter bokeh shines through!)
  for (const side of [-1, 1]) {
    const rearCol = boxUV(new THREE.BoxGeometry(6.5, 24.0, 1.6), 6.5, 24, 1.6);
    rearCol.translate(side * 13.2, 9.5, -120.5);
    shellGeos.push(rearCol);
  }
  const rearHeader = boxUV(new THREE.BoxGeometry(34.0, 3.2, 1.6), 34, 3.2, 1.6);
  rearHeader.translate(0, 19.6, -120.5);
  shellGeos.push(rearHeader);

  b.addMergedGroup(shellGeos, shellMat, { castShadow: false, receiveShadow: true });
  b.addMergedGroup(ribGeos, shellMat, { castShadow: true, receiveShadow: true });
  b.addMergedGroup(cableGeos, pbtMat, { castShadow: false, receiveShadow: true });

  // Tiny discrete status LEDs mounted on chassis ribs (rare emissives)
  const ledGeo = b.trackGeo(new THREE.BoxGeometry(0.16, 0.24, 0.16));
  const cyanLeds = new THREE.InstancedMesh(ledGeo, cyanLedMat, 6);
  const amberLeds = new THREE.InstancedMesh(ledGeo, amberLedMat, 6);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 6; i++) {
    const lz = 28 - i * 24;
    dummy.position.set(-15.1, 12.8, lz);
    dummy.updateMatrix();
    cyanLeds.setMatrixAt(i, dummy.matrix);
    dummy.position.set(15.1, 12.8, lz - 6);
    dummy.updateMatrix();
    amberLeds.setMatrixAt(i, dummy.matrix);
  }
  cyanLeds.instanceMatrix.needsUpdate = true;
  amberLeds.instanceMatrix.needsUpdate = true;
  b.root.add(cyanLeds, amberLeds);
}

/**
 * Build sparse grey lint fibres & dust clumps in dead-air corners using 2 InstancedMeshes.
 */
export function buildDustBunnies(THREE, b, fuzzTex, placements) {
  if (!placements.length) return;

  const lobes = [];
  const offsets = [
    [0, 0, 0, 0.34],
    [0.22, 0.06, 0.12, 0.24],
    [-0.2, 0.04, 0.14, 0.22],
    [0.06, 0.11, -0.2, 0.2],
  ];
  for (const [ox, oy, oz, r] of offsets) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate(ox, oy + r * 0.35, oz);
    lobes.push(g);
  }
  const normalized = lobes.map((g) => (g.index ? g.toNonIndexed() : g));
  const coreGeo = mergeGeometries(normalized, false);
  lobes.forEach((g) => g.dispose());
  normalized.forEach((g) => g.dispose());
  b.trackGeo(coreGeo);

  const coreMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c5a55,
      roughness: 0.96,
      metalness: 0.0,
    })
  );

  const coreInst = new THREE.InstancedMesh(coreGeo, coreMat, placements.length);
  coreInst.receiveShadow = true;
  b.root.add(coreInst);

  const cardA = new THREE.PlaneGeometry(0.9, 0.65);
  cardA.translate(0, 0.22, 0);
  const cardB = new THREE.PlaneGeometry(0.9, 0.65);
  cardB.rotateY(Math.PI / 3);
  cardB.translate(0, 0.22, 0);
  const cardC = new THREE.PlaneGeometry(0.9, 0.65);
  cardC.rotateY(-Math.PI / 3);
  cardC.translate(0, 0.22, 0);
  const cardGeo = mergeGeometries([cardA.toNonIndexed(), cardB.toNonIndexed(), cardC.toNonIndexed()], false);
  cardA.dispose();
  cardB.dispose();
  cardC.dispose();
  b.trackGeo(cardGeo);

  const cardMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x76736d,
      map: fuzzTex,
      transparent: true,
      alphaTest: 0.08,
      opacity: 0.68,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const cardInst = new THREE.InstancedMesh(cardGeo, cardMat, placements.length);
  b.root.add(cardInst);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.yaw ?? i * 1.3, 0);
    dummy.scale.setScalar(p.scale ?? 1.0);
    dummy.updateMatrix();
    coreInst.setMatrixAt(i, dummy.matrix);
    cardInst.setMatrixAt(i, dummy.matrix);
  }
  coreInst.instanceMatrix.needsUpdate = true;
  cardInst.instanceMatrix.needsUpdate = true;
}

/**
 * Subtle realistic dusty light shafts slanting through chassis vents & fan blades.
 */
export function addSoftLightShafts(THREE, b, shaftTex, shafts, color = 0xd6e8f8, opacity = 0.075) {
  const mat = b.trackMat(
    new THREE.MeshBasicMaterial({
      color,
      map: shaftTex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const geos = [];
  for (const s of shafts) {
    const g = new THREE.ConeGeometry(s.radius ?? 5.5, s.length ?? 28, 20, 1, true);
    if (s.rotX) g.rotateX(s.rotX);
    if (s.rotZ) g.rotateZ(s.rotZ);
    g.translate(s.x, s.y, s.z);
    geos.push(g);
  }
  return b.addMergedGroup(geos, mat, { castShadow: false, receiveShadow: false });
}
