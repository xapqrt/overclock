/**
 * Cosmic-ray / ESD 'bitflip' hazard: machined ceramic arc collar with copper electrodes.
 * Charges with a crisp amber-white telegraph, then fires a double-layered white-cyan
 * high-voltage ionization arc that inverts player controls for 2 seconds on contact.
 */

const IDLE_DUR = 2.4;
const WARN_DUR = 1.25;
const FIRE_DUR = 0.85;
const CYCLE = IDLE_DUR + WARN_DUR + FIRE_DUR;

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('../../core/contracts.js').EnemySpawn} spawn
 */
export function createBitflipEnemy(ctx, spawn) {
  const { THREE, scene } = ctx;
  const pos = spawn.position.clone();

  const group = new THREE.Group();
  group.position.copy(pos);

  // Machined gunmetal ceramic ESD collar flush with the deck
  const collarGeo = new THREE.TorusGeometry(0.98, 0.085, 10, 28);
  collarGeo.rotateX(Math.PI / 2);
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    metalness: 0.72,
    roughness: 0.36,
  });
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.position.y = 0.05;

  // 4 copper arc-gap electrodes pointing inward toward the discharge center
  const elecGeo = new THREE.BoxGeometry(0.24, 0.09, 0.08);
  const elecMat = new THREE.MeshStandardMaterial({
    color: 0xc9773a,
    metalness: 0.92,
    roughness: 0.25,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const e = new THREE.Mesh(elecGeo, elecMat);
    e.position.set(Math.cos(a) * 0.84, 0.09, Math.sin(a) * 0.84);
    e.rotation.y = -a;
    group.add(e);
  }

  // Diegetic ionization indicator ring (cool blue idle -> amber charge -> white-cyan fire)
  const ringGeo = new THREE.TorusGeometry(0.76, 0.032, 8, 28);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x60d8ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.065;

  // Double-layer high-voltage plasma arc column (razor white core + translucent cyan corona)
  const coreBeamGeo = new THREE.CylinderGeometry(0.18, 0.22, 14, 12, 1, true);
  const coreBeamMat = new THREE.MeshBasicMaterial({
    color: 0xeefaff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreBeam = new THREE.Mesh(coreBeamGeo, coreBeamMat);
  coreBeam.position.y = 7;
  coreBeam.visible = false;

  const haloBeamGeo = new THREE.CylinderGeometry(0.68, 0.78, 14, 18, 1, true);
  const haloBeamMat = new THREE.MeshBasicMaterial({
    color: 0x38b6ff,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloBeam = new THREE.Mesh(haloBeamGeo, haloBeamMat);
  haloBeam.position.y = 7;
  haloBeam.visible = false;

  group.add(collar, ring, coreBeam, haloBeam);
  scene.add(group);

  let timer = Math.random() * 1.5;

  /**
   * @param {number} dt
   * @param {import('three').Vector3} playerPos
   * @returns {{ triggered: boolean }}
   */
  function update(dt, playerPos) {
    timer = (timer + dt) % CYCLE;

    if (timer < IDLE_DUR) {
      coreBeam.visible = false;
      haloBeam.visible = false;
      ringMat.color.setHex(0x60d8ff);
      ringMat.emissive.setHex(0x2898d8);
      ringMat.emissiveIntensity = 0.75 + Math.sin(timer * 4.5) * 0.25;
      ring.scale.setScalar(1);
      return { triggered: false };
    }

    if (timer < IDLE_DUR + WARN_DUR) {
      coreBeam.visible = false;
      haloBeam.visible = false;
      const charge = (timer - IDLE_DUR) / WARN_DUR;
      const pulse = Math.sin(timer * (14 + charge * 26)) > 0;
      ringMat.color.setHex(pulse ? 0xffe6a0 : 0xff9a24);
      ringMat.emissive.setHex(pulse ? 0xffc84a : 0xff6e18);
      ringMat.emissiveIntensity = pulse ? 2.4 + charge : 0.9;
      ring.scale.setScalar(1 - charge * 0.14 + (pulse ? 0.06 : 0));
      return { triggered: false };
    }

    // Firing high-voltage white-cyan ESD arc
    const jitter = 0.85 + Math.random() * 0.35;
    coreBeam.visible = true;
    haloBeam.visible = true;
    coreBeam.scale.set(jitter, 1, jitter);
    haloBeam.scale.set(0.95 + Math.random() * 0.18, 1, 0.95 + Math.random() * 0.18);
    coreBeam.rotation.y += dt * 16;
    haloBeam.rotation.y -= dt * 8;
    haloBeamMat.opacity = 0.26 + Math.random() * 0.18;

    ringMat.color.setHex(0xd8f6ff);
    ringMat.emissive.setHex(0x60d8ff);
    ringMat.emissiveIntensity = 3.0;
    ring.scale.setScalar(1.06);

    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const inBeam =
      dx * dx + dz * dz <= 1.05 * 1.05 &&
      playerPos.y >= pos.y - 0.5 &&
      playerPos.y <= pos.y + 14;

    return { triggered: inBeam };
  }

  function reset() {
    timer = 0;
    coreBeam.visible = false;
    haloBeam.visible = false;
  }

  function dispose() {
    scene.remove(group);
    collarGeo.dispose();
    collarMat.dispose();
    elecGeo.dispose();
    elecMat.dispose();
    ringGeo.dispose();
    ringMat.dispose();
    coreBeamGeo.dispose();
    coreBeamMat.dispose();
    haloBeamGeo.dispose();
    haloBeamMat.dispose();
  }

  return {
    type: 'bitflip',
    update,
    reset,
    dispose,
  };
}
