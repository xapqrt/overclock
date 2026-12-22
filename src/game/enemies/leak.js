/**
 * Thermal-fault 'leak' hazard: expanding dark glossy flux / dielectric spill
 * with a blistered copper-amber meniscus ring. Slows the drone and ramps heat on contact.
 */

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('../../core/contracts.js').EnemySpawn} spawn
 */
export function createLeakEnemy(ctx, spawn) {
  const { THREE, scene } = ctx;
  const pos = spawn.position.clone();

  const group = new THREE.Group();
  group.position.set(pos.x, pos.y + 0.02 + (spawn.lift ?? 0), pos.z);

  // Dark glossy spilled flux / ionized thermal oil slick (real hardware look)
  const puddleGeo = new THREE.CylinderGeometry(1, 1.03, 0.045, 28);
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e0f06,
    emissive: 0x5c1804,
    emissiveIntensity: 0.72,
    metalness: 0.45,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    iridescence: 0.75,
    iridescenceIOR: 1.45,
    iridescenceThicknessMinimum: 180,
    iridescenceThicknessMaximum: 520,
    transparent: true,
    opacity: 0.90,
  });
  const puddle = new THREE.Mesh(puddleGeo, puddleMat);

  // Crisp glowing copper-amber thermal meniscus rim (clear gameplay boundary)
  const coreGeo = new THREE.TorusGeometry(0.98, 0.032, 8, 32);
  coreGeo.rotateX(Math.PI / 2);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff8a24,
    emissive: 0xff5518,
    emissiveIntensity: 1.85,
    roughness: 0.25,
    metalness: 0.4,
  });
  const ring = new THREE.Mesh(coreGeo, coreMat);
  ring.position.y = 0.028;

  // Inner subtle concentric hot-spot ring
  const innerGeo = new THREE.TorusGeometry(0.46, 0.02, 6, 24);
  innerGeo.rotateX(Math.PI / 2);
  const innerRing = new THREE.Mesh(innerGeo, coreMat);
  innerRing.position.y = 0.03;

  // Blistered solder/flux droplets bubbling around the hot core
  const blisterGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const blisterMat = new THREE.MeshStandardMaterial({
    color: 0xc29248,
    emissive: 0xff4c12,
    emissiveIntensity: 0.6,
    metalness: 0.85,
    roughness: 0.22,
  });
  const blisters = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const bMesh = new THREE.Mesh(blisterGeo, blisterMat);
    const r = 0.28 + (i % 2) * 0.26;
    bMesh.position.set(Math.cos(a) * r, 0.025, Math.sin(a) * r);
    bMesh.scale.set(1, 0.48, 1);
    group.add(bMesh);
    blisters.push({ mesh: bMesh, phase: i * 1.15, baseR: r, angle: a });
  }

  group.add(puddle, ring, innerRing);
  scene.add(group);

  const minRadius = 0.85;
  // round P: a level can cap the spread so the slick stays on its deck instead of hanging over a gap
  const maxRadius = Math.max(minRadius, spawn.maxRadius ?? 2.75);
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
    const baseGrow = Math.min(maxRadius, minRadius + age * 0.14);
    currentRadius = baseGrow + Math.sin(t * 2.4) * 0.06;

    puddle.scale.set(currentRadius, 1, currentRadius);
    ring.scale.set(currentRadius, 1, currentRadius);
    innerRing.scale.set(currentRadius * 0.85, 1, currentRadius * 0.85);
    innerRing.rotation.z = t * 0.6;
    coreMat.emissiveIntensity = 1.45 + Math.sin(t * 4.2) * 0.45;
    puddleMat.emissiveIntensity = 0.58 + Math.sin(t * 3.1) * 0.2;

    for (let i = 0; i < blisters.length; i++) {
      const bl = blisters[i];
      const pulse = 0.32 + Math.abs(Math.sin(t * 2.8 + bl.phase)) * 0.68;
      bl.mesh.position.x = Math.cos(bl.angle) * bl.baseR * currentRadius;
      bl.mesh.position.z = Math.sin(bl.angle) * bl.baseR * currentRadius;
      bl.mesh.scale.set(0.85 + pulse * 0.25, 0.3 + pulse * 0.55, 0.85 + pulse * 0.25);
    }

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
    innerGeo.dispose();
    coreMat.dispose();
    blisterGeo.dispose();
    blisterMat.dispose();
  }

  return {
    type: 'leak',
    update,
    reset,
    dispose,
  };
}
