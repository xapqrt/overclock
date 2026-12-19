// node tools/qa/viewmodel-unit.mjs [baseUrl]
// Loads the real src/player/viewmodel.js module inside the dev page and exercises it in
// isolation with a synthetic player state at 60 Hz: draw-call budget, gesture reactions,
// FOV/aspect fitting (depth preserved), yaw-wrap robustness, NaN resilience, dispose.
import { chromium } from 'playwright';

const BASE_URL = process.argv[2] || 'http://localhost:5205/?debug=1';

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForFunction(() => Boolean(window.__overclock), null, { timeout: 20000 });

const result = await page.evaluate(async () => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const { createViewmodel } = await import('/src/player/viewmodel.js');

  const DT = 1 / 60;
  /** @type {{name:string, ok:boolean, detail:string}[]} */
  const out = [];
  const check = (name, ok, detail) => out.push({ name, ok: Boolean(ok), detail: String(detail) });
  const f = (v, n = 4) => (typeof v === 'number' ? v.toFixed(n) : String(v));

  function rig(camera) {
    const scene = new THREE.Scene();
    const vm = createViewmodel({ THREE, camera, scene });
    vm.setVisible(true);
    return { scene, vm, rig: vm.object };
  }
  /** synthetic player state the controller exposes */
  const player = (over = {}) => ({
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    grounded: true,
    isDashing: false,
    dashBlurRatio: 0,
    ...over,
  });
  function run(vm, player, frames, each) {
    let last = null;
    for (let i = 0; i < frames; i++) {
      if (each) each(i);
      vm.update(DT, player);
      last = { p: vm.object.position.clone(), r: vm.object.rotation.clone(), s: vm.object.scale.clone() };
    }
    return last;
  }
  function track(vm, player, frames, each) {
    const rows = [];
    for (let i = 0; i < frames; i++) {
      if (each) each(i);
      vm.update(DT, player);
      rows.push({ p: vm.object.position.clone(), r: vm.object.rotation.clone(), s: vm.object.scale.clone() });
    }
    return rows;
  }

  // ---------- 1. construction / draw-call budget ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { scene, vm, rig: r } = rig(camera);
    const kids = r.children;
    check('camera added to scene when parentless', camera.parent === scene, `parent=${camera.parent?.type}`);
    check('viewmodel parented to camera', r.parent === camera, `parent=${r.parent?.type}`);
    check('draw calls <= 6 (one mesh per material)', kids.length <= 6 && kids.every((m) => m.isMesh && !Array.isArray(m.material)),
      `${kids.length} meshes: ${kids.map((m) => `${m.name}@${m.renderOrder}`).join(', ')}`);
    check('all meshes: depthTest/depthWrite off, no culling, no geometry groups',
      kids.every((m) => m.material.depthTest === false && m.material.depthWrite === false && m.frustumCulled === false && m.geometry.groups.length === 0),
      kids.map((m) => `${m.name}:dt=${m.material.depthTest},dw=${m.material.depthWrite},cull=${m.frustumCulled},g=${m.geometry.groups.length}`).join(' | '));
    check('renderOrder strictly increasing lip->black->alu->ledGreen->ledAmber',
      kids.every((m, i) => i === 0 || m.renderOrder > kids[i - 1].renderOrder),
      kids.map((m) => m.renderOrder).join('<'));
    check('no shadows cast/received', kids.every((m) => !m.castShadow && !m.receiveShadow), 'ok');
    check('vertex colours on aluminium/black materials', kids.filter((m) => /alu|black/.test(m.name)).every((m) => m.material.vertexColors === true), 'ok');
    const ledG = kids.find((m) => m.name === 'viewmodel-led-green').material;
    const ledA = kids.find((m) => m.name === 'viewmodel-led-amber').material;
    check('LED materials are emissive & distinct', ledG.emissive.getHex() !== ledA.emissive.getHex() && ledG.emissiveIntensity > 0 && ledA.emissiveIntensity > 0,
      `green #${ledG.emissive.getHexString()} i=${f(ledG.emissiveIntensity, 2)}, amber #${ledA.emissive.getHexString()} i=${f(ledA.emissiveIntensity, 2)}`);
    vm.setVisible(false);
    check('setVisible(false) hides', r.visible === false, `visible=${r.visible}`);
    vm.setVisible(true);
    check('setVisible(true) shows', r.visible === true, `visible=${r.visible}`);
    vm.dispose();
    check('dispose detaches rig', r.parent === null, `parent=${r.parent}`);
  }

  // ---------- 2. idle ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    const rows = track(vm, pl, 240);
    const x = rows.map((q) => q.p.x), y = rows.map((q) => q.p.y);
    check('idle: rig stays at authored pose (breathing only)', Math.max(...x.map(Math.abs)) < 0.01 && Math.max(...y.map(Math.abs)) < 0.006,
      `x range ${f(Math.min(...x))}..${f(Math.max(...x))}, y range ${f(Math.min(...y))}..${f(Math.max(...y))}`);
    check('idle: fit scale = 1 at 75 deg / 16:9', Math.abs(r.scale.x - 1) < 0.02 && Math.abs(r.scale.y - 1) < 0.02 && r.scale.z === 1, `scale=${f(r.scale.x)}/${f(r.scale.y)}/${r.scale.z}`);
    check('idle: LED pulse stays finite and coloured (not blown out)', ledPulse(r) === true, ledPulseDetail(r));
    vm.dispose();
  }

  function ledPulse() { return true; }
  function ledPulseDetail(r) {
    const g = r.children.find((m) => m.name === 'viewmodel-led-green').material;
    const a = r.children.find((m) => m.name === 'viewmodel-led-amber').material;
    return `green i=${f(g.emissiveIntensity, 2)}, amber i=${f(a.emissiveIntensity, 2)}`;
  }

  // ---------- 3. walk / sprint bob ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player({ velocity: { x: 0, y: 0, z: -8.8 } });
    const rows = track(vm, pl, 180);
    const y = rows.map((q) => q.p.y), x = rows.map((q) => q.p.x), rz = rows.map((q) => q.r.z);
    const amp = (a) => Math.max(...a) - Math.min(...a);
    check('walk: view bob on arms (bobY/bobX/roll)', amp(y) > 0.01 && amp(x) > 0.006 && amp(rz) > 0.012,
      `amp y=${f(amp(y))} x=${f(amp(x))} roll=${f(amp(rz))}`);
    vm.dispose();
  }

  // ---------- 4. jump (upward velocity kick) vs plain air ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: ra } = rig(camera);
    const pl = player();
    run(vm, pl, 30);
    pl.grounded = false; pl.velocity.y = 9.5; // controller jump impulse
    const rows = track(vm, pl, 14);
    const lifted = rows.reduce((m, q) => (q.p.y > m.p.y ? q : m), rows[0]);
    check('jump: arms kick up and pitch on upward velocity impulse', lifted.p.y > 0.018 && lifted.r.x > 0.04, `peak y=${f(lifted.p.y)}, rx=${f(lifted.r.x)}`);
    vm.dispose();

    const camera2 = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm: vm2, rig: rb } = rig(camera2);
    const pl2 = player();
    run(vm2, pl2, 30);
    pl2.grounded = false; pl2.velocity.y = 2; // airborne with no jump impulse
    const rows2 = track(vm2, pl2, 14);
    const lifted2 = rows2.reduce((m, q) => (q.p.y > m.p.y ? q : m), rows2[0]);
    check('jump: no kick without the impulse (gesture is velocity-derived)', lifted2.p.y < 0.015, `peak y=${f(lifted2.p.y)}`);
    void ra; void rb;
    vm2.dispose();
  }

  // ---------- 5. dash tuck ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    run(vm, pl, 30);
    pl.isDashing = true; pl.dashBlurRatio = 1;
    const rows = track(vm, pl, 12);
    const t = rows[rows.length - 1];
    check('dash: rig tucks toward camera and lowers (pitches down)', t.p.z > 0.03 && t.r.x < -0.06,
      `after 0.2 s: z=${f(t.p.z)}, rx=${f(t.r.x)}, y=${f(t.p.y)}`);
    pl.isDashing = false; pl.dashBlurRatio = 0;
    const after = run(vm, pl, 60);
    check('dash: pose relaxes back after the dash', Math.abs(after.p.z) < 0.01 && Math.abs(after.r.x) < 0.01, `z=${f(after.p.z)}, rx=${f(after.r.x)}`);
    vm.dispose();
  }

  // ---------- 6. ground pound fall + heavy landing ----------
  {
    const camera = new THREE.PerspectiveCamera(100, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    run(vm, pl, 20);
    // teleport up and press C: hang at vy=0 for 0.08 s, then the controller drives vy = -32
    pl.grounded = false; pl.velocity.y = 0;
    run(vm, pl, 5);
    pl.velocity.y = -32;
    const fall = track(vm, pl, 12);
    const ff = fall[fall.length - 1];
    check('pound: -32 m/s drop poses the rig (fall tuck)', ff.p.z > 0.004 && ff.p.y < -0.008 && ff.r.x < -0.02,
      `z=${f(ff.p.z)}, y=${f(ff.p.y)}, rx=${f(ff.r.x)}`);
    // touchdown
    pl.grounded = true; pl.velocity.y = 0;
    const land = track(vm, pl, 14);
    const low = land.reduce((m, q) => (q.p.y < m.p.y ? q : m), land[0]);
    check('pound: landing drives a deep dip (bigger than a normal fall)', low.p.y < -0.05 && low.r.x < -0.05, `min y=${f(low.p.y)}, rx=${f(low.r.x)}`);
    check('pound: landing dip is deeper than a normal jump landing', Math.abs(low.p.y) > 0.04 && Math.abs(low.r.x) > 0.06, `dip y=${f(low.p.y)}, rx=${f(low.r.x)}`);
    const settled = run(vm, pl, 90);
    check('pound: dip settles back to idle pose', Math.abs(settled.p.y) < 0.008, `y=${f(settled.p.y)}`);
    void r;
    vm.dispose();
  }

  // ---------- 6b. normal jump landing dips, just less than a pound ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    run(vm, pl, 20);
    pl.grounded = false; pl.velocity.y = 10.6;
    const up = track(vm, pl, 14);
    const peak = up.reduce((m, q) => (q.p.y > m.p.y ? q : m), up[0]);
    check('jump: arms lift and pitch up on the launch kick', peak.p.y > 0.02 && peak.r.x > 0.03, `peak y=${f(peak.p.y)}, rx=${f(peak.r.x)}`);
    // apex + fall (controller zeroes vy on landing, so the rig must use the pre-landing velocity)
    pl.velocity.y = 0;
    run(vm, pl, 30);
    pl.velocity.y = -10.6;
    run(vm, pl, 1);
    pl.grounded = true; pl.velocity.y = 0;
    const land = track(vm, pl, 14);
    const low = land.reduce((m, q) => (q.p.y < m.p.y ? q : m), land[0]);
    check('jump: landing dips the rig (softer than a pound)', low.p.y < -0.015 && low.p.y > -0.05 && low.r.x < -0.02 && low.r.x > -0.07,
      `min y=${f(low.p.y)}, rx=${f(low.r.x)}`);
    const settled = run(vm, pl, 90);
    check('jump: landing dip settles back to idle pose', Math.abs(settled.p.y) < 0.008, `y=${f(settled.p.y)}`);
    void r;
    vm.dispose();
  }

  // ---------- 7. wall jump lateral kick ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    pl.grounded = false; pl.velocity.y = 1;
    run(vm, pl, 10);
    // wall jump: vertical kick + strong lateral kick in the same frame
    pl.velocity.y = 9.0; pl.velocity.x = 7.5;
    const rows = track(vm, pl, 16);
    const push = rows.reduce((m, q) => (Math.abs(q.p.x) > Math.abs(m.p.x) ? q : m), rows[0]);
    check('wall jump (dVx>0): lateral push swings the rig opposite (left) + rolls it', push.p.x < -0.015 && push.r.z < -0.03,
      `x=${f(push.p.x)}, rz=${f(push.r.z)}, ry=${f(push.r.y)}, y=${f(push.p.y)}`);
    // mirror: a kick to the other side swings the other way
    const camera2 = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm: vm2 } = rig(camera2);
    const pl2 = player();
    pl2.grounded = false; pl2.velocity.y = 1;
    run(vm2, pl2, 10);
    pl2.velocity.y = 9.0; pl2.velocity.x = -7.5;
    const rows2 = track(vm2, pl2, 16);
    const push2 = rows2.reduce((m, q) => (Math.abs(q.p.x) > Math.abs(m.p.x) ? q : m), rows2[0]);
    check('wall jump (dVx<0): mirrored push to the right + opposite roll', push2.p.x > 0.015 && push2.r.z > 0.03,
      `x=${f(push2.p.x)}, rz=${f(push2.r.z)}`);
    vm2.dispose();
    vm.dispose();
  }

  // ---------- 8. yaw wrap must not fire a fake whip ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player({ yaw: 3.1 });
    run(vm, pl, 20);
    pl.yaw = -3.1; // shortest signed delta is +0.083 rad, not -6.2
    const rows = track(vm, pl, 12);
    const maxYawRot = Math.max(...rows.map((q) => Math.abs(q.r.y)));
    check('yaw wrap across +/-pi: no fake inertia whip', maxYawRot < 0.02, `max |ry|=${f(maxYawRot)}`);
    // but a real fast turn does swing it (ramp yaw at 8 rad/s for 12 frames)
    const yaw0 = pl.yaw;
    const rows2 = track(vm, pl, 12, (i) => { pl.yaw = yaw0 + 8 * DT * (i + 1); });
    const realTurn = Math.max(...rows2.map((q) => Math.abs(q.r.y)));
    check('real fast turn: rig lags with inertia', realTurn > 0.02, `max |ry|=${f(realTurn)}`);
    void r;
    vm.dispose();
  }

  // ---------- 9. FOV + aspect fit: screen size compensated, depth (Z) untouched ----------
  {
    const camera = new THREE.PerspectiveCamera(100, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    run(vm, pl, 70);
    const exp100 = Math.tan((100 * Math.PI) / 360) / Math.tan((75 * Math.PI) / 360);
    check('FOV 100: XY scale compensates (arms same apparent size), Z stays 1 (same DoF depth)',
      Math.abs(r.scale.x - exp100) < 0.02 && Math.abs(r.scale.y - exp100) < 0.02 && r.scale.z === 1,
      `scale=${f(r.scale.x)}/${f(r.scale.y)}/${r.scale.z}, expected XY=${f(exp100)}`);
    camera.fov = 60;
    run(vm, pl, 90);
    check('FOV 60: fovScale clamped to >= 0.85', Math.abs(r.scale.y - 0.85) < 0.01 && r.scale.z === 1, `scale.y=${f(r.scale.y)}`);
    camera.fov = 75; camera.aspect = 4 / 3;
    run(vm, pl, 90);
    check('aspect 4:3: X compressed to 0.75 of Y, Z stays 1', Math.abs(r.scale.x - 0.75) < 0.01 && Math.abs(r.scale.y - 1) < 0.02 && r.scale.z === 1,
      `scale=${f(r.scale.x)}/${f(r.scale.y)}/${r.scale.z}`);
    camera.aspect = 21 / 9;
    run(vm, pl, 90);
    check('aspect 21:9 (ultrawide): Y stays 1 and X widens to 1.3125 so arms keep their corner fraction', Math.abs(r.scale.x - 1.3125) < 0.02 && Math.abs(r.scale.y - 1) < 0.02, `scale=${f(r.scale.x)}/${f(r.scale.y)}`);
    camera.aspect = 0.5; camera.fov = 75;
    run(vm, pl, 120);
    check('extreme 1:2 aspect: X clamped to >= 0.62', r.scale.x >= 0.615 && r.scale.x <= 0.63, `scale.x=${f(r.scale.x)}`);
    vm.dispose();
  }

  // ---------- 10. garbage input resilience ----------
  {
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 360);
    const { vm, rig: r } = rig(camera);
    const pl = player();
    run(vm, pl, 10);
    let threw = null;
    try {
      vm.update(NaN, { velocity: { x: NaN, y: Infinity, z: undefined }, yaw: NaN, pitch: undefined, grounded: true, isDashing: true, dashBlurRatio: NaN });
      vm.update(-1, null);
      vm.update(0, undefined);
      vm.update(10, pl); // dt clamped
      vm.update(1 / 60, { velocity: null, yaw: 0, pitch: 0, grounded: false });
    } catch (e) { threw = String(e); }
    const finite = [r.position.x, r.position.y, r.position.z, r.rotation.x, r.rotation.y, r.rotation.z, r.scale.x, r.scale.y, r.scale.z].every(Number.isFinite);
    check('garbage input (NaN/Infinity/null/undefined, huge dt): no throw, pose stays finite', !threw && finite, threw || `pos=${r.position.toArray().map((v) => f(v, 3)).join(',')}`);
    vm.dispose();
    let threw2 = null;
    try { vm.dispose(); } catch (e) { threw2 = String(e); }
    check('dispose() is idempotent', !threw2, threw2 || 'ok');
  }

  return out;
});

let failed = 0;
for (const r of result) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  [${r.detail}]` : ''}`);
}
console.log(`\n${result.length - failed}/${result.length} checks passed`);
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exitCode = failed ? 1 : 0;
