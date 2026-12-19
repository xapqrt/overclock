import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getSharedMaterials } from '../../render/materials.js';
import { microSurface } from '../../render/microSurface.js';
import { createKitMaterials } from './mats.js';
import { normalizeGeo } from './geo.js';

/**
 * Board City hardware kit context.
 *
 * Props are authored as ordinary Groups/Meshes (using `kit.m.<name>` materials) and placed with `kit.place`.
 * `kit.bake()` then merges every static mesh in the stage by material (+ shadow flags) into a handful of
 * draw calls, painting a per-vertex grime/dust tint on the way. `kit.dispose()` frees everything created here.
 */

// ---- cheap deterministic value noise for the grime pass ----
function hash3(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}
const sstep = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = sstep(x - ix);
  const fy = sstep(y - iy);
  const fz = sstep(z - iz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy),
    fz,
  );
}

/** Grime / dust tint (multiplies the base colour). Darker low down and in crevices, dusty on tops, streaky on sides. */
export function grimeAt(px, py, pz, nx, ny, nz, baseY = -5) {
  const n1 = vnoise(px * 0.32, py * 0.32, pz * 0.32);
  const n2 = vnoise(px * 1.7, py * 0.9, pz * 1.7);
  const n3 = vnoise(px * 5.3, py * 2.1, pz * 5.3);
  const streak = vnoise((px + pz) * 2.4, py * 0.11, 0.5);
  const h = py - baseY;
  let v = 0.7 + 0.3 * sstep(Math.min(1, Math.max(0, h / 7)));
  v *= 0.78 + 0.34 * n1 * (0.55 + 0.45 * n2);
  v *= 0.94 + 0.12 * n3;
  if (ny < 0.5) v *= 0.82 + 0.3 * streak;
  let dust = 0;
  if (ny > 0.6) dust = (0.04 + 0.1 * n2 * n1) * ny;
  const r = v + dust * 0.9;
  const g = v + dust * 0.85;
  const b = v * 0.97 + dust * 0.75;
  return [r, g, b];
}

