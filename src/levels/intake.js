import { texture, normalWorld, smoothstep, mix, vec3, float, color as tslColor } from 'three/tsl';
import { instancedLampMaterial } from './kit/lampMat.js';
import { getSharedMaterials } from '../render/materials.js';
import { applyZoneLook } from '../render/zoneLook.js';
import { createLevelBuilder } from './levelUtils.js';
import { addServerBackdrop } from './env/backdrop.js';
import {
  createChassisMetalTexture,
  createPBTPlasticTexture,
  createSubstratePCBTexture,
  createThermalPadTexture,
  createLightShaftTexture,
  createDustFuzzTexture,
} from './zones/zoneTextures.js';
import {
  createFanHubStickerTexture,
  createWarningStickerTexture,
  createStampedFinTexture,
  createBladeDustTexture,
} from './zones/intakeTextures.js';
import {
  createCurvedFanBladeGeometry,
  createBladeEdgeLipGeometry,
  createBladeLeadingDustGeometry,
  buildFanHubAndShroud,
  createBeveledFinGeometry,
  buildHeatPipeUBendsAndSolder,
  buildServerChassisShell,
  buildDustBunnies,
  addSoftLightShafts,
} from './zones/intakeProps.js';
import { buildIntakeRouteHardware } from './zones/intakeHardware.js';
import { buildDeadDrone, buildAssetSticker } from './zones/storyProps.js';

