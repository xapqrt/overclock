import { texture, positionWorld, float } from 'three/tsl';
import { getGrainTexture } from '../../render/microSurface.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Mirror-like polished silicon die material with real cleanroom lithography photo map
 * and rainbow thin-film diffraction sheen.
 */
/**
 * Procedural die-shot albedo for the mirror silicon (replaces the unlicensed die-wafer.jpg). Silicon reflects
 * ~35 % (F0 ≈ 0.35), so the base is a mid blue-grey, not near-black: with metalness ~0.9 the albedo *is* the
 * reflection tint, and a dark map made every die surface read as a black hole.
 * Layout: a grid of functional blocks (SRAM arrays = fine regular hatch, logic = noisy speckle, analog/IO =
 * coarse rectangles), separated by lighter routing channels, with a pad ring at the edge.
 */
export function createDieShotTexture(THREE) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 8675309;
  const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = 'rgb(126,134,150)';
  g.fillRect(0, 0, S, S);
  const m = 40;
  const cols = 6;
  const rows = 6;
  const cw = (S - m * 2) / cols;
  const ch = (S - m * 2) / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = m + k * cw + 6, y = m + r * ch + 6, w = cw - 12, h = ch - 12;
      const kind = Math.floor(R() * 3);
      const t = 96 + Math.floor(R() * 40);
      g.fillStyle = `rgb(${t},${t + 6},${t + 22})`;
      g.fillRect(x, y, w, h);
      if (kind === 0) {
        g.fillStyle = `rgba(190,200,225,${0.22 + R() * 0.12})`;
        for (let i = 2; i < w; i += 3) g.fillRect(x + i, y, 1, h);
        for (let j = 8; j < h; j += 26) g.fillRect(x, y + j, w, 2);
      } else if (kind === 1) {
        for (let n = 0; n < (w * h) / 22; n++) {
          const v = 70 + R() * 120;
          g.fillStyle = `rgba(${v},${v + 8},${v + 26},0.5)`;
          g.fillRect(x + R() * w, y + R() * h, 1 + R() * 2, 1 + R() * 2);
        }
      } else {
        for (let n = 0; n < 8; n++) {
          const v = 120 + R() * 80;
          g.fillStyle = `rgba(${v},${v},${v + 20},0.45)`;
          g.fillRect(x + R() * w * 0.7, y + R() * h * 0.7, 8 + R() * w * 0.3, 8 + R() * h * 0.3);
        }
      }
    }
  }
  // pad ring
  g.fillStyle = 'rgb(205,190,140)';
  for (let i = m; i < S - m; i += 18) {
    g.fillRect(i, 12, 10, 16); g.fillRect(i, S - 28, 10, 16);
    g.fillRect(12, i, 16, 10); g.fillRect(S - 28, i, 16, 10);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 8;
  return tex;
}

