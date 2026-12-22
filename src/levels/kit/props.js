import * as THREE from 'three/webgpu';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { bevelBox, bevelCylinder, ringGeo, ballGeo, decalQuad, xf, normalizeGeo, rng, traceGeometry } from './geo.js';

/**
 * Hero hardware props. Every prop is (kit, opts) => { object3D, colliders, top, size }.
 * Origin = centre of the footprint at the base; +Y up. Colliders are in the same local space.
 * Materials come from kit.m (shared materials first, kit-owned atlas/shader materials second).
 */

export function mergeAll(list) {
  if (!list.length) return null;
  list.forEach((g) => normalizeGeo(g, ['aPulse']));
  const out = mergeGeometries(list, false);
  list.forEach((g) => g.dispose());
  return out;
}

const box = (w, h, d, x, y, z, r = 0.06, ry = 0) => xf(bevelBox(w, h, d, r), x, y, z, ry);

/**
 * Round T: a wetted solder fillet, the concave foot that real reflowed joints leave between a part's terminal and its
 * pad. Profile: up the terminal face to `h`, then a concave curve out to `run` along the board. `side` +1 grows toward
 * +x from `x`, -1 toward -x. `depth` is the terminal's width along z.
 */
function fillet(h, run, depth, x, side = 1, y = 0, z = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0, h);
  s.quadraticCurveTo(0.15 * run, 0.15 * h, run, 0);
  s.lineTo(0, 0);
  let g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  if (side < 0) g.scale(-1, 1, 1);
  g.translate(x, y, z);
  if (side < 0) {
    // mirroring flips the winding: put it back so the faces stay front-facing
    const idx = g.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i + 1);
        idx.setX(i + 1, idx.getX(i + 2));
        idx.setX(i + 2, a);
      }
    } else {
      const pos = g.attributes.position;
      const nor = g.attributes.normal;
      for (let i = 0; i < pos.count; i += 3) {
        for (const at of [pos, nor, g.attributes.uv]) {
          if (!at) continue;
          for (let c = 0; c < at.itemSize; c++) {
            const t = at.array[(i + 1) * at.itemSize + c];
            at.array[(i + 1) * at.itemSize + c] = at.array[(i + 2) * at.itemSize + c];
            at.array[(i + 2) * at.itemSize + c] = t;
          }
        }
      }
    }
  }
  // smooth along the concave curve, hard at the end caps (flat normals showed every segment as a band)
  const smooth = toCreasedNormals(g, Math.PI / 3);
  if (smooth !== g) g.dispose(); // round U: non-indexed input comes back as the same object
  g = smooth;
  return g;
}

function frame(w, d, t, hgt, y, inset = 0) {
  const W = w - inset * 2;
  const D = d - inset * 2;
  return [
    box(W, hgt, t, 0, y, -D / 2 + t / 2, 0.02),
    box(W, hgt, t, 0, y, D / 2 - t / 2, 0.02),
    box(t, hgt, D - t * 2, -W / 2 + t / 2, y, 0, 0.02),
    box(t, hgt, D - t * 2, W / 2 - t / 2, y, 0, 0.02),
  ];
}

function newProp(w, d, h) {
  return { object3D: new THREE.Group(), colliders: [], top: h, size: { w, d, h } };
}

