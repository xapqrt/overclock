/**
 * BOARD CITY set-piece: "BROWNOUT"
 * Power sag hits the PCB: warning voltage flicker, ~7 s dramatic blackout leaving
 * emissive status LEDs / tokens / checkpoints brightly visible, mild heat tension,
 * subtle player-side emergency fill light, then crisp surge snap-back.
 */
import { createLightRigSnapshot } from './lightRig.js';

const EVENT_NAME = 'BROWNOUT';
const WARN_DUR = 1.1;
const DARK_DUR = 7.0;
const RECOVER_DUR = 0.85;

/**
 * Compute horizontal route progress (0..1) from spawn to exit.
 */
function routeMetrics(THREE, level) {
  const spawn = level.spawn || new THREE.Vector3(0, 0, 55);
  const exit = level.exit?.position || new THREE.Vector3(0, 0, -112);
  const dir = new THREE.Vector3(exit.x - spawn.x, 0, exit.z - spawn.z);
  const length = Math.max(1, dir.length());
  dir.divideScalar(length);
  return { spawn, exit, dir, length };
}

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ player: any, heat: any, level: any }} deps
 */
export function createBoardBrownout(ctx, { player, heat, level, getSettings }) {
  // REDUCE FLASHING (review B, 5): no blinks, a slow flare and a soft power-on
  const calm = () => Boolean(getSettings?.()?.reduceFlashing);
  const { THREE, scene, bus } = ctx;
  const route = routeMetrics(THREE, level);

  const group = new THREE.Group();
  group.name = 'event-brownout';
  scene.add(group);

  const rig = createLightRigSnapshot(ctx, group);

  // Restrained amber emergency LED glow near the drone so platform edges stay fair in blackout
  const emergencyLight = new THREE.PointLight(0xff9b32, 0, 18, 1.7);
  emergencyLight.visible = true; // always in the light list at intensity 0, so turning it up never recompiles materials (review A, 15)
  group.add(emergencyLight);

  // Review E, 6: 0.25 landed mid-ferry; 0.35 is the court. The time fallback waits for solid, still ground.
  const triggerProgress = 0.35;
  const triggerTimeS = 16.0;

  /** @type {'idle'|'warn'|'dark'|'recover'|'done'} */
  let phase = 'idle';
  let elapsed = 0;
  let phaseTime = 0;
  let eventOpen = false;
  let didInitialSurge = false;
  // Round 12: a ground pound in the dark flashes the drone's lamp (reuses emergencyLight, so no new light and no
  // shader recompile). Costs a little heat, so it's a choice.
  let flare = 0;
  let flareRise = 1; // 1 = instant; under REDUCE FLASHING the flare ramps up over ~150 ms
  const offPound = bus.on('pound', () => {
    if (phase !== 'dark') return;
    flare = 1;
    flareRise = calm() ? 0 : 1;
    heat?.addHeat?.(1.5, false);
  });

  function emitStart() {
    if (eventOpen) return;
    eventOpen = true;
    bus.emit('event:start', { zone: 'board', name: EVENT_NAME, duration: DARK_DUR });
  }

  function emitEnd(aborted = false) {
    if (!eventOpen) return;
    eventOpen = false;
    // round P: where the drone stands, so the rail's power-on front can start just behind it instead of at the zone start
    bus.emit('event:end', { zone: 'board', name: EVENT_NAME, aborted, at: { x: player.position.x, z: player.position.z } });
  }

  function update(dt) {
    if (phase === 'done') return;
    elapsed += dt;

    if (phase === 'idle') {
      const p = player.position;
      const proj = (p.x - route.spawn.x) * route.dir.x + (p.z - route.spawn.z) * route.dir.z;
      const prog = proj / route.length;
      const steady = player.groundedStatic ?? player.grounded;
      if ((prog >= triggerProgress && steady !== false) || (elapsed >= triggerTimeS && steady)) {
        rig.capture();
        phase = 'warn';
        phaseTime = 0;
        didInitialSurge = false;
        emitStart();
        player.triggerShake(0.035, 0.28);
      }
      return;
    }

    phaseTime += dt;

    if (phase === 'warn') {
      // Two restrained voltage-dip blinks before main rail drops
      let mult = 1.0;
      if (calm()) mult = Math.max(0, 1 - phaseTime / WARN_DUR); // one steady fade, no voltage-dip blinks
      else if (phaseTime > 0.15 && phaseTime < 0.34) mult = 0.35;
      else if (phaseTime >= 0.34 && phaseTime < 0.58) mult = 0.85;
      else if (phaseTime >= 0.58 && phaseTime < 0.78) mult = 0.2;
      else if (phaseTime >= 0.78) mult = 0.65 * (1 - (phaseTime - 0.78) / 0.32);

      rig.applyLights(Math.max(0.08, mult), { pointFloor: 0.2 });
      rig.applyEnv(Math.max(0.14, mult));
      rig.applyFog({ tintHex: 0x050908, tintAmount: 0.45 * (1 - mult), densityMult: 1 + 0.15 * (1 - mult) });
      rig.applyBackground({ mult: Math.max(0.35, mult) });

      if (phaseTime >= WARN_DUR) {
        phase = 'dark';
        phaseTime = 0;
        flare = 0;
        // (light stays visible; intensity drives it)
        bus.emit('brownout:dark', {});
        player.triggerShake(0.045, 0.3);
      }
      return;
    }

    if (phase === 'dark') {
      // Slight gentle power-rail flicker without harsh strobing
      const hum = 0.02 * Math.sin(phaseTime * 5.2);
      rig.applyLights(0.08 + hum, { tintHex: 0x3b4e63, tintAmount: 0.35, pointFloor: 0.14 });
      rig.applyEnv(0.1);
      rig.applyFog({ tintHex: 0x040706, tintAmount: 0.72, densityMult: 1.28 });
      rig.applyBackground({ mult: 0.22 });

      // Subtle drone emergency headlamp (amber LED cast)
      emergencyLight.position.set(player.position.x, player.position.y + 0.9, player.position.z);
      flare = Math.max(0, flare - dt / 1.4);
      flareRise = Math.min(1, flareRise + dt / 0.15);
      const f = flare * flare * flareRise;
      emergencyLight.intensity = 3.2 + 0.45 * Math.sin(phaseTime * 3.1) + f * (calm() ? 6 : 16);
      emergencyLight.distance = 18 + f * 20;

      // Mild heat tension during blackout (never unfairly instant-kills near 100 °C)
      if (heat && heat.temp < 94) {
        heat.addHeat(1.55 * dt, false);
      }

      if (phaseTime >= DARK_DUR) {
        phase = 'recover';
        // round Q: the moment the rails come back (the zone's power-on front restarts here, behind the drone)
        bus.emit('brownout:power', { at: { x: player.position.x, z: player.position.z }, calm: calm() });
        phaseTime = 0;
        emergencyLight.intensity = 0;
        emergencyLight.intensity = 0;
        emergencyLight.distance = 18;
        flare = 0;
      }
      return;
    }

    if (phase === 'recover') {
      if (!didInitialSurge) {
        didInitialSurge = true;
        player.triggerShake(0.055, 0.26);
      }
      // Crisp bright power-on surge (1.55x) settling cleanly back to 1.0x
      const k = Math.min(1, phaseTime / RECOVER_DUR);
      const easeOut = 1 - Math.pow(1 - k, 3);
      const surge = 1 + (calm() ? 0.1 : 0.55) * (1 - easeOut);
      rig.applyLights(surge, { tintHex: 0xeaf4ff, tintAmount: 0.22 * (1 - easeOut) });
      rig.applyEnv(1 + 0.35 * (1 - easeOut));
      rig.applyFog({ densityMult: 1 });
      rig.applyBackground({ mult: 1 + 0.25 * (1 - easeOut) });

      if (phaseTime >= RECOVER_DUR) {
        rig.restore();
        emitEnd();
        phase = 'done';
      }
    }
  }

  function reset() {
    rig.restore();
    emergencyLight.intensity = 0;
    emergencyLight.intensity = 0;
    if (eventOpen) emitEnd(true); // reset/dispose: the set piece was abandoned, not finished
    phase = 'idle';
    elapsed = 0;
    phaseTime = 0;
    didInitialSurge = false;
  }

  function dispose() {
    offPound?.();
    reset();
    rig.clear();
    scene.remove(group);
  }

  return { update, reset, dispose };
}