export function createIridescentSiliconMaterial(THREE, b, waferTex, photoMap = null) {
  // round W: a node material so the clearcoat can carry faint handling smudges: the mirror's reflections haze in
  // patches (world-space grain, about 3 m across) while the base, the iridescence and the wafer map stay as they were
  const m = b.trackMat(
    new THREE.MeshPhysicalNodeMaterial({
      color: photoMap ? 0xdde6f4 : 0x162238,
      map: photoMap || waferTex.map,
      roughnessMap: waferTex.roughnessMap,
      emissive: new THREE.Color(0xffe0a0),
      emissiveMap: waferTex.emissiveMap,
      emissiveIntensity: photoMap ? 0.16 : 0.24,
      metalness: 0.90,
      roughness: 0.14,
      iridescence: 1.0,
      iridescenceIOR: 1.44,
      iridescenceThicknessMinimum: 240,
      iridescenceThicknessMaximum: 720,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );
  m.clearcoatRoughnessNode = float(0.06).add(texture(getGrainTexture(), positionWorld.xz.mul(0.35)).b.mul(0.18));
  return m;
}

/**
 * Dense neat arrays of realistic 0402/0603 SMD ceramic decoupling capacitors
 * (beige/brown ceramic body + silver-tin solder end-caps) on the GPU package substrate,
 * plus subtle TSV gold micro-pads along the die border. (3 InstancedMesh draw calls)
 */
export function buildSubstrateDecouplingCaps(THREE, b, targetGroup, {
  goldMat,
  solderMat,
}) {
  // 1. Ceramic MLCC body (tan/brown dielectric)
  const capBodyGeo = b.trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.46));
  const ceramicMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b7852,
      roughness: 0.46,
      metalness: 0.06,
    })
  );

  // 2. Pair of silver-tin solder end-caps per MLCC capacitor
  const endL = new THREE.BoxGeometry(0.22, 0.46, 0.50);
  endL.translate(-0.38, 0.01, 0);
  const endR = new THREE.BoxGeometry(0.22, 0.46, 0.50);
  endR.translate(0.38, 0.01, 0);
  const capEndsGeo = mergeGeometries([endL.toNonIndexed(), endR.toNonIndexed()], false);
  endL.dispose();
  endR.dispose();
  b.trackGeo(capEndsGeo);

  const capPlacements = [];
  // Dense neat arrays flanking both sides of the silicon die (x = ±7.2 .. ±24)
  for (let row = 0; row < 28; row++) {
    const cz = 34 - row * 3.0;
    for (const side of [-1, 1]) {
      for (let col = 0; col < 5; col++) {
        if (col === 2 && row % 3 === 0) continue; // routing corridor gap
        const cx = side * (8.2 + col * 2.1);
        capPlacements.push({ x: cx, y: -3.79, z: cz, rotY: col % 2 === 0 ? 0 : Math.PI * 0.5, scale: 0.9 + (col % 2) * 0.25 });
      }
    }
  }
  // Additional decoupling cap ring right on the die perimeter edge (just outside the bond pads)
  for (let row = 0; row < 14; row++) {
    const cz = 30 - row * 5.2;
    for (const side of [-1, 1]) {
      capPlacements.push({ x: side * 5.8, y: -3.79, z: cz, rotY: Math.PI * 0.5, scale: 0.78 });
    }
  }
  // Neat arrays of 0402 SMD decoupling caps flanking the Spawn PCB deck edges (visible on frame 1)
  for (let row = 0; row < 7; row++) {
    const cz = 39.2 - row * 1.1;
    for (const side of [-1, 1]) {
      capPlacements.push({ x: side * 4.15, y: 0.14, z: cz, rotY: 0, scale: 0.65 });
      capPlacements.push({ x: side * 4.75, y: 0.14, z: cz, rotY: 0, scale: 0.65 });
    }
  }

  const bodyInst = new THREE.InstancedMesh(capBodyGeo, ceramicMat, capPlacements.length);
  const endsInst = new THREE.InstancedMesh(capEndsGeo, solderMat, capPlacements.length);
  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;
  endsInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < capPlacements.length; i++) {
    const p = capPlacements[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    bodyInst.setMatrixAt(i, dummy.matrix);
    endsInst.setMatrixAt(i, dummy.matrix);
  }
  bodyInst.instanceMatrix.needsUpdate = true;
  endsInst.instanceMatrix.needsUpdate = true;
  targetGroup.add(bodyInst, endsInst);

  // 3. Gold ENIG contact pads & TSV micro-bumps lining the die substrate perimeter
  const padGeo = b.trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.08, 8));
  const padPositions = [];
  for (let row = 0; row < 28; row++) {
    const bz = 34 - row * 2.8;
    for (const side of [-1, 1]) {
      padPositions.push([side * 6.4, -3.96, bz]);
      padPositions.push([side * 15.8, -3.96, bz]);
    }
  }
  const padInst = new THREE.InstancedMesh(padGeo, goldMat, padPositions.length);
  for (let i = 0; i < padPositions.length; i++) {
    const [px, py, pz] = padPositions[i];
    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    padInst.setMatrixAt(i, dummy.matrix);
  }
  padInst.instanceMatrix.needsUpdate = true;
  targetGroup.add(padInst);
}

/**
 * Curved gold bond wires (TubeGeometry along cubic Bezier arches) + solder ball pads,
 * instanced cleanly flanking the Silicon Die climb (2 draw calls).
 */
