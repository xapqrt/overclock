/**
 * Lightweight pooled 3D world VFX: landing dust puffs, ground pound shockwave rings,
 * dash sparks, token bursts, and bug stomp bursts. Zero runtime geometry/material churn.
 */

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 */
export function createVFX(ctx) {
  const { THREE, scene } = ctx;
  const group = new THREE.Group();
  scene.add(group);

  const PARTICLE_POOL = 48;
  const pGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const pMatDust = new THREE.MeshBasicMaterial({ color: 0xe9e6dc, transparent: true, opacity: 0.75 });
  const pMatGold = new THREE.MeshBasicMaterial({ color: 0xd8ae4e, transparent: true, opacity: 0.9 });
  const pMatCopper = new THREE.MeshBasicMaterial({ color: 0xc9773a, transparent: true, opacity: 0.9 });
  const pMatCyan = new THREE.MeshBasicMaterial({ color: 0x4ef2ff, transparent: true, opacity: 0.85 });

  /** @type {{ mesh: any, vx: number, vy: number, vz: number, life: number, maxLife: number }[]} */
  const particles = [];
  let pCursor = 0;

  for (let i = 0; i < PARTICLE_POOL; i++) {
    const mesh = new THREE.Mesh(pGeo, pMatDust);
    mesh.visible = false;
    group.add(mesh);
    particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.3 });
  }

  // Shockwave ring pool for ground pound
  const RING_POOL = 4;
  const rGeo = new THREE.RingGeometry(0.35, 0.55, 24);
  rGeo.rotateX(-Math.PI / 2);
  const rMat = new THREE.MeshBasicMaterial({
    color: 0xe9e6dc,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
  });
  /** @type {{ mesh: any, life: number, maxLife: number }[]} */
  const rings = [];
  let rCursor = 0;
  for (let i = 0; i < RING_POOL; i++) {
    const mesh = new THREE.Mesh(rGeo, rMat);
    mesh.visible = false;
    group.add(mesh);
    rings.push({ mesh, life: 0, maxLife: 0.3 });
  }

  function spawnParticles(pos, count, mat, speed = 3.5, upSpeed = 2.0, life = 0.28) {
    for (let i = 0; i < count; i++) {
      const p = particles[pCursor];
      pCursor = (pCursor + 1) % PARTICLE_POOL;
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.7);
      p.mesh.material = mat;
      p.mesh.position.set(pos.x, pos.y, pos.z);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
      p.vx = Math.cos(a) * spd;
      p.vy = upSpeed * (0.4 + Math.random() * 0.8);
      p.vz = Math.sin(a) * spd;
      p.life = life;
      p.maxLife = life;
    }
  }

  // round W: the puff matches the surface: dusty INTAKE steel kicks up the most, board a little, a clean die almost none
  const LAND_DUST = { alu: [10, 0.28], pcb: [6, 0.24], silicon: [2, 0.14] };
  function emitLandingDust(pos, surface = 'pcb') {
    const [n, life] = LAND_DUST[surface] || LAND_DUST.pcb;
    spawnParticles({ x: pos.x, y: pos.y - 0.55, z: pos.z }, n, pMatDust, 3.2, 1.4, life);
  }

  function emitPound(pos) {
    spawnParticles({ x: pos.x, y: pos.y - 0.52, z: pos.z }, 14, pMatCopper, 6.2, 2.8, 0.34);
    const r = rings[rCursor];
    rCursor = (rCursor + 1) % RING_POOL;
    r.mesh.position.set(pos.x, pos.y - 0.54, pos.z);
    r.mesh.scale.setScalar(0.5);
    r.mesh.visible = true;
    r.life = 0.28;
    r.maxLife = 0.28;
  }

  function emitDash(pos) {
    spawnParticles({ x: pos.x, y: pos.y, z: pos.z }, 8, pMatCyan, 4.0, 1.0, 0.22);
  }

  function emitToken(pos) {
    spawnParticles(pos, 10, pMatGold, 4.2, 3.2, 0.32);
  }

  function emitStomp(pos) {
    spawnParticles(pos, 10, pMatCopper, 4.5, 3.4, 0.3);
  }

  function emitCooler(pos) {
    spawnParticles(pos, 12, pMatCyan, 3.8, 2.6, 0.34);
    const r = rings[rCursor];
    rCursor = (rCursor + 1) % RING_POOL;
    r.mesh.position.set(pos.x, pos.y - 0.35, pos.z);
    r.mesh.scale.setScalar(0.35);
    r.mesh.visible = true;
    r.life = 0.28;
    r.maxLife = 0.28;
  }

  function emitCheckpoint(pos) {
    spawnParticles({ x: pos.x, y: pos.y - 0.25, z: pos.z }, 10, pMatGold, 3.4, 3.0, 0.36);
    const r = rings[rCursor];
    rCursor = (rCursor + 1) % RING_POOL;
    r.mesh.position.set(pos.x, pos.y - 0.4, pos.z);
    r.mesh.scale.setScalar(0.4);
    r.mesh.visible = true;
    r.life = 0.34;
    r.maxLife = 0.34;
  }

  function update(dt) {
    for (let i = 0; i < PARTICLE_POOL; i++) {
      const p = particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const s = Math.max(0.05, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }

    for (let i = 0; i < RING_POOL; i++) {
      const r = rings[i];
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.6 + prog * 5.2);
    }
  }

  function dispose() {
    scene.remove(group);
    pGeo.dispose();
    pMatDust.dispose();
    pMatGold.dispose();
    pMatCopper.dispose();
    pMatCyan.dispose();
    rGeo.dispose();
    rMat.dispose();
  }

  return {
    emitLandingDust,
    emitPound,
    emitDash,
    emitToken,
    emitStomp,
    emitCooler,
    emitCheckpoint,
    update,
    dispose,
  };
}
