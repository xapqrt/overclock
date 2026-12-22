import { instancedLampMaterial } from './kit/lampMat.js';
import { getSharedMaterials } from '../render/materials.js';
import { createLevelBuilder } from './levelUtils.js';
import { addServerBackdrop } from './env/backdrop.js';
import {
  createSiliconWaferTextures,
  createSubstratePCBTexture,
  createChassisMetalTexture,
  createBrushedAluTexture,
} from './zones/zoneTextures.js';
import { createProbePhoto } from '../render/probePhoto.js';
import { buildDeadDrone, buildDieImage } from './zones/storyProps.js';
import {
  createIridescentSiliconMaterial,
  buildSubstrateDecouplingCaps,
  createDieShotTexture,
  buildCurvedGoldBondWires,
  buildSocketChassisEnclosure,
} from './zones/finaleProps.js';

export default {
  id: 'finale',
  title: 'FRAME COMPLETE',

  async build(ctx) {
    const { THREE } = ctx;
    const V = THREE.Vector3;
    const { materials } = getSharedMaterials();
    const b = createLevelBuilder(ctx);

    const backdrop = addServerBackdrop(ctx, {
      zone: 'finale',
      center: new V(0, 4, -8),
      radius: 100,
    });

    const waferTex = createSiliconWaferTextures(THREE);
    const pcbTex = createSubstratePCBTexture(THREE, { repeatX: 5, repeatY: 6 });
    const spawnPcbTex = createSubstratePCBTexture(THREE, { repeatX: 2, repeatY: 2 });

    // The PR #1 photo JPGs (die-wafer, pcb-macro) were removed: no recorded source or licence. Procedural only.
    const dieShotTex = createDieShotTexture(THREE);
    const chassisTex = createChassisMetalTexture(THREE);
    const aluTex = createBrushedAluTexture(THREE);
    // WREN's photograph (the ending): generated in time slices from now on, ready long before the exit.
    const photo = createProbePhoto({ width: 1280, height: 720 });
    const localTextures = [
      dieShotTex,
      waferTex.map,
      waferTex.roughnessMap,
      waferTex.emissiveMap,
      pcbTex.map,
      pcbTex.roughnessMap,
      spawnPcbTex.map,
      spawnPcbTex.roughnessMap,
      chassisTex,
      aluTex,
    ];

    const iridSiliconMat = createIridescentSiliconMaterial(THREE, b, waferTex, dieShotTex);

    const substrateMat = b.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff, // the procedural map is already solder-mask green; a dark tint made it read as black
        map: pcbTex.map,
        roughnessMap: pcbTex.roughnessMap,
        metalness: 0.16,
        roughness: 0.34,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
      })
    );
    const spawnSubstrateMat = b.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: spawnPcbTex.map,
        roughnessMap: spawnPcbTex.roughnessMap,
        metalness: 0.16,
        roughness: 0.34,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
      })
    );
    const chassisMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x525b68,
        map: chassisTex,
        metalness: 0.68,
        roughness: 0.50,
      })
    );
    const brushedSteelMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbac2ca,
        map: aluTex,
        metalness: 0.90,
        roughness: 0.26,
      })
    );
    const enigGoldMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9aa4c,
        metalness: 0.96,
        roughness: 0.18,
      })
    );
    const whiteGoldLed = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4d3c18,
        emissive: new THREE.Color(0xffe096),
        emissiveIntensity: 1.85,
        roughness: 0.22,
      })
    );

    // Split visual root into gameplay die arena vs. finale rendered-frame diorama
    const arenaGroup = new THREE.Group();
    const revealGroup = new THREE.Group();
    revealGroup.visible = false;
    b.root.add(arenaGroup, revealGroup);

    // Product-photo atmosphere — warm white key light on mirror silicon, low ambient
    ctx.scene.background = new THREE.Color(0x110f12); // round I, B6: lifted, warm haze
    ctx.scene.fog = new THREE.FogExp2(0x15131a, 0.0078);

    const lights = b.addRigLighting({
      keyColor: 0xfff3e0,
      keyIntensity: 3.35,
      keyPos: [18, 42, 20],
      keyTarget: [0, 5, -18],
      shadowBounds: 58,
      hemiSky: 0x6a7c96,
      hemiGround: 0x16120c,
      hemiIntensity: 0.38,
    });

    // Strictly <= 3 PointLights shared across gameplay arena and reveal diorama
    const lightA = new THREE.PointLight(0xffe2ad, 24, 56, 1.45);
    lightA.position.set(0, 17, -42);
    const lightB = new THREE.PointLight(0xfff0d4, 14, 46, 1.5);
    lightB.position.set(-5, 11, 16);
    const lightC = new THREE.PointLight(0x9acaff, 16, 48, 1.45);
    lightC.position.set(0, 12, -18);
    b.root.add(lightA, lightB, lightC);

    const moveToArena = (beforeCount) => {
      while (b.root.children.length > beforeCount) {
        const child = b.root.children[beforeCount];
        b.root.remove(child);
        arenaGroup.add(child);
      }
    };
    const mark = () => b.root.children.length;

    // === 1. SILICON DIE ARENA & ASCENT (z = +36 -> -46) ===
    const c = mark();

    // Organic dark-green/black GPU package substrate base
    const pkgGeo = b.trackGeo(new THREE.BoxGeometry(110, 1.0, 140));
    const pkgMesh = new THREE.Mesh(pkgGeo, substrateMat);
    pkgMesh.position.set(0, -4.5, -10);
    pkgMesh.receiveShadow = true;
    arenaGroup.add(pkgMesh);

    // Enclosing GPU socket ILM retention frame & server bay walls (zero black void sky)
    buildSocketChassisEnclosure(THREE, b, arenaGroup, {
      chassisMat,
      aluMat: brushedSteelMat,
      solderMat: materials.solder,
    });

    // Dense neat arrays of 0402/0603 SMD decoupling capacitors & ENIG pads on the substrate
    buildSubstrateDecouplingCaps(THREE, b, arenaGroup, {
      goldMat: enigGoldMat,
      solderMat: materials.tin, // round H, 3: satin tinned ends, not a dark mirror
    });

    // Curved gold bond-wire tubes + solder ball pads flanking the silicon die
    buildCurvedGoldBondWires(THREE, b, arenaGroup, {
      goldMat: enigGoldMat,
      solderMat: materials.solder,
    });

    // Helper: add a real-surface die/substrate deck with thin perimeter edge rails + front TSV bump rows
    // (eliminates plain green vertical slab walls visible in finale_02_die_ascent!)
    const riserBandGeos = [];
    const riserBumpGeos = [];
    const bumpSpots = []; // round S: solder micro-bumps, one instanced draw
    const sealGeos = []; // round S: die seal ring (metal) inset from each silicon deck's edge
    const kerfGeos = []; // round S: rough saw-street band at the very edge
    const addDieDeck = ({ x, z, topY, w, h, d, material, edgeMat = enigGoldMat, edgeH = 0.08, edgeT = 0.10, isDie = false }) => {
      const res = b.addPlatform({ x, z, topY, w, h, d, material, trimMaterial: null });
      // round S: bare silicon has no gold rails; its edge reads from the saw street and the seal ring instead
      if (isDie) edgeMat = null;
      if (edgeMat) {
        const frontEdge = new THREE.BoxGeometry(w + 0.04, edgeH, edgeT);
        frontEdge.translate(x, topY - edgeH * 0.5 + 0.004, z - d * 0.5 + edgeT * 0.5 - 0.01);
        const backEdge = new THREE.BoxGeometry(w + 0.04, edgeH, edgeT);
        backEdge.translate(x, topY - edgeH * 0.5 + 0.004, z + d * 0.5 - edgeT * 0.5 + 0.01);
        b.root.add(
          new THREE.Mesh(b.trackGeo(frontEdge), edgeMat),
          new THREE.Mesh(b.trackGeo(backEdge), edgeMat),
        );
      }
      if (isDie) {
        // Horizontal dark anodized wafer layer band + rows of exposed gold TSV micro-bumps on front riser
        const band = new THREE.BoxGeometry(w + 0.06, 0.14, 0.08);
        band.translate(x, topY - 0.42, z + d * 0.5 + 0.01);
        riserBandGeos.push(band);
        const band2 = new THREE.BoxGeometry(w + 0.06, 0.09, 0.08);
        band2.translate(x, topY - 0.92, z + d * 0.5 + 0.01);
        riserBandGeos.push(band2);
        // round S: two staggered rows of satin tin-silver solder bumps (real flip-chip bumps are SnAg, not gold)
        const cols = Math.floor((w - 0.8) / 0.29);
        const startX = x - ((cols - 1) * 0.29) * 0.5;
        for (let i = 0; i < cols; i++) {
          bumpSpots.push([startX + i * 0.29, topY - 0.62, z + d * 0.5 + 0.03]);
          if (i < cols - 1) bumpSpots.push([startX + i * 0.29 + 0.145, topY - 0.74, z + d * 0.5 + 0.03]);
        }
        // seal ring: a 0.09 m metal strip 0.22 m in from each top edge; saw street: a 0.16 m matte band at the edge
        const ring = (gw, gd, gx, gz) => {
          const g = new THREE.BoxGeometry(gw, 0.012, gd);
          g.translate(gx, topY + 0.006, gz);
          sealGeos.push(g);
        };
        const iw = w - 0.44 - 0.09;
        const id = d - 0.44 - 0.09;
        ring(iw + 0.09, 0.09, x, z - id / 2);
        ring(iw + 0.09, 0.09, x, z + id / 2);
        ring(0.09, id - 0.09, x - iw / 2, z);
        ring(0.09, id - 0.09, x + iw / 2, z);
        const kerf = (gw, gd, gx, gz) => {
          const g = new THREE.BoxGeometry(gw, 0.008, gd);
          g.translate(gx, topY + 0.004, gz);
          kerfGeos.push(g);
        };
        // round U: a thin bright chamfer along every drop line, where the diced edge catches the key light
        const lipF = new THREE.BoxGeometry(w, 0.035, 0.035).rotateX(Math.PI / 4);
        lipF.translate(x, topY - 0.004, z - d / 2);
        const lipB = new THREE.BoxGeometry(w, 0.035, 0.035).rotateX(Math.PI / 4);
        lipB.translate(x, topY - 0.004, z + d / 2);
        const lipL = new THREE.BoxGeometry(0.035, 0.035, d).rotateZ(Math.PI / 4);
        lipL.translate(x - w / 2, topY - 0.004, z);
        const lipR = new THREE.BoxGeometry(0.035, 0.035, d).rotateZ(Math.PI / 4);
        lipR.translate(x + w / 2, topY - 0.004, z);
        sealGeos.push(lipF, lipB, lipL, lipR);
        kerf(w, 0.16, x, z - d / 2 + 0.08);
        kerf(w, 0.16, x, z + d / 2 - 0.08);
        kerf(0.16, d - 0.32, x - w / 2 + 0.08, z);
        kerf(0.16, d - 0.32, x + w / 2 - 0.08, z);
      }
      return res;
    };

    // 1a. Organic Package Substrate Spawn Deck (z = 36.0, topY = 0)
    addDieDeck({
      x: 0, z: 36.0, topY: 0, w: 10.4, h: 2.0, d: 8.4,
      material: spawnSubstrateMat, edgeMat: enigGoldMat,
    });

    // 1b. I/O Controller Ring Step (mirror silicon, z = 27.6, topY = 1.25 -> single jump)
    addDieDeck({
      x: 0, z: 27.6, topY: 1.25, w: 8.8, h: 2.4, d: 4.6,
      material: iridSiliconMat, edgeMat: enigGoldMat, isDie: true,
    });

    // 1c. L3 Cache Terrace (z = 19.6, topY = 2.45 -> single jump)
    addDieDeck({
      x: 0, z: 19.6, topY: 2.45, w: 8.6, h: 3.2, d: 6.2,
      material: iridSiliconMat, edgeMat: enigGoldMat, isDie: true,
    });

    // 1d. L2 Cache Tier (z = 11.4, topY = 4.25 -> double jump +1.8 m)
    addDieDeck({
      x: 0, z: 11.4, topY: 4.25, w: 8.0, h: 4.2, d: 5.4,
      material: iridSiliconMat, edgeMat: enigGoldMat, isDie: true,
    });

    // 1e. Core Clock Kinematic Lift (z = 4.0, y oscillates 3.9 <-> 7.8)
    const coreLift = b.addKinematicBox({
      x: 0, y: 3.9, z: 4.0, w: 4.8, h: 0.8, d: 4.8,
      material: chassisMat, trimMaterial: null,
    });

    // 1f. L1 Cache Terrace + Checkpoint 1 (z = -4.2, topY = 7.8)
    addDieDeck({
      x: 0, z: -4.2, topY: 7.8, w: 9.6, h: 3.2, d: 7.8,
      material: iridSiliconMat, edgeMat: enigGoldMat, isDie: true,
    });

    // 1g. Gold Bond-Wire Bus Bridges (z = -13.8 -> -30.4)
    addDieDeck({
      x: -2.3, z: -13.8, topY: 8.9, w: 3.6, h: 1.0, d: 6.8,
      material: enigGoldMat, edgeMat: whiteGoldLed,
    });
    b.addCylinderPlatform({
      x: 0, z: -22.2, topY: 9.8, radius: 2.8, height: 14.0,
      material: chassisMat, capMaterial: enigGoldMat, trimMaterial: whiteGoldLed,
    });
    addDieDeck({
      x: 2.3, z: -30.4, topY: 10.6, w: 3.6, h: 1.0, d: 6.8,
      material: enigGoldMat, edgeMat: whiteGoldLed,
    });

    // 1h. Core Socket Crown (z = -42.0, topY = 11.4)
    addDieDeck({
      x: 0, z: -42.0, topY: 11.4, w: 12.0, h: 2.8, d: 12.4,
      material: iridSiliconMat, edgeMat: enigGoldMat, isDie: true,
    });
    b.addMergedGroup(riserBandGeos, chassisMat, { castShadow: false, receiveShadow: true });
    if (riserBumpGeos.length) b.addMergedGroup(riserBumpGeos, enigGoldMat, { castShadow: false, receiveShadow: true });
    if (bumpSpots.length) {
      const bumps = new THREE.InstancedMesh(
        b.trackGeo(new THREE.SphereGeometry(0.075, 10, 6).scale(1, 0.8, 1)),
        materials.tin ?? materials.solder,
        bumpSpots.length,
      );
      const m4 = new THREE.Matrix4();
      bumpSpots.forEach(([bx, by, bz], i) => bumps.setMatrixAt(i, m4.makeTranslation(bx, by, bz)));
      bumps.receiveShadow = true;
      b.root.add(bumps);
    }
    const sealMat = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x9a9da2, metalness: 1, roughness: 0.42 })); // round W: toned down, it read as a white stripe close up
    const kerfMat = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x4c5056, metalness: 0.15, roughness: 0.78 })); // round U: lighter, reads as an edge
    if (sealGeos.length) b.addMergedGroup(sealGeos, sealMat, { castShadow: false, receiveShadow: true });
    if (kerfGeos.length) b.addMergedGroup(kerfGeos, kerfMat, { castShadow: false, receiveShadow: true });

    // Subtle white-gold micro status LEDs at step edges (rare emissive cues)
    const stepLedGeos = [];
    for (const [lx, ly, lz] of [
      [-2.2, 0.04, 32.0], [2.2, 0.04, 32.0],
      [-2.0, 1.29, 25.4], [2.0, 1.29, 25.4],
      [-2.0, 2.49, 16.6], [2.0, 2.49, 16.6],
      [-2.0, 4.29, 8.8], [2.0, 4.29, 8.8],
      // round U: the L1 terrace's take-off edge and the crown's front edge lost their only cue with the gold rails
      [-2.0, 7.84, -8.0], [2.0, 7.84, -8.0],
      [-2.4, 11.44, -35.9], [2.4, 11.44, -35.9],
    ]) {
      const lg = new THREE.BoxGeometry(0.28, 0.05, 0.14);
      lg.translate(lx, ly, lz);
      stepLedGeos.push(lg);
    }
    b.addMergedGroup(stepLedGeos, whiteGoldLed, { castShadow: false, receiveShadow: false });

    // Rotating Core Socket Retention Collar around the Exit (z = -46.5)
    const haloOuter = new THREE.Mesh(
      b.trackGeo(new THREE.TorusGeometry(4.9, 0.24, 10, 40)),
      enigGoldMat
    );
    // round P: back at eye level (raised it read as a hoop on the floor) but just past the crown deck's edge (-48.2), so
    // its lower arc drops past the edge instead of through the floor and the player looks through it at the exit
    haloOuter.position.set(0, 14.8, -49.2);
    const haloInner = new THREE.Mesh(
      b.trackGeo(new THREE.TorusGeometry(3.6, 0.14, 8, 36)),
      whiteGoldLed
    );
    haloInner.position.set(0, 14.8, -49.4); // round Q: its ±0.25 rad tilt now clears the crown deck's corner
    b.root.add(haloOuter, haloInner);

    // Round N: core-clock lift level lights. "LO" lamps on the lower deck's back edge and "HI" lamps on the upper deck's
    // front edge turn amber as the lift nears that deck and green while it is level with it.
    const liftLamps = new THREE.InstancedMesh(
      b.trackGeo(new THREE.BoxGeometry(0.34, 0.05, 0.22)),
      b.trackMat(instancedLampMaterial()), // round S: emissive, so it blooms
      4,
    );
    {
      const m4 = new THREE.Matrix4();
      // round O: on the deck tops, clear of the gold edge rails; the left HI lamp clear of the coolant leak at x -2.4
      [[-3.0, 4.275, 9.2], [3.0, 4.275, 9.2], [-4.2, 7.825, -0.75], [3.0, 7.825, -0.75]].forEach(([x, y, z], i) => {
        liftLamps.setMatrixAt(i, m4.makeTranslation(x, y, z));
      });
    }
    b.root.add(liftLamps);
    const liftCol = new THREE.Color();
    let liftKey = -1;
    function paintLift(i, v) {
      if (v === 2) liftCol.setRGB(0.25, 3.0, 0.7);
      else if (v === 1) liftCol.setRGB(3.0, 1.55, 0.2);
      else liftCol.setRGB(0.05, 0.05, 0.05);
      liftLamps.setColorAt(i, liftCol);
    }
    function updateLiftLamps(t) {
      const s = Math.sin(t * 0.9);
      const rising = Math.cos(t * 0.9) > 0;
      const lo = s < -0.75 ? 2 : s < -0.35 && !rising ? 1 : 0;
      const hi = s > 0.7 ? 2 : s > 0.3 && rising ? 1 : 0;
      const key = lo * 3 + hi; // round P: only touch the colour buffer when a lamp changes
      if (key === liftKey) return;
      liftKey = key;
      paintLift(0, lo);
      paintLift(1, lo);
      paintLift(2, hi);
      paintLift(3, hi);
      liftLamps.instanceColor.needsUpdate = true;
    }
    updateLiftLamps(0);

    // Round M: nine retention latches around the collar light up as this zone's tokens come in, so the goal reads as a
    // frame being filled; they ride on the collar, which also makes its spin visible (a spinning torus looks still)
    const LATCHES = 9;
    const latches = new THREE.InstancedMesh(
      b.trackGeo(new THREE.BoxGeometry(0.6, 1.0, 0.35)),
      b.trackMat(instancedLampMaterial()), // round S: emissive, so it blooms
      LATCHES,
    );
    {
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < LATCHES; i++) {
        const a = (i / LATCHES) * Math.PI * 2;
        m4.makeRotationZ(a).setPosition(Math.cos(a) * 5.45, Math.sin(a) * 5.45, 0);
        latches.setMatrixAt(i, m4);
      }
    }
    haloOuter.add(latches);
    const latchCol = new THREE.Color();
    let latchFlash = 0;
    let latchesLit = 0;
    const paintLatches = (n) => {
      latchesLit = n;
      for (let i = 0; i < LATCHES; i++) {
        if (i < n) latchCol.setRGB(2.4 + latchFlash * 2, 1.9 + latchFlash * 1.6, 1.1 + latchFlash);
        else latchCol.setRGB(0.06, 0.05, 0.04);
        latches.setColorAt(i, latchCol);
      }
      latches.instanceColor.needsUpdate = true;
    };
    paintLatches(0);
    const offLatchTok = ctx.bus.on('token', (d) => {
      if (!d || !d.total) return;
      latchFlash = 1;
      paintLatches(Math.round((Math.min(d.count, d.total) / d.total) * LATCHES));
    });
    const offLatchStart = ctx.bus.on('level:start', (d) => {
      if (d?.id === 'finale') paintLatches(0);
    });

    moveToArena(c);

    // === 2. FINALE REVEAL: WREN'S PHOTOGRAPH, RECONSTRUCTED BLOCK BY BLOCK (docs/NARRATIVE_BIBLE.md "Ending") ===
    // A plain screen in black space; the image is built at reveal time (city lights only after a full token sweep).
    const PHOTO_H = 20;
    const PHOTO_W = PHOTO_H * (16 / 9);
    const photoPos = new V(0, 3.2, -28);
    const photoGeo = b.trackGeo(new THREE.PlaneGeometry(PHOTO_W, PHOTO_H));
    const photoMat = b.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const photoMesh = new THREE.Mesh(photoGeo, photoMat);
    photoMesh.position.copy(photoPos);
    const bezel = new THREE.Mesh(
      b.trackGeo(new THREE.PlaneGeometry(PHOTO_W * 1.012, PHOTO_H * 1.02)),
      b.trackMat(new THREE.MeshBasicMaterial({ color: 0x1a1d22, toneMapped: false })),
    );
    bezel.position.set(photoPos.x, photoPos.y, photoPos.z - 0.05);
    revealGroup.add(bezel, photoMesh);
    let photoTex = null;
    let recon = null;
    let finalPhoto = null;

    // Story in the world (docs/ENVIRONMENTAL_STORYTELLING.md): the half-built photograph hangs over the summit and
    // assembles as the drone climbs; D-01, the first drone, waits at the top.
    const dieImage = buildDieImage(THREE, b, { position: new V(0, 19.5, -56.5), width: 30, photo });
    const d01 = buildDeadDrone(THREE, b, { position: new V(1.5, 11.42, -38.4), yaw: 2.4, tilt: 0.12, tag: 'D-01', scale: 1.05 });
    localTextures.push(...d01.userData.textures);

    // Subtle rising heat-haze / dust particles over the mirror silicon die
    const motes = b.addFloatingMotes({
      count: 180,
      bounds: { minX: -14, maxX: 14, minY: 0, maxY: 18, minZ: -52, maxZ: 36 },
      color: 0xffe4aa,
      size: 0.042,
    });

    // === 3. REVEAL CINEMATIC STATE (driven cleanly via update() during state === 'transitioning') ===
    let revealActive = false;
    let revealTime = 0;
    let revealSwapped = false;
    let revealResolver = null;
    const REVEAL_DURATION = 8.8;
    const RECON_START = 3.4; // s: blocks start resolving as the flood clears
    const RECON_TIME = 3.0; // s to resolve every block

    /**
     * @param {{ fullSweep?: boolean, caption?: string }} [opts]
     */
    async function reveal(opts = {}) {
      if (revealActive) return;
      // The photograph is normally ready seconds after the zone loads; never wait more than 4 s for it.
      await Promise.race([photo.ready, new Promise((r) => setTimeout(r, 4000))]);
      if (photo.isReady) {
        finalPhoto = photo.compose({ cityLights: Boolean(opts.fullSweep), caption: opts.caption || '' });
        recon = photo.createReconstruction(finalPhoto);
        photoTex = new THREE.CanvasTexture(recon.canvas);
        photoTex.colorSpace = THREE.SRGBColorSpace;
        photoTex.generateMipmaps = false;
        photoTex.minFilter = THREE.LinearFilter;
        localTextures.push(photoTex);
        photoMat.map = photoTex;
        photoMat.needsUpdate = true;
      }
      revealActive = true;
      revealTime = 0;
      revealSwapped = false;
      ctx.setHeat(0);
      ctx.setThrottle(0);
      return new Promise((resolve) => {
        revealResolver = resolve;
      });
    }

    /** The finished photograph for the share card (JPEG data URL), or '' if it could not be built. */
    function getRevealImage() {
      try {
        return finalPhoto ? finalPhoto.toDataURL('image/jpeg', 0.92) : '';
      } catch {
        return '';
      }
    }

    function update(dt, t) {
      if (!revealSwapped) {
        const climb = (36 - ctx.camera.position.z) / (36 + 45.5);
        dieImage.setProgress(climb, dt);
        const liftY = 5.85 + Math.sin(t * 0.9) * 1.95;
        coreLift.setPose(0, liftY, 4.0);
        updateLiftLamps(t);
        const haloBoost = revealActive ? 1.0 + revealTime * 1.4 : 1.0;
        haloOuter.rotation.z = t * 0.45 * haloBoost;
        haloInner.rotation.z = -t * 0.85 * haloBoost;
        haloInner.rotation.x = Math.sin(t * 0.6) * 0.25;
        if (latchFlash > 0) {
          latchFlash = Math.max(0, latchFlash - dt * 1.5);
          paintLatches(latchesLit);
        }
      } else if (recon && photoTex) {
        const k = (revealTime - RECON_START) / RECON_TIME;
        // Ease-in: a few blocks first, then the rest converge quickly
        if (recon.progress(k <= 0 ? 0 : Math.min(1, k * k * (3 - 2 * k) * 1.02))) photoTex.needsUpdate = true;
      }

      motes.update(t);
      backdrop.update(dt, t);

      // Drive the Frame Complete reveal cinematic
      if (revealActive) {
        revealTime += dt;
        const p = Math.min(1, revealTime / REVEAL_DURATION);
        const ctrl = ctx.scene.userData.renderCtrl;

        if (revealTime < 3.3) {
          // Phase 1 & 2: Pull-back over mirror silicon die & gold bond wires, then white-gold light flood
          const k = revealTime / 3.3;
          const ease = k * k * (3 - 2 * k);
          ctx.camera.position.set(
            ease * 5.2,
            13.2 + ease * 11.2,
            -38.5 + ease * 24.0
          );
          ctx.camera.lookAt(0, 10.5 - ease * 2.5, -45.5);
          ctrl?.setBloom(0.75 + ease * 1.25, 0.58);
          ctrl?.setDoF(14.0, 26.0 - ease * 14.0, 1.4 + ease * 1.8);
          const flood = Math.max(0, (revealTime - 2.05) / 1.25);
          ctrl?.setWhiteFlood(flood * flood);
        } else {
          // Phase 3: swap behind the peak flood to WREN's photograph in black space; blocks resolve, then hold.
          if (!revealSwapped) {
            revealSwapped = true;
            arenaGroup.visible = false;
            revealGroup.visible = true;
            if (backdrop?.root) backdrop.root.visible = false;
            ctx.scene.background = new THREE.Color(0x000000);
            ctx.scene.fog = null;
            ctx.scene.environmentIntensity = 0.0;
            lights.dir.intensity = 0.0;
            lights.hemi.intensity = 0.0;
            lightA.intensity = 0;
            lightB.intensity = 0;
            lightC.intensity = 0;
            if (motes.mesh) motes.mesh.visible = false;
            haloOuter.visible = false;
            dieImage.mesh.visible = false;
            haloInner.visible = false;
          }

          const k2 = Math.min(1, (revealTime - 3.3) / (REVEAL_DURATION - 3.3));
          const easeOut = 1 - Math.pow(1 - k2, 3);
          const floodDown = Math.max(0, 1 - (revealTime - 3.3) / 1.05);

          ctrl?.setWhiteFlood(floodDown * floodDown);
          ctrl?.setBloom(0.12, 0.85); // the photograph is the light; no glow on top of it
          ctrl?.setDoF(18.0, 400.0, 0.0);

          // Slow push-in from 22 m to 17.5 m in front of the screen
          ctx.camera.position.set(photoPos.x, photoPos.y, photoPos.z + 22 - easeOut * 4.5);
          ctx.camera.lookAt(photoPos.x, photoPos.y, photoPos.z);
        }

        if (p >= 1 && revealResolver) {
          const done = revealResolver;
          revealResolver = null;
          revealActive = false;
          done();
        }
      }
    }

    return {
      id: 'finale',
      title: 'FRAME COMPLETE',
      spawn: new V(0, 0.85, 36.0),
      spawnYaw: 0,
      // round U: footstep surface under the drone: the package substrate, the aluminium lift and the gold bridges sound
      // different from the bare silicon
      surfaceAt(p) {
        if (p.z > 31.7) return 'pcb';
        if (Math.abs(p.z - 4) < 2.5 || (p.z < -10.3 && p.z > -33.9)) return 'alu';
        return 'silicon';
      },
      killY: -10,
      tokens: [
        new V(0, 2.15, 27.6),
        new V(0, 3.35, 19.6),
        new V(-2.2, 5.15, 11.4),
        new V(2.2, 5.15, 11.4),
        new V(0, 8.7, 4.0),
        new V(0, 8.75, -4.2),
        new V(-2.3, 9.85, -13.8),
        new V(2.3, 11.55, -30.4),
        new V(0, 12.4, -39.2),
      ],
      coolers: [
        new V(0, 5.15, 10.6),
        new V(2.8, 8.7, -4.2),
        new V(-3.2, 12.3, -41.0),
      ],
      // Rubber duck: the low left ledge of the first climb, facing the spawn
      duck: { position: new V(-3.0, 1.25, 27.6), yaw: Math.PI },
      checkpoints: [
        new V(0, 8.25, -4.2),
      ],
      enemySpawns: [
        {
          type: 'bug',
          position: new V(0, 2.45, 19.6),
          patrol: [new V(-2.8, 2.45, 19.6), new V(2.8, 2.45, 19.6)],
        },
        {
          type: 'leak',
          position: new V(-2.6, 7.8, -2.4), // review A: was 2.2 m from checkpoint 1; round P: on the deck, capped
          maxRadius: 1.7,
        },
        {
          type: 'bitflip',
          position: new V(0, 9.8, -22.2),
        },
        {
          type: 'bug',
          position: new V(0, 11.4, -41.5),
          patrol: [new V(-3.8, 11.4, -41.5), new V(3.8, 11.4, -41.5)],
        },
      ],
      interactables: [
        {
          // Round 11: the last cap bank, on the checkpoint ledge. Dump heat and fly to the high right ledge, past memo 4
          // and the two middle ledges; the last climb to the summit stays yours. Worth it during THERMAL RUNAWAY.
          kind: 'capBank',
          id: 'finale.capbank',
          position: new V(3.0, 7.8, -2.0),
          yaw: -0.5,
          plate: new V(0, 7.8, -7.0),
          plateSize: 1.8,
          charge: 24,
          target: new V(1.8, 10.6, -28.5),
          apexAbove: 2.0,
        },
        { kind: 'record', id: 'finale.record4', title: 'HOLT · VOICE MEMO 4', position: new V(-1.25, 8.9, -15.0), yaw: Math.PI / 2 },
      ],
      storyAnchors: [
        { id: 'finale.image', position: new V(0, 3.5, 24), radius: 6 },
        { id: 'finale.drone01', position: new V(1.0, 12.0, -37.5), radius: 4.5 },
      ],
      exit: { position: new V(0, 11.9, -45.5), radius: 2.2 },
      heatRate: 1.5,
      update,
      reveal,
      getRevealImage,
      dispose: () => {
        offLatchTok();
        offLatchStart();
        if (backdrop?.root) backdrop.root.visible = true;
        backdrop.dispose();
        ctx.scene.environmentIntensity = 0.85;
        ctx.scene.userData.renderCtrl?.resetCinematics();
        if (revealResolver) {
          revealResolver();
          revealResolver = null;
        }
        for (const tex of localTextures) tex.dispose();
        dieImage.dispose();
        b.dispose();
      },
    };
  },
};
