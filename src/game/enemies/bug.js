/**
 * Crawling 'bug' enemy: sleek macro IC-pin fault mite that patrols waypoints or wanders,
 * chases player in range, deals knockback + heat on side contact, and is destroyed by
 * Mario stomp or ground pound.
 */
import { createSpatialSource } from '../../audio/spatial.js';

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('../../core/contracts.js').EnemySpawn} spawn
 * @param {() => ({ audioCtx: AudioContext, destination: AudioNode } | null)} [getSpatialBus]
 */
export function createBugEnemy(ctx, spawn, getSpatialBus) {
  const { THREE, RAPIER, world, scene } = ctx;

  const group = new THREE.Group();
  const basePos = spawn.position.clone();
  group.position.copy(basePos);

  const geos = [];
  const mats = [];
  const trackGeo = (g) => { geos.push(g); return g; };
  const trackMat = (m) => { mats.push(m); return m; };

  // Matte black epoxy IC carapace (beveled octo-shell)
  const epoxyMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.42,
    metalness: 0.35,
  }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x8a929e,
    roughness: 0.28,
    metalness: 0.9,
  }));
  const copperMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xb8733c,
    roughness: 0.32,
    metalness: 0.88,
  }));
  const visorMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x3b0908,
    emissive: 0xff3224,
    emissiveIntensity: 2.6,
    roughness: 0.2,
  }));

  const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.22, 0.72)), epoxyMat);
  body.position.y = 0.26;
  const carapace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.11, 0.50)), epoxyMat);
  carapace.position.set(0, 0.38, -0.04);
  // Heat-vent copper ridges across top carapace
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.035, 0.045));
  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(ribGeo, copperMat);
    rib.position.set(0, 0.43, -0.17 + i * 0.13);
    group.add(rib);
  }
  // Thin crimson thermal-fault visor slit recessed across front edge
  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.045, 0.04)), visorMat);
  visor.position.set(0, 0.28, 0.36);

  // Subtle amber tail pin-1 fault beacon
  const tailLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.04, 0.06)), visorMat);
  tailLed.position.set(0, 0.32, -0.35);

  group.add(body, carapace, visor, tailLed);

  // 6 angled gull-wing SMD IC-pin legs (left & right alternating skitter groups)
  const legSegGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.04, 0.055));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.22, 0.055));
  const legGroups = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  const zOffsets = [0.22, 0.0, -0.22];
  for (let r = 0; r < 3; r++) {
    const row = legGroups[r];
    row.position.set(0, 0.22, zOffsets[r]);
    for (const side of [-1, 1]) {
      const upper = new THREE.Mesh(legSegGeo, trimMat);
      upper.position.set(side * 0.34, 0.03, 0);
      upper.rotation.z = side * -0.22;
      const lower = new THREE.Mesh(footGeo, trimMat);
      lower.position.set(side * 0.46, -0.10, 0);
      lower.rotation.z = side * 0.18;
      row.add(upper, lower);
    }
    group.add(row);
  }

  scene.add(group);

  const waypoints = Array.isArray(spawn.patrol) && spawn.patrol.length >= 2
    ? spawn.patrol.map((p) => p.clone())
    : null;
  let wpIndex = 0;
  let wanderAngle = Math.random() * Math.PI * 2;
  let alive = true;
  let deathTimer = 0;

  const pos = basePos.clone();
  const target = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  /** @type {ReturnType<typeof createSpatialSource> | null} */
  let spatialAudio = null;

  function ensureSpatialAudio() {
    if (spatialAudio || !alive || !getSpatialBus) return;
    const bus = getSpatialBus();
    if (!bus || !bus.audioCtx) return;
    spatialAudio = createSpatialSource(bus.audioCtx, 'bug', bus.destination);
    spatialAudio.setPosition(pos);
    spatialAudio.setParam(0.45);
  }

  function disposeSpatialAudio() {
    if (spatialAudio) {
      spatialAudio.dispose();
      spatialAudio = null;
    }
  }

  /**
   * @param {number} dt
   * @param {number} t
   * @param {import('three').Vector3} playerPos
   * @param {import('three').Vector3} playerVel
   * @param {any} playerCollider
   * @param {boolean} canHurt
   * @returns {{ stomped: boolean, hit: boolean, knockback: import('three').Vector3 | null }}
   */
  function update(dt, t, playerPos, playerVel, playerCollider, canHurt, canChase = true) {
    if (!alive) {
      if (deathTimer > 0) {
        deathTimer -= dt;
        const s = Math.max(0.01, deathTimer / 0.22);
        group.scale.set(1.4 - s * 0.4, s * 0.35, 1.4 - s * 0.4);
        if (deathTimer <= 0) group.visible = false;
      }
      return { stomped: false, hit: false, knockback: null };
    }

    const dxP = playerPos.x - pos.x;
    const dzP = playerPos.z - pos.z;
    const dyP = Math.abs(playerPos.y - pos.y);
    const distXZSq = dxP * dxP + dzP * dzP;

    let speed = 2.6;
    const chasing = canChase && distXZSq < 7.2 * 7.2 && dyP < 3.5;
    if (chasing) {
      target.copy(playerPos);
      speed = 4.4;
    } else if (waypoints) {
      target.copy(waypoints[wpIndex]);
      const dtx = target.x - pos.x;
      const dtz = target.z - pos.z;
      if (dtx * dtx + dtz * dtz < 0.35 * 0.35) {
        wpIndex = (wpIndex + 1) % waypoints.length;
      }
    } else {
      wanderAngle += dt * 0.85;
      target.set(
        basePos.x + Math.cos(wanderAngle) * 2.8,
        basePos.y,
        basePos.z + Math.sin(wanderAngle) * 2.8,
      );
    }

    dir.set(target.x - pos.x, 0, target.z - pos.z);
    const len = dir.length();
    let hitFloor = null;
    if (len > 0.05) {
      dir.divideScalar(len);
      const nx = pos.x + dir.x * speed * dt;
      const nz = pos.z + dir.z * speed * dt;
      group.rotation.y = Math.atan2(dir.x, dir.z);
      // one reused ray per bug instead of a new RAPIER.Ray every frame (review A, 14)
      ray.origin.x = nx;
      ray.origin.y = pos.y + 0.65;
      ray.origin.z = nz;
      hitFloor = world.castRay(ray, 1.8, true, undefined, undefined, playerCollider);
      // Review E, 2: a chasing bug stays on its own surface: no stepping off an edge (no floor) or into a wall or
      // a taller part (the floor jumps by more than 0.35 m, or the ray starts inside a collider)
      const step = hitFloor ? Math.abs(pos.y + 0.65 - hitFloor.timeOfImpact - pos.y) : Infinity;
      if (!chasing || step <= 0.35) {
        pos.x = nx;
        pos.z = nz;
      } else {
        hitFloor = null;
      }
    }
    if (!hitFloor) {
      ray.origin.x = pos.x;
      ray.origin.y = pos.y + 0.65;
      ray.origin.z = pos.z;
      hitFloor = world.castRay(ray, 1.8, true, undefined, undefined, playerCollider);
    }
    if (hitFloor) {
      const groundY = pos.y + 0.65 - hitFloor.timeOfImpact;
      pos.y += (groundY - pos.y) * Math.min(1, dt * 15);
    }

    group.position.copy(pos);
    const freq = chasing ? 28 : 18;
    legGroups[0].rotation.z = Math.sin(t * freq) * 0.16;
    legGroups[1].rotation.z = -Math.sin(t * freq) * 0.16;
    legGroups[2].rotation.z = Math.sin(t * freq) * 0.16;
    visorMat.emissiveIntensity = chasing ? 3.2 + Math.sin(t * 16) * 0.7 : 2.1;

    ensureSpatialAudio();
    if (spatialAudio) {
      spatialAudio.setPosition(pos);
      spatialAudio.setParam(chasing ? 0.95 : 0.45);
    }

    const playerFeetY = playerPos.y - 0.62;
    const horizDistSq = (playerPos.x - pos.x) ** 2 + (playerPos.z - pos.z) ** 2;

    if (horizDistSq < 0.88 * 0.88 && playerFeetY >= pos.y + 0.05 && playerFeetY <= pos.y + 0.95 && playerVel.y < -0.5) {
      kill();
      return { stomped: true, hit: false, knockback: null };
    }

    if (canHurt && horizDistSq < 0.82 * 0.82 && Math.abs(playerPos.y - (pos.y + 0.35)) < 0.9) {
      const kb = new THREE.Vector3(playerPos.x - pos.x, 0, playerPos.z - pos.z);
      if (kb.lengthSq() < 0.001) kb.set(0, 0, 1);
      kb.normalize().multiplyScalar(10.5);
      kb.y = 5.5;
      return { stomped: false, hit: true, knockback: kb };
    }

    return { stomped: false, hit: false, knockback: null };
  }

  function kill() {
    if (!alive) return;
    alive = false;
    deathTimer = 0.22;
    disposeSpatialAudio();
  }

  function tryPoundKill(poundPos, radius) {
    if (!alive) return false;
    if (pos.distanceToSquared(poundPos) <= radius * radius) {
      kill();
      return true;
    }
    return false;
  }

  function reset() {
    disposeSpatialAudio();
    alive = true;
    deathTimer = 0;
    wpIndex = 0;
    pos.copy(basePos);
    group.position.copy(basePos);
    group.scale.set(1, 1, 1);
    group.visible = true;
  }

  function dispose() {
    disposeSpatialAudio();
    scene.remove(group);
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }

  return {
    type: 'bug',
    update,
    tryPoundKill,
    reset,
    dispose,
    get alive() {
      return alive;
    },
  };
}
