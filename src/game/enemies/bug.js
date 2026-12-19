/**
 * Crawling 'bug' enemy: patrols waypoints or wanders, chases player in range,
 * deals knockback + heat on side contact, and is destroyed by Mario stomp or ground pound.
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

  const bodyGeo = new THREE.BoxGeometry(0.62, 0.34, 0.78);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e2430,
    emissive: 0x440814,
    emissiveIntensity: 0.7,
    roughness: 0.35,
    metalness: 0.65,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.24;

  const eyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xff3b5c,
    emissive: 0xff1e42,
    emissiveIntensity: 2.2,
  });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.15, 0.3, 0.38);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.15, 0.3, 0.38);

  const legGeo = new THREE.BoxGeometry(0.9, 0.06, 0.08);
  const legMat = new THREE.MeshStandardMaterial({
    color: 0xff4d6d,
    emissive: 0xaa1133,
    emissiveIntensity: 0.8,
  });
  const legs1 = new THREE.Mesh(legGeo, legMat);
  legs1.position.set(0, 0.14, 0.18);
  const legs2 = new THREE.Mesh(legGeo, legMat);
  legs2.position.set(0, 0.14, -0.18);

  group.add(body, eyeL, eyeR, legs1, legs2);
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
  function update(dt, t, playerPos, playerVel, playerCollider, canHurt) {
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
    if (distXZSq < 7.2 * 7.2 && dyP < 3.5) {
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
    if (len > 0.05) {
      dir.divideScalar(len);
      pos.x += dir.x * speed * dt;
      pos.z += dir.z * speed * dt;
      group.rotation.y = Math.atan2(dir.x, dir.z);
    }

    // Snap bug gently to local floor surface via short downward raycast
    const ray = new RAPIER.Ray({ x: pos.x, y: pos.y + 0.65, z: pos.z }, { x: 0, y: -1, z: 0 });
    const hitFloor = world.castRay(ray, 1.8, true, undefined, undefined, playerCollider);
    if (hitFloor) {
      const groundY = pos.y + 0.65 - hitFloor.timeOfImpact;
      pos.y += (groundY - pos.y) * Math.min(1, dt * 15);
    }

    group.position.copy(pos);
    legs1.rotation.z = Math.sin(t * 20) * 0.18;
    legs2.rotation.z = -Math.sin(t * 20) * 0.18;

    ensureSpatialAudio();
    if (spatialAudio) {
      spatialAudio.setPosition(pos);
      spatialAudio.setParam(distXZSq < 7.2 * 7.2 && dyP < 3.5 ? 0.95 : 0.45);
    }

    // Collision check with player (capsule feet roughly playerPos.y - 0.62)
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

  /**
   * @param {import('three').Vector3} poundPos
   * @param {number} radius
   */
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
    bodyGeo.dispose();
    bodyMat.dispose();
    eyeGeo.dispose();
    eyeMat.dispose();
    legGeo.dispose();
    legMat.dispose();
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
