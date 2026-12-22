/**
 * INTAKE set-piece: "FAN SURGE" v2 (docs/VERTICAL_SLICE.md beat 8, option (a)).
 *
 * When the drone reaches the upper manifold bridge, the intake fan behind it over-speeds. Airflow then pushes along the
 * heat-pipe bridges (tailwind) and swings across them in gusts (crosswind), with dust showing the flow. Three breaker
 * plates sit on the bridge and the manifold block: ground-pound one and the fan steps down a third; trip all three and
 * the surge ends. The plates are optional: unpounded, the wind stays strong but crossable (faster, riskier).
 *
 * Level config (`level.surge`): { triggerZ, endZ, plates: Vector3[] }. Falls back to the v1 timing if absent.
 * Emits: event:start / event:end (narrator, HUD), surge:breaker { index, left } (game.js plays sound + HUD line).
 */
import { createLightRigSnapshot } from './lightRig.js';

const EVENT_NAME = 'FAN SURGE';
const WARN_DUR = 1.2;
const FADE_DUR = 1.0;
const PLATE_RADIUS = 1.35; // m, pound landing distance that trips a plate
const TAIL_MAX_GROUND = 10.4; // m/s along the route the tailwind tops up to (walk 8.8)
const TAIL_MAX_AIR = 11.2;
const TAIL_ACCEL = 16; // m/s² at full strength
const CROSS_ACCEL = 7.5; // m/s² peak sideways gust at full strength
const CROSS_PERIOD = 2.6; // s

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ player: any, heat: any, level: any }} deps
 */
