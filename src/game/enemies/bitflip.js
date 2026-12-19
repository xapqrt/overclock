/**
 * Cosmic ray 'bitflip' hazard: warns with flashing ring, then fires a vertical beam
 * that inverts player controls for 2 seconds on contact.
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

  const ringGeo = new THREE.TorusGeometry(0.95, 0.06, 8, 24);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00c8ff,
    emissiveIntensity: 1.0,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.06;

  const beamGeo = new THREE.CylinderGeometry(0.85, 0.85, 14, 16, 1, true);
  const beamMat = new THREE.MeshStandardMaterial({
    color: 0xff2ef5,
    emissive: 0xff00dd,
    emissiveIntensity: 2.5,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 7;
  beam.visible = false;

  group.add(ring, beam);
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
      beam.visible = false;
      ringMat.color.setHex(0x00e5ff);
      ringMat.emissive.setHex(0x00aacc);
      ringMat.emissiveIntensity = 0.7 + Math.sin(timer * 4) * 0.25;
      ring.scale.setScalar(1);
      return { triggered: false };
    }

    if (timer < IDLE_DUR + WARN_DUR) {
      beam.visible = false;
      const flash = Math.sin(timer * 28) > 0;
      ringMat.color.setHex(flash ? 0xffd500 : 0xff2ef5);
      ringMat.emissive.setHex(flash ? 0xffaa00 : 0xff00aa);
      ringMat.emissiveIntensity = flash ? 2.4 : 0.8;
      const s = 1 + Math.sin(timer * 18) * 0.12;
      ring.scale.setScalar(s);
      return { triggered: false };
    }

    // Firing cosmic ray beam
    beam.visible = true;
    beam.rotation.y += dt * 10;
    ringMat.color.setHex(0xff2ef5);
    ringMat.emissive.setHex(0xff2ef5);
    ringMat.emissiveIntensity = 2.8;
    ring.scale.setScalar(1.08);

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
    beam.visible = false;
  }

  function dispose() {
    scene.remove(group);
    ringGeo.dispose();
    ringMat.dispose();
    beamGeo.dispose();
    beamMat.dispose();
  }

  return {
    type: 'bitflip',
    update,
    reset,
    dispose,
  };
}
