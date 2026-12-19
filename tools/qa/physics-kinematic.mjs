// Deterministic headless test: player controller on kinematicPositionBased platforms.
// Mirrors game.js ordering: level.update (setNextKinematic*) -> prePhysicsStep -> world.step -> fixedUpdate.
// Run: node tools/qa/physics-kinematic.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createPlayerController } from '../../src/player/controller.js';

await RAPIER.init();
const DT = 1 / 60;

function makeInput() {
  const s = { forward: 0, right: 0, jumpBuf: false, sprintHeld: false, jumpHeld: false };
  return {
    s,
    tickBuffers() {},
    getMoveAxes: () => ({ forward: s.forward, right: s.right }),
    consumeDash: () => false,
    consumePound: () => false,
    dashBuffered: false,
    poundBuffered: false,
    consumeMouse: () => ({ dx: 0, dy: 0 }),
    consumeJumpBuffer() { if (s.jumpBuf) { s.jumpBuf = false; return true; } return false; },
    get jumpBuffered() { return s.jumpBuf; },
    get jumpHeld() { return s.jumpHeld; },
    get sprintHeld() { return s.sprintHeld; },
  };
}
const sfx = new Proxy({}, { get: () => () => {} });

function setup() {
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const camera = new THREE.PerspectiveCamera();
  const bus = { on() {}, emit() {} };
  const input = makeInput();
  const player = createPlayerController({ THREE, RAPIER, world, camera, bus }, input, sfx);
  return { world, input, player };
}

function kinBox(world, x, y, z, hx, hy, hz) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.9), body);
  return body;
}
function staticBox(world, x, y, z, hx, hy, hz) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
  return body;
}

function tick(env, levelUpdate, t) {
  levelUpdate?.(t);
  env.player.prePhysicsStep();
  env.world.step();
  env.player.fixedUpdate(DT, {});
}

