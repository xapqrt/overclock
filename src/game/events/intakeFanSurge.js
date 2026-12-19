/**
 * INTAKE set-piece: "FAN SURGE"
 * The intake fan ramps up: warning cue, ~6 s strong directional airflow gust pushing
 * cleanly along the route (without trapping or breaking physics), streaking dust motes,
 * cold backlight pulse, and subtle camera buffet.
 */
import { createLightRigSnapshot } from './lightRig.js';

const EVENT_NAME = 'FAN SURGE';
const WARN_DUR = 1.2;
const GUST_DUR = 6.0;
const FADE_DUR = 1.0;

/**
 * Compute horizontal route progress (0..1) from spawn to exit.
 */
function routeMetrics(THREE, level) {
  const spawn = level.spawn || new THREE.Vector3(0, 0, 0);
  const exit = level.exit?.position || new THREE.Vector3(0, 0, -100);
  const dir = new THREE.Vector3(exit.x - spawn.x, 0, exit.z - spawn.z);
  const length = Math.max(1, dir.length());
  dir.divideScalar(length);
  return { spawn, exit, dir, length };
}

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ player: any, heat: any, level: any }} deps
 */
export function createIntakeFanSurge(ctx, { player, level }) {
  const { THREE, scene, bus } = ctx;
  const route = routeMetrics(THREE, level);

  // Use fan-to-route horizontal direction when available; otherwise spawn -> exit.
  const gustDir = route.dir.clone();
  if (level.fanPosition) {
    const firstCp = level.checkpoints?.[0];
    const target = firstCp || route.exit;
    const fDir = new THREE.Vector3(target.x - level.fanPosition.x, 0, target.z - level.fanPosition.z);
    if (fDir.lengthSq() > 1) {
      gustDir.copy(fDir.normalize());
    }
  }
  const sideDir = new THREE.Vector3(-gustDir.z, 0, gustDir.x);

  const group = new THREE.Group();
  group.name = 'event-fan-surge';
  scene.add(group);

  const rig = createLightRigSnapshot(ctx, group);

  // Lightweight streaming dust particles following the gust near the player
  const STREAK_COUNT = 140;
  const positions = new Float32Array(STREAK_COUNT * 3);
  const offsets = new Float32Array(STREAK_COUNT * 3);
  const speeds = new Float32Array(STREAK_COUNT);
  for (let i = 0; i < STREAK_COUNT; i++) {
    offsets[i * 3] = (Math.random() - 0.5) * 14;
    offsets[i * 3 + 1] = (Math.random() - 0.45) * 8;
    offsets[i * 3 + 2] = (Math.random() - 0.5) * 26;
    speeds[i] = 16 + Math.random() * 14;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xd4ecff,
    size: 0.085,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  dustPoints.visible = false;
  group.add(dustPoints);

  // Trigger slightly before reaching the first fan/checkpoint or after 13 s in the zone
  const triggerProgress = 0.06;
  const triggerTimeS = 13.0;

  /** @type {'idle'|'warn'|'gust'|'fade'|'done'} */
  let phase = 'idle';
  let elapsed = 0;
  let phaseTime = 0;
  let buffetTimer = 0;
  let eventOpen = false;

  function emitStart() {
    if (eventOpen) return;
    eventOpen = true;
    bus.emit('event:start', { zone: 'intake', name: EVENT_NAME, duration: GUST_DUR });
  }

  function emitEnd() {
    if (!eventOpen) return;
    eventOpen = false;
    bus.emit('event:end', { zone: 'intake', name: EVENT_NAME });
  }

  function updateDust(dt, strength) {
    if (strength <= 0.01) {
      dustPoints.visible = false;
      return;
    }
    dustPoints.visible = true;
    dustMat.opacity = Math.min(0.62, strength * 0.58);
    const p = player.position;
    const attr = dustGeo.getAttribute('position');
    const arr = attr.array;

    for (let i = 0; i < STREAK_COUNT; i++) {
      const i3 = i * 3;
      offsets[i3 + 2] += speeds[i] * (0.4 + 0.6 * strength) * dt;
      if (offsets[i3 + 2] > 14) {
        offsets[i3 + 2] = -14 - Math.random() * 6;
        offsets[i3] = (Math.random() - 0.5) * 14;
        offsets[i3 + 1] = (Math.random() - 0.45) * 8;
      }
      const lateral = offsets[i3];
      const vert = offsets[i3 + 1];
      const along = offsets[i3 + 2];
      arr[i3] = p.x + sideDir.x * lateral + gustDir.x * along;
      arr[i3 + 1] = p.y + vert;
      arr[i3 + 2] = p.z + sideDir.z * lateral + gustDir.z * along;
    }
    attr.needsUpdate = true;
  }

  function applyWindPush(dt, strength) {
    if (strength <= 0 || player.isDashing) return;
    const vel = player.velocity;
    const alongSpeed = vel.x * gustDir.x + vel.z * gustDir.z;
    // Gentle tailwind cap: strong feel without throwing the player off control
    const maxBoostSpeed = player.grounded ? 5.6 : 6.8;
    const targetAccel = (player.grounded ? 14.0 : 18.5) * strength;
    if (alongSpeed < maxBoostSpeed) {
      const delta = Math.min(targetAccel * dt, maxBoostSpeed - alongSpeed);
      vel.x += gustDir.x * delta;
      vel.z += gustDir.z * delta;
    }
    // Very slight cross-turbulence wobble so the airflow feels alive
    const sway = Math.sin(elapsed * 4.7) * 1.4 * strength * dt;
    vel.x += sideDir.x * sway;
    vel.z += sideDir.z * sway;
  }

  function update(dt) {
    if (phase === 'done') return;
    elapsed += dt;

    if (phase === 'idle') {
      const p = player.position;
      const proj = (p.x - route.spawn.x) * route.dir.x + (p.z - route.spawn.z) * route.dir.z;
      const prog = proj / route.length;
      if (prog >= triggerProgress || elapsed >= triggerTimeS) {
        rig.capture();
        phase = 'warn';
        phaseTime = 0;
        emitStart();
        player.triggerShake(0.03, 0.35);
      }
      return;
    }

    phaseTime += dt;

    if (phase === 'warn') {
      const k = Math.min(1, phaseTime / WARN_DUR);
      const pulse = 0.5 + 0.5 * Math.sin(phaseTime * 14);
      rig.applyLights(1 + k * 0.14 * pulse, { tintHex: 0xbce6ff, tintAmount: 0.16 * k });
      rig.applyFog({ tintHex: 0x16293d, tintAmount: 0.15 * k, densityMult: 1 + 0.18 * k });
      updateDust(dt, k * 0.35);
      if (phaseTime >= WARN_DUR) {
        phase = 'gust';
        phaseTime = 0;
        buffetTimer = 0;
        player.triggerShake(0.055, 0.4);
      }
      return;
    }

    if (phase === 'gust') {
      const rampIn = Math.min(1, phaseTime / 0.55);
      const rampOut = Math.min(1, (GUST_DUR - phaseTime) / 0.65);
      const strength = Math.max(0, Math.min(rampIn, rampOut));

      applyWindPush(dt, strength);
      updateDust(dt, strength);

      // Subtle cool chassis wash & light shaft haze during peak airflow
      const wobble = 0.06 * Math.sin(phaseTime * 9.3);
      rig.applyLights(1 + (0.18 + wobble) * strength, { tintHex: 0xc2ecff, tintAmount: 0.2 * strength });
      rig.applyFog({ tintHex: 0x1c3147, tintAmount: 0.22 * strength, densityMult: 1 + 0.32 * strength });

      buffetTimer -= dt;
      if (buffetTimer <= 0) {
        buffetTimer = 0.22;
        player.triggerShake(0.028 * strength, 0.24);
      }

      if (phaseTime >= GUST_DUR) {
        phase = 'fade';
        phaseTime = 0;
      }
      return;
    }

    if (phase === 'fade') {
      const k = 1 - Math.min(1, phaseTime / FADE_DUR);
      rig.applyLights(1 + 0.1 * k, { tintHex: 0xc2ecff, tintAmount: 0.12 * k });
      rig.applyFog({ tintHex: 0x1c3147, tintAmount: 0.14 * k, densityMult: 1 + 0.18 * k });
      updateDust(dt, k * 0.3);
      if (phaseTime >= FADE_DUR) {
        rig.restore();
        dustPoints.visible = false;
        emitEnd();
        phase = 'done';
      }
    }
  }

  function reset() {
    rig.restore();
    dustPoints.visible = false;
    dustMat.opacity = 0;
    if (eventOpen) emitEnd();
    phase = 'idle';
    elapsed = 0;
    phaseTime = 0;
    buffetTimer = 0;
  }

  function dispose() {
    reset();
    rig.clear();
    scene.remove(group);
    dustGeo.dispose();
    dustMat.dispose();
  }

  return { update, reset, dispose };
}
