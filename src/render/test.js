// Render test bench: a small macro hardware scene built only from src/render materials.
import * as THREE from 'three/webgpu';
import { vec3, uniform } from 'three/tsl';
import { createRenderer } from './renderer.js';
import { getSharedMaterials } from './materials.js';
import { applyZoneLook } from './zoneLook.js';

const params = new URLSearchParams(location.search);
const gfx = await createRenderer(document.getElementById('c'));
const { scene, camera } = gfx;
const ctx = { THREE, ...gfx };
const zone = params.get('zone') || 'board';
applyZoneLook(ctx, zone, { lights: params.get('rig') !== '0' });
if (params.get('q') === 'low') gfx.setQuality('low');
gfx.setHeat(Number(params.get('heat') || 0));
gfx.setDashBlur(Number(params.get('dash') || 0));

scene.background = new THREE.Color(0x05070a);
const M = getSharedMaterials().materials;
const add = (geo, mat, x, y, z, parent = scene) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};

// PCB
add(new THREE.BoxGeometry(14, 0.16, 10), M.solderMask, 0, -0.08, 0);
add(new THREE.BoxGeometry(6, 0.16, 6), M.solderMaskBlack, -7, -0.06, -6);
// BGA chip on solder balls
const chip = add(new THREE.BoxGeometry(2.2, 0.32, 2.2), M.epoxy, 0, 0.3, 0);
const ballGeo = new THREE.SphereGeometry(0.06, 12, 8);
const balls = new THREE.InstancedMesh(ballGeo, M.tin, 14 * 14);
const d = new THREE.Object3D();
let k = 0;
for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) {
  d.position.set(-1.0 + i * 0.154, 0.07, -1.0 + j * 0.154);
  d.updateMatrix();
  balls.setMatrixAt(k++, d.matrix);
}
scene.add(balls);
// ENIG pads + SMD caps
for (let i = 0; i < 6; i++) {
  add(new THREE.BoxGeometry(0.35, 0.03, 0.22), M.enig, -2.2 + i * 0.5, 0.015, 1.8);
  const cap = add(new THREE.BoxGeometry(0.3, 0.16, 0.16), new THREE.MeshStandardMaterial({ color: 0x8a6e4a, roughness: 0.55 }), -2.2 + i * 0.5, 0.1, 2.3);
  add(new THREE.BoxGeometry(0.06, 0.17, 0.17), M.tin, -0.15, 0, 0, cap);
  add(new THREE.BoxGeometry(0.06, 0.17, 0.17), M.tin, 0.15, 0, 0, cap);
}
// heatsink: brushed fins + heat pipes
for (let i = 0; i < 10; i++) add(new THREE.BoxGeometry(0.05, 1.4, 2.4), M.aluminiumBrushed, 2.6 + i * 0.18, 0.7, -0.6);
for (let i = 0; i < 2; i++) {
  const p = add(new THREE.CylinderGeometry(0.09, 0.09, 4.2, 20), M.heatPipe, 3.4, 0.35 + i * 0.5, 0.9 + i * 0.1);
  p.rotation.z = Math.PI / 2;
}
// fan
const fan = new THREE.Group();
fan.position.set(-3.6, 1.2, -2.2);
scene.add(fan);
add(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 32), M.fanPlastic, 0, 0, 0, fan).rotation.x = Math.PI / 2;
for (let i = 0; i < 7; i++) {
  const b = add(new THREE.BoxGeometry(0.5, 0.04, 1.1), M.fanPlastic, 0, 0, 0, fan);
  b.position.set(Math.cos((i / 7) * Math.PI * 2) * 0.7, Math.sin((i / 7) * Math.PI * 2) * 0.7, 0);
  b.rotation.set(0.4, 0, (i / 7) * Math.PI * 2 + Math.PI / 2);
}
// silicon die
add(new THREE.BoxGeometry(1.4, 0.08, 1.4), M.silicon, -1.6, 0.04, -2.6);
// chassis walls
add(new THREE.BoxGeometry(30, 12, 0.2), M.powderSteel, 0, 5, -9);
add(new THREE.BoxGeometry(0.2, 12, 30), M.powderSteel, 12, 5, 0);
// near-mirror metal under a hot point light (the Inf-highlight case)
add(new THREE.SphereGeometry(0.35, 48, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.0 }), 1.6, 0.35, 1.4);
const hot = new THREE.PointLight(0xffffff, Number(params.get('hot') ?? 0), 6, 2);
hot.position.set(1.4, 1.1, 2.1);
scene.add(hot);
// datacenter LEDs far behind a grille gap → bokeh
const ledCols = [0x38ff7a, 0xffa424, 0x4aa8ff, 0xff3a2a];
const ledGeo = new THREE.SphereGeometry(0.05, 8, 6);
const ledMats = ledCols.map((c) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: 6 }));
for (let i = 0; i < 160; i++) {
  const m = new THREE.Mesh(ledGeo, ledMats[i % 4 === 3 ? (i % 13 === 0 ? 3 : 0) : i % 3]);
  m.position.set(-11 + (i % 20) * 1.1, 1 + Math.floor(i / 20) * 0.9, -8.6);
  scene.add(m);
}
// a status LED on the board
add(new THREE.BoxGeometry(0.12, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0, emissive: 0x38ff7a, emissiveIntensity: 5 }), 0.9, 0.03, 1.5);

// fault injection
if (params.get('nan')) {
  const m = new THREE.MeshBasicNodeMaterial();
  const zero = uniform(0); // runtime 0/0 (a constant would be folded and rejected by the WGSL compiler)
  m.colorNode = vec3(zero.div(zero)); // NaN
  add(new THREE.BoxGeometry(0.3, 0.3, 0.3), m, -0.8, 0.8, 1.6);
}
if (params.get('inf')) {
  add(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveIntensity: 1e9 }), 0.6, 0.9, 1.8);
}

const cams = [
  [[0.4, 1.15, 4.2], [0, 0.25, 0.4]],
  [[4.6, 1.0, 2.4], [3.2, 0.6, -0.4]],
  [[-1.2, 0.6, -0.9], [-1.6, 0.05, -2.6]],
  [[-1.6, 2.6, 3.6], [-3.6, 1.2, -2.2]],
];
const [cp, ct] = cams[Number(params.get('cam') || 0)] || cams[0];
camera.position.set(...cp);
camera.lookAt(...ct);

const info = document.getElementById('info');
let frames = 0;
const t0 = performance.now();
function loop() {
  fan.rotation.z += 0.01;
  gfx.render();
  frames++;
  if (frames % 30 === 0) {
    info.textContent = `${zone.toUpperCase()}  ${JSON.stringify(gfx.renderCtrl.debug())}`;
    window.__testFrames = frames;
    window.__testFps = (frames * 1000) / (performance.now() - t0);
  }
  requestAnimationFrame(loop);
}
loop();
