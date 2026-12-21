/**
 * First-person Mario-style KinematicCharacterController tuned to DESIGN.md Section 5.
 */

const CAPSULE_HALF_HEIGHT = 0.34;
const CAPSULE_RADIUS = 0.28;
const EYE_OFFSET_Y = 0.46;
import { TUNING as T } from '../game/tuning.js';
// All feel values are read live from src/game/tuning.js (see docs/GAME_FEEL.md).
const jumpV2 = () => T.jump.velocity * Math.sqrt(T.jump.doubleHeightRatio);
const dashSpeed = () => T.dash.distance / T.dash.duration;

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
  // Render interpolation: the body is stepped at 60 Hz; the camera blends between the last two steps so 120 Hz+
  // displays (and frames with 0 or 2 steps) move smoothly. Costs at most one physics step of display latency.
  const prevPos = new THREE.Vector3(0, 2, 0);
  const renderPos = new THREE.Vector3(0, 2, 0);
  let renderAlpha = 1;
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
  let dashCooldownScale = 1;
  const dashCooldownMax = () => T.dash.cooldown * dashCooldownScale;

  let groundPounding = false;
  let poundHangTimer = 0;
  let launchTimer = 0; // s of ballistic flight after a machine launch (no air control, no over-speed decay)
  let launchCatch = false; // first landing after a launch: the sled's skid is caught so the drone stops near the aim point
  let poundReboundTimer = 0; // s left in which a jump after a pound landing becomes a rebound jump
  let bitflipTimer = 0;

  // Settings
  let sensitivity = 1.0;
  let invertY = false;
  let baseFov = 75;
  let screenShakeEnabled = true;
  let shakeScale = 1; // settings: screen shake intensity 0..1
  let cameraMotion = 1; // settings: head bob + strafe roll 0..1 (0 = off)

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
  // Review E, 8: reused probe rays (these ran several times per physics step)
  const downRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const wallRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  function downRayAt() {
    downRay.origin.x = pos.x;
    downRay.origin.y = pos.y;
    downRay.origin.z = pos.z;
    return downRay;
  }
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
    prevPos.copy(pos);
    vel.set(0, 0, 0);
    launchCatch = false;
    launchTimer = 0; // review B, 11: a respawn mid-launch kept the launch FOV, blur and no air control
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
    renderAlpha = 1;
    syncCamera(0, 0);
  }

  function setYaw(rad) {
    if (!Number.isFinite(rad)) return;
    yaw = rad;
    renderAlpha = 1;
    syncCamera(0, 0);
  }

  function setPitch(rad) {
    if (!Number.isFinite(rad)) return;
    pitch = Math.max(-T.camera.pitchLimit, Math.min(T.camera.pitchLimit, rad));
    renderAlpha = 1;
    syncCamera(0, 0);
  }

  function setUpgrades(upgrades) {
    maxAirJumps = upgrades.tripleJump ? 2 : 1;
    dashCooldownScale = upgrades.dash ? 0.65 : 1;
    if (grounded) airJumpsLeft = maxAirJumps;
  }

  function applySettings(settings) {
    sensitivity = settings.sensitivity ?? 1.0;
    invertY = Boolean(settings.invertY);
    baseFov = settings.fov ?? 75;
    screenShakeEnabled = settings.screenShake !== false;
    shakeScale = Number.isFinite(settings.shakeIntensity) ? Math.max(0, Math.min(1, settings.shakeIntensity)) : 1;
    cameraMotion = settings.cameraBob === false ? 0 : 1;
    // Round 15: DASH setting swaps the two playtest candidates (docs/MOVEMENT_DESIGN.md): LONG keeps the shipped
    // skid (~9.4 m from standstill), CRISP leaves the dash at walk speed (~5.1 m, jump-dash 12.8 m instead of 18.2 m).
    T.dash.exitSpeed = settings.dashStyle === 'crisp' ? 8.8 : 0;
  }

  function triggerShake(amplitude, duration = 0.25) {
    if (!screenShakeEnabled) return;
    shakeAmp = Math.max(shakeAmp, amplitude * shakeScale);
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
    triggerShake(T.shake.knockback.amp, T.shake.knockback.time);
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
    const ray = downRayAt(); // review E, 8: one reused ray, not a new one per probe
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
    prevPos.copy(pos);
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
    let landSpeed = 0;
    let poundLanded = false;

    input.tickBuffers(safeDt);
    if (bitflipTimer > 0) bitflipTimer = Math.max(0, bitflipTimer - safeDt);
    if (dashCooldown > 0) dashCooldown = Math.max(0, dashCooldown - safeDt);
    if (poundReboundTimer > 0) poundReboundTimer = Math.max(0, poundReboundTimer - safeDt);
    if (launchTimer > 0) launchTimer = Math.max(0, launchTimer - safeDt);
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
    // analog sticks walk slower when partly deflected; keyboard diagonals are clamped to 1
    const wishMag = Math.min(1, Math.hypot(forward, right));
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
    if (input.dashBuffered && dashCooldown <= 0 && dashTimer <= 0 && input.consumeDash()) {
      dashTimer = T.dash.duration;
      dashCooldown = dashCooldownMax();
      groundPounding = false;
      poundHangTimer = 0;
      if (wishDir.lengthSq() > 0.01) {
        dashDir.copy(wishDir);
      } else {
        dashDir.copy(forwardVec);
      }
      vel.x = dashDir.x * dashSpeed() * slowFactor;
      vel.z = dashDir.z * dashSpeed() * slowFactor;
      vel.y = 0;
      fovKick = T.dash.fovKick;
      hitstop = Math.max(hitstop, T.dash.hitstop);
      dashStarted = true;
      sfx.playDash();
    }

    // Ground pound activation (0.08 s freeze in air, then fast fall)
    if (input.poundBuffered && !grounded && !groundPounding && input.consumePound()) {
      groundPounding = true;
      dashTimer = 0;
      poundHangTimer = T.pound.hangTime;
      vel.x *= T.pound.keepHorizontal;
      vel.z *= T.pound.keepHorizontal;
      vel.y = 0;
    }

    // Movement: ground accel 0.12 s, decel 0.08 s; air control 65% of ground accel
    const sprinting = grounded && input.sprintHeld && dashTimer <= 0 && (forward !== 0 || right !== 0);
    const maxSpeed = (sprinting ? T.move.sprintSpeed : T.move.walkSpeed) * slowFactor;
    const groundAccel = maxSpeed / T.move.accelTime;
    const groundDecel = maxSpeed / T.move.decelTime;
    const airAccel = groundAccel * T.move.airControl;

    if (dashTimer > 0) {
      dashTimer = Math.max(0, dashTimer - dt);
      const endSpeed = dashTimer <= 0 && T.dash.exitSpeed > 0 ? T.dash.exitSpeed : dashSpeed();
      vel.x = dashDir.x * endSpeed * slowFactor;
      vel.z = dashDir.z * endSpeed * slowFactor;
      vel.y = 0;
    } else if (groundPounding) {
      if (poundHangTimer > 0) {
        poundHangTimer = Math.max(0, poundHangTimer - dt);
        vel.y = 0;
      } else {
        vel.y = -T.pound.fallSpeed;
      }
    } else {
      const accel = grounded ? groundAccel : airAccel;
      const decel = grounded ? groundDecel : T.move.airDecel;
      const hSpeed = Math.hypot(vel.x, vel.z);

      if (launchTimer > 0 && !grounded) {
        // Machine launch: pure ballistic arc so the landing is where the level designer aimed it.
      } else if (!grounded && hSpeed > maxSpeed + 0.01) {
        // Above run speed in the air (after a dash, stomp or launch): the excess decays at one fixed rate whether or
        // not a key is held, so letting go never carries the drone further (docs/MOVEMENT_DESIGN.md). Input steers
        // the direction; pulling back brakes harder.
        let dirX = vel.x / hSpeed;
        let dirZ = vel.z / hSpeed;
        let newSpeed = Math.max(maxSpeed, hSpeed - T.move.airOverspeedDecay * dt);
        if (wishDir.lengthSq() > 0.001) {
          const along = wishDir.x * dirX + wishDir.z * dirZ;
          if (along < -0.2) {
            newSpeed = Math.max(maxSpeed, newSpeed + airAccel * dt * along);
          } else {
            const cross = dirX * wishDir.z - dirZ * wishDir.x;
            const maxTurn = (airAccel * dt) / hSpeed;
            const turn = Math.max(-maxTurn, Math.min(maxTurn, Math.atan2(cross, along)));
            const c = Math.cos(turn);
            const sn = Math.sin(turn);
            const nx = dirX * c - dirZ * sn;
            dirZ = dirX * sn + dirZ * c;
            dirX = nx;
          }
        }
        vel.x = dirX * newSpeed;
        vel.z = dirZ * newSpeed;
      } else if (wishDir.lengthSq() > 0.001) {
        const targetVX = wishDir.x * maxSpeed * wishMag;
        const targetVZ = wishDir.z * maxSpeed * wishMag;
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
      if (input.jumpHeld && Math.abs(vel.y) < T.jump.apexHangSpeed && !grounded && launchTimer <= 0) {
        gravScale = T.jump.apexHangScale;
      } else if (vel.y < 0) {
        gravScale = T.jump.fallGravityScale;
      }
      vel.y += T.jump.gravity * gravScale * dt;

      // Variable jump: release cuts upward velocity to 40%
      if (!input.jumpHeld && vel.y > 1.5 && !jumpCutApplied) {
        vel.y *= T.jump.releaseCut;
        jumpCutApplied = true;
      }
      if (vel.y < -T.jump.terminalVelocity) vel.y = -T.jump.terminalVelocity;
    }

    // Wall probe when airborne
    if (!grounded && wallContactTimer <= 0) {
      for (let i = 0; i < rayDirs.length; i++) {
        const rd = rayDirs[i];
        const ray = wallRay;
        ray.origin.x = pos.x; ray.origin.y = pos.y; ray.origin.z = pos.z;
        ray.dir.x = rd.x; ray.dir.y = rd.y; ray.dir.z = rd.z;
        const hit = world.castRay(ray, CAPSULE_RADIUS + 0.24, true, undefined, undefined, collider);
        if (hit) {
          wallNormal.set(-rd.x, 0, -rd.z);
          wallContactTimer = 0.12;
          break;
        }
      }
    }

    // Jump execution. A press during a ground pound stays buffered and fires on landing as a rebound jump.
    if (input.jumpBuffered && !(groundPounding && !grounded)) {
      if (grounded || coyoteTimer > 0) {
        if (input.consumeJumpBuffer()) {
          const rebound = grounded && poundReboundTimer > 0;
          vel.y = T.jump.velocity * (rebound ? T.pound.reboundScale : 1);
          if (rebound) {
            poundReboundTimer = 0;
            bus.emit('pound:rebound', pos.clone());
          }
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
          if (dashTimer > 0) {
            // Review E, 3: a jump during a ground dash (or a coyote jump just after dashing off a ledge) used to be
            // eaten because the dash zeroed vel.y on the next step. End the dash and keep a sprint-level carry.
            dashTimer = 0;
            const cap = Math.max(T.move.sprintSpeed, T.dash.exitSpeed || 0) * slowFactor;
            const h = Math.hypot(vel.x, vel.z);
            if (h > cap) {
              vel.x *= cap / h;
              vel.z *= cap / h;
            }
          }
          sfx.playJump();
          bus.emit('player:jump');
        }
      } else if (wallContactTimer > 0) {
        if (input.consumeJumpBuffer()) {
          // 60 deg push off wall (tan 60 = 1.732 -> vy=10.2, vOut=5.9)
          vel.y = T.wallJump.upSpeed;
          vel.x = wallNormal.x * T.wallJump.outSpeed + wishDir.x * T.wallJump.steerSpeed;
          vel.z = wallNormal.z * T.wallJump.outSpeed + wishDir.z * T.wallJump.steerSpeed;
          wallContactTimer = 0;
          wallJumpLockTimer = T.wallJump.lockTime;
          jumpCutApplied = false;
          groundPounding = false;
          dashTimer = 0;
          sfx.playWallJump();
        }
      } else if (airJumpsLeft > 0) {
        if (input.consumeJumpBuffer()) {
          airJumpsLeft--;
          vel.y = jumpV2();
          if (wishDir.lengthSq() > 0.01) {
            const carry = Math.max(maxSpeed, Math.hypot(vel.x, vel.z) * T.jump.airJumpCarry);
            vel.x = wishDir.x * carry;
            vel.z = wishDir.z * carry;
          }
          jumpCutApplied = false;
          groundPounding = false;
          dashTimer = 0;
          sfx.playDoubleJump();
          bus.emit('player:jump');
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
    let corrected = controller.computedMovement();
    // Rapier KCC hitch: with a downward component the first shape-cast sometimes hits the floor at toi 0 and the
    // whole move (horizontal too) is cancelled, a one-step freeze ~1.4 % of running steps on flat ground. When
    // that happens and every contact is floor, redo the move without the downward part (snap-to-ground keeps
    // the capsule on the floor).
    const wantH = desired.x * desired.x + desired.z * desired.z;
    const gotH = corrected.x * corrected.x + corrected.z * corrected.z;
    if (desired.y < 0 && wantH > 1e-8 && gotH < wantH * 0.01) {
      let floorOnly = controller.numComputedCollisions() > 0;
      for (let i = 0; i < controller.numComputedCollisions(); i++) {
        const n = controller.computedCollision(i)?.normal1;
        if (!n || n.y < 0.7) floorOnly = false;
      }
      if (floorOnly) {
        controller.computeColliderMovement(collider, { x: desired.x, y: 0, z: desired.z });
        corrected = controller.computedMovement();
      }
    }
    unpinKinematicObstacles();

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
    // Grounded hysteresis: the KCC occasionally pops the capsule a few cm off flat ground for one step. Without
    // this the player gets air deceleration for that step and slides ~0.3 m further after a dash.
    if (!grounded && wasGrounded && vel.y <= 0.05 && !groundPounding) {
      const ray = downRayAt(); // review E, 8: one reused ray, not a new one per probe
      const hit = world.castRay(ray, CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS + 0.12, true, undefined, undefined, collider, rigidBody);
      if (hit) grounded = true;
    }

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
      const ray = downRayAt(); // review E, 8: one reused ray, not a new one per probe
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
      if (!wasGrounded && launchCatch) {
        // Launch landing catch (round 11): keep a quarter of the ~30 m/s horizontal speed, so a launch lands
        // where it was aimed instead of skidding 4–6 m past it (and off short ledges).
        launchCatch = false;
        vel.x *= 0.25;
        vel.z *= 0.25;
        triggerShake(T.shake.stomp.amp, T.shake.stomp.time);
        sfx.playStomp?.(); // round 16: the catch is heard as well as felt
        bus.emit('launch:land', pos.clone());
      }
      if (!wasGrounded) {
        if (groundPounding) {
          groundPounding = false;
          landDip = -T.camera.landDipMax;
          hitstop = Math.max(hitstop, T.pound.hitstop);
          triggerShake(T.shake.pound.amp, T.shake.pound.time);
          poundLanded = true;
          poundReboundTimer = T.pound.reboundWindow;
          sfx.playPound();
          bus.emit('pound', pos.clone());
        } else if (prevVelY < -3.5) {
          // Camera dip proportional to fall speed (max 6 cm = 0.06 m)
          landDip = -Math.min(T.camera.landDipMax, Math.abs(prevVelY) * T.camera.landDipPerSpeed);
          landedDust = true;
          landSpeed = Math.abs(prevVelY);
        }
      }
      coyoteTimer = T.jump.coyoteTime;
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
      landSpeed,
      poundLanded,
    };
  }

  /**
   * @param {number} dt frame time
   * @param {number} t sim time
   * @param {boolean} active mouse look on
   * @param {number} [alpha] fraction of a physics step left in the accumulator (0..1) for interpolation
   */
  function updateCamera(dt, t, active, alpha = 1) {
    renderAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
    const safeDt = Number.isFinite(dt) && dt >= 0 ? Math.min(dt, 0.1) : 0;
    const safeT = Number.isFinite(t) ? t : 0;

    if (active) {
      const { dx, dy } = input.consumeMouse();
      const safeDX = Number.isFinite(dx) ? dx : 0;
      const safeDY = Number.isFinite(dy) ? dy : 0;
      const sens = T.camera.mouseScale * sensitivity;
      const signX = bitflipTimer > 0 ? -1 : 1;
      const signY = (bitflipTimer > 0 ? -1 : 1) * (invertY ? -1 : 1);
      yaw -= safeDX * sens * signX;
      pitch = Math.max(-T.camera.pitchLimit, Math.min(T.camera.pitchLimit, pitch - safeDY * sens * signY));
    }

    if (!Number.isFinite(yaw)) yaw = 0;
    if (!Number.isFinite(pitch)) pitch = 0;

    // Spring-damper for landing dip
    // semi-implicit Euler in ≤ 1/120 s sub-steps: stable for any frame time (one 0.1 s step with k = 220 diverges)
    let springLeft = safeDt;
    while (springLeft > 1e-6) {
      const h = Math.min(springLeft, 1 / 120);
      springLeft -= h;
      landDipVel += (-landDip * T.camera.landDipSpring - landDipVel * T.camera.landDipDamping) * h;
      landDip += landDipVel * h;
    }
    if (!Number.isFinite(landDip) || !Number.isFinite(landDipVel)) {
      landDip = 0;
      landDipVel = 0;
    }

    // FOV +8 deg kick eases back over 0.25 s
    if (fovKick > 0) {
      fovKick = Math.max(0, fovKick - (T.dash.fovKick / T.dash.fovKickTime) * safeDt);
    }
    // Round 15: a machine launch widens the view while the drone is in flight (speed you can feel)
    const launchFov = launchTimer > 0 && !grounded ? 11 : 0;
    const targetFov = Math.max(60, Math.min(115, baseFov + fovKick + launchFov + (input.sprintHeld && grounded ? T.camera.sprintFovBoost : 0)));
    if (Math.abs(camera.fov - targetFov) > 0.05 && Number.isFinite(targetFov)) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-safeDt * 20));
      camera.updateProjectionMatrix();
    }

    // Dash blur envelope (1 during dash, smooth decay afterwards)
    if (dashTimer > 0) {
      dashBlur = 1;
    } else if (launchTimer > 0 && !grounded) {
      dashBlur = Math.max(dashBlur, 0.55); // launch flight: lighter streaks than a dash
    } else if (dashBlur > 0) {
      dashBlur = Math.max(0, dashBlur - safeDt / T.dash.duration);
    }

    // Screen shake decay
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - safeDt);
    }

    // Slight roll on strafing + bitflip glitch tilt
    const { right } = input.getMoveAxes(bitflipTimer > 0);
    const bitRoll = bitflipTimer > 0 ? 0.14 + Math.sin(safeT * 18) * 0.05 : 0;
    const targetRoll = -right * T.camera.strafeRoll * cameraMotion + bitRoll;
    currentRoll += (targetRoll - currentRoll) * (1 - Math.exp(-safeDt * 12));
    if (!Number.isFinite(currentRoll)) currentRoll = 0;

    syncCamera(safeDt, safeT);
  }

  function syncCamera(dt) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const horizSpeed = Math.hypot(vel.x, vel.z);
    let bobY = 0;
    let bobX = 0;
    if (grounded && horizSpeed > 0.6 && safeDt > 0) {
      bobPhase += horizSpeed * safeDt * T.camera.bobRate;
      const amp = Math.min(1, horizSpeed / T.move.walkSpeed) * cameraMotion;
      bobY = Math.sin(bobPhase * 2) * T.camera.bobVertical * amp;
      bobX = Math.cos(bobPhase) * T.camera.bobLateral * amp;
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

    // teleports (respawn) must not blend across the jump
    if (prevPos.distanceToSquared(pos) > 4) prevPos.copy(pos);
    renderPos.lerpVectors(prevPos, pos, renderAlpha);
    const cx = renderPos.x + rX;
    const cy = renderPos.y + EYE_OFFSET_Y + bobY + landDip + shakeY;
    const cz = renderPos.z + rZ;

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

  /**
   * Launch the drone along a ballistic arc (CAP BANK launcher). Air control and over-speed decay are off for
   * `carryTime` seconds so the landing is deterministic; gravity and collisions still apply.
   * @param {{x:number,y:number,z:number}} v initial velocity (m/s)
   * @param {number} carryTime
   */
  function launch(v, carryTime) {
    vel.set(v.x, v.y, v.z);
    grounded = false;
    coyoteTimer = 0;
    dashTimer = 0;
    groundPounding = false;
    jumpCutApplied = true;
    airBody = null;
    platformVel.set(0, 0, 0);
    launchTimer = Math.max(0, carryTime);
    launchCatch = true;
    airJumpsLeft = maxAirJumps;
    controller.disableSnapToGround();
    triggerShake(T.shake.stomp.amp, T.shake.stomp.time);
  }

  function bounceFromStomp() {
    vel.y = T.stomp.bounceSpeed;
    airJumpsLeft = maxAirJumps;
    groundPounding = false;
    jumpCutApplied = false;
    triggerShake(T.shake.stomp.amp, T.shake.stomp.time);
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
    launch,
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
    /** Standing on something that doesn't move (not a ferry or lift). */
    get groundedStatic() {
      return grounded && !(groundBody && groundBody.bodyType() === KIN_POS);
    },
    get airJumpsLeft() {
      return airJumpsLeft;
    },
    get maxAirJumps() {
      return maxAirJumps;
    },
    get dashCooldownRatio() {
      return dashCooldown <= 0 ? 1 : 1 - dashCooldown / dashCooldownMax();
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
