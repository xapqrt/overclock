import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Low-level geometry helpers for the Board City hardware kit.
 * Everything returns plain BufferGeometry with position / normal / uv so the baker can merge freely.
 */

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Bevelled box: the rounded edge is what catches light. Centered on the origin. */
export function bevelBox(w, h, d, r = 0.08, seg = 2) {
  const rr = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
  // Optimisation (review A, finding 8): a bevel under 3 cm can't be seen at play distance but costs ~300 triangles
  // per box (RoundedBoxGeometry, seg 2). Pads, silk outlines and frame strips become plain 12-triangle boxes.
  if (rr < 0.03) return new THREE.BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, seg, rr);
}

/** Apply translate / yaw / non-uniform scale in place and return the geometry. */
export function xf(geo, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(0, ry, 0);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  _m.compose(_v, _q, _s);
  geo.applyMatrix4(_m);
  return geo;
}

/** Lathe from a [radius, y] profile, with u wrapping around the axis (0..1). */
export function lathe(profile, seg = 28) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, seg);
}

/** Cylinder with a chamfered/rounded rim: base on y=0, top at y=h. */
export function bevelCylinder(r, h, b = 0.08, seg = 32) {
  const c = Math.min(b, r * 0.45, h * 0.45);
  const k = c * (1 - Math.SQRT1_2);
  return lathe(
    [
      [0.0001, 0],
      [r - c, 0],
      [r - k, k],
      [r, c],
      [r, h - c],
      [r - k, h - k],
      [r - c, h],
      [0.0001, h],
    ],
    seg,
  );
}

/** Annulus (plated ring) lying on y=0, with a small raised bevel. */
export function ringGeo(rIn, rOut, h = 0.08, seg = 40) {
  const c = Math.min(h * 0.6, (rOut - rIn) * 0.3);
  return lathe(
    [
      [rIn, 0],
      [rIn, h - c],
      [rIn + c, h],
      [rOut - c, h],
      [rOut, h - c],
      [rOut, 0],
    ],
    seg,
  );
}

/** Flattened solder ball / dome. */
export function ballGeo(r = 0.26, flatten = 0.82) {
  const g = new THREE.SphereGeometry(r, 6, 4); // solder balls: 40 triangles each instead of 60 (review A, 8)
  g.scale(1, flatten, 1);
  return g;
}

/** Horizontal quad (normal +Y) with a sub-rectangle of an atlas mapped on it. */
export function decalQuad(w, d, rect, y = 0, rot = 0) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  if (rot) g.rotateY(rot);
  g.translate(0, y, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect.u0 + uv.getX(i) * (rect.u1 - rect.u0), rect.v0 + uv.getY(i) * (rect.v1 - rect.v0));
  }
  return g;
}

/** Remap the u/v of a geometry into an atlas rectangle. */
export function remapUV(g, rect) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect.u0 + uv.getX(i) * (rect.u1 - rect.u0), rect.v0 + uv.getY(i) * (rect.v1 - rect.v0));
  }
  return g;
}

/**
 * 45 degree router: straight, then a 45 degree diagonal, like real PCB traces.
 * Returns [x,z] points from a to b. `flip` picks which end carries the diagonal.
 */
export function route45(a, b, flip = false) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const diag = Math.min(ax, az);
  if (diag < 1e-4) return [a, b];
  const sx = Math.sign(dx);
  const sz = Math.sign(dz);
  let mid;
  if (flip) mid = [a[0] + sx * diag, a[1] + sz * diag];
  else if (ax >= az) mid = [a[0] + sx * (ax - diag), a[1]];
  else mid = [a[0], a[1] + sz * (az - diag)];
  return [a, mid, b];
}

/** Chain several 45° routes through waypoints. */
export function routeThrough(points, flipPattern = false) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const seg = route45(points[i - 1], points[i], flipPattern ? i % 2 === 0 : false);
    for (let j = 1; j < seg.length; j++) out.push(seg[j]);
  }
  return out;
}

/**
 * Real raised-copper trace with chamfered profile and mitred corners.
 * Points are [x,z] pairs. uv.x = metres travelled along the path, uv.y = 0..1 across.
 * Adds `aPulse` (phase, speed) and `color` attributes for the animated emissive shader.
 */
