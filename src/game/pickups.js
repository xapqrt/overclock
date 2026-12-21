/**
 * Interactive level objects owned by gameplay:
 * - Coolers: mini liquid-coolant canister (borosilicate glass cylinder, machined aluminium end caps,
 *   vivid chilled cyan-blue liquid core, frost rims, subtle cold mist particles).
 * - Checkpoints: exposed gold ENIG contact-pad socket / test-pad flush with the deck surface,
 *   with crisp diegetic amber -> emerald LED indicator ring.
 * - Exit fiducial beacon (when level does not supply 'exit-visual').
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { time, uv, float, vec3, sin, smoothstep } from 'three/tsl';

function prepForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const c = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c * 2), 2));
  }
  g.deleteAttribute('uv1');
  g.deleteAttribute('tangent');
  return g;
}

/**
 * Build merged machined aluminium end caps + top hex fill-valve nozzle for the cryo canister.
 */
function buildCoolerCapsGeometry() {
  const parts = [];
  // Bottom cap + stepped base lip
  const botCap = new THREE.CylinderGeometry(0.225, 0.235, 0.11, 20);
  botCap.translate(0, -0.32, 0);
  parts.push(prepForMerge(botCap));

  const botCollar = new THREE.CylinderGeometry(0.242, 0.242, 0.032, 20);
  botCollar.translate(0, -0.255, 0);
  parts.push(prepForMerge(botCollar));

  // Top cap + stepped collar + hex micro-valve nozzle
  const topCap = new THREE.CylinderGeometry(0.235, 0.225, 0.11, 20);
  topCap.translate(0, 0.32, 0);
  parts.push(prepForMerge(topCap));

  const topCollar = new THREE.CylinderGeometry(0.242, 0.242, 0.032, 20);
  topCollar.translate(0, 0.255, 0);
  parts.push(prepForMerge(topCollar));

  const nozzle = new THREE.CylinderGeometry(0.07, 0.095, 0.075, 6);
  nozzle.translate(0, 0.405, 0);
  parts.push(prepForMerge(nozzle));

  // Two thin external tension rods along opposite sides of the glass sleeve
  for (const sx of [-1, 1]) {
    const rod = new THREE.CylinderGeometry(0.013, 0.013, 0.56, 8);
    rod.translate(sx * 0.228, 0, 0);
    parts.push(prepForMerge(rod));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Build merged frost rims sitting on the top & bottom glass-to-cap junctions.
 */
function buildFrostRimGeometry() {
  const parts = [];
  const topFrost = new THREE.TorusGeometry(0.212, 0.022, 8, 22);
  topFrost.rotateX(Math.PI / 2);
  topFrost.translate(0, 0.228, 0);
  parts.push(prepForMerge(topFrost));

  const botFrost = new THREE.TorusGeometry(0.212, 0.022, 8, 22);
  botFrost.rotateX(Math.PI / 2);
  botFrost.translate(0, -0.228, 0);
  parts.push(prepForMerge(botFrost));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Build merged gold ENIG test-pad socket geometry (concentric exposed test lands + 4 corner tabs).
 */
function buildCheckpointEnigGeometry() {
  const parts = [];
  // Inner circular ENIG contact pad
  const centerPad = new THREE.CylinderGeometry(0.36, 0.37, 0.014, 24);
  centerPad.translate(0, 0.008, 0);
  parts.push(prepForMerge(centerPad));

  // Outer concentric ENIG ring trace
  const outerRing = new THREE.TorusGeometry(0.55, 0.032, 6, 32);
  outerRing.rotateX(Math.PI / 2);
  outerRing.translate(0, 0.008, 0);
  parts.push(prepForMerge(outerRing));

  // 4 radial test-tab spokes
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const tab = new THREE.BoxGeometry(0.11, 0.014, 0.16);
    tab.rotateY(-a);
    tab.translate(Math.cos(a) * 0.65, 0.008, Math.sin(a) * 0.65);
    parts.push(prepForMerge(tab));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {import('../core/contracts.js').LevelHandle} level
 */
export function createPickups(ctx, level) {
  const { scene } = ctx;
  const group = new THREE.Group();
  scene.add(group);

  // =========================================================================
  // 1. COOLERS (Mini borosilicate liquid-coolant canisters + cold mist pool)
  // =========================================================================
  const coolerPositions = level.coolers || [];
  const coolerCount = coolerPositions.length;

  const capsGeo = buildCoolerCapsGeometry();
  const frostGeo = buildFrostRimGeometry();
  const coreGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.44, 18);
  const glassGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.48, 22, 1, true);
  const mistGeo = new THREE.IcosahedronGeometry(0.055, 0);

  const capsMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8cfd6,
    metalness: 0.94,
    roughness: 0.24,
    anisotropy: 0.55,
  });

  const frostMat = new THREE.MeshStandardMaterial({
    color: 0xdff6ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.35,
    roughness: 0.85,
    metalness: 0.05,
  });

  // Animated chilled cyan-blue liquid core (subtle vertical cryo shimmer)
  const coreMat = new THREE.MeshStandardNodeMaterial({
    color: 0x16b8e0,
    roughness: 0.14,
    metalness: 0.05,
  });
  const cryoWave = sin(uv().y.mul(12.0).sub(time.mul(4.5))).mul(0.2).add(0.8);
  const coreGlow = smoothstep(0.05, 0.5, uv().y).mul(0.35).add(0.85);
  coreMat.emissiveNode = vec3(0.08, 0.78, 1.0).mul(cryoWave).mul(coreGlow).mul(1.35);

  // Translucent borosilicate glass cylinder (crisp clearcoat highlights without costly transmission pass)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.3,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mistMat = new THREE.MeshBasicMaterial({
    color: 0xc8f4ff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  let capsInst = null;
  let frostInst = null;
  let coreInst = null;
  let glassInst = null;
  let mistInst = null;

  const MIST_PER_COOLER = 6;
  const totalMist = coolerCount * MIST_PER_COOLER;
  const mistParticles = [];

  if (coolerCount > 0) {
    capsInst = new THREE.InstancedMesh(capsGeo, capsMat, coolerCount);
    frostInst = new THREE.InstancedMesh(frostGeo, frostMat, coolerCount);
    coreInst = new THREE.InstancedMesh(coreGeo, coreMat, coolerCount);
    glassInst = new THREE.InstancedMesh(glassGeo, glassMat, coolerCount);
    mistInst = new THREE.InstancedMesh(mistGeo, mistMat, totalMist);
    for (const inst of [capsInst, frostInst, coreInst, glassInst, mistInst]) {
      inst.frustumCulled = false;
      group.add(inst);
    }
    // Render opaque core/caps before translucent glass & mist
    glassInst.renderOrder = 2;
    mistInst.renderOrder = 3;

    for (let c = 0; c < coolerCount; c++) {
      for (let m = 0; m < MIST_PER_COOLER; m++) {
        mistParticles.push({
          coolerIdx: c,
          phase: (m / MIST_PER_COOLER) + c * 0.27,
          ang: (m / MIST_PER_COOLER) * Math.PI * 2 + c,
        });
      }
    }
  }

  const coolers = coolerPositions.map((pos, idx) => ({
    basePos: pos.clone(),
    curPos: pos.clone(),
    collected: false,
    phase: idx * 1.1,
    rotY: idx * 0.5,
  }));

  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyEuler = new THREE.Euler();
  const dummyScale = new THREE.Vector3(1, 1, 1);
  const zeroScale = new THREE.Vector3(0, 0, 0);
  const dummyMat = new THREE.Matrix4();

  function syncCooler(i, scaleVec) {
    if (!capsInst) return;
    const c = coolers[i];
    dummyEuler.set(0.18, c.rotY, 0.1);
    dummyQuat.setFromEuler(dummyEuler);
    dummyMat.compose(c.curPos, dummyQuat, scaleVec);
    capsInst.setMatrixAt(i, dummyMat);
    frostInst.setMatrixAt(i, dummyMat);
    coreInst.setMatrixAt(i, dummyMat);
    glassInst.setMatrixAt(i, dummyMat);
  }

  for (let i = 0; i < coolerCount; i++) {
    syncCooler(i, dummyScale);
  }
  if (capsInst) {
    capsInst.instanceMatrix.needsUpdate = true;
    frostInst.instanceMatrix.needsUpdate = true;
    coreInst.instanceMatrix.needsUpdate = true;
    glassInst.instanceMatrix.needsUpdate = true;
  }

  // =========================================================================
  // 2. CHECKPOINTS (Flush ENIG gold test-pad socket + amber -> emerald LED ring)
  // =========================================================================
  const cpSocketGeo = new THREE.CylinderGeometry(0.76, 0.8, 0.012, 24);
  const cpEnigGeo = buildCheckpointEnigGeometry();
  const cpLedRingGeo = new THREE.TorusGeometry(0.42, 0.018, 8, 32);
  cpLedRingGeo.rotateX(Math.PI / 2);
  const cpLedBarGeo = new THREE.BoxGeometry(0.14, 0.022, 0.055);

  const cpBaseMat = new THREE.MeshStandardMaterial({
    color: 0x0c1612,
    metalness: 0.15,
    roughness: 0.45,
  });
  const cpGoldMat = new THREE.MeshStandardMaterial({
    color: 0xdcb46c,
    metalness: 0.96,
    roughness: 0.22,
  });
  const cpLedIdleMat = new THREE.MeshStandardMaterial({
    color: 0x3b2408,
    emissive: 0xff9a24,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  const cpLedActiveMat = new THREE.MeshStandardMaterial({
    color: 0x0c3824,
    emissive: 0x22ff88,
    emissiveIntensity: 1.7,
    roughness: 0.2,
  });

  // Note: levels pass checkpoint pos.y = topY + 0.45 (capsule center height).
  // Placing the pad holder at pos.y - 0.448 puts its bottom flush on topY (+2mm proud).
  const checkpoints = (level.checkpoints || []).map((pos, index) => {
    const holder = new THREE.Group();
    holder.position.set(pos.x, pos.y - 0.448, pos.z);

    const socket = new THREE.Mesh(cpSocketGeo, cpBaseMat);
    socket.position.y = 0.006;

    const enigPads = new THREE.Mesh(cpEnigGeo, cpGoldMat);
    enigPads.position.y = 0.008;

    const ledRing = new THREE.Mesh(cpLedRingGeo, cpLedIdleMat);
    ledRing.position.y = 0.018;

    const ledBar = new THREE.Mesh(cpLedBarGeo, cpLedIdleMat);
    ledBar.position.set(0, 0.018, 0.67);

    holder.add(socket, enigPads, ledRing, ledBar);
    // Review E, 7: a hidden mesh with the active LED material so the shader warm-up compiles it before a checkpoint lights
    if (index === 0) {
      const warm = new THREE.Mesh(cpLedRingGeo, cpLedActiveMat);
      warm.visible = false;
      holder.add(warm);
    }
    group.add(holder);
    return { index, mesh: holder, ledRing, ledBar, pos: pos.clone(), active: false };
  });

  // =========================================================================
  // 3. EXIT FIDUCIAL BEACON (skip if level scene provides 'exit-visual')
  // =========================================================================
  const exitPos = level.exit.position;
  const exitRadius = level.exit.radius || 1.5;
  const hasLevelExitVisual = Boolean(scene.getObjectByName('exit-visual'));
  let exitRingGeo = null;
  let exitRingMat = null;
  let exitLedGeo = null;
  let exitLedMat = null;
  let exitRing = null;

  if (!hasLevelExitVisual) {
    const exitGroup = new THREE.Group();
    exitGroup.position.copy(exitPos);
    group.add(exitGroup);

    exitRingGeo = new THREE.TorusGeometry(Math.max(0.55, exitRadius * 0.55), 0.025, 8, 32);
    exitRingGeo.rotateX(Math.PI / 2);
    exitRingMat = new THREE.MeshStandardMaterial({
      color: 0xdcb46c,
      metalness: 0.96,
      roughness: 0.22,
    });
    exitRing = new THREE.Mesh(exitRingGeo, exitRingMat);
    exitRing.position.y = -0.46;
    exitGroup.add(exitRing);

    exitLedGeo = new THREE.BoxGeometry(0.1, 0.03, 0.1);
    exitLedMat = new THREE.MeshStandardMaterial({
      color: 0x163c2e,
      emissive: 0x38f2a8,
      emissiveIntensity: 1.0,
      roughness: 0.25,
    });
    const r = Math.max(0.55, exitRadius * 0.55);
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2;
      const pin = new THREE.Mesh(exitLedGeo, exitLedMat);
      pin.position.set(Math.cos(ang) * r, -0.44, Math.sin(ang) * r);
      exitGroup.add(pin);
    }
  }

  let activeCheckpoint = level.spawn.clone();
  let activeCheckpointIndex = -1;

  /**
   * @param {number} dt
   * @param {number} t
   * @param {import('three').Vector3} playerPos
   * @returns {{ cooled: boolean, newCheckpoint: boolean, reachedExit: boolean }}
   */
  function update(dt, t, playerPos) {
    let cooled = false;
    let newCheckpoint = false;

    for (let i = 0; i < coolerCount; i++) {
      const c = coolers[i];
      if (c.collected) continue;
      c.rotY += dt * 1.9;
      c.curPos.set(
        c.basePos.x,
        c.basePos.y + Math.sin(t * 2.5 + c.phase) * 0.11,
        c.basePos.z,
      );

      if (c.curPos.distanceToSquared(playerPos) <= 1.45 * 1.45) {
        c.collected = true;
        cooled = true;
        syncCooler(i, zeroScale);
      } else {
        syncCooler(i, dummyScale);
      }
    }

    if (coolerCount > 0 && capsInst) {
      capsInst.instanceMatrix.needsUpdate = true;
      frostInst.instanceMatrix.needsUpdate = true;
      coreInst.instanceMatrix.needsUpdate = true;
      glassInst.instanceMatrix.needsUpdate = true;

      // Update cold mist particles drifting around active canisters
      dummyQuat.identity();
      for (let m = 0; m < totalMist; m++) {
        const mp = mistParticles[m];
        const c = coolers[mp.coolerIdx];
        if (c.collected) {
          dummyMat.compose(c.curPos, dummyQuat, zeroScale);
          mistInst.setMatrixAt(m, dummyMat);
          continue;
        }
        const life = (t * 0.55 + mp.phase) % 1;
        const r = 0.22 + life * 0.26;
        const ang = mp.ang + life * 0.9;
        dummyPos.set(
          c.curPos.x + Math.cos(ang) * r,
          c.curPos.y + 0.12 - life * 0.52,
          c.curPos.z + Math.sin(ang) * r,
        );
        const s = Math.sin(life * Math.PI) * 1.15;
        dummyScale.setScalar(s);
        dummyMat.compose(dummyPos, dummyQuat, dummyScale);
        mistInst.setMatrixAt(m, dummyMat);
      }
      dummyScale.set(1, 1, 1);
      mistInst.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const dx = playerPos.x - cp.pos.x;
      const dz = playerPos.z - cp.pos.z;
      const dy = Math.abs(playerPos.y - cp.pos.y);
      // Review E, 1: a gate across the walkway (courses run along z), not a 2.1 m circle players could walk round
      if (Math.abs(dz) <= 2.1 && Math.abs(dx) <= 5.2 && dy < 2.2) {
        if (i > activeCheckpointIndex) { // review F nit: walking back through an earlier gate doesn't move the respawn back
          activeCheckpointIndex = i;
          activeCheckpoint.copy(cp.pos);
          // Review E, 4: levels give pad height topY + 0.45, but the capsule centre stands at topY + 0.62
          activeCheckpoint.y += 0.2;
          if (!cp.active) {
            cp.active = true;
            cp.ledRing.material = cpLedActiveMat;
            cp.ledBar.material = cpLedActiveMat;
            newCheckpoint = true;
          }
        }
      }
    }

    if (exitRing) {
      exitRing.rotation.y += dt * 0.45;
    }

    const reachedExit = playerPos.distanceTo(exitPos) <= exitRadius;
    return { cooled, newCheckpoint, reachedExit };
  }

  const activeCoolerScratch = []; // review E, 8: reused every frame for the HUD markers
  function getActiveCoolerPositions() {
    const out = activeCoolerScratch;
    out.length = 0;
    for (let i = 0; i < coolers.length; i++) {
      if (!coolers[i].collected) out.push(coolers[i].basePos);
    }
    return out;
  }

  function reset() {
    activeCheckpoint.copy(level.spawn);
    activeCheckpointIndex = -1;
    for (let i = 0; i < coolerCount; i++) {
      coolers[i].collected = false;
      coolers[i].curPos.copy(coolers[i].basePos);
      syncCooler(i, dummyScale);
    }
    if (capsInst) {
      capsInst.instanceMatrix.needsUpdate = true;
      frostInst.instanceMatrix.needsUpdate = true;
      coreInst.instanceMatrix.needsUpdate = true;
      glassInst.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < checkpoints.length; i++) {
      checkpoints[i].active = false;
      checkpoints[i].ledRing.material = cpLedIdleMat;
      checkpoints[i].ledBar.material = cpLedIdleMat;
    }
  }

  function dispose() {
    scene.remove(group);
    capsGeo.dispose();
    frostGeo.dispose();
    coreGeo.dispose();
    glassGeo.dispose();
    mistGeo.dispose();
    capsMat.dispose();
    frostMat.dispose();
    coreMat.dispose();
    glassMat.dispose();
    mistMat.dispose();
    cpSocketGeo.dispose();
    cpEnigGeo.dispose();
    cpLedRingGeo.dispose();
    cpLedBarGeo.dispose();
    cpBaseMat.dispose();
    cpGoldMat.dispose();
    cpLedIdleMat.dispose();
    cpLedActiveMat.dispose();
    exitRingGeo?.dispose();
    exitRingMat?.dispose();
    exitLedGeo?.dispose();
    exitLedMat?.dispose();
  }

  return {
    update,
    getActiveCoolerPositions,
    reset,
    dispose,
    get checkpoint() {
      return activeCheckpoint;
    },
  };
}