export function buildCurvedGoldBondWires(THREE, b, targetGroup, { goldMat, solderMat }) {
  // Real wire-bond loop profile (art direction: "real hardware, photographed"): a ball bond on the die pad,
  // a near-vertical neck, a kink, then a long shallow span down to a flattened wedge bond on the substrate
  // finger. Baseline wires were thick (r 0.072) symmetric arches that read as croquet hoops
  // (docs/ART_DIRECTION.md issue 5). Thin wires, denser pitch, small per-wire variation.
  const loop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.12, 1.6, 0),
    new THREE.Vector3(0.55, 3.05, 0),
    new THREE.Vector3(1.6, 3.6, 0),
    new THREE.Vector3(4.8, 2.3, 0),
    new THREE.Vector3(7.6, 0.1, 0),
    new THREE.Vector3(9.0, -2.4, 0),
  ], false, 'centripetal');
  const wireGeo = b.trackGeo(new THREE.TubeGeometry(loop, 40, 0.034, 6, false));

  // ball bond (die end) + wedge bond (substrate end)
  const ball = new THREE.SphereGeometry(0.1, 10, 8);
  ball.scale(1, 0.72, 1);
  const wedge = new THREE.SphereGeometry(0.16, 10, 6);
  wedge.scale(1.6, 0.32, 0.8);
  wedge.translate(9.05, -2.42, 0);
  const padGeo = mergeGeometries([ball.toNonIndexed(), wedge.toNonIndexed()], false);
  ball.dispose();
  wedge.dispose();
  b.trackGeo(padGeo);

  const rows = 40;
  const wireCount = rows * 2;
  const wireInst = new THREE.InstancedMesh(wireGeo, goldMat, wireCount);
  const padInst = new THREE.InstancedMesh(padGeo, solderMat, wireCount);
  wireInst.castShadow = false;
  wireInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let idx = 0;
  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < rows; i++) {
    const wz = 30 - i * (77 / (rows - 1));
    const baseY = -1.5 + Math.min(8.5, (30 - wz) * 0.12);
    for (const side of [-1, 1]) {
      dummy.position.set(side * 6.4, baseY, wz + (rnd() - 0.5) * 0.25);
      dummy.rotation.set(0, (side > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.06, 0);
      const loopH = 0.85 + rnd() * 0.3; // loop height varies wire to wire, as on a real die
      dummy.scale.set(0.96 + rnd() * 0.08, loopH, 1);
      dummy.updateMatrix();
      wireInst.setMatrixAt(idx, dummy.matrix);
      padInst.setMatrixAt(idx, dummy.matrix); // same transform so the wedge stays on the wire's end
      idx++;
    }
  }
  wireInst.instanceMatrix.needsUpdate = true;
  padInst.instanceMatrix.needsUpdate = true;
  targetGroup.add(wireInst, padInst);
}

/**
 * Enclosing GPU socket retention bracket + server chassis bay walls around the die
 * so no black void sky is visible.
 */