let failed = 0;
function check(name, ok, info = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`);
  if (!ok) failed++;
}

// Kind: 'static' | 'kin-still' | 'kin-translate' (back and forth along X at 2 m/s) | 'kin-rotate'
function walkTest(kind) {
  const env = setup();
  const platY = 0; // top at 0.2
  let body;
  const hx = 12, hy = 0.2, hz = 3;
  if (kind === 'static') body = staticBox(env.world, 0, platY, 0, hx, hy, hz);
  else body = kinBox(env.world, 0, platY, 0, hx, hy, hz);
  const lvl = kind === 'kin-translate'
    ? (t) => body.setNextKinematicTranslation({ x: 0, y: platY, z: Math.sin(t * 1.0) * 1.0 }) // slide sideways ±1m (period 6.3 s)
    : null;
  env.player.teleport({ x: -10, y: 0.2 + 0.62 + 0.05, z: 0 }, -Math.PI / 2); // yaw -90deg => forward = +x
  // settle
  let t = 0;
  for (let i = 0; i < 30; i++) { t += DT; tick(env, lvl, t); }
  const x0 = env.player.position.x;
  env.input.s.forward = 1;
  let minY = 99, maxY = -99, groundedFrames = 0, n = 0;
  while (env.player.position.x - x0 < 10 && n < 600) {
    t += DT; tick(env, lvl, t); n++;
    minY = Math.min(minY, env.player.position.y); maxY = Math.max(maxY, env.player.position.y);
    if (env.player.grounded) groundedFrames++;
  }
  const dx = env.player.position.x - x0;
  check(`walk 10 m across ${kind}`, dx >= 10 && n < 300, `dx=${dx.toFixed(2)} frames=${n} grounded=${groundedFrames}/${n} y∈[${minY.toFixed(2)},${maxY.toFixed(2)}]`);
}
for (const k of ['static', 'kin-still', 'kin-translate']) walkTest(k);

// Standing still on a moving (translating) platform: player should be carried.
{
  const env = setup();
  const body = kinBox(env.world, 0, 0, 0, 4, 0.2, 4);
  const lvl = (t) => body.setNextKinematicTranslation({ x: Math.sin(t) * 3, y: Math.sin(t * 0.7) * 0.5, z: 0 });
  env.player.teleport({ x: 0, y: 0.9, z: 0 });
  let t = 0, maxErr = 0, fell = false;
  for (let i = 0; i < 60 * 6; i++) {
    t += DT; tick(env, lvl, t);
    if (i > 30) {
      const bt = body.translation();
      maxErr = Math.max(maxErr, Math.abs(env.player.position.x - bt.x), env.player.position.y - bt.y - 0.2 - 0.62 > 0.15 ? 9 : 0);
    }
    if (env.player.position.y < -1.5) fell = true;
  }
  check('stand still on translating platform (6 s)', !fell && maxErr < 0.2, `maxOffsetFromCenter=${maxErr.toFixed(3)}`);
}

// Rotating blade: 2.55 x 0.34 x 8.9 box orbiting centre at 6.9 m and spinning (angular speed ~1 rad/s).
{
  const env = setup();
  const R = 6.9, w = 1.0;
  const body = kinBox(env.world, 0, 0, R, 1.275, 0.17, 4.45);
  const lvl = (t) => {
    const th = t * w;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), th);
    body.setNextKinematicTranslation({ x: Math.sin(th) * R, y: 0, z: Math.cos(th) * R });
    body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  };
  env.player.teleport({ x: 0, y: 0.17 + 0.62 + 0.05, z: R });
  let t = 0, fell = false, groundedFrames = 0, maxDist = 0;
  const N = 60 * 3;
  // settle one frame so lvl(0) pose applied
  for (let i = 0; i < N; i++) {
    t += DT; tick(env, lvl, t);
    if (env.player.grounded) groundedFrames++;
    if (env.player.position.y < -1) fell = true;
    // distance from blade centre (in plane)
    const bt = body.translation();
    maxDist = Math.max(maxDist, Math.hypot(env.player.position.x - bt.x, env.player.position.z - bt.z));
  }
  check('ride rotating+orbiting blade 3 s (standing)', !fell && groundedFrames > N * 0.95 && maxDist < 2.0, `grounded=${groundedFrames}/${N} maxDistFromBladeCentre=${maxDist.toFixed(2)} y=${env.player.position.y.toFixed(2)}`);

  // Now jump off and land again on the same blade
  const y0 = env.player.position.y;
  env.input.s.jumpBuf = true; env.input.s.jumpHeld = true;
  let airFrames = 0, landed = false, peak = y0;
  for (let i = 0; i < 180; i++) {
    t += DT; tick(env, lvl, t);
    env.input.s.jumpBuf = false;
    if (i > 5) env.input.s.jumpHeld = true;
    if (!env.player.grounded) airFrames++;
    peak = Math.max(peak, env.player.position.y);
    if (airFrames > 5 && env.player.grounded) { landed = true; break; }
  }
  const bt = body.translation();
  const dist = Math.hypot(env.player.position.x - bt.x, env.player.position.z - bt.z);
  check('jump from rotating blade and land back on it', landed && peak - y0 > 1.5 && dist < 3.0, `airFrames=${airFrames} peak+${(peak - y0).toFixed(2)} distFromCentre=${dist.toFixed(2)}`);

  // Walk across blade length while it rotates: walk "forward" in blade-local +z for ~3 s
  env.input.s.jumpHeld = false;
}

// Jump from a kinematic platform and land on static ground
{
  const env = setup();
  const body = kinBox(env.world, 0, 0, 0, 3, 0.2, 3);
  staticBox(env.world, 9, 0, 0, 4, 0.2, 3);
  const lvl = (t) => body.setNextKinematicTranslation({ x: Math.sin(t * 0.8) * 1.5, y: 0, z: 0 });
  env.player.teleport({ x: 0, y: 0.9, z: 0 }, -Math.PI / 2);
  let t = 0;
  for (let i = 0; i < 40; i++) { t += DT; tick(env, lvl, t); }
  env.input.s.forward = 1; env.input.s.sprintHeld = true;
  let jumped = false, landedStatic = false;
  for (let i = 0; i < 400 && !landedStatic; i++) {
    t += DT; tick(env, lvl, t);
    if (!jumped && env.player.position.x > 2.2) { env.input.s.jumpBuf = true; env.input.s.jumpHeld = true; jumped = true; }
    else env.input.s.jumpBuf = false;
    if (jumped && env.player.grounded && env.player.position.x > 6) landedStatic = true;
  }
  check('run + jump off kinematic platform onto static ground', landedStatic, `x=${env.player.position.x.toFixed(2)} y=${env.player.position.y.toFixed(2)}`);
}


// Board ferry: kinematic carrier sliding 8.5 m back and forth (board.js ferry1). Stand 10 s, then jump in place.
{
  const env = setup();
  const h = 0.7, baseY = -h / 2;
  const body = kinBox(env.world, 0, baseY, 16, 2.3, h / 2, 2.3);
  const lvl = (t) => body.setNextKinematicTranslation({ x: 0, y: baseY, z: 16 + Math.sin(t * 0.65) * 8.5 });
  env.player.teleport({ x: 0, y: 0.62 + 0.05, z: 16 });
  let t = 0, maxDrift = 0, rel0 = null, fell = false;
  for (let i = 0; i < 600; i++) {
    t += DT; tick(env, lvl, t);
    const bz = body.translation().z;
    if (i === 30) rel0 = env.player.position.z - bz;
    if (i > 30) maxDrift = Math.max(maxDrift, Math.abs(env.player.position.z - bz - rel0));
    if (env.player.position.y < -1) fell = true;
  }
  check('stand on board ferry 10 s (drift)', !fell && maxDrift < 0.02, `maxDrift=${maxDrift.toFixed(4)} m`);
  env.input.s.jumpBuf = true; env.input.s.jumpHeld = true;
  let air = 0, landed = false;
  for (let i = 0; i < 240; i++) {
    t += DT; tick(env, lvl, t); env.input.s.jumpBuf = false;
    if (!env.player.grounded) air++;
    if (air > 5 && env.player.grounded) { landed = true; break; }
  }
  const d = Math.abs(env.player.position.z - body.translation().z - rel0);
  check('jump in place on board ferry lands back on it', landed && d < 0.3, `air=${air} offset=${d.toFixed(3)}`);
}

// Walk off a moving kinematic platform: leaves with the platform's momentum, does not snap back.
{
  const env = setup();
  const body = kinBox(env.world, 0, 0, 0, 2, 0.2, 2);
  const lvl = (t) => body.setNextKinematicTranslation({ x: t * 3, y: 0, z: 0 }); // 3 m/s along +x
  env.player.teleport({ x: 0, y: 0.9, z: 0 }, Math.PI); // forward = +z
  let t = 0;
  for (let i = 0; i < 30; i++) { t += DT; tick(env, lvl, t); }
  env.input.s.forward = 1;
  let leftAt = -1, vx = 0;
  for (let i = 0; i < 120; i++) {
    t += DT; tick(env, lvl, t);
    if (leftAt < 0 && !env.player.grounded) { leftAt = i; env.input.s.forward = 0; } // let go of the stick
    if (leftAt >= 0 && i === leftAt + 4) vx = env.player.velocity.x;
  }
  check('walk off moving platform keeps its momentum', leftAt >= 0 && vx > 2.5 && vx < 3.5 && env.player.position.z > 3, `vx=${vx.toFixed(2)} z=${env.player.position.z.toFixed(2)}`);
}

// Running on flat static ground must never freeze for a step (Rapier KCC toi-0 floor hit; fixed in controller).
{
  const env = setup();
  staticBox(env.world, 0, 0, 0, 200, 0.2, 200);
  env.player.teleport({ x: 0, y: 0.9, z: 150 }, 0);
  env.input.s.forward = 1;
  let last = env.player.position.z, stalls = 0, airborne = 0, t = 0;
  for (let i = 0; i < 1800; i++) {
    t += DT; tick(env, null, t);
    if (i > 20) {
      if (last - env.player.position.z < 0.05) stalls++;
      if (!env.player.grounded) airborne++;
    }
    last = env.player.position.z;
  }
  check('run 30 s on flat ground: no freeze steps, never airborne', stalls === 0 && airborne === 0, `stalls=${stalls} airborneSteps=${airborne}`);
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
process.exit(failed ? 1 : 0);
