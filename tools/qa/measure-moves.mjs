// Movement measurements for docs/MOVEMENT_DESIGN.md: how far each move and move combination carries the drone,
// for each candidate dash exit speed. Drives the real controller at a fixed 60 Hz on flat ground.
// Run: node tools/qa/measure-moves.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createPlayerController } from '../../src/player/controller.js';
import { TUNING } from '../../src/game/tuning.js';

await RAPIER.init();
const FIXED = 1 / 60;

/**
 * @param {{ run: boolean, script: Array<[number, string]>, maxT?: number, standstillDash?: boolean }} sc
 *   script: [time s after start, action] where action is 'jump' | 'release' | 'dash'
 */
function scenario(sc) {
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.2, 400), ground);
  const s = { forward: 0, jumpBuf: 0, jumpHeld: false, dashBuf: 0, poundBuf: 0 };
  const input = {
    tickBuffers(dt) { s.jumpBuf = Math.max(0, s.jumpBuf - dt); s.dashBuf = Math.max(0, s.dashBuf - dt); s.poundBuf = Math.max(0, s.poundBuf - dt); },
    getMoveAxes: () => ({ forward: s.forward, right: 0 }),
    consumeMouse: () => ({ dx: 0, dy: 0 }),
    consumeJumpBuffer() { const v = s.jumpBuf > 0; s.jumpBuf = 0; return v; },
    consumeDash() { const v = s.dashBuf > 0; s.dashBuf = 0; return v; },
    consumePound() { const v = s.poundBuf > 0; s.poundBuf = 0; return v; },
    get jumpBuffered() { return s.jumpBuf > 0; },
    get dashBuffered() { return s.dashBuf > 0; },
    get poundBuffered() { return s.poundBuf > 0; },
    get jumpHeld() { return s.jumpHeld; },
    sprintHeld: false,
  };
  const player = createPlayerController({ THREE, RAPIER, world, camera: new THREE.PerspectiveCamera(), bus: { on() {}, emit() {} } }, input, new Proxy({}, { get: () => () => {} }));
  player.teleport({ x: 0, y: 0.9, z: 0 }, 0);
  const step = () => { input.tickBuffers(FIXED); player.prePhysicsStep(); world.step(); player.fixedUpdate(FIXED, {}); };
  for (let i = 0; i < 30; i++) step();
  if (sc.run) { s.forward = 1; for (let i = 0; i < 60; i++) step(); }
  const y0 = player.position.y;
  const z0 = player.position.z;
  let t = 0, left = false, peak = 0, landings = 0, peakAfter = 0;
  const pending = sc.script.slice();
  const maxT = sc.maxT ?? 3;
  let landZ = null, landT = null;
  while (t < maxT) {
    while (pending.length && pending[0][0] <= t + 1e-9) {
      const [, a] = pending.shift();
      if (a === 'jump') { s.jumpBuf = TUNING.jump.bufferTime; s.jumpHeld = true; }
      if (a === 'release') s.jumpHeld = false;
      if (a === 'dash') s.dashBuf = TUNING.jump.bufferTime;
      if (a === 'stop') s.forward = 0;
      if (a === 'pound') s.poundBuf = TUNING.jump.bufferTime;
    }
    step();
    t += FIXED;
    peak = Math.max(peak, player.position.y - y0);
    if (!player.grounded) left = true;
    if (sc.landings && landings >= 1) peakAfter = Math.max(peakAfter, player.position.y - y0);
    if (left && player.grounded) {
      landings++;
      left = false;
      if (landZ === null) { landZ = player.position.z; landT = t; }
      if (!sc.standstillDash && landings >= (sc.landings || 1)) break;
    }
    if (sc.standstillDash && t > 0.2 && Math.hypot(player.velocity.x, player.velocity.z) < 0.05) break;
  }
  const endZ = landZ ?? player.position.z;
  return { reach: z0 - endZ, time: landT ?? t, peak, peakAfter };
}

const SCENARIOS = {
  'dash from standstill (ground, travel until stopped)': { run: false, standstillDash: true, script: [[0, 'dash']] },
  'running jump (held)': { run: true, script: [[0, 'jump']] },
  'running jump + double jump at apex': { run: true, script: [[0, 'jump'], [0.42, 'release'], [0.44, 'jump']] },
  'running jump + dash at apex': { run: true, script: [[0, 'jump'], [0.42, 'dash']] },
  'running jump + double + dash': { run: true, script: [[0, 'jump'], [0.42, 'release'], [0.44, 'jump'], [0.84, 'dash']] },
  'running jump, release forward, dash at apex': { run: true, script: [[0, 'jump'], [0.05, 'stop'], [0.42, 'dash']] },
};

// Ground-pound rebound: jump straight up, pound, press jump just before landing (buffered) -> rebound jump height.
TUNING.dash.exitSpeed = 0;
const plain = scenario({ run: false, script: [[0, 'jump']] });
const rebound = scenario({ run: false, landings: 2, maxT: 4, script: [[0, 'jump'], [0.45, 'release'], [0.5, 'pound'], [0.62, 'jump']] });
console.log(`Standing jump apex ${plain.peak.toFixed(2)} m; pound-rebound jump apex ${rebound.peakAfter.toFixed(2)} m (${(rebound.peakAfter / plain.peak).toFixed(2)}x)\n`);

const exitSpeeds = [0, 5, 8.8];
const rows = [];
for (const [name, sc] of Object.entries(SCENARIOS)) {
  const row = [name];
  for (const ex of exitSpeeds) {
    TUNING.dash.exitSpeed = ex;
    const r = scenario(sc);
    row.push(`${r.reach.toFixed(2)} m / ${r.time.toFixed(2)} s`);
  }
  rows.push(row);
}
TUNING.dash.exitSpeed = 0;
console.log(`| Move | exitSpeed ${exitSpeeds.join(' | exitSpeed ')} |`);
console.log(`|---|${exitSpeeds.map(() => '---').join('|')}|`);
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
