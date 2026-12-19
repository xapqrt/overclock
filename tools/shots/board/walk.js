// Hop reachability test: drives the REAL player controller with a scripted input across every route hop.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from '/src/render/renderer.js';
import board from '/src/levels/board.js';
import { createBus } from '/src/core/bus.js';
import { createPlayerController } from '/src/player/controller.js';

await RAPIER.init();
const canvas = document.getElementById('c');
const ui = document.getElementById('ui');
const gfx = await createRenderer(canvas);
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
world.timestep = 1 / 60;
const ctx = { THREE, RAPIER, world, ui, bus: createBus(), ...gfx };
const level = await board.build(ctx);

const st = { fwd: 0, right: 0, jumpHeld: false, jumpBuf: 0, dash: false };
const input = {
  tickBuffers(dt) { st.jumpBuf = Math.max(0, st.jumpBuf - dt); },
  getMoveAxes() { return { forward: st.fwd, right: st.right }; },
  consumeJumpBuffer() { if (st.jumpBuf > 0) { st.jumpBuf = 0; return true; } return false; },
  consumeDash() { const v = st.dash; st.dash = false; return v; },
  consumePound() { return false; },
  consumeMouse() { return { dx: 0, dy: 0 }; },
  clearQueues() {},
  get jumpBuffered() { return st.jumpBuf > 0; },
  get jumpHeld() { return st.jumpHeld; },
  get sprintHeld() { return false; },
  get isLocked() { return true; },
};
const sfx = new Proxy({}, { get: () => () => {} });
const origCCC = world.createCharacterController.bind(world);
let ccLog = null;
world.createCharacterController = (off) => {
  const c = origCCC(off);
  if (window.__noAutostep) c.enableAutostep = () => {};
  if (window.__noSnap) { c.enableSnapToGround = () => {}; c.disableSnapToGround = () => {}; }
  const orig = c.computeColliderMovement.bind(c);
  c.computeColliderMovement = (col, d, ...rest) => {
    const r = orig(col, d, ...rest);
    if (ccLog) {
      const m = c.computedMovement();
      const cols = [];
      for (let i = 0; i < c.numComputedCollisions(); i++) { const k = c.computedCollision(i); cols.push([k.normal1 ? [+k.normal1.x.toFixed(2), +k.normal1.y.toFixed(2), +k.normal1.z.toFixed(2)] : null, k.collider?.parent?.()?.bodyType?.()]); }
      ccLog.push({ d: [d.x, d.y, d.z].map((v) => +v.toFixed(3)), m: [m.x, m.y, m.z].map((v) => +v.toFixed(3)), cols });
    }
    return r;
  };
  return c;
};
const player = createPlayerController(ctx, input, sfx);
const DT = 1 / 60;
let simT = 0;

let freeze = false;
let skipUpdate = false;
function step() {
  if (!freeze) simT += DT;
  if (!skipUpdate) level.update(freeze ? 0 : DT, simT);
  player.prePhysicsStep();
  world.step();
  return player.fixedUpdate(DT, {});
}

function edgeAhead(dir) {
  const p = player.position;
  const ox = p.x + dir.x * 0.55;
  const oz = p.z + dir.z * 0.55;
  const ray = new RAPIER.Ray({ x: ox, y: p.y, z: oz }, { x: 0, y: -1, z: 0 });
  return !world.castRay(ray, 1.6, true, undefined, undefined, player.collider);
}

