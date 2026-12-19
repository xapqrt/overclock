// CAP BANK launcher check: rebuild the INTAKE canyon colliders (dimensions copied from src/levels/intake.js sections 5–6),
// stand the real controller on the launch sled, launch with solveLaunch() and report where the drone lands.
// Run: node tools/qa/launch-arc.mjs   (exit code 1 if the landing misses the upper manifold bridge)
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createPlayerController } from '../../src/player/controller.js';
import { solveLaunch } from '../../src/game/interactables.js';

await RAPIER.init();
const FIXED = 1 / 60;
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
const deck = (x, z, topY, w, h, d) => world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, topY - h / 2, z), fixed);
const cuboid = (x, y, z, hx, hy, hz) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z), fixed);
deck(0, -20.8, 3.4, 6.4, 0.8, 9.5); // dash deck
deck(0, -37.0, 4.7, 6.6, 1.4, 15.0); // thermal pad (sled sits on it)
deck(0, -46.0, 6.4, 4.6, 1.7, 5.0); // wall-kick practice ledge
cuboid(-2.43, 7.75, -48.5, 0.75, 6.75, 14.0); // fin rail walls
cuboid(2.43, 7.75, -48.5, 0.75, 6.75, 14.0);
deck(0, -55.0, 5.9, 3.4, 1.2, 13.0); // chimney safety floor
deck(0, -66.0, 9.9, 8.0, 2.2, 9.0); // upper manifold bridge (target: z -61.5 .. -70.5)

const s = { jumpHeld: false };
const input = {
  tickBuffers() {},
  getMoveAxes: () => ({ forward: 0, right: 0 }),
  consumeMouse: () => ({ dx: 0, dy: 0 }),
  consumeJumpBuffer: () => false,
  consumeDash: () => false,
  consumePound: () => false,
  jumpBuffered: false,
  dashBuffered: false,
  poundBuffered: false,
  get jumpHeld() { return s.jumpHeld; },
  sprintHeld: false,
};
let failed = 0;
for (const held of [false, true]) {
  s.jumpHeld = held; // apex hang applies while jump is held; the arc must still land
  const player = createPlayerController({ THREE, RAPIER, world, camera: new THREE.PerspectiveCamera(), bus: { on() {}, emit() {} } }, input, new Proxy({}, { get: () => () => {} }));
  player.teleport({ x: 0, y: 5.7, z: -32.6 }, 0);
  const step = () => { player.prePhysicsStep(); world.step(); player.fixedUpdate(FIXED, {}); };
  for (let i = 0; i < 40; i++) step();
  const p = player.position;
  const plateY = 4.7;
  const sol = solveLaunch({ x: p.x, y: p.y, z: p.z }, { x: 0, y: 9.9 + (p.y - plateY), z: -64.6 }, 2.2);
  player.launch(sol.v, sol.time + 0.1);
  let t = 0, minClear = Infinity, left = false;
  while (t < 4) {
    step();
    t += FIXED;
    if (!player.grounded) left = true;
    if (left && player.grounded) break;
  }
  for (let i = 0; i < 40; i++) step(); // skid
  const ok = player.grounded && player.position.z < -61.6 && player.position.z > -70.4 && player.position.y > 10.2;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  jump ${held ? 'held' : 'free'}  v=(${sol.v.x.toFixed(2)}, ${sol.v.y.toFixed(2)}, ${sol.v.z.toFixed(2)})  flight ${sol.time.toFixed(2)} s  rest at z ${player.position.z.toFixed(2)} y ${player.position.y.toFixed(2)}`);
  player.dispose?.();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
