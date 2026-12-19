/**
 * First-person Mario-style KinematicCharacterController tuned to DESIGN.md Section 5.
 */

const CAPSULE_HALF_HEIGHT = 0.34;
const CAPSULE_RADIUS = 0.28;
const EYE_OFFSET_Y = 0.46;
const GRAVITY = -24;

const JUMP_V1 = 10.6;
const JUMP_V2 = JUMP_V1 * Math.sqrt(0.85); // 85% of first jump height
const DASH_SPEED = 5.0 / 0.16; // ~5 m over 0.16 s

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {ReturnType<import('./input.js').createInput>} input
 * @param {ReturnType<import('../audio/sfx.js').createAudio>} sfx
 */
export function createPlayerController(ctx, input, sfx) {
  const { THREE, RAPIER, world, camera, bus } = ctx;

  const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 2, 0);
  const rigidBody = world.createRigidBody(bodyDesc);
  const colliderDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS);
  const collider = world.createCollider(colliderDesc, rigidBody);

  const controller = world.createCharacterController(0.02);
  controller.enableAutostep(0.36, 0.2, true);
  controller.enableSnapToGround(0.24);
  controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((58 * Math.PI) / 180);
  controller.setSlideEnabled(true);

  const pos = new THREE.Vector3(0, 2, 0);
  const vel = new THREE.Vector3(0, 0, 0);
  const wishDir = new THREE.Vector3();
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const wallNormal = new THREE.Vector3();
  const dashDir = new THREE.Vector3();

  let yaw = 0;
  let pitch = 0;
  let grounded = false;
  let wasGrounded = false;
  let coyoteTimer = 0;
  let wallContactTimer = 0;
  let wallJumpLockTimer = 0;
  let jumpCutApplied = false;

  let airJumpsLeft = 1;
  let maxAirJumps = 1;

  let dashTimer = 0;
  let dashBlur = 0;
  let dashCooldown = 0;
  let dashCooldownMax = 0.9;

  let groundPounding = false;
  let poundHangTimer = 0;
  let bitflipTimer = 0;

  // Settings
  let sensitivity = 1.0;
  let invertY = false;
  let baseFov = 75;
  let screenShakeEnabled = true;

  // Moving platform tracking
  /** @type {any} */
  let groundBody = null;
  const platformRot = new THREE.Quaternion();
  const nextPlatformRot = new THREE.Quaternion();
  const deltaPlatformRot = new THREE.Quaternion();
  const relPlatformPos = new THREE.Vector3();
  const platformCarry = new THREE.Vector3();
  const platformVel = new THREE.Vector3();
  // Air carry: after jumping / stepping off a kinematic platform the player keeps riding the platform's horizontal
  // frame (translation + rotation) while it is still under them, so a jump on a spinning or sliding platform lands
  // back where it took off (Mario Galaxy style). Once the platform is no longer below, its point velocity is
  // converted into ordinary momentum.
  /** @type {any} */
  let airBody = null;
  let airTimer = 0;
  const AIR_CARRY_MAX = 2.2;
  const AIR_CARRY_PROBE = 9;
  const releaseVel = new THREE.Vector3();
  let lastDt = 1 / 60;

  // Camera FX state
  let bobPhase = 0;
  let landDip = 0;
  let landDipVel = 0;
  let fovKick = 0;
  let currentRoll = 0;
  let shakeAmp = 0;
  let shakeTime = 0;
  let shakeDur = 0.25;

  const rayDirs = [
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ];

  // Rapier's KinematicCharacterController cannot resolve contacts against kinematic bodies: it never nudges the
  // capsule out of the offset skin, so after ~0.5 m of walking the capsule sinks 0.1 mm into the skin, every
  // shape-cast hits at toi 0 and the character is frozen (fixed and dynamic bodies are fine). Kinematic obstacles
  // are therefore presented to the controller as fixed bodies for the duration of computeColliderMovement only.
  const KIN_POS = RAPIER.RigidBodyType.KinematicPositionBased;
  const KIN_VEL = RAPIER.RigidBodyType.KinematicVelocityBased;
  const pinnedBodies = [];
  const pinnedTypes = [];
  const pinnedLin = [];
  const pinnedAng = [];
  const pinCenter = { x: 0, y: 0, z: 0 };
  const pinHalf = { x: 0, y: 0, z: 0 };

  function collectPinned(c) {
    const b = c.parent?.();
    if (!b || b.handle === rigidBody.handle) return true;
    const t = b.bodyType();
    if (t !== KIN_POS && t !== KIN_VEL) return true;
    for (let i = 0; i < pinnedBodies.length; i++) if (pinnedBodies[i].handle === b.handle) return true;
    pinnedBodies.push(b);
    pinnedTypes.push(t);
    pinnedLin.push(t === KIN_VEL ? b.linvel() : null);
    pinnedAng.push(t === KIN_VEL ? b.angvel() : null);
    return true;
  }

  function pinKinematicObstacles(dx, dy, dz) {
    const reach = 0.5; // autostep 0.36 + snap 0.24 + skin, rounded
    pinCenter.x = pos.x + dx * 0.5;
    pinCenter.y = pos.y + dy * 0.5;
    pinCenter.z = pos.z + dz * 0.5;
    pinHalf.x = CAPSULE_RADIUS + Math.abs(dx) * 0.5 + reach;
    pinHalf.y = CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS + Math.abs(dy) * 0.5 + reach;
    pinHalf.z = CAPSULE_RADIUS + Math.abs(dz) * 0.5 + reach;
    world.collidersWithAabbIntersectingAabb(pinCenter, pinHalf, collectPinned);
    for (let i = 0; i < pinnedBodies.length; i++) pinnedBodies[i].setBodyType(RAPIER.RigidBodyType.Fixed, false);
  }

  function unpinKinematicObstacles() {
    for (let i = 0; i < pinnedBodies.length; i++) {
      const b = pinnedBodies[i];
      b.setBodyType(pinnedTypes[i], true);
      if (pinnedLin[i]) {
        b.setLinvel(pinnedLin[i], true);
        b.setAngvel(pinnedAng[i], true);
      }
    }
    pinnedBodies.length = 0;
    pinnedTypes.length = 0;
    pinnedLin.length = 0;
    pinnedAng.length = 0;
  }

  function teleport(targetPos, targetYaw) {
    const tx = Number.isFinite(targetPos?.x) ? targetPos.x : pos.x;
    const ty = Number.isFinite(targetPos?.y) ? targetPos.y : pos.y;
    const tz = Number.isFinite(targetPos?.z) ? targetPos.z : pos.z;
    pos.set(tx, ty, tz);
    vel.set(0, 0, 0);
    rigidBody.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    if (typeof targetYaw === 'number' && Number.isFinite(targetYaw)) {
      yaw = targetYaw;
      pitch = 0;
    }
    grounded = false;
    wasGrounded = false;
    coyoteTimer = 0;
    wallContactTimer = 0;
    wallJumpLockTimer = 0;
    dashTimer = 0;
    dashBlur = 0;
    dashCooldown = 0;
    groundPounding = false;
    poundHangTimer = 0;
    bitflipTimer = 0;
    airJumpsLeft = maxAirJumps;
    groundBody = null;
    airBody = null;
    airTimer = 0;
    platformCarry.set(0, 0, 0);
    platformVel.set(0, 0, 0);
    landDip = 0;
    landDipVel = 0;
    fovKick = 0;
    shakeAmp = 0;
    shakeTime = 0;
    syncCamera(0, 0);
  }

  function setYaw(rad) {
    if (!Number.isFinite(rad)) return;
    yaw = rad;
    syncCamera(0, 0);
  }

  function setPitch(rad) {
    if (!Number.isFinite(rad)) return;
    pitch = Math.max(-1.48, Math.min(1.48, rad));
    syncCamera(0, 0);
  }

  function setUpgrades(upgrades) {
    maxAirJumps = upgrades.tripleJump ? 2 : 1;
    dashCooldownMax = upgrades.dash ? 0.585 : 0.9;
    if (grounded) airJumpsLeft = maxAirJumps;
  }

  function applySettings(settings) {
    sensitivity = settings.sensitivity ?? 1.0;
    invertY = Boolean(settings.invertY);
    baseFov = settings.fov ?? 75;
    screenShakeEnabled = settings.screenShake !== false;
  }

  function triggerShake(amplitude, duration = 0.25) {
    if (!screenShakeEnabled) return;
    shakeAmp = Math.max(shakeAmp, amplitude);
    shakeDur = duration;
    shakeTime = duration;
  }

  function triggerBitflip(duration = 2.0) {
    bitflipTimer = Math.max(bitflipTimer, duration);
  }

  function applyKnockback(impulse) {
    vel.x = impulse.x;
    vel.z = impulse.z;
    vel.y = Math.max(vel.y, impulse.y);
    dashTimer = 0;
    groundPounding = false;
    grounded = false;
    airBody = null;
    triggerShake(0.1, 0.22);
  }

  /**
   * Called before world.step(). A kinematic platform's pose for this step is already queued
   * (setNextKinematic*), so the player is carried along it (translation + rotation about the
   * platform origin) here: the step then moves the player's collider together with the platform and
   * the character controller never sees the platform sliding into the capsule.
   */
  /** Displacement this step of the player point riding `body` (a kinematic position body). */
  function computeCarry(body, out) {
    const t = body.translation();
    const r = body.rotation();
    const nt = body.nextTranslation();
    const nr = body.nextRotation();
    platformRot.set(r.x, r.y, r.z, r.w);
    nextPlatformRot.set(nr.x, nr.y, nr.z, nr.w);
    if (platformRot.lengthSq() < 0.0001 || nextPlatformRot.lengthSq() < 0.0001) return false;
    deltaPlatformRot.copy(nextPlatformRot.normalize()).multiply(platformRot.normalize().invert());
    relPlatformPos.set(pos.x - t.x, pos.y - t.y, pos.z - t.z).applyQuaternion(deltaPlatformRot);
    const cx = nt.x + relPlatformPos.x - pos.x;
    const cy = nt.y + relPlatformPos.y - pos.y;
    const cz = nt.z + relPlatformPos.z - pos.z;
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) return false;
    out.set(cx, cy, cz);
    return true;
  }

  function airBodyBelow(body) {
    const ray = new RAPIER.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, AIR_CARRY_PROBE, true, undefined, undefined, collider, rigidBody,
      (c) => c.parent?.()?.handle === body.handle);
    return Boolean(hit);
  }

  function releaseAirBody() {
    if (!airBody) return;
    if (airBody.bodyType() === KIN_POS && computeCarry(airBody, releaseVel)) {
      releaseVel.divideScalar(lastDt);
      vel.x += releaseVel.x;
      vel.z += releaseVel.z;
    }
    airBody = null;
    airTimer = 0;
  }

  function prePhysicsStep() {
    platformCarry.set(0, 0, 0);
    if (grounded) {
      airBody = null;
      if (!groundBody || groundBody.bodyType() !== KIN_POS) return;
      if (!computeCarry(groundBody, platformCarry)) return;
    } else {
      if (!airBody) return;
      if (airBody.bodyType() !== KIN_POS || airTimer > AIR_CARRY_MAX || dashTimer > 0 || !airBodyBelow(airBody)) {
        releaseAirBody();
        return;
      }
      if (!computeCarry(airBody, platformCarry)) return;
      platformCarry.y = 0; // vertical motion stays the player's own while airborne
    }
    pos.add(platformCarry);
    rigidBody.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
  }

  /**
   * Fixed-timestep physics update (after world.step()).
   * @param {number} dt
   * @param {{ slowFactor?: number }} [env]
   */
  function fixedUpdate(dt, env = {}) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 60;
    lastDt = safeDt;
    if (airBody) airTimer += safeDt;
    const slowFactor = Number.isFinite(env.slowFactor) ? env.slowFactor : 1;
    let hitstop = 0;
    let dashStarted = false;
    let landedDust = false;
    let poundLanded = false;

    input.tickBuffers(safeDt);
    if (bitflipTimer > 0) bitflipTimer = Math.max(0, bitflipTimer - safeDt);
    if (dashCooldown > 0) dashCooldown = Math.max(0, dashCooldown - safeDt);
    if (wallJumpLockTimer > 0) wallJumpLockTimer = Math.max(0, wallJumpLockTimer - safeDt);
    if (wallContactTimer > 0) wallContactTimer = Math.max(0, wallContactTimer - safeDt);

    // Kinematic position platforms already carried the player in prePhysicsStep; velocity-driven and
    // dynamic platforms move during the step, so their motion is added to the controller's input here.
    const platformMove = { x: 0, y: 0, z: 0 };
    if (grounded && groundBody) {
      const bType = groundBody.bodyType();
      if (bType === KIN_POS) {
        platformVel.copy(platformCarry).divideScalar(safeDt);
      } else if (bType === KIN_VEL || bType === RAPIER.RigidBodyType.Dynamic) {
        const lv = groundBody.linvel();
        if (Number.isFinite(lv.x) && Number.isFinite(lv.y) && Number.isFinite(lv.z)) {
          platformVel.set(lv.x, lv.y, lv.z);
          platformMove.x = lv.x * safeDt;
          platformMove.y = lv.y * safeDt;
          platformMove.z = lv.z * safeDt;
        }
      } else {
        platformVel.set(0, 0, 0);
      }
    } else if (!grounded && wasGrounded) {
      if (!airBody) {
        vel.x += platformVel.x;
        vel.z += platformVel.z;
      }
      platformVel.set(0, 0, 0);
    } else {
      platformVel.set(0, 0, 0);
    }

    const inverted = bitflipTimer > 0;
    const { forward, right } = input.getMoveAxes(inverted);
    forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));

    wishDir.set(0, 0, 0)
      .addScaledVector(forwardVec, forward)
      .addScaledVector(rightVec, right);
    if (wishDir.lengthSq() > 0.001) wishDir.normalize();

    // Lock out steering towards the wall for 0.15 s after a wall jump
    if (wallJumpLockTimer > 0 && wishDir.lengthSq() > 0.001) {
      const intoWall = wishDir.x * wallNormal.x + wishDir.z * wallNormal.z;
      if (intoWall < 0) {
        wishDir.x -= wallNormal.x * intoWall;
        wishDir.z -= wallNormal.z * intoWall;
        if (wishDir.lengthSq() > 0.001) wishDir.normalize();
      }
    }

    // Dash activation (0.16 s, ~5 m, 0.9 s cooldown, 3-frame hitstop, +8 deg FOV kick)
    if (input.consumeDash() && dashCooldown <= 0 && dashTimer <= 0) {
      dashTimer = 0.16;
      dashCooldown = dashCooldownMax;
      groundPounding = false;
      poundHangTimer = 0;
      if (wishDir.lengthSq() > 0.01) {
        dashDir.copy(wishDir);
      } else {
        dashDir.copy(forwardVec);
      }
      vel.x = dashDir.x * DASH_SPEED * slowFactor;
      vel.z = dashDir.z * DASH_SPEED * slowFactor;
      vel.y = 0;
      fovKick = 8;
      hitstop = Math.max(hitstop, 3 / 60);
      dashStarted = true;
      sfx.playDash();
    }

    // Ground pound activation (0.08 s freeze in air, then fast fall)
    if (input.consumePound() && !grounded && !groundPounding) {
      groundPounding = true;
      dashTimer = 0;
      poundHangTimer = 0.08;
      vel.x *= 0.25;
      vel.z *= 0.25;
      vel.y = 0;
    }

    // Movement: ground accel 0.12 s, decel 0.08 s; air control 65% of ground accel
    const sprinting = grounded && input.sprintHeld && dashTimer <= 0 && (forward !== 0 || right !== 0);
    const maxSpeed = (sprinting ? 10.6 : 8.8) * slowFactor;
    const groundAccel = maxSpeed / 0.12;
    const groundDecel = maxSpeed / 0.08;
    const airAccel = groundAccel * 0.65;

    if (dashTimer > 0) {
      dashTimer = Math.max(0, dashTimer - dt);
      vel.x = dashDir.x * DASH_SPEED * slowFactor;
      vel.z = dashDir.z * DASH_SPEED * slowFactor;
      vel.y = 0;
    } else if (groundPounding) {
      if (poundHangTimer > 0) {
        poundHangTimer = Math.max(0, poundHangTimer - dt);
        vel.y = 0;
      } else {
        vel.y = -32;
      }
    } else {
      const accel = grounded ? groundAccel : airAccel;
      const decel = grounded ? groundDecel : 4.0;

      if (wishDir.lengthSq() > 0.001) {
        const targetVX = wishDir.x * maxSpeed;
        const targetVZ = wishDir.z * maxSpeed;
        const step = accel * dt;
        const dvx = targetVX - vel.x;
        const dvz = targetVZ - vel.z;
        const dLen = Math.hypot(dvx, dvz);
        if (dLen <= step) {
          vel.x = targetVX;
          vel.z = targetVZ;
        } else {
          vel.x += (dvx / dLen) * step;
          vel.z += (dvz / dLen) * step;
        }
      } else {
        const spd = Math.hypot(vel.x, vel.z);
        const drop = decel * dt;
        if (spd <= drop) {
          vel.x = 0;
          vel.z = 0;
        } else if (spd > 0) {
          const factor = (spd - drop) / spd;
          vel.x *= factor;
          vel.z *= factor;
        }
      }

      // Gravity: apex hang (0.5x near apex while jump held), fall gravity (1.6x), terminal velocity cap
      let gravScale = 1.0;
      if (input.jumpHeld && Math.abs(vel.y) < 2.8 && !grounded) {
        gravScale = 0.5;
      } else if (vel.y < 0) {
        gravScale = 1.6;
      }
      vel.y += GRAVITY * gravScale * dt;

      // Variable jump: release cuts upward velocity to 40%
      if (!input.jumpHeld && vel.y > 1.5 && !jumpCutApplied) {
        vel.y *= 0.4;
        jumpCutApplied = true;
      }
      if (vel.y < -34) vel.y = -34;
    }

    // Wall probe when airborne
    if (!grounded && wallContactTimer <= 0) {
      for (let i = 0; i < rayDirs.length; i++) {
        const rd = rayDirs[i];
        const ray = new RAPIER.Ray({ x: pos.x, y: pos.y, z: pos.z }, rd);
        const hit = world.castRay(ray, CAPSULE_RADIUS + 0.24, true, undefined, undefined, collider);
        if (hit) {
          wallNormal.set(-rd.x, 0, -rd.z);
          wallContactTimer = 0.12;
          break;
        }
      }
    }

    // Jump execution
    if (input.jumpBuffered) {
      if (grounded || coyoteTimer > 0) {
        if (input.consumeJumpBuffer()) {
          vel.y = JUMP_V1;
          if (grounded) {
            if (groundBody && groundBody.bodyType() === KIN_POS) {
              // Keep riding the platform's frame in the air (see airBody); a rising platform adds lift.
              airBody = groundBody;
              airTimer = 0;
            } else {
              // Leave the platform with its horizontal momentum (vel is platform-relative while grounded)
              vel.x += platformVel.x;
              vel.z += platformVel.z;
            }
            if (platformVel.y > 0) vel.y += Math.min(4, platformVel.y);
          }
          grounded = false;
          coyoteTimer = 0;
          jumpCutApplied = false;
          groundPounding = false;
          sfx.playJump();
        }
      } else if (wallContactTimer > 0) {
        if (input.consumeJumpBuffer()) {
          // 60 deg push off wall (tan 60 = 1.732 -> vy=10.2, vOut=5.9)
          vel.y = 10.2;
          vel.x = wallNormal.x * 5.9 + wishDir.x * 1.8;
          vel.z = wallNormal.z * 5.9 + wishDir.z * 1.8;
          wallContactTimer = 0;
          wallJumpLockTimer = 0.15;
          jumpCutApplied = false;
          groundPounding = false;
          dashTimer = 0;
          sfx.playWallJump();
        }
      } else if (airJumpsLeft > 0) {
        if (input.consumeJumpBuffer()) {
          airJumpsLeft--;
          vel.y = JUMP_V2;
          if (wishDir.lengthSq() > 0.01) {
            vel.x = wishDir.x * Math.max(maxSpeed, Math.hypot(vel.x, vel.z) * 0.85);
            vel.z = wishDir.z * Math.max(maxSpeed, Math.hypot(vel.x, vel.z) * 0.85);
          }
          jumpCutApplied = false;
          groundPounding = false;
          dashTimer = 0;
          sfx.playDoubleJump();
        }
      }
    }

    if (vel.y > 0.05) {
      controller.disableSnapToGround();
    } else {
      controller.enableSnapToGround(0.24);
    }

    const desired = {
      x: vel.x * safeDt + platformMove.x,
      y: vel.y * safeDt + platformMove.y,
      z: vel.z * safeDt + platformMove.z,
    };
    if (!Number.isFinite(desired.x)) desired.x = 0;
    if (!Number.isFinite(desired.y)) desired.y = 0;
    if (!Number.isFinite(desired.z)) desired.z = 0;

    const prevVelY = vel.y;
    pinKinematicObstacles(desired.x, desired.y, desired.z);
    controller.computeColliderMovement(collider, desired);
    unpinKinematicObstacles();
    const corrected = controller.computedMovement();

    if (Number.isFinite(corrected.x) && Number.isFinite(corrected.y) && Number.isFinite(corrected.z)) {
      pos.x += corrected.x;
      pos.y += corrected.y;
      pos.z += corrected.z;
    }
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      pos.set(0, 2, 0);
      vel.set(0, 0, 0);
    }
    rigidBody.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);

    wasGrounded = grounded;
    grounded = controller.computedGrounded();

    let nextGroundBody = null;
    let hitCeiling = false;
    const numCols = controller.numComputedCollisions();
    for (let i = 0; i < numCols; i++) {
      const col = controller.computedCollision(i);
      const n = col.normal1;
      if (!n) continue;
      if (n.y > 0.55) {
        nextGroundBody = col.collider?.parent?.() || null;
      } else if (n.y < -0.65 && vel.y > 0) {
        hitCeiling = true;
      } else if (Math.abs(n.y) < 0.35 && !grounded) {
        const horizLen = Math.hypot(n.x, n.z);
        if (horizLen > 0.4) {
          wallNormal.set(n.x / horizLen, 0, n.z / horizLen);
          wallContactTimer = 0.14;
        }
      }
    }
    if (grounded && !nextGroundBody) {
      // Snap-to-ground and resting contact can report grounded with no collision this step (often at a
      // platform's edge). Probe straight down so a moving platform keeps carrying the player there.
      const ray = new RAPIER.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(ray, CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS + 0.3, true, undefined, undefined, collider, rigidBody);
      nextGroundBody = hit ? hit.collider?.parent?.() || null : groundBody;
    }
    const prevGroundBody = groundBody;
    groundBody = grounded ? nextGroundBody : null;
    if (grounded) {
      airBody = null;
    } else if (wasGrounded && !airBody && prevGroundBody && prevGroundBody.bodyType() === KIN_POS) {
      // Walked off the edge: the probe in prePhysicsStep releases it next step with the platform's momentum.
      airBody = prevGroundBody;
      airTimer = 0;
      platformVel.set(0, 0, 0); // momentum is handed over by releaseAirBody(), not added twice
    }

    if (hitCeiling) {
      vel.y = Math.min(0, vel.y);
    }

    if (grounded) {
      if (!wasGrounded) {
        if (groundPounding) {
          groundPounding = false;
          landDip = -0.06; // max 6 cm camera dip
          hitstop = Math.max(hitstop, 0.06);
          triggerShake(0.12, 0.25);
          poundLanded = true;
          sfx.playPound();
          bus.emit('pound', pos.clone());
        } else if (prevVelY < -3.5) {
          // Camera dip proportional to fall speed (max 6 cm = 0.06 m)
          landDip = -Math.min(0.06, Math.abs(prevVelY) * 0.0025);
          landedDust = true;
        }
      }
      coyoteTimer = 0.1;
      airJumpsLeft = maxAirJumps;
      if (vel.y < 0) vel.y = 0;
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }

    return {
      sprinting,
      dashing: dashTimer > 0,
      groundPounding,
      hitstop,
      dashStarted,
      landedDust,
      poundLanded,
    };
  }

  function updateCamera(dt, t, active) {
    const safeDt = Number.isFinite(dt) && dt >= 0 ? Math.min(dt, 0.1) : 0;
    const safeT = Number.isFinite(t) ? t : 0;

    if (active) {
      const { dx, dy } = input.consumeMouse();
      const safeDX = Number.isFinite(dx) ? dx : 0;
      const safeDY = Number.isFinite(dy) ? dy : 0;
      const sens = 0.0022 * sensitivity;
      const signX = bitflipTimer > 0 ? -1 : 1;
      const signY = (bitflipTimer > 0 ? -1 : 1) * (invertY ? -1 : 1);
      yaw -= safeDX * sens * signX;
      pitch = Math.max(-1.48, Math.min(1.48, pitch - safeDY * sens * signY));
    }

    if (!Number.isFinite(yaw)) yaw = 0;
    if (!Number.isFinite(pitch)) pitch = 0;

    // Spring-damper for landing dip
    const springF = -landDip * 220 - landDipVel * 24;
    landDipVel += springF * safeDt;
    landDip += landDipVel * safeDt;
    if (!Number.isFinite(landDip) || !Number.isFinite(landDipVel)) {
      landDip = 0;
      landDipVel = 0;
    }

    // FOV +8 deg kick eases back over 0.25 s
    if (fovKick > 0) {
      fovKick = Math.max(0, fovKick - (8 / 0.25) * safeDt);
    }
    const targetFov = Math.max(60, Math.min(115, baseFov + fovKick + (input.sprintHeld && grounded ? 2.5 : 0)));
    if (Math.abs(camera.fov - targetFov) > 0.05 && Number.isFinite(targetFov)) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, safeDt * 20);
      camera.updateProjectionMatrix();
    }

    // Dash blur envelope (1 during dash, smooth decay afterwards)
    if (dashTimer > 0) {
      dashBlur = 1;
    } else if (dashBlur > 0) {
      dashBlur = Math.max(0, dashBlur - safeDt / 0.16);
    }

    // Screen shake decay
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - safeDt);
    }

    // Slight roll on strafing + bitflip glitch tilt
    const { right } = input.getMoveAxes(bitflipTimer > 0);
    const bitRoll = bitflipTimer > 0 ? 0.14 + Math.sin(safeT * 18) * 0.05 : 0;
    const targetRoll = -right * 0.022 + bitRoll;
    currentRoll += (targetRoll - currentRoll) * Math.min(1, safeDt * 12);
    if (!Number.isFinite(currentRoll)) currentRoll = 0;

    syncCamera(safeDt, safeT);
  }

  function syncCamera(dt) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const horizSpeed = Math.hypot(vel.x, vel.z);
    let bobY = 0;
    let bobX = 0;
    if (grounded && horizSpeed > 0.6 && safeDt > 0) {
      bobPhase += horizSpeed * safeDt * 1.45;
      const amp = Math.min(1, horizSpeed / 8.8);
      bobY = Math.sin(bobPhase * 2) * 0.025 * amp;
      bobX = Math.cos(bobPhase) * 0.014 * amp;
    }

    let shakeX = 0;
    let shakeY = 0;
    if (screenShakeEnabled && shakeTime > 0 && shakeDur > 0) {
      const k = shakeTime / shakeDur;
      shakeX = (Math.random() * 2 - 1) * shakeAmp * k;
      shakeY = (Math.random() * 2 - 1) * shakeAmp * k;
    }

    const rX = Math.cos(yaw) * (bobX + shakeX);
    const rZ = -Math.sin(yaw) * (bobX + shakeX);

    const cx = pos.x + rX;
    const cy = pos.y + EYE_OFFSET_Y + bobY + landDip + shakeY;
    const cz = pos.z + rZ;

    camera.position.set(
      Number.isFinite(cx) ? cx : 0,
      Number.isFinite(cy) ? cy : 2,
      Number.isFinite(cz) ? cz : 0,
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.y = Number.isFinite(yaw) ? yaw : 0;
    camera.rotation.x = Number.isFinite(pitch) ? pitch : 0;
    camera.rotation.z = Number.isFinite(currentRoll) ? currentRoll : 0;
  }

  function bounceFromStomp() {
    vel.y = 9.5;
    airJumpsLeft = maxAirJumps;
    groundPounding = false;
    jumpCutApplied = false;
    triggerShake(0.06, 0.2);
  }

  function dispose() {
    controller.free();
    world.removeRigidBody(rigidBody);
  }

  return {
    teleport,
    setYaw,
    setPitch,
    setUpgrades,
    applySettings,
    triggerShake,
    triggerBitflip,
    applyKnockback,
    prePhysicsStep,
    fixedUpdate,
    updateCamera,
    bounceFromStomp,
    dispose,
    get position() {
      return pos;
    },
    get velocity() {
      return vel;
    },
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get collider() {
      return collider;
    },
    get grounded() {
      return grounded;
    },
    get airJumpsLeft() {
      return airJumpsLeft;
    },
    get maxAirJumps() {
      return maxAirJumps;
    },
    get dashCooldownRatio() {
      return dashCooldown <= 0 ? 1 : 1 - dashCooldown / dashCooldownMax;
    },
    get isDashing() {
      return dashTimer > 0;
    },
    get dashBlurRatio() {
      return Number.isFinite(dashBlur) ? Math.max(0, Math.min(1, dashBlur)) : 0;
    },
    get isBitflipped() {
      return bitflipTimer > 0;
    },
  };
}