function hop(a, b, mode, t0, fp) {
  freeze = true;
  simT = t0;
  level.update(0, simT);
  st.fwd = 0; st.right = 0; st.jumpHeld = false; st.jumpBuf = 0; st.dash = false;
  // drop onto source platform
  player.teleport(new THREE.Vector3(a.x, a.y - 0.4, a.z), 0);
  for (let i = 0; i < 90; i++) step();
  if (!player.grounded) return { ok: false, why: 'start not grounded', y: player.position.y };
  const startY = player.position.y;
  let jumped = false;
  let usedAir = false;
  let dashed = false;
  let result = null;
  let airFrames = 0;
  let takeoff = null;
  for (let i = 0; i < 60 * 5; i++) {
    const p = player.position;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const L = Math.hypot(dx, dz) || 1;
    const dir = { x: dx / L, z: dz / L };
    st.fwd = -dir.z;
    st.right = dir.x;
    if (jumped && !player.grounded) {
      const v = player.velocity;
      const vToward = v.x * dir.x + v.z * dir.z;
      const stop = (vToward * vToward) / (2 * 38) + 0.35;
      if (vToward > 0.5 && L < stop) {
        // brake: push against current velocity
        const vl = Math.hypot(v.x, v.z) || 1;
        st.fwd = (v.z / vl);
        st.right = -(v.x / vl);
      }
    }
    st.jumpHeld = false;
    if (player.grounded && !jumped && edgeAhead(dir)) {
      st.jumpBuf = 0.12;
      st.jumpHeld = true;
      jumped = true;
      takeoff = [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)];
    } else if (jumped) {
      st.jumpHeld = true;
      if (!player.grounded) {
        airFrames++;
        const vy = player.velocity.y;
        if ((mode === 'double' || mode === 'double+dash') && !usedAir && vy < 0.5 && airFrames > 6) {
          st.jumpBuf = 0.12;
          usedAir = true;
        }
        if ((mode === 'dash' || mode === 'double+dash') && !dashed && vy < 0.2 && (mode === 'dash' || usedAir) && airFrames > 8) {
          st.dash = true;
          dashed = true;
        }
      }
    }
    if (window.__trace && jumped) window.__trace.push([airFrames, +p.z.toFixed(2), +player.velocity.z.toFixed(2), +L.toFixed(2), +st.fwd.toFixed(2), +p.y.toFixed(2)]);
    step();
    if (jumped && airFrames > 5 && player.grounded) {
      const q = player.position;
      const dh = Math.hypot(q.x - b.x, q.z - b.z);
      const onB = Math.abs(q.x - b.x) <= fp.hx + 0.25 && Math.abs(q.z - b.z) <= fp.hz + 0.25 && Math.abs(q.y - (b.y - 1.05 + 0.62)) < 0.45;
      result = { ok: onB, y: +q.y.toFixed(2), distToB: +dh.toFixed(2), air: airFrames, land: [+q.x.toFixed(1), +q.y.toFixed(1), +q.z.toFixed(1)], takeoff: takeoff, t: +simT.toFixed(2) };
      break;
    }
    if (player.position.y < -5) { result = { ok: false, why: 'fell', y: player.position.y }; break; }
  }
  const q = player.position;
  return result || { ok: false, why: `timeout j=${jumped} g=${player.grounded} pos=${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}` };
}

window.__ready = true;
const f1 = (t) => ({ x: 0, z: 16 + Math.sin(t * 0.65) * 8.5 });
const f2 = (t) => ({ x: Math.sin(t * 0.85) * 3.8, z: -56 });
const f3 = (t) => ({ x: 0, z: -82 + Math.cos(t * 0.75) * 8.2 });
const P = (n, x, z, top, hx, hz, f) => ({ n, x, z, top, hx, hz, f });
const PLAT = [
  P('pier', 0, 54, 0, 5, 5), P('r1', -1.8, 45, 0.9, 2.3, 1.9), P('r2', 2, 38.5, 1.8, 2.4, 2.4), P('r3', 0, 31, 2.6, 2.6, 2.6),
  P('ferry1', 0, 16, 2.6, 2.3, 2.3, f1), P('court', 0, -3, 2.8, 6.5, 5.5), P('cap1', -3.5, -14.5, 4.0, 3, 3), P('sink', 2.4, -24.5, 5.2, 3.3, 3.5),
  P('cap2', 4.2, -35, 6.4, 3.3, 3.3), P('over', 0, -46, 6.4, 4.75, 4.2), P('ferry2', 0, -56, 6.4, 2.4, 2.5, f2), P('island', 0, -65, 6.8, 3.2, 3.2),
  P('ferry3', 0, -82, 6.8, 2.3, 2.6, f3), P('plaza', 0, -110, 7.0, 17, 14),
];
// [hop index] -> list of start times to try (ferry phases: best / worst case)
const TIMES = {
  3: [2.0, 2.4, 2.8], 4: [6.8, 7.25, 7.7],
  9: [0, 1.85], 10: [0, 1.85],
  11: [0.0, 0.6], 12: [3.7, 4.2],
};
const at = (p, t) => (p.f ? { ...p, ...p.f(t) } : p);

window.runHops = (modes = ['single', 'double', 'dash+jump']) => {
  const out = [];
  for (let i = 0; i < PLAT.length - 1; i++) {
    const row = { hop: `${PLAT[i].n}->${PLAT[i + 1].n}` };
    for (const m of modes) {
      const res = [];
      for (const t0 of TIMES[i] || [0]) {
        const a = at(PLAT[i], t0);
        const b = at(PLAT[i + 1], t0);
        res.push(hop({ x: a.x, y: a.top + 1.05, z: a.z }, { x: b.x, y: b.top + 1.05, z: b.z }, m === 'dash+jump' ? 'dash' : m, t0, { hx: b.hx, hz: b.hz }));
      }
      row[m] = res;
    }
    out.push(row);
  }
  return out;
};

window.dbg = () => ({});
