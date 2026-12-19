/**
 * Enemy orchestrator: spawns and updates bug, leak, and bitflip enemies.
 */
import { createBugEnemy } from './bug.js';
import { createLeakEnemy } from './leak.js';
import { createBitflipEnemy } from './bitflip.js';

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('../../core/contracts.js').EnemySpawn[]} spawns
 * @param {() => ({ audioCtx: AudioContext, destination: AudioNode } | null)} [getSpatialBus]
 */
export function createEnemyManager(ctx, spawns = [], getSpatialBus) {
  const { bus } = ctx;
  const bugs = [];
  const leaks = [];
  const bitflips = [];

  for (let i = 0; i < spawns.length; i++) {
    const sp = spawns[i];
    if (sp.type === 'bug') bugs.push(createBugEnemy(ctx, sp, getSpatialBus));
    else if (sp.type === 'leak') leaks.push(createLeakEnemy(ctx, sp));
    else if (sp.type === 'bitflip') bitflips.push(createBitflipEnemy(ctx, sp));
  }

  let hurtCooldown = 0;
  let bitflipCooldown = 0;
  let pendingPoundKillCount = 0;

  const unsubPound = bus.on('pound', (poundPos) => {
    if (!poundPos) return;
    for (let i = 0; i < bugs.length; i++) {
      if (bugs[i].tryPoundKill(poundPos, 3.2)) {
        pendingPoundKillCount++;
      }
    }
  });

  /**
   * @param {number} dt
   * @param {number} t
   * @param {import('three').Vector3} playerPos
   * @param {import('three').Vector3} playerVel
   * @param {any} playerCollider
   */
  function update(dt, t, playerPos, playerVel, playerCollider) {
    if (hurtCooldown > 0) hurtCooldown = Math.max(0, hurtCooldown - dt);
    if (bitflipCooldown > 0) bitflipCooldown = Math.max(0, bitflipCooldown - dt);

    let stomped = pendingPoundKillCount > 0;
    let bounceFromStomp = false;
    pendingPoundKillCount = 0;

    let hit = false;
    let knockback = null;
    for (let i = 0; i < bugs.length; i++) {
      const res = bugs[i].update(dt, t, playerPos, playerVel, playerCollider, hurtCooldown <= 0);
      if (res.stomped) {
        stomped = true;
        bounceFromStomp = true;
      }
      if (res.hit && !hit) {
        hit = true;
        knockback = res.knockback;
        hurtCooldown = 0.65;
      }
    }

    let inLeak = false;
    for (let i = 0; i < leaks.length; i++) {
      const res = leaks[i].update(dt, t, playerPos);
      if (res.inLeak) inLeak = true;
    }

    let bitflipped = false;
    for (let i = 0; i < bitflips.length; i++) {
      const res = bitflips[i].update(dt, playerPos);
      if (res.triggered && bitflipCooldown <= 0) {
        bitflipped = true;
        bitflipCooldown = 2.2;
      }
    }

    return {
      stomped,
      bounceFromStomp,
      hit,
      knockback,
      slowFactor: inLeak ? 0.5 : 1,
      leakHeatRate: inLeak ? 7.5 : 0,
      bitflipped,
    };
  }

  function reset() {
    hurtCooldown = 0;
    bitflipCooldown = 0;
    pendingPoundKillCount = 0;
    for (let i = 0; i < bugs.length; i++) bugs[i].reset();
    for (let i = 0; i < leaks.length; i++) leaks[i].reset();
    for (let i = 0; i < bitflips.length; i++) bitflips[i].reset();
  }

  function dispose() {
    unsubPound();
    for (let i = 0; i < bugs.length; i++) bugs[i].dispose();
    for (let i = 0; i < leaks.length; i++) leaks[i].dispose();
    for (let i = 0; i < bitflips.length; i++) bitflips[i].dispose();
  }

  return {
    update,
    reset,
    dispose,
  };
}
