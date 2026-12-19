// Dev harness for the BOARD agent: builds Board City directly, free camera, no game UI.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from '/src/render/renderer.js';
import board, { titleCameraPose } from '/src/levels/board.js';
import { createBus } from '/src/core/bus.js';

await RAPIER.init();
const canvas = document.getElementById('c');
const ui = document.getElementById('ui');
const gfx = await createRenderer(canvas);
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
const ctx = { THREE, RAPIER, world, ui, bus: createBus(), ...gfx };
const t0 = performance.now();
const level = await board.build(ctx);
const buildMs = performance.now() - t0;
const cam = gfx.camera;
let simT = 0;
let live = true;
let tcam = false;
function setCam(p, t, fov = 70) {
  tcam = false;
  cam.position.set(...p);
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.lookAt(...t);
}
function frame(n = 1, dt = 1 / 60) {
  for (let i = 0; i < n; i++) {
    simT += dt;
    level.update(dt, simT);
    if (tcam) {
      const p = titleCameraPose(simT);
      cam.position.set(...p.position);
      cam.lookAt(...p.target);
    }
  }
  world.step();
  gfx.render();
}
gfx.renderer.setAnimationLoop(() => {
  if (!live) return;
  frame(1);
});
function info() {
  const i = gfx.renderer.info;
  return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, buildMs };
}
window.H = {
  ctx, level, setCam, frame, info, buildMs,
  titleCam(on = true) { tcam = on; },
  setTime(t) { simT = t; },
  stats() {
    const out = [];
    ctx.scene.children.forEach((c, i) => {
      let meshes = 0, inst = 0, cast = 0, tris = 0, lights = 0;
      c.traverse((o) => {
        if (o.isLight) lights++;
        if (!o.isMesh) return;
        meshes++;
        if (o.isInstancedMesh) inst++;
        if (o.castShadow) cast++;
        const g = o.geometry; const n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        tris += n * (o.isInstancedMesh ? o.count : 1);
      });
      out.push({ i, type: c.type, kids: c.children.length, meshes, inst, cast, lights, tris: Math.round(tris) });
    });
    return out;
  },
  measure() { live = false; gfx.renderer.info.reset(); gfx.render(); const i = gfx.renderer.info; live = true; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures }; },
  pause() { live = false; },
  resume() { live = true; },
  dof(f, l = 48, b = 1.35) { ctx.scene.userData.renderCtrl?.setDoF(f, l, b); },
};
window.__ready = true;
