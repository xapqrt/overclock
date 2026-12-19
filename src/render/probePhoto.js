/**
 * OVERCLOCK — the probe photograph (docs/NARRATIVE_BIBLE.md "Ending", docs/ART_DIRECTION.md v4).
 *
 * WREN's one transmission: a crescent of an Earth-like planet, blue atmospheric limb, cloud bands, black space and a
 * sparse star field, with the sensor noise and faint block seams of a reconstructed signal. Generated on the CPU into
 * a 2D canvas, so it is identical on WebGPU and WebGL2, needs no asset or licence, and always reads back for the share
 * card. Generation runs in time slices (≤ ~6 ms each) so it never hitches a frame.
 *
 * Optional night-side city lights (the full-sweep detail) are a separate layer composed at reveal time.
 */

const BLOCK = 16; // reconstruction block size in px

// ---------------------------------------------------------------- deterministic value noise (3D, on the sphere)
function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const c000 = hash3(xi, yi, zi), c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi), c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1), c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1), c111 = hash3(xi + 1, yi + 1, zi + 1);
  return l(l(l(c000, c100, xf), l(c010, c110, xf), yf), l(l(c001, c101, xf), l(c011, c111, xf), yf), zf);
}
function fbm(x, y, z, oct) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f, z * f);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Start generating the photograph. Returns immediately; `ready` resolves when every row is done.
 * @param {{ width?: number, height?: number }} [opts]
 */
