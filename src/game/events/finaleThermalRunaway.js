/**
 * FINALE set-piece: "THERMAL RUNAWAY"
 * A rising luminous heat-front wall plane chases the player upward along the silicon die climb.
 * Pulses amber/red emergency lighting and steadily ramps core temperature pressure until
 * the player reaches the exit, dies, or restarts.
 */
import { createLightRigSnapshot } from './lightRig.js';

const EVENT_NAME = 'THERMAL RUNAWAY';
const WARN_DUR = 1.0;

/**
 * Compute horizontal route metrics from spawn to exit.
 */
function routeMetrics(THREE, level) {
  const spawn = level.spawn || new THREE.Vector3(0, 0.85, 36);
  const exit = level.exit?.position || new THREE.Vector3(0, 11.9, -45.5);
  const dir = new THREE.Vector3(exit.x - spawn.x, 0, exit.z - spawn.z);
  const length = Math.max(1, dir.length());
  dir.divideScalar(length);
  return { spawn, exit, dir, length };
}

/**
 * Build a soft amber-red thermal shimmer wall texture via Canvas2D (WebGPU + WebGL safe).
 */
function createHeatWallTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 256);

    // Horizontal edge falloff mask drawn via layered radial/linear gradients
    const vGrad = g.createLinearGradient(0, 256, 0, 0);
    vGrad.addColorStop(0.0, 'rgba(255, 62, 24, 0.72)');
    vGrad.addColorStop(0.35, 'rgba(255, 112, 28, 0.42)');
    vGrad.addColorStop(0.75, 'rgba(255, 164, 48, 0.14)');
    vGrad.addColorStop(1.0, 'rgba(255, 180, 72, 0.0)');
    g.fillStyle = vGrad;
    g.fillRect(0, 0, 512, 256);

    // Faint precision scanlines evoking a thermal-camera front (subtle, hardware tone)
    g.fillStyle = 'rgba(255, 220, 170, 0.08)';
    for (let y = 0; y < 256; y += 8) {
      g.fillRect(0, y, 512, 1.5);
    }

    // Soft bright base ribbon where the heat front meets the substrate/die
    const baseGrad = g.createLinearGradient(0, 256, 0, 212);
    baseGrad.addColorStop(0.0, 'rgba(255, 214, 130, 0.78)');
    baseGrad.addColorStop(1.0, 'rgba(255, 80, 32, 0.0)');
    g.fillStyle = baseGrad;
    g.fillRect(0, 212, 512, 44);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ player: any, heat: any, level: any }} deps
 */
