/**
 * Memory-leak 'leak' goo puddle: slowly expands, slows player and adds heat on contact.
 */

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('../../core/contracts.js').EnemySpawn} spawn
 */
export function createLeakEnemy(ctx, spawn) {
  const { THREE, scene } = ctx;
  const pos = spawn.position.clone();

  const group = new THREE.Group();
  group.position.set(pos.x, pos.y + 0.03, pos.z);

  const puddleGeo = new THREE.CylinderGeometry(1, 1.05, 0.06, 20);
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x9922ff,
    emissive: 0xcc00ff,
    emissiveIntensity: 1.35,
    transparent: true,
    opacity: 0.78,
    roughness: 0.25,
  });
  const puddle = new THREE.Mesh(puddleGeo, puddleMat);

  const coreGeo = new THREE.TorusGeometry(0.65, 0.04, 6, 20);
  coreGeo.rotateX(Math.PI / 2);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff66ff,
    emissive: 0xff44ee,
    emissiveIntensity: 1.9,
  });
  const ring = new THREE.Mesh(coreGeo, coreMat);
  ring.position.y = 0.03;

  group.add(puddle, ring);
  scene.add(group);

  const minRadius = 0.85;
  const maxRadius = 2.75;
  let age = 0;
  let currentRadius = minRadius;

  /**
   * @param {number} dt
   * @param {number} t
   * @param {import('three').Vector3} playerPos
   * @returns {{ inLeak: boolean }}
   */
  function update(dt, t, playerPos) {
    age += dt;
    // Grow slowly up to maxRadius, with gentle organic pulse
    const baseGrow = Math.min(maxRadius, minRadius + age * 0.14);
    currentRadius = baseGrow + Math.sin(t * 2.4) * 0.07;

    puddle.scale.set(currentRadius, 1, currentRadius);
    ring.scale.set(currentRadius * 0.95, currentRadius * 0.95, 1);
    ring.rotation.z += dt * 0.9;

    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const playerFeetY = playerPos.y - 0.62;
    const inLeak = dx * dx + dz * dz <= currentRadius * currentRadius && Math.abs(playerFeetY - pos.y) < 0.85;
    return { inLeak };
  }

  function reset() {
    age = 0;
    currentRadius = minRadius;
  }

  function dispose() {
    scene.remove(group);
    puddleGeo.dispose();
    puddleMat.dispose();
    coreGeo.dispose();
    coreMat.dispose();
  }

  return {
    type: 'leak',
    update,
    reset,
    dispose,
  };
}