export function createIntakeFanSurge(ctx, { player, level, getSettings }) {
  // round P: REDUCE FLASHING swaps the warning's scene-wide light pulse and the breaker LED blink for steady ramps
  const calm = () => Boolean(getSettings?.()?.reduceFlashing);
  const { THREE, scene, bus } = ctx;
  const cfg = level.surge || null;
  const plates = cfg?.plates ?? [];

  // Airflow runs from the fan toward the exit along the route (−z in INTAKE)
  const spawn = level.spawn || new THREE.Vector3(0, 0, 0);
  const exit = level.exit?.position || new THREE.Vector3(0, 0, -100);
  const gustDir = new THREE.Vector3(exit.x - spawn.x, 0, exit.z - spawn.z).normalize();
  const sideDir = new THREE.Vector3(-gustDir.z, 0, gustDir.x);

  const group = new THREE.Group();
  group.name = 'event-fan-surge';
  scene.add(group);
  const rig = createLightRigSnapshot(ctx, group);
  const disposables = [];

  // ---------------------------------------------------------------- dust streaks (airflow made visible)
  const STREAK_COUNT = 160;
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
  disposables.push(dustGeo, dustMat);
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  dustPoints.visible = false;
  group.add(dustPoints);

  // ---------------------------------------------------------------- breaker plates
  const plateBase = new THREE.MeshStandardMaterial({ color: 0x4a4f55, metalness: 0.85, roughness: 0.38 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.2, roughness: 0.6 });
  const plateGeo = new THREE.BoxGeometry(1.5, 0.12, 1.5);
  const stripeGeo = new THREE.BoxGeometry(1.52, 0.02, 0.16);
  const ledGeo = new THREE.BoxGeometry(0.16, 0.06, 0.1);
  disposables.push(plateBase, stripeMat, plateGeo, stripeGeo, ledGeo);
  const plateState = plates.map((pos) => {
    const g = new THREE.Group();
    g.position.copy(pos);
    const base = new THREE.Mesh(plateGeo, plateBase);
    base.position.y = 0.06;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);
    for (const z of [-0.45, 0, 0.45]) {
      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.position.set(0, 0.125, z);
      st.rotation.y = 0.785;
      g.add(st);
    }
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff6a3a, emissiveIntensity: 0.4 });
    disposables.push(ledMat);
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(0.62, 0.15, 0.62);
    g.add(led);
    group.add(g);
    return { pos, group: g, base, ledMat, tripped: false, sink: 0 };
  });

  // ---------------------------------------------------------------- lint tufts (round L)
  // Grey dust-lint clumps rest on the bridges ahead; when the gust reaches them they lift and tumble toward the exit,
  // swinging with the same crosswind that pushes the drone, so the wind's direction and rhythm show before it hits.
  // round O: every home over a real deck (three missed their bridges before)
  const TUFT_HOME = [[-1.6, -64.5], [1.2, -68], [-1.8, -74.5], [-1.8, -78.5], [-2.6, -84], [0.6, -87.8], [2.0, -95], [1.8, -99.4]];
  // walkable deck rectangles at top 9.9: [minX, maxX, minZ, maxZ]
  const TUFT_DECKS = [[-4, 4, -70.5, -61.5], [-2.64, -0.96, -80, -72], [-3.9, 3.9, -88.5, -81.5], [1.16, 2.84, -97, -90], [-4.9, 4.9, -113, -98.5]];
  const overDeck = (p) => TUFT_DECKS.some(([x0, x1, z0, z1]) => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1);
  const tuftGeo = new THREE.IcosahedronGeometry(0.16, 1);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x77746e, roughness: 0.97, metalness: 0, flatShading: false });
  disposables.push(tuftGeo, tuftMat);
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFT_HOME.length);
  tufts.frustumCulled = false;
  group.add(tufts);
  const tuftState = TUFT_HOME.map(([x, z]) => ({ h: new THREE.Vector3(x, 0, z), p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, live: false, ok: false }));
  const tM = new THREE.Matrix4();
  const tQ = new THREE.Quaternion();
  const tS = new THREE.Vector3();
  let tuftsPlaced = false;
  function placeTufts() {
    // rest each tuft on whatever surface is under it (colliders exist only after the level is built)
    const RAPIER = ctx.RAPIER;
    if (!RAPIER || !ctx.world) return;
    const ray = new RAPIER.Ray({ x: 0, y: 16, z: 0 }, { x: 0, y: -1, z: 0 });
    for (const u of tuftState) {
      ray.origin.x = u.h.x;
      ray.origin.y = 16;
      ray.origin.z = u.h.z;
      const hit = ctx.world.castRay(ray, 9, true, undefined, undefined, player.collider);
      u.ok = Boolean(hit);
      if (hit) u.h.y = 16 - hit.timeOfImpact + 0.06;
      u.o = u.h.clone(); // original home (h moves to wherever a tuft settles)
      u.p.copy(u.h);
    }
    // round M: rays don't see colliders until one physics step has run, so keep retrying until one lands
    tuftsPlaced = tuftState.some((u) => u.ok);
  }
  function drawTufts() {
    for (let i = 0; i < tuftState.length; i++) {
      const u = tuftState[i];
      const visible = u.ok && u.p.y > u.h.y - 25;
      tS.set(visible ? 1.1 : 0, visible ? 0.38 : 0, visible ? 1.1 : 0); // squashed, so a clump reads as lint, not a pebble
      tQ.setFromAxisAngle(sideDir, u.r);
      tufts.setMatrixAt(i, tM.compose(u.p, tQ, tS));
    }
    tufts.instanceMatrix.needsUpdate = true;
  }
  drawTufts(); // hidden until placed on the first update
  function resetTufts() {
    for (const u of tuftState) {
      if (u.o) u.h.copy(u.o);
      u.live = false;
      u.r = 0;
      u.v.set(0, 0, 0);
      u.p.copy(u.h);
    }
    drawTufts();
  }
  function updateTufts(dt, strength) {
    if (!tuftsPlaced && elapsed > 0.1) {
      placeTufts();
      drawTufts();
    }
    // round P: live tufts keep falling and settling after the gust (they froze in mid-air before)
    let anyLive = false;
    for (const u of tuftState) if (u.live) anyLive = true;
    if (strength <= 0 && !anyLive) return;
    const cross = Math.sin((elapsed * Math.PI * 2) / CROSS_PERIOD);
    let moved = false;
    for (const u of tuftState) {
      if (!u.ok) continue;
      if (!u.live && strength > 0.2 && u.h.distanceToSquared(player.position) < 225) {
        u.live = true;
        u.v.set(0, 2 + Math.random() * 2, 0);
      }
      if (!u.live) continue;
      moved = true;
      u.v.addScaledVector(gustDir, 22 * strength * dt).addScaledVector(sideDir, cross * 9 * strength * dt);
      u.v.y -= 6 * dt;
      if (strength < 0.2) {
        u.v.x *= 1 - Math.min(1, dt * 1.5);
        u.v.z *= 1 - Math.min(1, dt * 1.5);
      }
      const sp = u.v.length();
      if (sp > 12) u.v.multiplyScalar(12 / sp);
      u.p.addScaledVector(u.v, dt);
      // skid along the deck instead of sinking through it while still over the bridge line
      if (u.p.y < u.h.y && u.p.y > u.h.y - 0.5 && overDeck(u.p)) {
        u.p.y = u.h.y;
        u.v.y = Math.max(0, u.v.y) + (strength > 0.5 ? 1.2 : 0);
        if (strength < 0.2 && Math.hypot(u.v.x, u.v.z) < 0.15) {
          u.v.set(0, 0, 0);
          u.live = false; // settled where it landed
          u.h.copy(u.p);
        }
      }
      if (u.p.y < u.h.y - 25) u.live = false;
      u.r += 8 * dt;
    }
    if (moved) drawTufts(); // round P: no matrix upload while every tuft is at rest
  }

  /** @type {'idle'|'warn'|'gust'|'fade'|'done'} */
  let phase = 'idle';
  let elapsed = 0;
  let phaseTime = 0;
  let buffetTimer = 0;
  let eventOpen = false;
  let level01 = 1; // surge level: 1 = full, steps down by 1/3 per tripped plate
  let levelSmooth = 1;

  function emitStart() {
    if (eventOpen) return;
    eventOpen = true;
    bus.emit('event:start', { zone: 'intake', name: EVENT_NAME, duration: 0 });
  }
  function emitEnd(aborted = false) {
    if (!eventOpen) return;
    eventOpen = false;
    bus.emit('event:end', { zone: 'intake', name: EVENT_NAME, aborted });
  }

  function updateDust(dt, strength) {
    if (strength <= 0.01) {
      dustPoints.visible = false;
      return;
    }
    dustPoints.visible = true;
    dustMat.opacity = Math.min(0.62, strength * 0.58);
    const p = player.position;
    const arr = dustGeo.getAttribute('position').array;
    const cross = Math.sin((elapsed * Math.PI * 2) / CROSS_PERIOD) * strength;
    for (let i = 0; i < STREAK_COUNT; i++) {
      const i3 = i * 3;
      offsets[i3 + 2] += speeds[i] * (0.4 + 0.6 * strength) * dt;
      offsets[i3] += cross * 9 * dt;
      if (offsets[i3 + 2] > 14 || Math.abs(offsets[i3]) > 9) {
        offsets[i3 + 2] = -14 - Math.random() * 6;
        offsets[i3] = (Math.random() - 0.5) * 14;
        offsets[i3 + 1] = (Math.random() - 0.45) * 8;
      }
      const lateral = offsets[i3];
      const along = offsets[i3 + 2];
      arr[i3] = p.x + sideDir.x * lateral + gustDir.x * along;
      arr[i3 + 1] = p.y + offsets[i3 + 1];
      arr[i3 + 2] = p.z + sideDir.z * lateral + gustDir.z * along;
    }
    dustGeo.getAttribute('position').needsUpdate = true;
  }

  function applyWind(dt, strength) {
    if (strength <= 0 || player.isDashing) return;
    const vel = player.velocity;
    const alongSpeed = vel.x * gustDir.x + vel.z * gustDir.z;
    const cap = player.grounded ? TAIL_MAX_GROUND : TAIL_MAX_AIR;
    if (alongSpeed < cap) {
      const delta = Math.min(TAIL_ACCEL * strength * dt, cap - alongSpeed);
      vel.x += gustDir.x * delta;
      vel.z += gustDir.z * delta;
    }
    // Crosswind gusts: the dangerous half of the surge on 1.7 m wide pipe bridges. Weaker on the ground (grip).
    const gust = Math.sin((elapsed * Math.PI * 2) / CROSS_PERIOD) * CROSS_ACCEL * strength * (player.grounded ? 0.55 : 1) * dt;
    vel.x += sideDir.x * gust;
    vel.z += sideDir.z * gust;
  }

  function onPound(pos) {
    if (phase === 'done' || !pos) return;
    for (let i = 0; i < plateState.length; i++) {
      const ps = plateState[i];
      if (ps.tripped) continue;
      const dx = pos.x - ps.pos.x;
      const dz = pos.z - ps.pos.z;
      if (dx * dx + dz * dz <= PLATE_RADIUS * PLATE_RADIUS && Math.abs(pos.y - ps.pos.y) < 1.8) {
        ps.tripped = true;
        ps.sink = 1;
        ps.ledMat.emissive.setHex(0x38ff8a);
        ps.ledMat.emissiveIntensity = 2.6;
        const left = plateState.filter((p) => !p.tripped).length;
        level01 = plateState.length ? left / plateState.length : 0;
        player.triggerShake(0.07, 0.3);
        bus.emit('surge:breaker', { index: i, left, active: phase === 'warn' || phase === 'gust' });
        if (left === 0 && (phase === 'warn' || phase === 'gust')) {
          phase = 'fade';
          phaseTime = 0;
        }
        break;
      }
    }
  }
  const offPound = bus.on('pound', onPound);
  // Review E, 1: a respawn behind the trigger line calms the surge (tripped breakers stay tripped); crossing the
  // line again starts it again. Checked on the next update, after the respawn teleport has landed.
  let respawnCheck = false;
  const offRespawn = bus.on('player:respawn', () => {
    respawnCheck = true;
  });

  function shouldTrigger() {
    if (cfg && Number.isFinite(cfg.triggerZ)) return player.position.z <= cfg.triggerZ;
    // v1 fallback: early in the zone
    return elapsed >= 13;
  }

  function surgeOver() {
    return cfg && Number.isFinite(cfg.endZ) && player.position.z <= cfg.endZ;
  }

  function update(dt) {
    elapsed += dt;
    // Plate animation runs whatever the phase
    for (const ps of plateState) {
      if (ps.sink > 0) ps.sink = Math.max(0, ps.sink - dt * 3);
      ps.base.position.y = 0.06 - (ps.tripped ? 0.05 : 0) - ps.sink * 0.04;
      if (!ps.tripped) ps.ledMat.emissiveIntensity = phase === 'gust' || phase === 'warn' ? (calm() ? 1.8 : 1.4 + Math.sin(elapsed * 10) * 0.9) : 0.4;
    }
    if (respawnCheck) {
      respawnCheck = false;
      if ((phase === 'warn' || phase === 'gust' || phase === 'fade') && cfg && Number.isFinite(cfg.triggerZ) && player.position.z > cfg.triggerZ) {
        rig.restore();
        dustPoints.visible = false;
        dustMat.opacity = 0;
        emitEnd(true);
        phase = 'idle';
        phaseTime = 0;
        levelSmooth = level01;
        resetTufts();
      }
    }
    if (phase === 'fade' || phase === 'done') updateTufts(dt, 0);
    if (phase === 'done') return;

    if (phase === 'idle') {
      if (!tuftsPlaced) updateTufts(dt, 0);
      if (shouldTrigger()) {
        rig.capture();
        phase = level01 <= 0 ? 'done' : 'warn';
        phaseTime = 0;
        if (phase === 'warn') {
          emitStart();
          player.triggerShake(0.035, 0.4);
        }
      }
      return;
    }

    phaseTime += dt;
    levelSmooth += (level01 - levelSmooth) * Math.min(1, dt * 3);

    if (phase === 'warn') {
      const k = Math.min(1, phaseTime / WARN_DUR);
      const pulse = calm() ? 0.5 : 0.5 + 0.5 * Math.sin(phaseTime * 14);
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
      // Never weaker than 35 % until it ends, so a stepped-down surge still reads as a surge
      const strength = rampIn * (0.35 + 0.65 * levelSmooth);
      applyWind(dt, strength);
      updateDust(dt, strength);
      updateTufts(dt, strength);
      const wobble = 0.06 * Math.sin(phaseTime * 9.3);
      rig.applyLights(1 + (0.18 + wobble) * strength, { tintHex: 0xc2ecff, tintAmount: 0.2 * strength });
      rig.applyFog({ tintHex: 0x1c3147, tintAmount: 0.22 * strength, densityMult: 1 + 0.32 * strength });
      buffetTimer -= dt;
      if (buffetTimer <= 0) {
        buffetTimer = 0.22;
        player.triggerShake(0.028 * strength, 0.24);
      }
      if (surgeOver() || (!cfg && phaseTime >= 6)) {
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
    if (eventOpen) emitEnd(true); // reset/dispose: the set piece was abandoned, not finished
    phase = 'idle';
    respawnCheck = false;
    resetTufts();
    elapsed = 0;
    phaseTime = 0;
    buffetTimer = 0;
    level01 = 1;
    levelSmooth = 1;
    for (const ps of plateState) {
      ps.tripped = false;
      ps.sink = 0;
      ps.ledMat.emissive.setHex(0xff6a3a);
      ps.ledMat.emissiveIntensity = 0.4;
    }
  }

  function dispose() {
    reset();
    offPound?.();
    offRespawn?.();
    rig.clear();
    scene.remove(group);
    for (const d of disposables) d.dispose();
  }

  return {
    update,
    reset,
    dispose,
    /** QA */
    debugState: () => ({ phase, level: level01, tripped: plateState.filter((p) => p.tripped).length }),
  };
}