export default {
  id: 'intake',
  title: 'INTAKE',

  async build(ctx) {
    const { THREE } = ctx;
    const V = THREE.Vector3;
    const { materials } = getSharedMaterials();
    const zoneLook = applyZoneLook(ctx, 'intake');
    const b = createLevelBuilder(ctx);

    const backdrop = addServerBackdrop(ctx, {
      zone: 'intake',
      center: new V(0, 5, -35),
      radius: 110,
    });

    const stickerTex = createFanHubStickerTexture(THREE);
    const warningTex = createWarningStickerTexture(THREE);
    const chassisTex = createChassisMetalTexture(THREE);
    const stampedFinTex = createStampedFinTexture(THREE);
    const pbtTex = createPBTPlasticTexture(THREE);
    const pcbTex = createSubstratePCBTexture(THREE, { repeatX: 2, repeatY: 2 });
    const thermalPadTex = createThermalPadTexture(THREE);
    const shaftTex = createLightShaftTexture(THREE);
    const fuzzTex = createDustFuzzTexture(THREE);
    const bladeDustTex = createBladeDustTexture(THREE);
    const localTextures = [
      stickerTex,
      warningTex,
      chassisTex,
      stampedFinTex,
      pbtTex,
      pcbTex.map,
      pcbTex.roughnessMap,
      thermalPadTex,
      shaftTex,
      fuzzTex,
      bladeDustTex,
    ];

    // Real hardware materials (anchored to shared v2 PBR materials + intake procedural maps)
    // Round U: server intakes collect a grey dust film on every up-facing steel face. A mask on the world normal blends
    // the steel toward dust and makes it rougher and less metallic there; walls and undersides stay clean steel.
    // color and map stay set so a clone that drops the nodes (the INTAKE shell) falls back to plain steel
    const chassisMat = b.trackMat(new THREE.MeshStandardNodeMaterial({ color: 0x4d5560, map: chassisTex, metalness: 0.68, roughness: 0.5 }));
    {
      const dust = smoothstep(0.72, 0.97, normalWorld.y).mul(0.3);
      chassisMat.colorNode = mix(texture(chassisTex).rgb.mul(tslColor(0x4d5560)), vec3(0.42, 0.4, 0.36), dust);
      chassisMat.roughnessNode = mix(float(0.5), float(0.82), dust);
      chassisMat.metalnessNode = mix(float(0.68), float(0.3), dust);
    }
    const brushedFinMat = b.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x9aa4ae,
        map: stampedFinTex,
        metalness: 0.88,
        roughness: 0.34,
        anisotropy: 0.65,
      })
    );
    const pbtMat = materials.fanPlastic;
    const pbtTrackMat = b.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x131518,
        map: pbtTex,
        metalness: 0.02,
        roughness: 0.60,
        sheen: 0.35,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color(0x5c5b58),
      })
    );
    const rubberMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x17181b,
        metalness: 0.0,
        roughness: 0.88,
      })
    );
    const bladeDustMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa4aab0,
        map: bladeDustTex,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        roughness: 0.95,
        metalness: 0.0,
      })
    );
    const nickelMat = materials.heatPipe;
    const pcbDeckMat = b.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff, // procedural map carries the mask colour
        map: pcbTex.map,
        roughnessMap: pcbTex.roughnessMap,
        metalness: 0.14,
        roughness: 0.44,
        clearcoat: 0.62,
        clearcoatRoughness: 0.22,
      })
    );
    const enigGoldTrim = materials.enig;
    const icyCyanLed = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x143e48,
        emissive: new THREE.Color(0x52e5ff),
        emissiveIntensity: 1.45,
        roughness: 0.25,
      })
    );
    const amberLed = b.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b2408,
        emissive: new THREE.Color(0xff9c2a),
        emissiveIntensity: 1.6,
        roughness: 0.25,
      })
    );

    // Product-photo atmosphere — deep chassis shadows, cold-white key through fan blades, bokeh beyond
    // round I, B6: a little haze instead of a pure-black cut-out behind distant silhouettes
    ctx.scene.background = new THREE.Color(0x0c121c);
    ctx.scene.fog = new THREE.FogExp2(0x101826, 0.0068);

    // Shadow-casting key light positioned BEHIND the fan, shining forward through the 7 rotating blades
    b.addRigLighting({
      keyColor: 0xe6f2ff,
      keyIntensity: 3.85,
      keyPos: [-5, 17, -24],
      keyTarget: [0, 5, 12],
      shadowBounds: 56,
      hemiSky: 0x4b709c,
      hemiGround: 0x0b0e12,
      hemiIntensity: 0.24,
    });

    // Subtle cool front-right rim/fill so hub label, PWM plug & foreground SMD parts stay crisp
    const frontFill = new THREE.DirectionalLight(0xc2dbf7, 0.58);
    frontFill.position.set(10, 13, 26);
    frontFill.target.position.set(0, 7, 6.8);
    b.root.add(frontFill, frontFill.target);

    // Strictly <= 3 point lights: fan backlight behind blades, canyon key accent, exit status light
    const fanBacklight = new THREE.PointLight(0xd2eaff, 17, 36, 1.45);
    fanBacklight.position.set(0, 9.8, 2.2);
    const canyonKey = new THREE.PointLight(0xc0d8f2, 13, 44, 1.45);
    canyonKey.position.set(0, 13.5, -44);
    const exitLed = new THREE.PointLight(0x4be8ff, 6.8, 30, 1.5);
    exitLed.position.set(0, 12.5, -108);
    b.root.add(fanBacklight, canyonKey, exitLed);

    // === 1. ENCLOSING 4U SERVER CHASSIS + BACKLIT SHAFTS THROUGH BLADES ===
    buildServerChassisShell(THREE, b, {
      chassisMat,
      pbtMat: pbtTrackMat,
      aluMat: brushedFinMat,
      cyanLedMat: icyCyanLed,
      amberLedMat: amberLed,
    });

    // Cold-white light shafts streaming between the giant fan blades (kept tight behind blades)
    const shaftMesh = addSoftLightShafts(
      THREE,
      b,
      shaftTex,
      [
        { x: -3.2, y: 11.0, z: 5.4, radius: 2.1, length: 14, rotX: -1.38, rotZ: -0.10 },
        { x: 3.2, y: 10.6, z: 5.4, radius: 2.1, length: 14, rotX: -1.38, rotZ: 0.10 },
        { x: 0.0, y: 12.2, z: 5.0, radius: 2.4, length: 15, rotX: -1.36, rotZ: 0.02 },
        { x: -2.0, y: 7.4, z: 5.8, radius: 1.9, length: 13, rotX: -1.42, rotZ: -0.06 },
        { x: 2.0, y: 7.6, z: 5.8, radius: 1.9, length: 13, rotX: -1.42, rotZ: 0.06 },
        { x: 0.0, y: 14.8, z: -46.0, radius: 4.8, length: 24, rotX: 0.20, rotZ: 0.08 },
      ],
      0xdceeff,
      0.055
    );

    // Visible dust motes drifting in the fan light shafts + canyon
    const motes = b.addFloatingMotes({
      count: 280,
      bounds: { minX: -12.0, maxX: 12.0, minY: 0.5, maxY: 16.5, minZ: -110, maxZ: 24 },
      color: 0xd4dce6,
      size: 0.038,
      // round J: bright in the fan's light shaft and the canyon key, faint elsewhere
      litBy: [{ x: 0, y: 10, z: 4, r: 11 }, { x: 0, y: 14.5, z: -46, r: 14 }],
    });

    // Helper: add a real-surface platform with thin ENIG edge lip (merged into 1 draw call per edge material)
    const goldEdgeGeos = [];
    const aluEdgeGeos = [];
    const addHardwareDeck = ({ x, z, topY, w, h, d, material, edgeMat = enigGoldTrim, edgeH = 0.06, edgeT = 0.08 }) => {
      const res = b.addPlatform({ x, z, topY, w, h, d, material, trimMaterial: null });
      if (edgeMat) {
        const frontEdge = new THREE.BoxGeometry(w + 0.02, edgeH, edgeT);
        frontEdge.translate(x, topY - edgeH * 0.5 + 0.004, z - d * 0.5 + edgeT * 0.5 - 0.01);
        const backEdge = new THREE.BoxGeometry(w + 0.02, edgeH, edgeT);
        backEdge.translate(x, topY - edgeH * 0.5 + 0.004, z + d * 0.5 - edgeT * 0.5 + 0.01);
        if (edgeMat === brushedFinMat) {
          aluEdgeGeos.push(frontEdge, backEdge);
        } else {
          goldEdgeGeos.push(frontEdge, backEdge);
        }
      }
      return res;
    };

    const pcbDecks = [];
    const pcbPads = []; // round W: PCB-topped pads with no deck dressing, for footstep sounds only
    const screwSpots = [];
    const pushDeckScrews = (cx, cz, topY, w, d) => {
      const ox = w * 0.5 - 0.35;
      const oz = d * 0.5 - 0.35;
      for (const [sx, sz] of [[-ox, -oz], [ox, -oz], [-ox, oz], [ox, oz]]) {
        screwSpots.push({ x: cx + sx, y: topY, z: cz + sz });
      }
    };

    // === 2. OPENING COMPOSITION — PCB EDGE & FAIR FIRST GAP FACING THE GIANT FAN ===
    // 2a. Spawn Overlook: PCB edge deck with SMD parts & ENIG gold fingers (z = 15.8..19.8, topY = 5.2)
    addHardwareDeck({
      x: 0, z: 17.8, topY: 5.2, w: 7.6, h: 1.0, d: 4.0,
      material: pcbDeckMat, edgeMat: enigGoldTrim, edgeH: 0.07, edgeT: 0.10,
    });
    pcbDecks.push({ x: 0, z: 17.8, topY: 5.2, w: 7.6, d: 4.0 });
    pushDeckScrews(0, 17.8, 5.2, 7.6, 4.0);

    // Tiny status LED markers on the route lip. Round Q: they are the board's power-on self-test lamps: at each zone
    // start they light in order down the route (30 m/s), amber first and then the steady cyan, so the route is shown
    // the way a real board walks its POST LEDs. One draw call; it stops updating once the sweep is done.
    const POST_LEDS = [
      [-1.5, 5.23, 15.9], [1.5, 5.23, 15.9],
      [-1.3, 4.63, 9.3], [1.3, 4.63, 9.3],
      [-1.3, 4.63, 1.9], [1.3, 4.63, 1.9],
      [-1.3, 4.73, -20.42], [1.3, 4.73, -20.42],
      [-1.5, 9.93, -81.62], [1.5, 9.93, -81.62],
    ];
    const postLeds = new THREE.InstancedMesh(
      b.trackGeo(new THREE.BoxGeometry(0.22, 0.045, 0.12)),
      b.trackMat(instancedLampMaterial()), // round S: emissive, so the POST lamps bloom like the LEDs they replaced
      POST_LEDS.length,
    );
    {
      const m4 = new THREE.Matrix4();
      POST_LEDS.forEach(([x, y, z], i) => postLeds.setMatrixAt(i, m4.makeTranslation(x, y, z)));
    }
    b.root.add(postLeds);
    const POST_OFF = new THREE.Color(0.03, 0.04, 0.05);
    const POST_AMBER = new THREE.Color(3.2, 1.05, 0.06);
    const POST_ON = new THREE.Color(0.5, 2.2, 2.6);
    const postState = new Int8Array(POST_LEDS.length).fill(-1);
    let postT = 1e3; // no level:start (title, capture): steady cyan
    function updatePost(dt) {
      if (postT > 8) {
        if (postState[0] === 2) return;
      } else postT += dt;
      let changed = false;
      for (let i = 0; i < POST_LEDS.length; i++) {
        const since = postT - (17.8 - POST_LEDS[i][2]) / 30;
        const v = since < 0 ? 0 : since < 0.3 ? 1 : 2;
        if (v === postState[i]) continue;
        postState[i] = v;
        changed = true;
        postLeds.setColorAt(i, v === 0 ? POST_OFF : v === 1 ? POST_AMBER : POST_ON);
      }
      if (changed) postLeds.instanceColor.needsUpdate = true;
    }
    updatePost(0);

    // 2b. Move 1 (Fair First Gap, Single Jump): 2.5 m gap (15.8 -> 13.3) onto PCB Riser (topY = 4.6)
    addHardwareDeck({
      x: 0, z: 11.25, topY: 4.6, w: 6.8, h: 0.9, d: 4.1,
      material: pcbDeckMat, edgeMat: enigGoldTrim, edgeH: 0.08, edgeT: 0.12,
    });
    pcbDecks.push({ x: 0, z: 11.25, topY: 4.6, w: 6.8, d: 4.1 });
    pushDeckScrews(0, 11.25, 4.6, 6.8, 4.1);

    // Continuous safe SECC sub-grate underneath opening (topY = -0.3 -> strictly below blade tips y = 1.0!)
    addHardwareDeck({
      x: 0, z: 7.5, topY: -0.3, w: 9.2, h: 0.9, d: 26.0,
      material: chassisMat, edgeMat: brushedFinMat,
    });
    // Easy climb-back pads on safety floor
    addHardwareDeck({ x: -2.6, z: 14.2, topY: 2.0, w: 2.0, h: 0.7, d: 2.2, material: pcbDeckMat, edgeMat: enigGoldTrim });
    addHardwareDeck({ x: -2.6, z: 9.5, topY: 2.3, w: 2.0, h: 0.7, d: 2.2, material: pcbDeckMat, edgeMat: enigGoldTrim });
    addHardwareDeck({ x: 2.6, z: 3.5, topY: 2.4, w: 2.0, h: 0.7, d: 2.2, material: pcbDeckMat, edgeMat: enigGoldTrim });
    // round W: these PCB pads sound like board underfoot too (kept out of pcbDecks, which also places SMD parts)
    pcbPads.push({ x: -2.6, z: 14.2, topY: 2.0, w: 2.0, d: 2.2 }, { x: -2.6, z: 9.5, topY: 2.3, w: 2.0, d: 2.2 }, { x: 2.6, z: 3.5, topY: 2.4, w: 2.0, d: 2.2 });

    // === 3. GIANT VERTICAL 7-BLADE SERVER FAN (KESTREL THERMAL · KT-12038-HS) ===
    const FAN_CENTER = { x: 0, y: 8.4, z: 6.8 };
    const HUB_RADIUS = 2.15;
    const BORE_RADIUS = 8.45;
    const FAN_BLADE_COUNT = 7;
    const FAN_BLADE_OFFSET = 5.05;

    // Static collider for central fan hub barrel (so player passes cleanly underneath at topY = 4.6)
    const hubColliderBody = ctx.world.createRigidBody(
      ctx.RAPIER.RigidBodyDesc.fixed().setTranslation(FAN_CENTER.x, FAN_CENTER.y, FAN_CENTER.z)
    );
    const hubColliderShape = ctx.RAPIER.ColliderDesc.cylinder(1.1, HUB_RADIUS)
      .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 });
    ctx.world.createCollider(hubColliderShape, hubColliderBody);
    const hubHalf = HUB_RADIUS * 0.88;
    b.addStaticCuboid(FAN_CENTER.x, FAN_CENTER.y, FAN_CENTER.z, hubHalf, hubHalf, 1.15, 0.7);
    // Outer shroud side pillars (keep player inside bore)
    b.addStaticCuboid(FAN_CENTER.x - 10.6, FAN_CENTER.y, FAN_CENTER.z, 2.2, 10.5, 1.6, 0.7);
    b.addStaticCuboid(FAN_CENTER.x + 10.6, FAN_CENTER.y, FAN_CENTER.z, 2.2, 10.5, 1.6, 0.7);
    b.addStaticCuboid(FAN_CENTER.x, FAN_CENTER.y + 10.2, FAN_CENTER.z, 11.0, 1.8, 1.6, 0.7);

    const { rotorHubGroup } = buildFanHubAndShroud(THREE, b, {
      center: FAN_CENTER,
      hubRadius: HUB_RADIUS,
      boreRadius: BORE_RADIUS,
      pbtMat: pbtTrackMat,
      chassisMat,
      aluMat: brushedFinMat,
      solderMat: materials.solder,
      copperMat: materials.copper,
      goldMat: enigGoldTrim,
      rubberMat,
      stickerTex,
      connectorPos: new V(2.25, 4.6, 11.4),
    });

    // 7 Molded Swept Matte-Black PBT Blades with leading-edge stiffening lip & leading-edge dust
    const bladeVisualGeo = b.trackGeo(
      createCurvedFanBladeGeometry(THREE, { span: 5.8, chordRoot: 1.65, chordMid: 2.45, chordTip: 1.95 })
    );
    const bladeLipGeo = b.trackGeo(
      createBladeEdgeLipGeometry(THREE, { span: 5.6, chordRoot: 1.65, chordMid: 2.45, chordTip: 1.95 })
    );
    const bladeDustGeo = b.trackGeo(
      createBladeLeadingDustGeometry(THREE, { span: 5.4, chordRoot: 1.65, chordMid: 2.45, chordTip: 1.95 })
    );

    const fanBlades = [];
    for (let i = 0; i < FAN_BLADE_COUNT; i++) {
      const theta = (i / FAN_BLADE_COUNT) * Math.PI * 2;
      const bx = FAN_CENTER.x - Math.sin(theta) * FAN_BLADE_OFFSET;
      const by = FAN_CENTER.y + Math.cos(theta) * FAN_BLADE_OFFSET;
      const blade = b.addKinematicBox({
        x: bx,
        y: by,
        z: FAN_CENTER.z,
        w: 1.75,
        h: 5.6,
        d: 0.72,
        material: pbtMat,
        trimMaterial: null,
      });
      if (blade.group.children[0]) blade.group.children[0].visible = false;
      const curvedMesh = new THREE.Mesh(bladeVisualGeo, pbtMat);
      curvedMesh.castShadow = true;
      curvedMesh.receiveShadow = true;
      const lipMesh = new THREE.Mesh(bladeLipGeo, pbtMat);
      const dustMesh = new THREE.Mesh(bladeDustGeo, bladeDustMat);
      blade.group.add(curvedMesh, lipMesh, dustMesh);
      fanBlades.push({ blade, baseAngle: theta });
    }

    // 2c. Post-Fan Sill (3.0 m jump straight through the rotating fan blades: 9.2 -> 6.2, topY = 4.6)
    addHardwareDeck({
      x: 0, z: 4.0, topY: 4.6, w: 7.4, h: 0.9, d: 4.4,
      material: pcbDeckMat, edgeMat: enigGoldTrim, edgeH: 0.08, edgeT: 0.12,
    });
    pcbDecks.push({ x: 0, z: 4.0, topY: 4.6, w: 7.4, d: 4.4 });
    pushDeckScrews(0, 4.0, 4.6, 7.4, 4.4);

    // 2d. Move 2 (Double Jump): +2.6 m climb (4.6 -> 7.2) across 2.3 m gap onto Brushed-Alu Fin Bridge
    addHardwareDeck({
      x: 0, z: -3.0, topY: 7.2, w: 6.8, h: 1.8, d: 5.0,
      material: brushedFinMat, edgeMat: enigGoldTrim, edgeH: 0.08, edgeT: 0.12,
    });
    pushDeckScrews(0, -3.0, 7.2, 6.8, 5.0);
    // Side helper step for hesitant players
    addHardwareDeck({
      x: -2.6, z: 0.6, topY: 5.8, w: 1.8, h: 0.8, d: 2.0,
      material: pcbDeckMat, edgeMat: enigGoldTrim,
    });
    pcbPads.push({ x: -2.6, z: 0.6, topY: 5.8, w: 1.8, d: 2.0 });

    // Fan Exit Deck (SECC sheet metal + thin ENIG edge lip, topY = 4.7, checkpoint 1 at z = -13.5)
    addHardwareDeck({
      x: 0, z: -12.25, topY: 4.7, w: 8.6, h: 1.8, d: 8.5,
      material: chassisMat, edgeMat: enigGoldTrim,
    });
    pushDeckScrews(0, -12.25, 4.7, 8.6, 8.5);

    // === 4. MOVE 3: DASH GAP PROGRESSION (Safe Practice -> Real Dash Slot, z = -16.5..-30) ===
    addHardwareDeck({
      x: 0, z: -20.8, topY: 3.4, w: 6.4, h: 0.8, d: 9.5,
      material: chassisMat, edgeMat: brushedFinMat,
    });
    addHardwareDeck({
      x: -2.4, z: -17.2, topY: 4.05, w: 1.8, h: 0.7, d: 1.8,
      material: pcbDeckMat, edgeMat: enigGoldTrim,
    });
    pcbPads.push({ x: -2.4, z: -17.2, topY: 4.05, w: 1.8, d: 1.8 });

    // Low sheet-metal shroud baffle beams (bottomY = 6.75 -> 2.05 m headroom guides Dash)
    addHardwareDeck({
      x: 0, z: -18.4, topY: 8.0, w: 6.8, h: 1.25, d: 3.4,
      material: chassisMat, edgeMat: brushedFinMat,
    });

    // Safe Dash Practice landing island (3.8 m gap: -16.5 -> -20.3, topY = 4.7)
    addHardwareDeck({
      x: 0, z: -22.6, topY: 4.7, w: 6.2, h: 1.0, d: 4.6,
      material: pcbDeckMat, edgeMat: enigGoldTrim,
    });
    pcbDecks.push({ x: 0, z: -22.6, topY: 4.7, w: 6.2, d: 4.6 });
    pushDeckScrews(0, -22.6, 4.7, 6.2, 4.6);

    // Low baffle beam over the Real Dash Gap (4.6 m gap: -24.9 -> -29.5, topY = 4.7)
    addHardwareDeck({
      x: 0, z: -27.2, topY: 8.0, w: 6.8, h: 1.25, d: 3.8,
      material: chassisMat, edgeMat: brushedFinMat,
    });

    // Exposed copper trace directional arrows on the Dash Deck
    const dashTraceGeos = [];
    for (const cz of [-15.2, -14.0, -21.8, -23.4, -24.4]) {
      for (const side of [-1, 1]) {
        const g = new THREE.BoxGeometry(0.16, 0.04, 0.8);
        g.rotateY(side * 0.45);
        g.translate(side * 0.35, 4.72, cz);
        dashTraceGeos.push(g);
      }
    }
    b.addMergedGroup(dashTraceGeos, enigGoldTrim, { castShadow: false, receiveShadow: true });

    // === 5. HEATSINK FIN CANYON: THERMAL PAD + WALL JUMP + BEVELED ALU FINS + NICKEL U-BENDS ===
    const thermalPadMat = b.trackMat(
      new THREE.MeshStandardMaterial({
        map: thermalPadTex,
        color: 0x5d7688,
        roughness: 0.90,
        metalness: 0.02,
      })
    );
    addHardwareDeck({
      x: 0, z: -37.0, topY: 4.7, w: 6.6, h: 1.4, d: 15.0,
      material: thermalPadMat, edgeMat: brushedFinMat,
    });

    // Safe Wall-Kick Practice Ledge (+1.7 m up -> z = -43.5..-48.5, topY = 6.4)
    addHardwareDeck({
      x: 0, z: -46.0, topY: 6.4, w: 4.6, h: 1.7, d: 5.0,
      material: brushedFinMat, edgeMat: enigGoldTrim,
    });

    // Left & Right Wall-Jump Fin Rails (inner gap = 3.36 m -> x = ±1.68 inner faces)
    // Keep solid Rapier wall-jump colliders while rendering slotted fin-stack blades + heat-pipe guide rails
    // so the stamped heatsink fins and curved heat-pipe U-bends behind them remain clearly visible!
    b.addStaticCuboid(-2.43, 7.75, -48.5, 0.75, 6.75, 14.0, 0.7);
    b.addStaticCuboid(2.43, 7.75, -48.5, 0.75, 6.75, 14.0, 0.7);

    const railCurbGeos = [];
    const railFinGeos = [];
    const railPipeGeos = [];
    for (const side of [-1, 1]) {
      // Dark anodized chassis/copper base curb
      const baseCurb = new THREE.BoxGeometry(1.4, 1.3, 28.0);
      baseCurb.translate(side * 2.43, 5.35, -48.5);
      railCurbGeos.push(baseCurb);

      // Slotted vertical heatsink rail fins every 1.75 m
      for (let rz = -35.0; rz >= -62.0; rz -= 1.75) {
        const fin = new THREE.BoxGeometry(1.45, 12.6, 0.24);
        fin.translate(side * 2.43, 8.2, rz);
        railFinGeos.push(fin);
      }

      // 2 Horizontal nickel heat-pipe rails clamping the wall-jump fin stack (smooth 24-seg + end caps)
      for (const py of [7.6, 11.4]) {
        const pipe = new THREE.CylinderGeometry(0.28, 0.28, 28.0, 24);
        pipe.rotateX(Math.PI / 2);
        pipe.translate(side * 1.95, py, -48.5);
        railPipeGeos.push(pipe);

        for (const endZ of [-34.5, -62.5]) {
          const cap = new THREE.SphereGeometry(0.275, 18, 12);
          cap.translate(side * 1.95, py, endZ);
          railPipeGeos.push(cap);
        }
      }
    }
    b.addMergedGroup(railCurbGeos, chassisMat, { castShadow: false, receiveShadow: true });
    b.addMergedGroup(railFinGeos, brushedFinMat, { castShadow: true, receiveShadow: true });
    b.addMergedGroup(railPipeGeos, nickelMat, { castShadow: false, receiveShadow: true });

    // Safety floor inside chimney (topY = 5.9)
    addHardwareDeck({
      x: 0, z: -55.0, topY: 5.9, w: 3.4, h: 1.2, d: 13.0,
      material: chassisMat, edgeMat: brushedFinMat,
    });

    const wallMarkerGeos = [];
    for (let k = 0; k < 6; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const cg = new THREE.BoxGeometry(0.08, 0.22, 1.5);
      cg.translate(side * 1.67, 6.0 + k * 0.85, -40.5 - k * 3.2);
      wallMarkerGeos.push(cg);
    }
    b.addMergedGroup(wallMarkerGeos, icyCyanLed, { castShadow: false, receiveShadow: false });

    // Towering Stamped & Beveled Brushed-Aluminium Heatsink Fin Array
    const finTemplate = createBeveledFinGeometry(THREE, {
      width: 9.2,
      height: 15.5,
      thickness: 0.22,
      bevel: 0.085,
    });
    const finGeos = [];
    const finCopperShimGeos = [];
    for (let i = 0; i < 20; i++) {
      const fz = -27.5 - i * 2.05;
      for (const side of [-1, 1]) {
        const fg = finTemplate.clone();
        fg.translate(side * 8.1, 8.7, fz);
        finGeos.push(fg);

        if (i % 4 === 0) {
          const eg = new THREE.BoxGeometry(0.12, 13.6, 0.3);
          eg.translate(side * 3.48, 8.5, fz);
          finCopperShimGeos.push(eg);
        }
      }
    }
    finTemplate.dispose();
    b.addMergedGroup(finGeos, brushedFinMat, { castShadow: true, receiveShadow: true });
    b.addMergedGroup(finCopperShimGeos, materials.copper, { castShadow: false, receiveShadow: true });

    // Nickel-Plated Copper Heat-Pipe U-Bends + Tin-Silver Soldered Fin Joints
    buildHeatPipeUBendsAndSolder(THREE, b, {
      nickelMat,
      solderMat: materials.tin,
      copperMat: materials.copper,
      startZ: -30.5,
      stepZ: 9.2,
      count: 4,
    });

    // Upper Manifold Bridge exiting canyon (z = -61.5..-70.5, topY = 9.9)
    addHardwareDeck({
      x: 0, z: -66.0, topY: 9.9, w: 8.0, h: 2.2, d: 9.0,
      material: brushedFinMat, edgeMat: enigGoldTrim,
    });
    pushDeckScrews(0, -66.0, 9.9, 8.0, 9.0);

    // === 6. NICKEL-PLATED HEAT-PIPE BRIDGES TO VENT EXIT (z = -70.5..-113) ===
    const addNickelPipeBridge = (x, z, length) => {
      const pipeGeo = b.trackGeo(new THREE.CylinderGeometry(0.9, 0.9, length, 20));
      pipeGeo.rotateX(Math.PI / 2);
      const pipeMesh = new THREE.Mesh(pipeGeo, nickelMat);
      pipeMesh.position.set(x, 9.0, z);
      pipeMesh.castShadow = true;
      pipeMesh.receiveShadow = true;
      b.root.add(pipeMesh);

      const railGeo = b.trackGeo(new THREE.BoxGeometry(1.05, 0.08, length));
      const railMesh = new THREE.Mesh(railGeo, enigGoldTrim);
      railMesh.position.set(x, 9.86, z);
      b.root.add(railMesh);

      b.addStaticCuboid(x, 9.1, z, 0.84, 0.8, length * 0.5, 0.85);
    };

    addNickelPipeBridge(-1.8, -76.0, 8.0);

    // Intermediate Heat-Pipe Manifold Block (PCB cold plate, topY = 9.9)
    addHardwareDeck({
      x: 0, z: -85.0, topY: 9.9, w: 7.8, h: 2.4, d: 7.0,
      material: pcbDeckMat, edgeMat: enigGoldTrim,
    });
    pcbDecks.push({ x: 0, z: -85.0, topY: 9.9, w: 7.8, d: 7.0 });
    pushDeckScrews(0, -85.0, 9.9, 7.8, 7.0);

    addNickelPipeBridge(2.0, -93.5, 7.0);

    // Pre-exit Vent Manifold Deck (SECC sheet metal + thin ENIG gold lip, topY = 9.9)
    addHardwareDeck({
      x: 0, z: -105.75, topY: 9.9, w: 9.8, h: 2.2, d: 14.5,
      material: chassisMat, edgeMat: enigGoldTrim,
    });
    pushDeckScrews(0, -105.75, 9.9, 9.8, 14.5);

    // Enclosing upper heat-pipe tunnel ribs + subtle linear LED strips (eliminates black ceiling void in intake_04)
    const tunnelRibGeos = [];
    const tunnelLedGeos = [];
    for (let tz = -68; tz >= -110; tz -= 7) {
      const topBeam = new THREE.BoxGeometry(16.0, 0.7, 1.1);
      topBeam.translate(0, 16.4, tz);
      tunnelRibGeos.push(topBeam);
      for (const side of [-1, 1]) {
        const post = new THREE.BoxGeometry(0.9, 9.2, 1.1);
        post.translate(side * 7.6, 12.0, tz);
        tunnelRibGeos.push(post);
      }
      if (tz % 14 === -12 || tz === -75 || tz === -89 || tz === -103) {
        const strip = new THREE.BoxGeometry(6.8, 0.14, 0.24);
        strip.translate(0, 15.95, tz + 1.2);
        tunnelLedGeos.push(strip);
      }
    }
    b.addMergedGroup(tunnelRibGeos, brushedFinMat, { castShadow: false, receiveShadow: true });
    b.addMergedGroup(tunnelLedGeos, icyCyanLed, { castShadow: false, receiveShadow: false });

    const bgPipeGeos = [];
    for (const [px, py, pz, len] of [
      [-8.5, 5.1, -78, 38],
      [8.5, 5.1, -88, 38],
      [-6.5, 14.5, -50, 44],
      [6.5, 14.5, -50, 44],
    ]) {
      const pg = new THREE.CylinderGeometry(0.68, 0.68, len, 14);
      pg.rotateX(Math.PI / 2);
      pg.translate(px, py, pz);
      bgPipeGeos.push(pg);
    }
    b.addMergedGroup(bgPipeGeos, nickelMat, { castShadow: false, receiveShadow: true });

    // === 7. HIGH-DENSITY INSTANCED HARDWARE ALONG ROUTE (SMD, screws, cable ties, warning stickers) ===
    b.addMergedGroup(goldEdgeGeos, enigGoldTrim, { castShadow: false, receiveShadow: true });
    b.addMergedGroup(aluEdgeGeos, brushedFinMat, { castShadow: false, receiveShadow: true });
    buildIntakeRouteHardware(THREE, b, {
      aluMat: brushedFinMat,
      tinMat: materials.tin,
      goldMat: enigGoldTrim,
      copperMat: materials.copper,
      pbtMat: pbtTrackMat,
      epoxyMat: materials.epoxy,
      rubberMat,
      warningTex,
      pcbDecks,
      screwSpots,
    });

    // === 8. SPARSE GREY LINT & DUST CLUMPS IN DEAD-AIR CORNERS ===
    buildDustBunnies(THREE, b, fuzzTex, [
      { x: -3.2, y: 5.2, z: 18.8, scale: 0.55, yaw: 0.4 },
      { x: 3.0, y: 4.6, z: 12.5, scale: 0.55, yaw: 1.8 },
      { x: -3.1, y: 4.6, z: 5.0, scale: 0.6, yaw: 2.4 },
      { x: 3.2, y: 4.7, z: -12.0, scale: 0.75, yaw: 1.1 },
      { x: -3.4, y: 4.7, z: -15.2, scale: 0.7, yaw: 2.9 },
      { x: -2.8, y: 4.7, z: -31.8, scale: 0.8, yaw: 0.2 },
      { x: 2.8, y: 4.7, z: -34.5, scale: 0.75, yaw: 2.1 },
      { x: -3.2, y: 9.9, z: -63.0, scale: 0.7, yaw: 1.5 },
      { x: 3.4, y: 9.9, z: -68.5, scale: 0.65, yaw: 0.6 },
      { x: -4.2, y: 9.9, z: -101.0, scale: 0.75, yaw: 2.7 },
      { x: 4.2, y: 9.9, z: -104.5, scale: 0.7, yaw: 1.2 },
    ]);

    // === 8b. STORY PROPS (docs/ENVIRONMENTAL_STORYTELLING.md): D-06 at the fan, asset tag at the spawn deck ===
    const d06 = buildDeadDrone(THREE, b, { position: new V(-2.55, 4.86, 10.2), yaw: 0.9, tilt: 0.42, tag: 'D-06' });
    localTextures.push(...d06.userData.textures);
    const sticker = buildAssetSticker(THREE, b, {
      position: new V(1.55, 5.212, 16.35),
      yaw: 0.06,
      width: 1.9,
      lines: ['RECON CLUSTER · DO NOT POWER OFF', 'JOB 1142 · HOST 4 · RACK 17', 'PROPERTY OF: (illegible)'],
    });
    localTextures.push(...sticker.userData.textures);

    // === 9. EXIT CHASSIS PORT OPENING (z = -111.5, topY = 9.9) ===
    const exitVisualGroup = new THREE.Group();
    exitVisualGroup.name = 'exit-visual';
    const ventFrameGeo = b.trackGeo(new THREE.TorusGeometry(4.2, 0.48, 10, 32));
    const ventFrame = new THREE.Mesh(ventFrameGeo, brushedFinMat);
    ventFrame.position.set(0, 12.9, -112.8);

    const ventGlowGeo = b.trackGeo(new THREE.CircleGeometry(3.9, 28));
    const ventGlowMesh = new THREE.Mesh(ventGlowGeo, icyCyanLed);
    ventGlowMesh.position.set(0, 12.9, -113.2);
    exitVisualGroup.add(ventFrame, ventGlowMesh);
    b.root.add(exitVisualGroup);

    const tmpQuat = new THREE.Quaternion();
    const Z_AXIS = new THREE.Vector3(0, 0, 1);

    // Round K, 1: cold boot. A server blasts its fans at power-on and then settles: at each zone start the fan spins up
    // hard (peak 0.42 rad/s at 0.4 s, settled by 0.9 s, before even a sprinter reaches the blades), then eases to its 0.14 cruise.
    // The light shafts flicker with each blade pass. Capture and title (no level:start) just cruise.
    let fanAngle = 0;
    let bootT = Infinity;
    let fanW = 0.14;
    let bootFrom = 0;
    const offBoot = ctx.bus.on('level:start', (d) => {
      if (d?.id === 'intake') {
        bootT = 0;
        bootFrom = fanW; // round M: blend from the current speed, so a restart doesn't stop the blades dead for a frame
        fanAngle = 0; // round P: the same blade timing on every attempt
        postT = 0; // round Q: POST lamp sweep
      }
    });
    const shaftMat = shaftMesh?.material;
    const shaftBase = shaftMat?.opacity ?? 0;

    // Round K, 4: the fan's own BMC status screen on the shroud, chunky OLED pixels, live core temperature and RPM
    const oledCanvas = document.createElement('canvas');
    oledCanvas.width = 128;
    oledCanvas.height = 64;
    const oledG = oledCanvas.getContext('2d');
    const oledTex = new THREE.CanvasTexture(oledCanvas);
    oledTex.magFilter = THREE.NearestFilter;
    oledTex.minFilter = THREE.LinearFilter;
    oledTex.colorSpace = THREE.SRGBColorSpace;
    localTextures.push(oledTex);
    const oledGroup = new THREE.Group();
    const bezel = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(3.5, 1.9, 0.14)), b.trackMat(new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.5, metalness: 0.2 })));
    const oled = new THREE.Mesh(
      b.trackGeo(new THREE.PlaneGeometry(3.2, 1.6)),
      b.trackMat(new THREE.MeshStandardMaterial({ color: 0x020305, emissive: 0xffffff, emissiveMap: oledTex, emissiveIntensity: 0.85, roughness: 0.15 })),
    );
    oled.position.z = 0.075;
    oledGroup.add(bezel, oled);
    oledGroup.position.set(-8.9, 13.9, 8.6); // round P: above the zone title card
    oledGroup.rotation.y = 0.3;
    b.root.add(oledGroup);
    let coreC = 45;
    let oledT = 1;
    const offHeat = ctx.bus.on('heat', (d) => {
      if (Number.isFinite(d?.temp)) coreC = d.temp;
    });
    let oledKey = '';
    function drawOled() {
      // round P: only redraw and re-upload the texture when what it shows has changed
      const rpm = Math.round((4200 * fanW) / 0.14 / 10) * 10;
      const bar = Math.max(2, Math.round(124 * Math.min(1, fanW / 0.42)));
      const key = `${coreC.toFixed(1)}|${rpm}|${bar}`;
      if (key === oledKey) return;
      oledKey = key;
      oledG.fillStyle = '#000';
      oledG.fillRect(0, 0, 128, 64);
      oledG.fillStyle = '#a8dcff';
      oledG.font = '10px monospace';
      oledG.fillText('BMC HOST4  GPU0', 2, 11);
      oledG.fillStyle = coreC >= 90 ? '#ff6a4a' : coreC >= 80 ? '#ffb45a' : '#a8dcff';
      oledG.fillText(`CORE ${coreC.toFixed(1)} C`, 2, 26);
      oledG.fillStyle = '#a8dcff';
      oledG.fillText(`FAN0 ${String(rpm).padStart(5, ' ')} RPM`, 2, 40);
      oledG.fillRect(2, 45, bar, 4);
      oledG.fillText('JOB 1142', 2, 60); // round P: own row, no longer clipped or crossed by the bar
      oledTex.needsUpdate = true;
    }
    drawOled();

    function update(dt, t) {
      bootT += dt;
      // round P: squeezed so the peak (0.4 s) and settle (0.9 s) are over before a sprinter reaches the blades (~1.2 s)
      const curve = bootT < 0.4 ? 0.42 * (bootT / 0.4) ** 2 : bootT < 0.9 ? 0.42 - 0.28 * THREE.MathUtils.smoothstep(bootT, 0.4, 0.9) : 0.14;
      fanW = bootT < 0.2 ? THREE.MathUtils.lerp(bootFrom, curve, THREE.MathUtils.smoothstep(bootT, 0, 0.2)) : curve;
      fanAngle += fanW * dt;
      if (shaftMat) shaftMat.opacity = shaftBase * (0.82 + 0.18 * Math.cos(fanAngle * 7));
      if ((oledT += dt) > 0.25) {
        oledT = 0;
        drawOled();
      }
      const spin = fanAngle;
      rotorHubGroup.rotation.z = spin;
      for (let i = 0; i < fanBlades.length; i++) {
        const fb = fanBlades[i];
        const angle = fb.baseAngle + spin;
        const nx = FAN_CENTER.x - Math.sin(angle) * FAN_BLADE_OFFSET;
        const ny = FAN_CENTER.y + Math.cos(angle) * FAN_BLADE_OFFSET;
        tmpQuat.setFromAxisAngle(Z_AXIS, angle);
        fb.blade.setPose(nx, ny, FAN_CENTER.z, tmpQuat);
      }
      updatePost(dt);
      motes.update(t);
      backdrop.update(dt, t);
    }

    return {
      id: 'intake',
      title: 'INTAKE',
      spawn: new V(0, 5.85, 17.8),
      spawnYaw: 0,
      // round U: footsteps on the PCB decks sound like board, the rest of the shroud like aluminium
      surfaceAt(p) {
        for (const list of [pcbDecks, pcbPads]) {
          for (const dk of list) {
            if (Math.abs(p.x - dk.x) <= dk.w / 2 && Math.abs(p.z - dk.z) <= dk.d / 2 && p.y - dk.topY > -0.3 && p.y - dk.topY < 1.2) return 'pcb';
          }
        }
        return 'alu';
      },
      killY: -10,
      fanPosition: new V(FAN_CENTER.x, FAN_CENTER.y, FAN_CENTER.z),
      tokens: [
        new V(0, 5.25, 11.4),     // 1: first single-jump PCB riser (kept below hub line-of-sight)
        new V(0, 5.6, 6.8),       // 2: mid-air through rotating fan blades
        new V(0, 5.4, 4.0),       // 3: post-fan PCB sill
        new V(0, 7.6, -0.5),      // 4: double-jump peak onto brushed alu bridge
        new V(0, 8.1, -3.5),      // 5: brushed alu bridge
        new V(0, 5.6, -22.6),     // 6: safe dash practice island
        new V(0, 5.6, -27.2),     // 7: mid real dash slot
        new V(-1.1, 6.7, -41.8),  // 8: safe wall-kick practice
        new V(1.1, 9.1, -54.5),   // 9: fin canyon wall-kick ascent
        new V(-1.8, 10.9, -76.0), // 10: nickel heat-pipe 1
        new V(2.0, 10.9, -93.5),  // 11: nickel heat-pipe 2
      ],
      coolers: [
        new V(3.0, 5.5, 3.4),     // post-fan deck, 3 m off the line (first heat choice)
        new V(0, 7.3, -46.0),     // canyon mid-ledge
        new V(-3.1, 10.8, -63.0), // upper manifold bridge, off the line next to the leak
        new V(0, 10.8, -101.5),   // pre-exit deck
      ],
      checkpoints: [
        new V(0, 5.15, -13.5),    // post-fan exit deck
        new V(0, 10.35, -66.0),   // upper manifold bridge
      ],
      enemySpawns: [
        {
          type: 'bug',
          position: new V(0, 4.7, -35.0),
          patrol: [new V(-2.2, 4.7, -35.0), new V(2.2, 4.7, -35.0)],
        },
        {
          type: 'leak',
          position: new V(-2.4, 9.9, -67.8), // review A: was 2.3 m from checkpoint 2; round P: back from the deck edge, capped
          maxRadius: 1.5, // round Q: wobble stays on the manifold deck (edge x -4.0)
        },
        {
          type: 'bug',
          position: new V(0, 9.9, -85.0),
          patrol: [new V(-2.4, 9.9, -85.0), new V(2.4, 9.9, -85.0)],
        },
        {
          type: 'bitflip',
          position: new V(0, 9.9, -102.0),
        },
      ],
      // Thermal discharge + story interactables (src/game/interactables.js, docs/VERTICAL_SLICE.md beats 5 and 7)
      interactables: [
        {
          kind: 'capBank',
          id: 'intake.capbank',
          position: new V(-2.35, 4.7, -31.0), // coil + capacitors on the thermal pad, left of the canyon mouth
          yaw: 0.35,
          plate: new V(0, 4.7, -32.6), // spring sled on the route
          plateSize: 1.8,
          charge: 20, // °C taken from the drone; never below 45 °C
          target: new V(0, 9.9, -64.6), // upper manifold bridge (skips the wall-jump canyon and its cooler)
          apexAbove: 2.2,
        },
        {
          kind: 'record',
          id: 'intake.record1',
          title: 'HOLT · VOICE MEMO 1',
          position: new V(3.1, 9.9, -63.4),
          yaw: -Math.PI / 2,
          // Spoken memo text lives in src/game/story.js STORY.records['intake.record1'] (one source for subtitles + TTS)
        },
      ],
      // FAN SURGE v2: starts on the upper manifold bridge, ends at the pre-exit deck; three optional breaker plates
      surge: {
        triggerZ: -62.5,
        endZ: -99.5,
        plates: [new V(2.4, 9.9, -69.4), new V(-2.5, 9.9, -82.9), new V(2.5, 9.9, -87.2)],
      },
      storyAnchors: [
        { id: 'intake.drone06', position: new V(-1.2, 5.5, 10.6), radius: 4.2 },
        { id: 'intake.surgeplates', position: new V(1.2, 10.8, -67.2), radius: 3.4 },
      ],
      // Rubber duck (src/game/ducks.js): behind you at the very start, for the players who look around
      duck: { position: new V(-2.4, 5.2, 19.8), yaw: 0 }, // faces the deck: you see its face when you turn round
      exit: { position: new V(0, 10.4, -110.2), radius: 2.0 },
      heatRate: 1.05,
      update,
      /** 0..1 fan speed for the fan's sound (round K, 1) */
      fanSpeed: () => fanW / 0.42,
      dispose: () => {
        offBoot();
        offHeat();
        if (ctx.world.getRigidBody(hubColliderBody.handle)) {
          ctx.world.removeRigidBody(hubColliderBody);
        }
        zoneLook.dispose();
        backdrop.dispose();
        for (const tex of localTextures) tex.dispose();
        b.dispose();
      },
    };
  },
};
