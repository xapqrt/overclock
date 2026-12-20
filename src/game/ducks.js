/**
 * Rubber ducks (milestone 9): one hidden per zone. Touch it and it squeaks, hops, spins and is gone.
 * Found ducks persist per device (localStorage overclock_ducks_v1); a found duck still appears on later runs
 * so speedrunners can say hello, and the cast notices ("duck:again").
 * Bus: emits 'duck:found' { id: count found on this device (1..3), duckId, first: true } on a first find,
 * 'duck:again' on a repeat find.
 */
import * as THREE from 'three/webgpu';

const KEY = 'overclock_ducks_v1';
export const DUCK_IDS = ['intake', 'board', 'finale'];

export function loadDucks() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return new Set(Array.isArray(v) ? v.filter((x) => DUCK_IDS.includes(x)) : []);
  } catch {
    return new Set();
  }
}

function saveDucks(set) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    // storage unavailable: the duck still squeaks
  }
}

function buildDuckMesh() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf6c836, roughness: 0.32, metalness: 0, emissive: 0x3a2a00, emissiveIntensity: 0.35 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf08a1c, roughness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), yellow);
  body.scale.set(1.15, 0.78, 1.0);
  body.position.y = 0.16;
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 10), yellow);
  tail.position.set(0, 0.24, 0.2);
  tail.rotation.x = -1.0;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12), yellow);
  head.position.set(0, 0.36, -0.1);
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), orange);
  beak.scale.set(1.3, 0.45, 1.5);
  beak.position.set(0, 0.34, -0.215);
  const eyeGeo = new THREE.SphereGeometry(0.018, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, black);
  eyeL.position.set(-0.055, 0.395, -0.195);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.055;
  g.add(body, tail, head, beak, eyeL, eyeR);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return { group: g, materials: [yellow, orange, black] };
}

/**
 * @param {{scene:any, bus:any}} ctx
 * @param {string} zoneId
 * @param {{position:any, yaw?:number} | null | undefined} def
 * @param {{ playSqueak?: () => void }} sfx
 */
export function createDuck(ctx, zoneId, def, sfx) {
  if (!def?.position || !DUCK_IDS.includes(zoneId)) return null;
  const { group, materials } = buildDuckMesh();
  const base = def.position.clone();
  group.position.copy(base);
  group.rotation.y = def.yaw ?? 0;
  ctx.scene.add(group);
  let state = 'idle';
  let t = 0;
  let k = 0;

  function update(dt, playerPos) {
    t += dt;
    if (state === 'idle') {
      group.position.y = base.y + Math.sin(t * 2.1) * 0.015;
      group.rotation.z = Math.sin(t * 1.3) * 0.06;
      if (playerPos && playerPos.distanceTo(base) < 1.35) {
        state = 'pop';
        k = 0;
        sfx.playSqueak?.();
        const found = loadDucks();
        const first = !found.has(zoneId);
        found.add(zoneId);
        saveDucks(found);
        if (first) ctx.bus.emit('duck:found', { id: found.size, duckId: zoneId, first: true });
        else ctx.bus.emit('duck:again', { duckId: zoneId });
      }
    } else if (state === 'pop') {
      k += dt / 0.7;
      const e = Math.min(1, k);
      group.position.y = base.y + Math.sin(e * Math.PI) * 0.9;
      group.rotation.y += dt * 14;
      const s = e < 0.7 ? 1 + e * 0.4 : Math.max(0.001, (1 - e) / 0.3) * 1.28;
      group.scale.setScalar(s);
      if (e >= 1) {
        state = 'gone';
        group.visible = false;
      }
    }
  }

  function dispose() {
    ctx.scene.remove(group);
    group.traverse((o) => o.geometry?.dispose?.());
    for (const m of materials) m.dispose();
  }

  return { update, dispose, get state() { return state; }, position: base };
}
