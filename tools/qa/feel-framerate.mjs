// Frame-rate independence: drive the controller exactly like game.js (frame dt → accumulator → fixed 1/60 steps)
// at 30/60/120/144 Hz and with jittery frame times, and compare jump apex height, dash distance and time-to-run-10 m.
// Run: node tools/qa/feel-framerate.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createPlayerController } from '../../src/player/controller.js';

await RAPIER.init();
const FIXED = 1 / 60;

function run(frameHz, jitter = 0) {
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.2, 200), ground);
  const s = { forward: 0, jumpBuf: 0, jumpHeld: false, dashBuf: 0 };
  const input = {
    tickBuffers(dt) { s.jumpBuf = Math.max(0, s.jumpBuf - dt); s.dashBuf = Math.max(0, s.dashBuf - dt); },
    getMoveAxes: () => ({ forward: s.forward, right: 0 }),
    consumeMouse: () => ({ dx: 0, dy: 0 }),
    consumeJumpBuffer() { const v = s.jumpBuf > 0; s.jumpBuf = 0; return v; },
    consumeDash() { const v = s.dashBuf > 0; s.dashBuf = 0; return v; },
    consumePound: () => false,
    get jumpBuffered() { return s.jumpBuf > 0; },
    get dashBuffered() { return s.dashBuf > 0; },
    poundBuffered: false,
    get jumpHeld() { return s.jumpHeld; },
    sprintHeld: false,
  };
  const player = createPlayerController({ THREE, RAPIER, world, camera: new THREE.PerspectiveCamera(), bus: { on() {}, emit() {} } }, input, new Proxy({}, { get: () => () => {} }));
  player.teleport({ x: 0, y: 0.9, z: 0 }, 0); // forward = -z
  let acc = 0, wall = 0, rng = 1, steps = 0;
  const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647);
  const frame = () => {
    const dt = (1 / frameHz) * (1 + (rand() * 2 - 1) * jitter);
    wall += dt;
    acc = Math.min(acc + dt, FIXED * 6);
    while (acc >= FIXED) { player.prePhysicsStep(); world.step(); player.fixedUpdate(FIXED, {}); acc -= FIXED; steps++; }
    player.updateCamera(dt, wall, false, acc / FIXED);
  };
  const until = (t) => { while (wall < t) frame(); };
  until(0.5);
  // 1) jump apex (held)
  const y0 = player.position.y;
  s.jumpBuf = 0.12; s.jumpHeld = true;
  let apex = y0;
  const t0 = wall;
  while (wall < t0 + 1.6) { frame(); apex = Math.max(apex, player.position.y); }
  s.jumpHeld = false;
  until(wall + 0.6);
  // 2) run 10 m from standstill
  const z0 = player.position.z;
  s.forward = 1;
  const sr = steps;
  while (z0 - player.position.z < 10 && steps < sr + 300) frame();
  const runTime = (steps - sr) * FIXED; // in simulation steps, so frame sampling does not count
  s.forward = 0;
  until(wall + 0.8);
  // 3) dash distance from standstill
  const zd = player.position.z, vz0 = player.velocity.z;
  s.dashBuf = 0.12;
  until(wall + 0.6);
  const dash = zd - player.position.z;
  return { apex: apex - y0, runTime, dash, vz0 };
}

const ref = run(60);
let failed = 0;
const cases = [[30, 0], [60, 0], [120, 0], [144, 0], [60, 0.35], [144, 0.35], [24, 0.2]];
for (const [hz, j] of cases) {
  const r = run(hz, j);
  const da = Math.abs(r.apex - ref.apex) / ref.apex;
  const dd = Math.abs(r.dash - ref.dash) / ref.dash;
  const dt = Math.abs(r.runTime - ref.runTime);
  const ok = da < 0.02 && dd < 0.02 && dt <= 1 / 60 + 1e-6;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(hz).padStart(3)} Hz jitter ${j.toFixed(2)}  apex ${r.apex.toFixed(3)} m (${(da * 100).toFixed(2)}%)  dash ${r.dash.toFixed(3)} m (${(dd * 100).toFixed(2)}%)  10 m in ${r.runTime.toFixed(3)} s  v0 ${r.vz0.toFixed(3)}`);
}
console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