export function buildSocketChassisEnclosure(THREE, b, arenaGroup, {
  chassisMat,
  aluMat,
  solderMat,
}) {
  const wallGeos = [];
  const bracketGeos = [];
  const screwGeos = [];
  // Realism pass (Dec 22): the chassis map was stretched over 176 m walls (one tile per ~58 m) so the bay read as flat
  // black. Scale each face's UVs to its size, then add steel ribs, panel seams, warm cove strips and exhaust glow.
  const TILE = 24; // with the texture's repeat of 3, one panel every 8 m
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
  const ribGeos = [];
  const stripGeos = [];
  const ventGeos = [];

  for (const side of [-1, 1]) {
    const sideWall = boxUV(new THREE.BoxGeometry(6, 26, 176), 6, 26, 176);
    sideWall.translate(side * 42, 6, -12);
    wallGeos.push(sideWall);
    const inner = side * 39;
    // vertical steel ribs every 8 m and a horizontal seam band, proud of the inner face
    for (let z = 70; z >= -94; z -= 8) {
      const rib = new THREE.BoxGeometry(0.5, 26, 0.7);
      rib.translate(inner - side * 0.25, 6, z);
      ribGeos.push(rib);
    }
    for (const y of [4.6, 12.2]) {
      const seam = new THREE.BoxGeometry(0.3, 0.35, 170);
      seam.translate(inner - side * 0.15, y, -12);
      ribGeos.push(seam);
    }
    // warm LED cove strips: a low one that reads the floor edge and a high one under the shroud
    for (const y of [1.1, 17.6]) {
      const strip = new THREE.BoxGeometry(0.14, 0.12, 168);
      strip.translate(inner - side * 0.55, y, -12);
      stripGeos.push(strip);
    }

    // Stamped steel ILM retention bracket bars flanking the package substrate
    const bar = boxUV(new THREE.BoxGeometry(2.6, 2.2, 110), 2.6, 2.2, 110);
    bar.translate(side * 25.5, -2.9, -10);
    bracketGeos.push(bar);

    for (let sz = 36; sz >= -54; sz -= 18) {
      const sc = new THREE.CylinderGeometry(0.65, 0.65, 0.6, 6);
      sc.translate(side * 25.5, -1.65, sz);
      screwGeos.push(sc);
    }
  }

  // Rear perforated server backplane & overhead GPU shroud plate (with light gap)
  const rearWall = boxUV(new THREE.BoxGeometry(92, 28, 6), 92, 28, 6);
  rearWall.translate(0, 7, -76);
  wallGeos.push(rearWall);
  // exhaust grilles in the backplane glowing with the heat behind them
  for (const x of [-27, -9, 9, 27]) {
    for (const y of [3.5, 11.5]) {
      const vent = new THREE.BoxGeometry(11, 4.2, 0.2);
      vent.translate(x, y, -72.9);
      ventGeos.push(vent);
      for (let i = -2; i <= 2; i++) {
        const slat = new THREE.BoxGeometry(11.4, 0.22, 0.5);
        slat.translate(x, y + i * 0.85, -72.7);
        ribGeos.push(slat);
      }
    }
  }

  const frontCeil = boxUV(new THREE.BoxGeometry(92, 1.5, 42), 92, 1.5, 42);
  frontCeil.translate(0, 22, 34);
  wallGeos.push(frontCeil);

  const rearCeil = boxUV(new THREE.BoxGeometry(92, 1.5, 48), 92, 1.5, 48);
  rearCeil.translate(0, 22, -52);
  wallGeos.push(rearCeil);

  // Fully metallic steel only shows the (dark) environment, so the bay walls read black: a painted-steel version
  const wallMat = b.trackMat(chassisMat.clone());
  // round I, B1: the map's base is very dark, so a plain dielectric with a bright tint is what gets ~12 % albedo
  wallMat.metalness = 0.0;
  wallMat.roughness = 0.6;
  wallMat.color.setRGB(2.2, 2.3, 2.5);
  const wallMesh = b.addMergedGroup(wallGeos, wallMat, { castShadow: false, receiveShadow: true });
  const ribMesh = b.addMergedGroup(ribGeos, aluMat, { castShadow: false, receiveShadow: true });
  const stripMat = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x110c08, emissive: 0xffe9d0, emissiveIntensity: 1.3, roughness: 0.6 /* round I, 4: under the bloom threshold, so the gold stays the warm accent */ }));
  const ventMat = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x0a0604, emissive: 0xff6a24, emissiveIntensity: 0.9, roughness: 0.9 }));
  const stripMesh = b.addMergedGroup(stripGeos, stripMat, { castShadow: false, receiveShadow: false });
  const ventMesh = b.addMergedGroup(ventGeos, ventMat, { castShadow: false, receiveShadow: false });
  // round H, 8: the 110 m bracket bars stretched one brushed-steel tile; painted steel like the walls instead
  const bracketMesh = b.addMergedGroup(bracketGeos, wallMat, { castShadow: true, receiveShadow: true });
  const screwMesh = b.addMergedGroup(screwGeos, solderMat, { castShadow: false, receiveShadow: true });
  for (const m of [wallMesh, bracketMesh, screwMesh, ribMesh, stripMesh, ventMesh]) {
    if (m) {
      b.root.remove(m);
      arenaGroup.add(m);
    }
  }
}