export function createFinaleThermalRunaway(ctx, { player, heat, level }) {
  const { THREE, scene, bus } = ctx;
  const route = routeMetrics(THREE, level);

  const group = new THREE.Group();
  group.name = 'event-thermal-runaway';
  scene.add(group);

  const rig = createLightRigSnapshot(ctx, group);

  const wallTex = createHeatWallTexture(THREE);
  const wallGeo = new THREE.PlaneGeometry(54, 24);
  const wallMat = new THREE.MeshBasicMaterial({
    map: wallTex,
    color: 0xff6228,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.visible = false;
  // Face along the route direction
  wallMesh.rotation.y = Math.atan2(route.dir.x, route.dir.z);
  group.add(wallMesh);

  // Subtle trailing hot-zone rim light riding just ahead of the heat wall
  const wallLight = new THREE.PointLight(0xff5220, 0, 42, 1.35);
  wallLight.visible = true; // always in the light list at intensity 0 (review A, 15)
  group.add(wallLight);

  const triggerProgress = 0.14;
  const triggerTimeS = 10.0;

  /** @type {'idle'|'warn'|'chase'|'done'} */
  let phase = 'idle';
  let elapsed = 0;
  let phaseTime = 0;
  let wallProgressM = -16; // distance along spawn->exit axis
  let rumbleTimer = 0;
  let eventOpen = false;
  let closeWarned = false;
  // Round 13: the cap bank vents the front. A discharge during the chase knocks the wall back 10 m.
  const offDischarge = bus.on('interact:discharge', () => {
    if (phase !== 'chase') return;
    wallProgressM -= 10;
    player.triggerShake(0.05, 0.3);
    bus.emit('runaway:pushed', {});
  });

  // Review A, finding 13: after a fall respawn the wall may be ahead of you; pull it back behind the checkpoint
  const offRespawn = bus.on('player:respawn', () => {
    if (phase !== 'chase' && phase !== 'warn') return;
    const p = player.position;
    const progM = (p.x - route.spawn.x) * route.dir.x + (p.z - route.spawn.z) * route.dir.z;
    wallProgressM = Math.min(wallProgressM, progM - 12);
    closeWarned = false;
  });

  function emitStart() {
    if (eventOpen) return;
    eventOpen = true;
    bus.emit('event:start', { zone: 'finale', name: EVENT_NAME });
  }

  function emitEnd(aborted = false) {
    if (!eventOpen) return;
    eventOpen = false;
    bus.emit('event:end', { zone: 'finale', name: EVENT_NAME, aborted });
  }

  function placeWall(progM) {
    const t = Math.max(0, Math.min(1, progM / route.length));
    const wx = route.spawn.x + route.dir.x * progM;
    const wz = route.spawn.z + route.dir.z * progM;
    const baseY = route.spawn.y + (route.exit.y - route.spawn.y) * t;
    wallMesh.position.set(wx, baseY + 8.5, wz);
    wallLight.position.set(wx + route.dir.x * 3.5, baseY + 4.5, wz + route.dir.z * 3.5);
  }

  function update(dt) {
    if (phase === 'done') return;
    elapsed += dt;

    const p = player.position;
    const playerProgM = (p.x - route.spawn.x) * route.dir.x + (p.z - route.spawn.z) * route.dir.z;
    const playerProg = playerProgM / route.length;

    if (phase === 'idle') {
      if (playerProg >= triggerProgress || elapsed >= triggerTimeS) {
        rig.capture();
        phase = 'warn';
        phaseTime = 0;
        wallProgressM = Math.max(-10, playerProgM - 20);
        placeWall(wallProgressM);
        wallMesh.visible = true;
        // (light stays visible; intensity drives it)
        emitStart();
        player.triggerShake(0.05, 0.35);
      }
      return;
    }

    phaseTime += dt;

    if (phase === 'warn') {
      const k = Math.min(1, phaseTime / WARN_DUR);
      const pulse = 0.5 + 0.5 * Math.sin(phaseTime * 6.5);
      wallMat.opacity = k * 0.45;
      wallLight.intensity = k * (18 + 8 * pulse);
      rig.applyLights(1 + 0.08 * pulse * k, { tintHex: 0xff6e2a, tintAmount: 0.24 * k * pulse });
      rig.applyFog({ tintHex: 0x3b1208, tintAmount: 0.25 * k, densityMult: 1 + 0.14 * k });
      placeWall(wallProgressM);
      if (phaseTime >= WARN_DUR) {
        phase = 'chase';
        phaseTime = 0;
      }
      return;
    }

    if (phase === 'chase') {
      // Wall advances continuously up the die climb, staying threatening without unfair teleporting
      const gap = playerProgM - wallProgressM;
      let speed = 3.9;
      if (gap > 24) speed = 6.6;
      else if (gap > 16) speed = 5.0;
      else if (gap < 5) speed = 2.7;

      wallProgressM = Math.min(route.length + 1.5, wallProgressM + speed * dt);
      placeWall(wallProgressM);

      // Smooth amber/red thermal pulse (~0.65 Hz, restrained and non-strobing)
      const pulse = 0.5 + 0.5 * Math.sin(phaseTime * 4.1);
      const proximity = Math.max(0, Math.min(1, 1 - (gap - 2) / 22));

      wallMat.opacity = 0.52 + 0.18 * pulse + 0.16 * proximity;
      wallMat.color.setHex(pulse > 0.55 ? 0xff4622 : 0xff7b28);
      wallLight.intensity = 22 + 10 * pulse + 14 * proximity;

      rig.applyLights(0.92 + 0.16 * pulse, {
        tintHex: pulse > 0.5 ? 0xff4c24 : 0xff8a2a,
        tintAmount: 0.26 + 0.2 * pulse + 0.12 * proximity,
      });
      rig.applyFog({
        tintHex: 0x421006,
        tintAmount: 0.34 + 0.22 * pulse + 0.14 * proximity,
        densityMult: 1.18 + 0.18 * proximity,
      });
      rig.applyBackground({
        tintHex: 0x260904,
        tintAmount: 0.35 + 0.18 * pulse,
      });

      // Steady heat ramp pressure + heightened ramp if the wall catches up
      if (heat) {
        let extraHeatRate = 1.05;
        if (gap <= 1.5) extraHeatRate = 5.5;
        else if (gap <= 6) extraHeatRate = 2.9;
        else if (gap <= 12) extraHeatRate = 1.55;
        heat.addHeat(extraHeatRate * dt, false);
      }

      if (!closeWarned && gap < 4) {
        closeWarned = true;
        bus.emit('runaway:close', {});
      }

      rumbleTimer -= dt;
      if (rumbleTimer <= 0 && proximity > 0.25) {
        rumbleTimer = 0.34;
        player.triggerShake(0.02 + 0.032 * proximity, 0.28);
      }
    }
  }

  function reset() {
    rig.restore();
    wallMesh.visible = false;
    wallMat.opacity = 0;
    wallLight.intensity = 0;
    wallLight.intensity = 0;
    if (eventOpen) emitEnd(true); // reset/dispose: the set piece was abandoned, not finished
    phase = 'idle';
    elapsed = 0;
    phaseTime = 0;
    wallProgressM = -16;
    closeWarned = false;
    rumbleTimer = 0;
  }

  function dispose() {
    offDischarge?.();
    offRespawn?.();
    reset();
    rig.clear();
    scene.remove(group);
    wallGeo.dispose();
    wallMat.dispose();
    wallTex.dispose();
  }

  return { update, reset, dispose };
}