/** BGA memory package: bevelled mould, laser-etched top, visible solder balls along the edges. */
export function vramChip(kit, { w = 11, d = 10, h = 6, variant = 0, glow = null, balls = true, seed = 1, stack = 0 } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  const R = rng(seed * 977 + 13);
  const subY = 0.55;
  const bodyY = subY + 0.32;

  g.add(kit.mesh(box(w - 0.14, 0.34, d - 0.14, 0, subY + 0.17, 0, 0.05), M.pcbBlack));
  g.add(kit.mesh(box(w, h - bodyY, d, 0, bodyY + (h - bodyY) / 2, 0, 0.22), M.mold, { cast: true }));

  // etched top (atlas)
  const rect = kit.atlases.chip.rect(variant % 8);
  g.add(kit.mesh(decalQuad(w - 0.9, d - 0.9, rect, h + 0.004), M.chipTop));

  // lit rim just inside the bevel so the edge reads in the dark
  if (glow) {
    const geos = frame(w, d, 0.14, 0.06, h + 0.01, 0.34);
    g.add(kit.mesh(mergeAll(geos), M[glow]));
  }

  // solder balls, two rows around the perimeter
  if (balls) {
    const bg = ballGeo(0.27, 0.86);
    const list = [];
    const pitch = 0.72;
    for (const inset of [0.42, 1.14]) {
      const nx = Math.floor((w - inset * 2) / pitch);
      const nz = Math.floor((d - inset * 2) / pitch);
      for (let i = 0; i <= nx; i++) {
        const x = -w / 2 + inset + (i * (w - inset * 2)) / nx;
        list.push(xf(bg.clone(), x, 0.24, -d / 2 + inset), xf(bg.clone(), x, 0.24, d / 2 - inset));
      }
      for (let j = 1; j < nz; j++) {
        const z = -d / 2 + inset + (j * (d - inset * 2)) / nz;
        list.push(xf(bg.clone(), -w / 2 + inset, 0.24, z), xf(bg.clone(), w / 2 - inset, 0.24, z));
      }
    }
    bg.dispose();
    g.add(kit.mesh(mergeAll(list), M.solder));
  }

  // HBM-style die stack: thin silver micro-bump seams around the flanks
  if (stack > 0) {
    const seams = [];
    const span = h - bodyY - 0.6;
    for (let i = 1; i <= stack; i++) {
      const y = bodyY + 0.3 + (span * i) / (stack + 1);
      seams.push(...frame(w + 0.05, d + 0.05, 0.05, 0.07, y, 0));
    }
    g.add(kit.mesh(mergeAll(seams), M.solder));
  }

  // pin-1 notch corner: a tiny lit bevel
  g.add(kit.mesh(box(0.7, 0.12, 0.7, -w / 2 + 0.75, h + 0.02, -d / 2 + 0.75, 0.03), M.gold));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  void R;
  return P;
}

/** Aluminium electrolytic: printed sleeve, rolled bead, rubber bung, vent cross on the top. */
export function electrolyticCap(kit, { r = 2.6, h = 13, variant = 0, glow = null, yaw = 0 } = {}) {
  const M = kit.m;
  const P = newProp(r * 2, r * 2, h);
  const g = P.object3D;
  const rect = kit.atlases.sleeve.rect(variant % 4);
  const can = new THREE.CylinderGeometry(r * 0.985, r * 0.985, h - 1.0, 40, 1, true);
  can.rotateY(yaw);
  const uv = can.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, rect.u0 + uv.getX(i) * (rect.u1 - rect.u0), uv.getY(i));
  xf(can, 0, 0.5 + (h - 1.0) / 2, 0);
  g.add(kit.mesh(can, M.sleeve, { cast: true }));
  g.add(kit.mesh(bevelCylinder(r * 0.99, 0.55, 0.12), M.rubber));
  // rolled bead groove near the top
  g.add(kit.mesh(xf(new THREE.TorusGeometry(r * 0.985, 0.11, 8, 40).rotateX(Math.PI / 2), 0, h - 1.15, 0), M.alu));
  // aluminium top can with chamfer
  g.add(kit.mesh(xf(bevelCylinder(r * 0.99, 0.62, 0.16), 0, h - 0.62, 0), M.alu, { cast: true }));
  // stamped vent: a recessed ring + the K/cross score
  g.add(kit.mesh(xf(ringGeo(r * 0.74, r * 0.8, 0.035), 0, h, 0), M.darkChassis));
  const vent = [
    box(r * 1.12, 0.05, 0.13, 0, h + 0.012, 0, 0.02),
    box(0.13, 0.05, r * 1.12, 0, h + 0.012, 0, 0.02),
  ];
  g.add(kit.mesh(mergeAll(vent), M.mold));
  if (glow) g.add(kit.mesh(xf(ringGeo(r * 0.88, r * 0.96, 0.06), 0, h + 0.005, 0), M[glow]));
  P.colliders.push({ shape: 'cylinder', hh: h / 2, r: r * 0.99, x: 0, y: h / 2, z: 0 });
  return P;
}