/**
 * Procedural "Rendered Frame" diorama: Rainy Neon Street at Night.
 * Features wet reflective puddle-mapped asphalt, procedural made-up glyph signs,
 * animated rain streaks, expanding splash ripples, rising street-vent steam,
 * monorail cyber-tram, and distant city skyline bokeh.
 */
export function buildRainyNeonStreetDiorama(THREE, b, revealGroup, {
  materials,
  asphaltTex,
  glyphTextures,
  steamTex,
}) {
  const roadMat = b.trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x05080f,
      map: asphaltTex.map,
      roughnessMap: asphaltTex.roughnessMap,
      metalness: 0.65,
      roughness: 0.28,
      clearcoat: 0.35,
      clearcoatRoughness: 0.12,
    })
  );
  const road = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(24, 0.4, 96)), roadMat);
  road.position.set(0, -0.2, -18);
  road.receiveShadow = true;
  revealGroup.add(road);

  const curbGeos = [];
  for (const side of [-1, 1]) {
    const sw = new THREE.BoxGeometry(7.5, 0.36, 96);
    sw.translate(side * 9.5, 0.18, -18);
    curbGeos.push(sw);
  }
  const curbMesh = b.addMergedGroup(curbGeos, materials.darkChassis, { castShadow: false, receiveShadow: true });
  if (curbMesh) {
    b.root.remove(curbMesh);
    revealGroup.add(curbMesh);
  }

  const bldgMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0d121c,
      roughness: 0.52,
      metalness: 0.38,
    })
  );
  const bldgGeos = [];
  const trimDetailGeos = [];
  for (let i = 0; i < 9; i++) {
    const bz = 14 - i * 9.2;
    for (const side of [-1, 1]) {
      const bh = 12 + ((i * 5 + (side > 0 ? 3 : 0)) % 11);
      const bg = new THREE.BoxGeometry(8.0, bh, 8.2);
      bg.translate(side * 11.2, bh * 0.5, bz);
      bldgGeos.push(bg);

      const aw = new THREE.BoxGeometry(2.2, 0.22, 6.8);
      aw.rotateZ(side * 0.18);
      aw.translate(side * 6.5, 3.05, bz);
      trimDetailGeos.push(aw);

      if (i % 2 === 0) {
        const ac = new THREE.BoxGeometry(0.9, 0.85, 1.3);
        ac.translate(side * 6.9, 5.4, bz + 2.2);
        trimDetailGeos.push(ac);
      }
    }
  }

  for (let k = 0; k < 5; k++) {
    const cz = 6 - k * 11.5;
    const hy = 7.4 + (k % 2) * 1.1;
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-7.4, hy, cz),
      new THREE.Vector3(-2.4, hy - 0.75, cz - 0.4),
      new THREE.Vector3(2.4, hy - 0.75, cz + 0.4),
      new THREE.Vector3(7.4, hy, cz),
    ]);
    trimDetailGeos.push(new THREE.TubeGeometry(cableCurve, 14, 0.045, 5, false));
  }

  const bldgMesh = b.addMergedGroup(bldgGeos, bldgMat, { castShadow: false, receiveShadow: true });
  if (bldgMesh) { b.root.remove(bldgMesh); revealGroup.add(bldgMesh); }
  const detailMesh = b.addMergedGroup(trimDetailGeos, materials.brushedAlu, { castShadow: false, receiveShadow: true });
  if (detailMesh) { b.root.remove(detailMesh); revealGroup.add(detailMesh); }

  const signMaterials = glyphTextures.map((tex) =>
    b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x05080f,
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 2.35,
        roughness: 0.25,
        metalness: 0.1,
      })
    )
  );

  for (let i = 0; i < 8; i++) {
    const sz = 8 - i * 7.8;
    const side = i % 2 === 0 ? -1 : 1;
    const smat = signMaterials[i % signMaterials.length];

    const bladeH = 4.0 + (i % 3) * 0.8;
    const blade = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(0.18, bladeH, 1.05)), smat);
    blade.position.set(side * 6.05, 4.7 + (i % 2) * 1.1, sz);
    revealGroup.add(blade);

    const winMat = i % 2 === 0 ? materials.neonAmber : materials.neonCyan;
    const win = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(0.16, 1.75, 3.8)), winMat);
    win.position.set(-side * 7.1, 1.55, sz - 1.4);
    revealGroup.add(win);

    if (i % 2 === 1) {
      const marquee = new THREE.Mesh(
        b.trackGeo(new THREE.BoxGeometry(0.16, 1.1, 3.4)),
        signMaterials[(i + 1) % signMaterials.length]
      );
      marquee.position.set(side * 6.95, 3.7, sz);
      revealGroup.add(marquee);
    }
  }

  const poleGeos = [];
  const lampGeos = [];
  for (let i = 0; i < 6; i++) {
    const lz = 7 - i * 10.5;
    const side = i % 2 === 0 ? -1 : 1;
    const pg = new THREE.CylinderGeometry(0.075, 0.1, 3.6, 8);
    pg.translate(side * 5.7, 1.8, lz);
    poleGeos.push(pg);
    const lg = new THREE.BoxGeometry(0.65, 0.14, 0.28);
    lg.translate(side * 5.35, 3.62, lz);
    lampGeos.push(lg);
  }
  const poleMesh = b.addMergedGroup(poleGeos, materials.brushedAlu, { castShadow: false, receiveShadow: false });
  const lampMesh = b.addMergedGroup(lampGeos, materials.neonGold, { castShadow: false, receiveShadow: false });
  if (poleMesh) { b.root.remove(poleMesh); revealGroup.add(poleMesh); }
  if (lampMesh) { b.root.remove(lampMesh); revealGroup.add(lampMesh); }

  const bridge = new THREE.Mesh(
    b.trackGeo(new THREE.BoxGeometry(34, 1.4, 3.8)),
    materials.darkChassis
  );
  bridge.position.set(0, 8.6, -30);
  revealGroup.add(bridge);

  const tramGroup = new THREE.Group();
  const tramBody = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(12, 1.45, 1.55)), materials.brushedAlu);
  const tramWin = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(10.6, 0.46, 1.6)), materials.neonCyan);
  tramWin.position.y = 0.2;
  const tramHeadlight = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(0.2, 0.35, 1.2)), materials.neonAmber);
  tramHeadlight.position.set(6.02, -0.2, 0);
  tramGroup.add(tramBody, tramWin, tramHeadlight);
  tramGroup.position.set(-16, 10.1, -30);
  revealGroup.add(tramGroup);

  const bokehGeo = b.trackGeo(new THREE.SphereGeometry(0.42, 8, 8));
  const bokehAmber = new THREE.InstancedMesh(bokehGeo, materials.neonAmber, 16);
  const bokehCyan = new THREE.InstancedMesh(bokehGeo, materials.neonCyan, 16);
  const bokehRose = new THREE.InstancedMesh(bokehGeo, materials.neonMagenta, 12);
  const dmy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    dmy.position.set(((i * 9.7) % 34) - 17, 1.8 + ((i * 3.3) % 14), -52 - (i % 5) * 4.5);
    dmy.scale.setScalar(0.5 + (i % 3) * 0.55);
    dmy.updateMatrix();
    bokehAmber.setMatrixAt(i, dmy.matrix);
    dmy.position.set(((i * 11.3 + 5) % 36) - 18, 3.2 + ((i * 4.1) % 15), -56 - (i % 4) * 5.0);
    dmy.scale.setScalar(0.45 + (i % 4) * 0.4);
    dmy.updateMatrix();
    bokehCyan.setMatrixAt(i, dmy.matrix);
  }
  for (let i = 0; i < 12; i++) {
    dmy.position.set(((i * 7.9 + 2) % 30) - 15, 2.4 + ((i * 5.1) % 13), -54 - (i % 4) * 4.0);
    dmy.scale.setScalar(0.5 + (i % 3) * 0.45);
    dmy.updateMatrix();
    bokehRose.setMatrixAt(i, dmy.matrix);
  }
  bokehAmber.instanceMatrix.needsUpdate = true;
  bokehCyan.instanceMatrix.needsUpdate = true;
  bokehRose.instanceMatrix.needsUpdate = true;
  revealGroup.add(bokehAmber, bokehCyan, bokehRose);

  // Warm sodium-amber horizon mist sheet behind the bridge (eliminates black end-of-street void)
  const horizonGlow = new THREE.Mesh(
    b.trackGeo(new THREE.PlaneGeometry(46, 20)),
    b.trackMat(new THREE.MeshBasicMaterial({
      color: 0x1b2d48,
      map: steamTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }))
  );
  horizonGlow.position.set(0, 7.2, -59);
  revealGroup.add(horizonGlow);

  const rainCount = 420;
  const rainGeo = b.trackGeo(new THREE.BoxGeometry(0.011, 0.85, 0.011));
  const rainMat = b.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xbde4ff,
      transparent: true,
      opacity: 0.30,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  revealGroup.add(rainInst);

  const rainSeeds = [];
  for (let i = 0; i < rainCount; i++) {
    rainSeeds.push({
      x: ((i * 19.7) % 18) - 9,
      y0: (i * 5.3) % 16,
      z: 18 - ((i * 11.3) % 52),
      speed: 22 + (i % 7) * 2.2,
    });
  }

  const splashCount = 44;
  const splashGeo = b.trackGeo(new THREE.RingGeometry(0.14, 0.19, 14));
  splashGeo.rotateX(-Math.PI / 2);
  const splashMat = b.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x8be4ff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, splashCount);
  splashInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  revealGroup.add(splashInst);

  const splashSeeds = [];
  for (let i = 0; i < splashCount; i++) {
    splashSeeds.push({
      x: ((i * 7.9) % 10) - 5,
      z: 14 - ((i * 8.7) % 42),
      phase: (i * 0.37) % 1.0,
      rate: 1.4 + (i % 4) * 0.35,
    });
  }

  const steamCount = 16;
  const steamGeo = b.trackGeo(new THREE.PlaneGeometry(3.4, 2.6));
  const steamMat = b.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7ab8dc,
      map: steamTex,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const steamInst = new THREE.InstancedMesh(steamGeo, steamMat, steamCount);
  steamInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  revealGroup.add(steamInst);

  const steamSeeds = [];
  for (let i = 0; i < steamCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    steamSeeds.push({
      x: side * (4.8 + (i % 3) * 0.7),
      z: 8 - (i * 3.2),
      phase: i * 0.45,
    });
  }

  function updateDiorama(t) {
    tramGroup.position.x = -24 + ((t * 5.8) % 48);

    for (let i = 0; i < rainCount; i++) {
      const r = rainSeeds[i];
      const y = 16 - ((r.y0 + t * r.speed) % 16.5);
      dmy.position.set(r.x + y * 0.04, y, r.z);
      dmy.rotation.set(0, 0, -0.05);
      dmy.scale.set(1, 1, 1);
      dmy.updateMatrix();
      rainInst.setMatrixAt(i, dmy.matrix);
    }
    rainInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < splashCount; i++) {
      const s = splashSeeds[i];
      const life = (t * s.rate + s.phase) % 1.0;
      const scale = 0.25 + life * 1.9;
      dmy.position.set(s.x, 0.03, s.z);
      dmy.rotation.set(0, 0, 0);
      dmy.scale.set(scale, 1, scale);
      dmy.updateMatrix();
      splashInst.setMatrixAt(i, dmy.matrix);
    }
    splashInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < steamCount; i++) {
      const st = steamSeeds[i];
      const life = (t * 0.22 + st.phase) % 1.0;
      const sy = 0.8 + life * 2.8;
      const sc = 0.7 + life * 0.9;
      dmy.position.set(st.x, sy, st.z);
      dmy.rotation.set(0, 0, 0);
      dmy.scale.set(sc, sc, 1);
      dmy.updateMatrix();
      steamInst.setMatrixAt(i, dmy.matrix);
    }
    steamInst.instanceMatrix.needsUpdate = true;
  }

  return { updateDiorama };
}