export function traceGeometry(points, width = 0.4, height = 0.07, { y = 0, phase = 0, speed = 3, color = [1, 1, 1], u0 = 0 } = {}) {
  const n = points.length;
  const pos = [];
  const uvs = [];
  const idx = [];
  const prof = [
    [-0.5, 0],
    [-0.38, 1],
    [0.38, 1],
    [0.5, 0],
  ];
  let dist = u0; // round O: a branch can start its length count where it meets the main route
  const dirs = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1][0] - points[i][0];
    const dz = points[i + 1][1] - points[i][1];
    const l = Math.hypot(dx, dz) || 1;
    dirs.push([dx / l, dz / l, l]);
  }
  for (let i = 0; i < n; i++) {
    const dPrev = dirs[Math.max(0, i - 1)];
    const dNext = dirs[Math.min(n - 2, i)];
    // left normals
    const n0 = [-dPrev[1], dPrev[0]];
    const n1 = [-dNext[1], dNext[0]];
    let mx = n0[0] + n1[0];
    let mz = n0[1] + n1[1];
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    const cosHalf = Math.max(0.5, mx * n0[0] + mz * n0[1]);
    const scale = 1 / cosHalf;
    if (i > 0) dist += dirs[i - 1][2];
    for (let k = 0; k < prof.length; k++) {
      const o = prof[k][0] * width * scale;
      pos.push(points[i][0] + mx * o, y + prof[k][1] * height, points[i][1] + mz * o);
      uvs.push(dist, k / (prof.length - 1));
    }
  }
  const stride = prof.length;
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < stride - 1; k++) {
      const a = i * stride + k;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  // make sure the top surface faces up whatever the polyline winding was
  const nrm = flat.attributes.normal;
  let up = 0;
  for (let i = 0; i < nrm.count; i++) up += nrm.getY(i);
  if (up < 0) {
    const p = flat.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      for (const comp of [0, 1, 2]) {
        const t = p.array[(i + 1) * 3 + comp];
        p.array[(i + 1) * 3 + comp] = p.array[(i + 2) * 3 + comp];
        p.array[(i + 2) * 3 + comp] = t;
      }
      const u = flat.attributes.uv;
      const tx = u.array[(i + 1) * 2];
      const ty = u.array[(i + 1) * 2 + 1];
      u.array[(i + 1) * 2] = u.array[(i + 2) * 2];
      u.array[(i + 1) * 2 + 1] = u.array[(i + 2) * 2 + 1];
      u.array[(i + 2) * 2] = tx;
      u.array[(i + 2) * 2 + 1] = ty;
    }
    flat.computeVertexNormals();
  }
  const cnt = flat.attributes.position.count;
  const pulse = new Float32Array(cnt * 2);
  const col = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    pulse[i * 2] = phase;
    pulse[i * 2 + 1] = speed;
    col[i * 3] = color[0];
    col[i * 3 + 1] = color[1];
    col[i * 3 + 2] = color[2];
  }
  flat.setAttribute('aPulse', new THREE.BufferAttribute(pulse, 2));
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return flat;
}

/** Flat soft strip (for light-spill decals): uv.y 0..1 across, mitred like traces. */
export function stripGeometry(points, width, y = 0, color = [1, 1, 1]) {
  const g = traceGeometry(points, width, 0.0001, { y, color });
  g.deleteAttribute('aPulse');
  g.deleteAttribute('normal');
  return g;
}

/** Make sure a geometry has exactly position / normal / uv (+ optional extras) and is indexed. */
export function normalizeGeo(g, extras = []) {
  const keep = new Set(['position', 'normal', 'uv', 'color', ...extras]);
  for (const name of Object.keys(g.attributes)) {
    if (!keep.has(name)) g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const c = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c * 2), 2));
  }
  if (!g.index) {
    const c = g.attributes.position.count;
    const arr = new Uint32Array(c);
    for (let i = 0; i < c; i++) arr[i] = i;
    g.setIndex(new THREE.BufferAttribute(arr, 1));
  }
  return g;
}

// deterministic rng so the city is identical every load
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