export function createProbePhoto(opts = {}) {
  const W = opts.width ?? 1280;
  const H = opts.height ?? 720;
  const base = document.createElement('canvas');
  base.width = W;
  base.height = H;
  const bctx = base.getContext('2d');
  const img = bctx.createImageData(W, H);
  const lights = new Uint8ClampedArray(W * H); // night-side light intensity per pixel

  // Planet placement: large disc, lit from the upper right, so most of it is a thin crescent with a night side
  const cx = W * 0.6, cy = H * 0.62, R = H * 0.78;
  const sun = (() => {
    const v = [0.78, 0.42, 0.34];
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  })();
  // Rotation so continents are not axis-aligned
  const rot = 0.6, cr = Math.cos(rot), sr = Math.sin(rot);

  let row = 0;
  let resolveReady;
  const ready = new Promise((r) => (resolveReady = r));

  function shadeRow(y) {
    const d = img.data;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const dx = (x - cx) / R, dy = (cy - y) / R;
      const r2 = dx * dx + dy * dy;
      // Space: deep black with faint blue noise, sparse stars (deterministic)
      let r = 1.5, g = 2, b = 4;
      const sh = hash3(x, y, 7);
      if (sh > 0.9988) {
        const k = (sh - 0.9988) / 0.0012;
        r = g = b = 90 + k * 160;
        b += 20;
      }
      if (r2 < 1) {
        const nz = Math.sqrt(1 - r2);
        // sphere normal in view space -> rotated "world" coordinates for the noise
        const wx = dx * cr - nz * sr, wz = dx * sr + nz * cr, wy = dy;
        const ndl = dx * sun[0] + dy * sun[1] + nz * sun[2];
        const day = clamp((ndl + 0.08) / 0.32, 0, 1); // soft terminator
        // Continents
        const cont = fbm(wx * 2.1 + 11, wy * 2.1 + 3, wz * 2.1 - 5, 6);
        const land = clamp((cont - 0.53) / 0.06, 0, 1);
        const mount = clamp((fbm(wx * 7 + 2, wy * 7, wz * 7, 4) - 0.5) * 2, 0, 1);
        const lat = Math.abs(wy);
        const ice = clamp((lat - 0.82) / 0.08, 0, 1);
        // Ocean deep blue, land green/brown/ochre by latitude, ice white
        let sr0 = mix(8, 18, nz), sg0 = mix(26, 52, nz), sb0 = mix(58, 96, nz);
        const arid = clamp(1 - Math.abs(lat - 0.3) / 0.18, 0, 1);
        let lr = mix(54, 128, arid), lg = mix(78, 102, arid), lb = mix(40, 60, arid);
        lr = mix(lr, 150, mount * 0.4); lg = mix(lg, 135, mount * 0.4); lb = mix(lb, 118, mount * 0.4);
        let pr = mix(sr0, lr, land), pg = mix(sg0, lg, land), pb = mix(sb0, lb, land);
        pr = mix(pr, 232, ice); pg = mix(pg, 238, ice); pb = mix(pb, 244, ice);
        // Clouds: banded, swirled
        const swirl = fbm(wx * 3 + 40, wy * 9, wz * 3, 3);
        const cl = fbm(wx * 4 + swirl * 1.6, wy * 6.5, wz * 4 - swirl, 5);
        const cloud = clamp((cl - 0.5) / 0.16, 0, 1) * 0.92;
        pr = mix(pr, 236, cloud); pg = mix(pg, 238, cloud); pb = mix(pb, 242, cloud);
        // Lighting: lambert + slight specular glint on oceans
        const lamb = Math.max(0, ndl);
        const spec = (1 - land) * (1 - cloud) * Math.pow(Math.max(0, ndl * 0.98 + nz * 0.25 - 0.5) * 1.6, 6) * 70;
        const shade = 0.08 + lamb * 1.05;
        r = pr * shade * day + spec;
        g = pg * shade * day + spec;
        b = pb * shade * day + spec * 1.05;
        // Night side keeps a whisper of earthshine-like blue
        r += (1 - day) * 1.2; g += (1 - day) * 2; b += (1 - day) * 5;
        // Night lights (layer): land, no ice, under thin cloud, clustered, only beyond the terminator
        if (land > 0.5 && ice < 0.2) {
          // Regions where settlements cluster (low frequency), then sparse pin-point lights inside them, brighter
          // along coasts. Real night-side photos show dust-like specks and threads, not blobs.
          const region = clamp((fbm(wx * 9 + 9, wy * 9, wz * 9, 3) - 0.52) / 0.14, 0, 1);
          const coast = clamp(1 - Math.abs(land - 0.6) / 0.4, 0, 1);
          const speck = hash3(x, y, 11);
          const thread = fbm(wx * 90, wy * 90, wz * 90, 2);
          const p = region * (0.35 + 0.65 * coast);
          let n = 0;
          if (speck > 1 - p * 0.18) n = 0.55 + 0.45 * speck;
          else if (thread > 0.66 && region > 0.4) n = (thread - 0.66) * 2.2 * region;
          n *= (1 - cloud * 0.85) * clamp((0.03 - ndl) / 0.18, 0, 1);
          lights[y * W + x] = n * 230;
        }
        // Atmosphere limb (Rayleigh-ish), stronger on the lit side
        const rim = Math.pow(1 - nz, 3.2);
        const lit = clamp(ndl * 1.4 + 0.25, 0, 1);
        r += rim * 40 * lit; g += rim * 110 * lit; b += rim * 230 * lit;
      } else if (r2 < 1.06) {
        // Thin glow outside the disc on the lit limb
        const t = 1 - (Math.sqrt(r2) - 1) / (Math.sqrt(1.06) - 1);
        const ndl = (dx * sun[0] + dy * sun[1]) / Math.sqrt(r2);
        const lit = clamp(ndl * 1.6 + 0.1, 0, 1);
        r += t * t * 20 * lit; g += t * t * 70 * lit; b += t * t * 170 * lit;
      }
      // Sensor noise + faint row banding (a transmitted image, not a render)
      const n = (hash3(x, y, 3) - 0.5) * 7 + (hash3(0, y, 5) - 0.5) * 2.5;
      d[i] = clamp(r + n, 0, 255);
      d[i + 1] = clamp(g + n, 0, 255);
      d[i + 2] = clamp(b + n * 1.2, 0, 255);
      d[i + 3] = 255;
    }
  }

  function slice() {
    const t0 = performance.now();
    while (row < H && performance.now() - t0 < 6) {
      shadeRow(row);
      row++;
    }
    if (row < H) {
      setTimeout(slice, 0);
    } else {
      // Faint reconstruction seams every BLOCK px (darken by ~2 %)
      const d = img.data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (x % BLOCK === 0 || y % BLOCK === 0) {
            const i = (y * W + x) * 4;
            d[i] *= 0.975; d[i + 1] *= 0.975; d[i + 2] *= 0.975;
          }
        }
      }
      bctx.putImageData(img, 0, 0);
      resolveReady();
    }
  }
  setTimeout(slice, 0);

  /** Composite base (+ optional night lights) into a fresh canvas. */
  function compose({ cityLights = false, caption = '' } = {}) {
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const o = out.getContext('2d');
    o.drawImage(base, 0, 0);
    if (cityLights) {
      const id = o.getImageData(0, 0, W, H);
      const d = id.data;
      for (let p = 0; p < W * H; p++) {
        const k = lights[p];
        if (!k) continue;
        const i = p * 4;
        d[i] = Math.min(255, d[i] + k * 0.95);
        d[i + 1] = Math.min(255, d[i + 1] + k * 0.72);
        d[i + 2] = Math.min(255, d[i + 2] + k * 0.38);
      }
      o.putImageData(id, 0, 0);
    }
    if (caption) {
      o.font = `500 ${Math.round(H * 0.022)}px "IBM Plex Mono", ui-monospace, monospace`;
      o.fillStyle = 'rgba(214, 222, 230, 0.72)';
      o.textBaseline = 'bottom';
      o.fillText(caption, Math.round(W * 0.03), Math.round(H * 0.965));
    }
    return out;
  }

  /**
   * A display canvas that reconstructs `final` block by block: unresolved blocks show corrupted data.
   * @param {HTMLCanvasElement} final
   */
  function createReconstruction(final) {
    const disp = document.createElement('canvas');
    disp.width = W;
    disp.height = H;
    const dc = disp.getContext('2d');
    const cols = Math.ceil(W / BLOCK), rows = Math.ceil(H / BLOCK);
    const order = [];
    for (let i = 0; i < cols * rows; i++) order.push(i);
    // Coarse-to-fine feel: shuffle, then bias blocks near the planet's lit limb earlier
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(hash3(i, 17, 29) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // Corrupted start: dark, smeared stripes of the true colours (as if rows were shifted)
    dc.fillStyle = '#020306';
    dc.fillRect(0, 0, W, H);
    for (let by = 0; by < rows; by++) {
      if (hash3(by, 3, 9) > 0.55) {
        const shift = Math.round((hash3(by, 5, 1) - 0.5) * W * 0.3);
        dc.globalAlpha = 0.25 + hash3(by, 8, 2) * 0.3;
        dc.drawImage(final, 0, by * BLOCK, W, BLOCK, shift, by * BLOCK, W, BLOCK);
      }
    }
    dc.globalAlpha = 1;
    let done = 0;
    return {
      canvas: disp,
      /** Resolve blocks up to fraction k (0..1). Returns true if anything changed. */
      progress(k) {
        const target = Math.floor(clamp(k, 0, 1) * order.length);
        if (target <= done) return false;
        for (; done < target; done++) {
          const b = order[done];
          const bx = (b % cols) * BLOCK, by = Math.floor(b / cols) * BLOCK;
          dc.drawImage(final, bx, by, BLOCK, BLOCK, bx, by, BLOCK, BLOCK);
        }
        return true;
      },
    };
  }

  return {
    width: W,
    height: H,
    ready,
    get isReady() {
      return row >= H;
    },
    compose,
    createReconstruction,
  };
}