export function createKit(ctx, { root, fogDensity = 0.0062, baseY = -5 } = {}) {
  const { RAPIER, world } = ctx;
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  const disposers = [];
  const bodies = [];

  const track = {
    geo: (g) => (geos.add(g), g),
    mat: (m) => (mats.add(m), m),
    tex: (t) => (texs.add(t), t),
    dispose: (fn) => disposers.push(fn),
  };

  const shared = getSharedMaterials().materials;
  const own = createKitMaterials(track, { fogDensity, env: ctx.scene.environment || null });
  const NO_GRIME = new Set();
  for (const [k, v] of Object.entries(shared)) if (k.startsWith('neon')) NO_GRIME.add(v);
  for (const k of ['trace', 'die', 'hole', 'ledGreen', 'ledAmber', 'ledRed', 'ledCyan']) NO_GRIME.add(own.mats[k]);

  /** Material accessor: kit-owned first, then render/materials.js, else a dark fallback. */
  const m = new Proxy(
    {},
    {
      get(_t, key) {
        return own.mats[key] ?? shared[key] ?? shared.pcbBlack;
      },
    },
  );

  const stage = new THREE.Group();

  const vcClones = new Map();
  // shared solder-mask boards get the world-space micro-surface too (they cover most walkable area)
  const MICRO_SHARED = new Map([
    [shared.pcbBlack, { range: 0.12, dust: 0.3, smudge: 0.14, bump: 0.003, scale: 1.1 }],
    [shared.pcbDarkGreen, { range: 0.12, dust: 0.3, smudge: 0.14, bump: 0.003, scale: 1.1 }],
  ]);
  function vcMat(src) {
    if (src.vertexColors) return src;
    let c = vcClones.get(src);
    if (!c && MICRO_SHARED.has(src) && src) {
      c = new THREE.MeshStandardNodeMaterial();
      for (const k of ['color', 'map', 'roughness', 'metalness', 'roughnessMap', 'metalnessMap', 'normalMap', 'normalScale', 'emissive', 'emissiveMap', 'emissiveIntensity', 'envMap', 'envMapIntensity', 'clearcoat']) {
        if (src[k] === undefined || src[k] === null) continue;
        c[k] = src[k]?.isColor || src[k]?.isVector2 ? src[k].clone() : src[k];
      }
      c.vertexColors = true;
      microSurface(c, MICRO_SHARED.get(src));
      vcClones.set(src, c);
      mats.add(c);
      return c;
    }
    if (!c) {
      c = src.clone();
      c.vertexColors = true;
      vcClones.set(src, c);
      mats.add(c);
    }
    return c;
  }

  /** Create a mesh for a prop (geometry is owned/tracked by the kit). */
  function mesh(geo, mat, { cast = false, receive = true } = {}) {
    track.geo(geo);
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = cast;
    o.receiveShadow = receive;
    return o;
  }

  function quatY(yaw) {
    return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  }

  function addColliders(spec, x, y, z, yaw = 0) {
    if (!spec || !spec.length) return null;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation(quatY(yaw)));
    for (const c of spec) {
      const desc =
        c.shape === 'cylinder' ? RAPIER.ColliderDesc.cylinder(c.hh, c.r) : RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz);
      desc.setTranslation(c.x || 0, c.y || 0, c.z || 0).setFriction(c.friction ?? 0.7);
      world.createCollider(desc, body);
    }
    bodies.push(body);
    return body;
  }

  /** Position a prop, add it to the bake stage and create its colliders. */
  function place(prop, { x = 0, y = 0, z = 0, yaw = 0, collide = true } = {}) {
    prop.object3D.position.set(x, y, z);
    prop.object3D.rotation.y = yaw;
    stage.add(prop.object3D);
    if (collide) addColliders(prop.colliders, x, y, z, yaw);
    prop.placed = { x, y, z, yaw };
    return prop;
  }

  /**
   * Merge every mesh under `src` (default: the stage) by material and add the results to `target` (default: root).
   * `src` must not be parented to anything moved (its world matrices define the baked positions).
   */
  function bake({ grime = true, src = stage, target = root } = {}) {
    src.updateMatrixWorld(true);
    const buckets = new Map();
    const srcMeshes = [];
    const oldChildren = [...src.children];
    src.traverse((o) => {
      if (!o.isMesh) return;
      srcMeshes.push(o);
      const src = o.material;
      const skip = NO_GRIME.has(src);
      const useMat = skip || src.vertexColors ? src : vcMat(src);
      const g = o.geometry.clone();
      normalizeGeo(g, ['aPulse']);
      g.applyMatrix4(o.matrixWorld);
      if (!g.attributes.color && useMat.vertexColors) {
        const p = g.attributes.position;
        const n = g.attributes.normal;
        const col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          if (grime && !skip) {
            const c = grimeAt(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), baseY);
            col[i * 3] = c[0];
            col[i * 3 + 1] = c[1];
            col[i * 3 + 2] = c[2];
          } else {
            col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1;
          }
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      } else if (g.attributes.color && !useMat.vertexColors) {
        g.deleteAttribute('color');
      }
      const key = `${useMat.uuid}|${o.castShadow ? 'c' : 'n'}|${o.receiveShadow ? 'r' : 'n'}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: useMat, cast: o.castShadow, receive: o.receiveShadow, geos: [] }));
      b.geos.push(g);
    });
    const out = [];
    for (const b of buckets.values()) {
      // keep only attributes every geometry has
      const names = Object.keys(b.geos[0].attributes).filter((nm) => b.geos.every((g) => g.attributes[nm]));
      for (const g of b.geos) for (const nm of Object.keys(g.attributes)) if (!names.includes(nm)) g.deleteAttribute(nm);
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      track.geo(merged);
      const mm = new THREE.Mesh(merged, b.mat);
      mm.castShadow = b.cast;
      mm.receiveShadow = b.receive;
      if (target === root) mm.matrixAutoUpdate = false;
      target.add(mm);
      out.push(mm);
    }
    // free the source prop geometries and empty the stage
    for (const o of srcMeshes) o.geometry.dispose();
    oldChildren.forEach((c) => src.remove(c));
    return out;
  }

  function dispose() {
    for (const b of bodies) {
      try {
        if (world.getRigidBody(b.handle)) world.removeRigidBody(b);
      } catch {
        /* world already torn down */
      }
    }
    bodies.length = 0;
    geos.forEach((g) => g.dispose());
    geos.clear();
    mats.forEach((mt) => mt.dispose());
    mats.clear();
    texs.forEach((t) => t.dispose());
    texs.clear();
    disposers.forEach((fn) => fn());
    disposers.length = 0;
  }

  return {
    THREE,
    ctx,
    root,
    m,
    shared,
    atlases: own.atlases,
    track,
    mesh,
    place,
    bake,
    addColliders,
    dispose,
    stage,
    baseY,
  };
}