/** Solid polymer / tantalum style SMD can: tan body, silver polarity bar, gold end. */
export function polymerCap(kit, { w = 5.4, d = 3.8, h = 3.4, label = '470', glow = null } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  g.add(kit.mesh(box(w, h - 0.3, d, 0, 0.3 + (h - 0.3) / 2, 0, 0.2), M.tant, { cast: true }));
  g.add(kit.mesh(mergeAll([box(0.9, 0.5, d + 0.1, -w / 2 + 0.45, 0.25, 0, 0.1), box(0.9, 0.5, d + 0.1, w / 2 - 0.45, 0.25, 0, 0.1)]), M.tin));
  g.add(kit.mesh(mergeAll([fillet(0.5, 0.6, d * 0.9, w / 2, 1), fillet(0.5, 0.6, d * 0.9, -w / 2, -1)]), M.tin)); // round T
  g.add(kit.mesh(box(0.7, 0.07, d - 0.5, -w / 2 + 1.1, h + 0.01, 0, 0.02), M.alu));
  const lab = kit.atlases.silk.label(label, { ink: '#2a1c0e' });
  g.add(kit.mesh(decalQuad(w * 0.5, w * 0.5 / lab.aspect, lab, h + 0.012), M.silk));
  if (glow) g.add(kit.mesh(mergeAll(frame(w, d, 0.1, 0.05, h + 0.012, 0.22)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  return P;
}

/** SMD resistor block: ceramic body, tinned terminations, printed code. Long axis = x. */
export function smdResistor(kit, { L = 5, W = 3.4, H = 2.2, code = '472', glow = null } = {}) {
  const M = kit.m;
  const P = newProp(L, W, H);
  const g = P.object3D;
  const e = Math.min(1.0, L * 0.2);
  g.add(kit.mesh(box(L - e * 1.4, H, W, 0, H / 2, 0, 0.12), M.ceramic, { cast: true }));
  g.add(
    kit.mesh(
      mergeAll([box(e, H + 0.1, W + 0.12, -L / 2 + e / 2, (H + 0.1) / 2, 0, 0.14), box(e, H + 0.1, W + 0.12, L / 2 - e / 2, (H + 0.1) / 2, 0, 0.14)]),
      M.tin,
      { cast: true },
    ),
  );
  // round T: reflowed solder fillets at both terminations
  g.add(kit.mesh(mergeAll([fillet(0.45 * H, 0.55, W, L / 2, 1), fillet(0.45 * H, 0.55, W, -L / 2, -1)]), M.tin));
  const lab = kit.atlases.silk.label(code);
  const lw = Math.min(L - e * 2.2, 2.6);
  g.add(kit.mesh(decalQuad(lw, lw / lab.aspect, lab, H + 0.006), M.silk));
  if (glow) g.add(kit.mesh(mergeAll(frame(L - e * 1.4, W, 0.1, 0.05, H + 0.01, 0.2)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: L / 2, hy: H / 2, hz: W / 2, x: 0, y: H / 2, z: 0 });
  return P;
}

/** Ferrite choke: moulded cube with copper terminal bands and a printed value ("R22"). */
export function inductor(kit, { w = 6, d = 6, h = 7, label = 'R22', glow = null } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  g.add(kit.mesh(box(w, h - 0.3, d, 0, 0.3 + (h - 0.3) / 2, 0, 0.26), M.ferrite, { cast: true }));
  g.add(kit.mesh(box(w + 0.16, 0.9, d * 0.62, 0, 0.55, 0, 0.12), M.copper));
  // round T: solder fillets where the terminal bands meet the pads
  g.add(kit.mesh(mergeAll([fillet(0.6, 0.5, d * 0.6, w / 2 + 0.08, 1), fillet(0.6, 0.5, d * 0.6, -w / 2 - 0.08, -1)]), M.tin));
  // moulding slots on the flanks
  const slots = [];
  for (let i = 0; i < 3; i++) slots.push(box(w + 0.06, 0.1, 0.1, 0, h * 0.35 + i * 0.5, d * 0.34, 0.02));
  g.add(kit.mesh(mergeAll(slots), M.mold));
  const lab = kit.atlases.silk.label(label);
  const lw = w * 0.74;
  g.add(kit.mesh(decalQuad(lw, lw / lab.aspect, lab, h + 0.006), M.silk));
  if (glow) g.add(kit.mesh(mergeAll(frame(w, d, 0.12, 0.05, h + 0.012, 0.32)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  return P;
}

/** Fin-stack heatsink tower with a solid top plate and copper heat pipes. */
export function heatsinkTower(kit, { w = 6.6, d = 7.4, h = 13, fins = 11, glow = null } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  const list = [];
  for (let i = 0; i < fins; i++) {
    const x = -w / 2 + 0.3 + (i * (w - 0.6)) / (fins - 1);
    list.push(box(0.28, h - 1.1, d - 0.12, x, (h - 1.1) / 2 + 0.2, 0, 0.05));
  }
  g.add(kit.mesh(mergeAll(list), M.alu, { cast: true }));
  g.add(kit.mesh(box(w, 0.75, d, 0, h - 0.375, 0, 0.14), M.alu, { cast: true }));
  g.add(kit.mesh(box(w - 0.3, 0.3, d - 0.3, 0, 0.15, 0, 0.05), M.darkChassis));
  const pipes = [];
  for (const [y, z] of [[h * 0.34, -d * 0.22], [h * 0.34, d * 0.22], [h * 0.64, 0]]) {
    pipes.push(xf(new THREE.CylinderGeometry(0.34, 0.34, w + 0.5, 14).rotateZ(Math.PI / 2), 0, y, z));
  }
  g.add(kit.mesh(mergeAll(pipes), M.copper));
  if (glow) g.add(kit.mesh(mergeAll(frame(w, d, 0.13, 0.05, h + 0.01, 0.18)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  return P;
}

/** Power connector housing: black shell, pin windows with gold contacts, silk legend. */
export function connectorHousing(kit, { w = 9.5, d = 8.4, h = 13, pins = 6, legend = '12V-2x6', glow = null } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  g.add(kit.mesh(box(w, h, d, 0, h / 2, 0, 0.28), M.mold, { cast: true }));
  g.add(kit.mesh(box(w + 0.3, 0.55, d + 0.3, 0, 0.275, 0, 0.1), M.darkChassis));
  const holes = [];
  const gold = [];
  const lips = []; // realism pass 2: a moulded rim around each socket so the pin holes read as recesses, not stickers
  const per = Math.ceil(pins / 2);
  const pitch = (w - 2.2) / Math.max(1, per - 1);
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < per; i++) {
      const x = per === 1 ? 0 : -w / 2 + 1.1 + i * pitch;
      const z = row ? d * 0.2 : -d * 0.2;
      holes.push(box(1.3, 0.06, 1.7, x, h + 0.005, z, 0.02));
      gold.push(box(0.5, 0.12, 0.9, x, h + 0.05, z, 0.03));
      // round I, 1-2: never wider than the pitch (lips overlapped on 6-pin rows) or over the gold route rim at the edge
      const lw = Math.max(0.9, Math.min(1.62, pitch - 0.04, 2 * (w / 2 - 0.45 - Math.abs(x))));
      for (const q of frame(lw, 2.02, 0.17, 0.09, h + 0.045, 0)) lips.push(q.translate(x, 0, z));
    }
  }
  g.add(kit.mesh(mergeAll(holes), M.hole));
  g.add(kit.mesh(mergeAll(gold), M.gold));
  g.add(kit.mesh(mergeAll(lips), M.mold));
  const lab = kit.atlases.silk.label(legend);
  g.add(kit.mesh(decalQuad(w * 0.5, (w * 0.5) / lab.aspect, lab, h + 0.008), M.silk));
  if (glow) g.add(kit.mesh(mergeAll(frame(w, d, 0.13, 0.05, h + 0.012, 0.3)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  return P;
}

/** Generic bevelled plinth with optional lit rim (route platforms: slabs, board edge, pads). */
export function slab(kit, { w, d, h, mat = 'pcbBlack', glow = null, trim = 'gold', r = 0.18 } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  g.add(kit.mesh(box(w, h, d, 0, h / 2, 0, r), M[mat], { cast: true }));
  if (trim) g.add(kit.mesh(mergeAll(frame(w + 0.08, d + 0.08, 0.1, 0.1, h - 0.05, 0)), M[trim]));
  if (glow) g.add(kit.mesh(mergeAll(frame(w, d, 0.15, 0.06, h + 0.01, 0.22)), M[glow]));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  return P;
}

/**
 * GPU module: socket plinth + substrate (the walkable plaza) + stiffener ring + the mirror die.
 * Origin = base centre; total height h (top of the substrate). The die stands towards -Z (dieZ).
 */
export function gpuPackage(kit, { w = 34, d = 40, h = 10.5, dieW = 24, dieD = 20, dieH = 20, dieZ = -9 } = {}) {
  const M = kit.m;
  const P = newProp(w, d, h);
  const g = P.object3D;
  const subH = 1.5;
  const plinthH = h - subH;
  // socket plinth with a lighter lip and corner screw bosses
  g.add(kit.mesh(box(w - 1.2, plinthH, d - 1.2, 0, plinthH / 2, 0, 0.35), M.ferrite, { cast: true }));
  g.add(kit.mesh(box(w, 0.7, d, 0, 0.35, 0, 0.2), M.ferrite));
  const screws = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      screws.push(xf(bevelCylinder(1.1, 0.5, 0.14, 6), sx * (w / 2 - 2.4), h + 0.0, sz * (d / 2 - 2.4)));
    }
  }
  g.add(kit.mesh(mergeAll(screws), M.alu));
  // substrate: green mask with a gold edge band
  // round H, 5: the street's solder mask (its texture is made for this scale); pcbDarkGreen repeated a labelled tile ~48 times
  // round I, A6: planar UVs (one mask tile per 22 m), so the big top isn't one stretched tile and the edges aren't squashed
  const subGeo = box(w, subH, d, 0, h - subH / 2, 0, 0.18);
  {
    const pos = subGeo.getAttribute('position');
    const uv = subGeo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 22, pos.getZ(i) / 22);
  }
  g.add(kit.mesh(subGeo, M.mask, { cast: true }));
  g.add(kit.mesh(mergeAll(frame(w + 0.06, d + 0.06, 0.14, 0.14, h - 0.12, 0)), M.gold));
  // stiffener ring around the die (flush so the player can walk across it)
  const ring = frame(dieW + 4.4, dieD + 4.4, 1.2, 0.22, h + 0.09, 0).map((q) => xf(q, 0, 0, dieZ));
  g.add(kit.mesh(mergeAll(ring), M.alu, { cast: true }));
  // the die
  g.add(kit.mesh(xf(bevelBox(dieW, dieH, dieD, 0.45, 3), 0, h + dieH / 2, dieZ), M.die, { cast: true }));
  // gold lands guiding the player to the die
  const pads = [];
  for (let i = -6; i <= 6; i++) pads.push(box(1.3, 0.1, 2.4, i * 2.1, h + 0.06, dieZ + dieD / 2 + 4.6, 0.04));
  g.add(kit.mesh(mergeAll(pads), M.gold));
  P.colliders.push({ shape: 'cuboid', hx: w / 2, hy: h / 2, hz: d / 2, x: 0, y: h / 2, z: 0 });
  P.colliders.push({ shape: 'cuboid', hx: dieW / 2, hy: dieH / 2, hz: dieD / 2, x: 0, y: h + dieH / 2, z: dieZ });
  return P;
}

/** Row of gold edge-connector fingers (PCIe style) lying flat on y=0. Alternating long/short. */
export function edgeFingers(kit, { count = 18, pitch = 0.78, w = 0.5, long = 2.4, short = 1.8 } = {}) {
  const M = kit.m;
  const P = newProp(count * pitch, long, 0.1);
  const list = [];
  for (let i = 0; i < count; i++) {
    const len = i % 2 ? short : long;
    const x = (i - (count - 1) / 2) * pitch;
    list.push(box(w, 0.08, len, x, 0.04, (long - len) / 2 * 0 + (i % 2 ? (long - short) / 2 : 0), 0.03));
  }
  P.object3D.add(kit.mesh(mergeAll(list), M.gold));
  return P;
}

/** Mounting hole: plated annulus, dark bore, silkscreen keep-out ring. */
export function mountingHole(kit, { r = 2.2 } = {}) {
  const M = kit.m;
  const P = newProp(r * 2.6, r * 2.6, 0.1);
  const g = P.object3D;
  g.add(kit.mesh(xf(ringGeo(r * 0.6, r, 0.11, 48), 0, 0, 0), M.solder));
  const bore = new THREE.CircleGeometry(r * 0.6, 40).rotateX(-Math.PI / 2).translate(0, 0.06, 0);
  g.add(kit.mesh(bore, M.hole));
  g.add(kit.mesh(xf(ringGeo(r * 1.12, r * 1.24, 0.03, 48), 0, 0, 0), M.ink));
  // crosshair ticks
  const ticks = [box(r * 2.9, 0.03, 0.09, 0, 0.02, 0, 0.01), box(0.09, 0.03, r * 2.9, 0, 0.02, 0, 0.01)];
  g.add(kit.mesh(mergeAll(ticks), M.ink));
  return P;
}

/** Silkscreen text decal lying on a surface (C107, R42, U3, ...). Width follows the label aspect. */
export function silkLabel(kit, { text, size = 1.4, ink } = {}) {
  const lab = kit.atlases.silk.label(text, ink ? { ink } : undefined);
  const P = newProp(size * lab.aspect, size, 0.02);
  P.object3D.add(kit.mesh(decalQuad(size * lab.aspect, size, lab, 0.012), kit.m.silk));
  return P;
}

/** Silkscreen footprint outline + pin-1 triangle around a component. */
export function silkOutline(kit, { w, d, t = 0.1 } = {}) {
  const P = newProp(w, d, 0.02);
  const parts = frame(w, d, t, 0.03, 0.012, 0);
  parts.push(box(0.5, 0.03, 0.5, -w / 2 + 0.7, 0.014, -d / 2 + 0.7, 0.01, Math.PI / 4));
  P.object3D.add(kit.mesh(mergeAll(parts), kit.m.ink));
  return P;
}

/** Via field: tinned ring + dark bore. points = [[x,z],...] in local space. */
export function vias(kit, { points, r = 0.34 } = {}) {
  const M = kit.m;
  const P = newProp(1, 1, 0.1);
  const rings = [];
  const bores = [];
  const rg = ringGeo(r * 0.45, r, 0.07, 8);
  const bg = new THREE.CircleGeometry(r * 0.45, 8).rotateX(-Math.PI / 2).translate(0, 0.045, 0);
  for (const [x, z] of points) {
    rings.push(xf(rg.clone(), x, 0, z));
    bores.push(xf(bg.clone(), x, 0, z));
  }
  rg.dispose();
  bg.dispose();
  P.object3D.add(kit.mesh(mergeAll(rings), M.solder));
  P.object3D.add(kit.mesh(mergeAll(bores), M.hole));
  return P;
}

/**
 * Array of SMD passives (cols x rows). kind: 'res' (black), 'cap' (tan). Instanced-style merge: 3 draw calls total.
 * Origin: base centre of the array.
 */
export function smdArray(kit, { cols = 6, rows = 3, pitchX = 3.1, pitchZ = 2.0, kind = 'res', scale = 1, seed = 1, h = 0.9 } = {}) {
  const M = kit.m;
  const R = rng(seed * 313 + 7);
  const P = newProp(cols * pitchX, rows * pitchZ, h);
  const bodies = [];
  const ends = [];
  const pads = [];
  const L = 2.0 * scale;
  const W = 1.0 * scale;
  const H = (kind === 'cap' ? 1.0 : 0.8) * scale * (h / 0.9);
  const eL = 0.44 * scale;
  const bg = bevelBox(L - eL * 1.4, H, W, 0.08 * scale, 1);
  const eg = new THREE.BoxGeometry(eL, H + 0.04, W + 0.04);
  const pg = new THREE.BoxGeometry(L + 0.5 * scale, 0.07, W + 0.4 * scale);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (R() < 0.12) continue;
      const x = (i - (cols - 1) / 2) * pitchX + (R() - 0.5) * 0.3;
      const z = (j - (rows - 1) / 2) * pitchZ + (R() - 0.5) * 0.2;
      const rot = R() < 0.5 ? 0 : Math.PI / 2;
      const hh = H * (0.9 + R() * 0.2);
      bodies.push(xf(bg.clone(), x, 0.07 + H / 2, z, rot, 1, hh / H, 1));
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const off = L / 2 - eL / 2;
      ends.push(xf(eg.clone(), x - c * off, 0.07 + H / 2, z + s * off, rot, 1, hh / H, 1));
      ends.push(xf(eg.clone(), x + c * off, 0.07 + H / 2, z - s * off, rot, 1, hh / H, 1));
      pads.push(xf(pg.clone(), x, 0.035, z, rot));
    }
  }
  bg.dispose();
  eg.dispose();
  pg.dispose();
  P.object3D.add(kit.mesh(mergeAll(bodies), kind === 'cap' ? M.tan : M.ceramic, { cast: false }));
  P.object3D.add(kit.mesh(mergeAll(ends), M.tin));
  P.object3D.add(kit.mesh(mergeAll(pads), M.gold));
  return P;
}


// ---------------------------------------------------------------------------------------------
// Detail layers: LEDs, ENIG pads, traces, street, lint
// ---------------------------------------------------------------------------------------------

function withPulse(g, phase, rate) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    a[i * 2] = phase;
    a[i * 2 + 1] = rate;
  }
  g.setAttribute('aPulse', new THREE.BufferAttribute(a, 2));
  return g;
}

/**
 * Tiny diegetic status LEDs on a dark housing. items: { x, y?, z, color:'green'|'amber'|'red'|'cyan', rate?, phase?, yaw? }
 * rate > 0 blinks at that many Hz (activity LED); 0 = steady.
 */
export function ledBank(kit, { items, size = 1 } = {}) {
  const P = newProp(1, 1, 0.3);
  const byColor = new Map();
  const bases = [];
  for (const it of items) {
    const key = `led${it.color[0].toUpperCase()}${it.color.slice(1)}`;
    if (!byColor.has(key)) byColor.set(key, []);
    const y = it.y ?? 0;
    byColor.get(key).push(withPulse(xf(bevelBox(0.95 * size, 0.42 * size, 0.55 * size, 0.1 * size), it.x, y + 0.5 * size, it.z, it.yaw || 0), it.phase ?? 0, it.rate ?? 0));
    bases.push(xf(bevelBox(1.35 * size, 0.3 * size, 0.85 * size, 0.06 * size), it.x, y + 0.15 * size, it.z, it.yaw || 0));
  }
  P.object3D.add(kit.mesh(mergeAll(bases), kit.m.ceramic));
  for (const [key, list] of byColor) P.object3D.add(kit.mesh(mergeAll(list), kit.m[key]));
  return P;
}

/** Gold ENIG pads and test points. items: { x, z, w, d, round? } at y=0. */
export function goldPads(kit, { items } = {}) {
  const P = newProp(1, 1, 0.1);
  const list = [];
  for (const it of items) {
    if (it.round) {
      list.push(xf(ringGeo(it.w * 0.12, it.w * 0.5, 0.08, 20), it.x, 0, it.z));
    } else {
      list.push(box(it.w, 0.08, it.d, it.x, 0.04, it.z, 0.025, it.yaw || 0));
    }
  }
  P.object3D.add(kit.mesh(mergeAll(list), kit.m.gold));
  return P;
}

/**
 * Traces under the mask: raised ribbons of the same lacquer so only the specular gives them away.
 * paths: [{ pts:[[x,z],...], width }]
 */
export function underMaskTraces(kit, { paths, height = 0.05 } = {}) {
  const P = newProp(1, 1, height);
  const list = [];
  for (const p of paths) {
    const g = traceGeometry(p.pts, p.width ?? 0.3, height, { y: 0 });
    g.deleteAttribute('color');
    g.deleteAttribute('aPulse');
    list.push(g);
  }
  P.object3D.add(kit.mesh(mergeAll(list), kit.m.maskTrace));
  return P;
}

/** The route trace: bare copper strip with a faint pulse travelling in +u (towards the die). */
export function routeTrace(kit, { paths, height = 0.07, color = [0.55, 0.85, 1.0], speed = 4.2 } = {}) {
  const P = newProp(1, 1, height);
  const list = [];
  paths.forEach((p, i) => list.push(traceGeometry(p.pts, p.width ?? 0.42, height, { y: 0, phase: (i * 0.37) % 1, speed: p.speed ?? speed, color, u0: p.u0 ?? 0 })));
  P.object3D.add(kit.mesh(mergeAll(list), kit.m.trace));
  return P;
}

/** Large glossy solder-mask street with dense tiling. Top surface at y = 0. */
export function streetFloor(kit, { w, d, seg = 64, tile = 22 } = {}) {
  const P = newProp(w, d, 0.1);
  const g = new THREE.PlaneGeometry(w, d, Math.round((seg * w) / Math.max(w, d)), Math.round((seg * d) / Math.max(w, d)));
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (d / tile));
  P.object3D.add(kit.mesh(g, kit.m.mask));
  return P;
}

/** Sparse grey lint fibres lying on a surface. area: { x0,x1,z0,z1 } */
export function lintFibres(kit, { count = 40, area, y = 0, seed = 5, len = [2.5, 6] } = {}) {
  const P = newProp(1, 1, 0.1);
  const R = rng(seed * 101 + 3);
  const list = [];
  for (let i = 0; i < count; i++) {
    const x = area.x0 + R() * (area.x1 - area.x0);
    const z = area.z0 + R() * (area.z1 - area.z0);
    const a = R() * Math.PI * 2;
    const L = len[0] + R() * (len[1] - len[0]);
    const pts = [];
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      const wob = (R() - 0.5) * 0.9;
      pts.push(new THREE.Vector3(x + Math.cos(a) * L * (t - 0.5) - Math.sin(a) * wob, y + 0.05 + R() * 0.05, z + Math.sin(a) * L * (t - 0.5) + Math.cos(a) * wob));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    list.push(new THREE.TubeGeometry(curve, 10, 0.028 + R() * 0.02, 4, false));
  }
  P.object3D.add(kit.mesh(mergeAll(list), kit.m.lint));
  return P;
}
