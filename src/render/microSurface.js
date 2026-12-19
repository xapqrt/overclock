/**
 * World-space micro-surface for large hard-surface materials (moulded epoxy, nylon, ferrite, solder mask).
 *
 * Why: the baseline screenshots (docs/audit/baseline/01, 03, 04) showed walkable tops reading as uniform planes
 * because the kit's rounded boxes have 0..1 UVs per face, so any texture stretches over a 10 m connector top.
 * This projects one small tileable grain texture in metres (box mapping by the dominant world normal), and uses it
 * for roughness variation (EDM mould grain, sparse dust specks, a low-frequency smudge layer) plus a faint bump
 * from screen-space derivatives. One texture sample per pixel; works on WebGPU and WebGL2.
 *
 * Usage: microSurface(nodeMaterial, { roughness: 0.6 })  (material must be a *NodeMaterial).
 */
import * as THREE from 'three/webgpu';
import { texture, positionWorld, normalWorld, normalView, positionView, faceDirection, abs, max, select, float, vec2, clamp, Fn } from 'three/tsl';

let grainTex = null;

/** 256² tileable RGBA: R mould grain (fBm), G dust specks, B smudges. Deterministic. */
export function getGrainTexture() {
  if (grainTex) return grainTex;
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  let seed = 9173;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // periodic value noise
  const lattice = (cells) => {
    const g = new Float32Array(cells * cells).map(() => rnd());
    return (x, y) => {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  };
  const o1 = lattice(64), o2 = lattice(32), o3 = lattice(16), sm1 = lattice(4), sm2 = lattice(8);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const grain = o1(x, y) * 0.5 + o2(x, y) * 0.3 + o3(x, y) * 0.2;
      const smudge = sm1(x, y) * 0.65 + sm2(x, y) * 0.35;
      data[i] = Math.round(grain * 255);
      data[i + 1] = 0;
      data[i + 2] = Math.round(smudge * 255);
      data[i + 3] = 255;
    }
  }
  // dust specks: small soft dots, ~0.6 % coverage
  for (let k = 0; k < 420; k++) {
    const cx = rnd() * N, cy = rnd() * N, r = 0.6 + rnd() * 1.8, v = 0.5 + rnd() * 0.5;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dy) / r;
        if (d > 1) continue;
        const px = (Math.floor(cx + dx) + N) % N, py = (Math.floor(cy + dy) + N) % N;
        const i = (py * N + px) * 4 + 1;
        data[i] = Math.max(data[i], Math.round((1 - d * d) * v * 255));
      }
    }
  }
  grainTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
  grainTex.magFilter = THREE.LinearFilter;
  grainTex.minFilter = THREE.LinearMipmapLinearFilter;
  grainTex.generateMipmaps = true;
  grainTex.anisotropy = 8;
  grainTex.needsUpdate = true;
  return grainTex;
}

// Mikkelsen surface-gradient bump from a height node's screen derivatives (same maths as three's BumpMapNode,
// which only accepts UV-sampled textures).
const perturb = Fn(([height, strength]) => {
  const h = height.mul(strength);
  const dHdxy = vec2(h.dFdx(), h.dFdy());
  const sigX = positionView.dFdx().normalize();
  const sigY = positionView.dFdy().normalize();
  const n = normalView;
  const r1 = sigY.cross(n);
  const r2 = n.cross(sigX);
  const det = sigX.dot(r1).mul(faceDirection);
  const grad = det.sign().mul(dHdxy.x.mul(r1).add(dHdxy.y.mul(r2)));
  return det.abs().mul(n).sub(grad).normalize();
});

/**
 * @param {any} m a NodeMaterial (MeshStandardNodeMaterial / MeshPhysicalNodeMaterial)
 * @param {{ roughness?: number, range?: number, dust?: number, smudge?: number, bump?: number, scale?: number }} [o]
 *   roughness base (defaults to m.roughness); range ± from grain; dust adds roughness on specks; smudge ±
 *   low-frequency; bump height in metres-ish (0 disables); scale = texture repeats per metre.
 */
export function microSurface(m, o = {}) {
  const base = o.roughness ?? m.roughness ?? 0.5;
  const range = o.range ?? 0.16;
  const dust = o.dust ?? 0.28;
  const smudge = o.smudge ?? 0.12;
  const bump = o.bump ?? 0.006;
  const scale = o.scale ?? 1.4;
  const a = abs(normalWorld);
  const p = positionWorld;
  const top = a.y.greaterThan(max(a.x, a.z));
  const uvW = select(top, p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)).mul(scale);
  const s = texture(getGrainTexture(), uvW);
  m.roughnessNode = clamp(
    float(base).add(s.r.sub(0.5).mul(range)).add(s.g.mul(dust)).add(s.b.sub(0.5).mul(smudge)),
    0.04,
    1.0,
  );
  if (bump > 0 && !m.normalMap) m.normalNode = perturb(s.r.add(s.g.mul(0.6)), float(bump * 60));
  m.needsUpdate = true;
  return m;
}
