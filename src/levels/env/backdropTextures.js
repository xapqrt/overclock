// Procedural PBR canvas textures for the server-chassis + datacenter backdrop.
// Kept inside src/levels/env/ (no shared asset deps, fast startup, zero network fetches).
// All labels and markings are fictional hardware identifiers (no real trademarks).

import * as THREE from 'three/webgpu';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  return cv;
}

function toTex(cv, { repeat = true, color = false, rx = 1, ry = 1, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat && (rx !== 1 || ry !== 1)) t.repeat.set(rx, ry);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * Powder-coated galvanized server chassis steel:
 * fine orange-peel texture, panel seam grooves, subtle smudge/dust modulation.
 */
export function makePowderCoatSteelTextures() {
  const rng = mulberry32(101);
  const W = 512;
  const H = 512;

  const mapCv = makeCanvas(W, H, (g) => {
    g.fillStyle = '#3b4148';
    g.fillRect(0, 0, W, H);
    const img = g.getImageData(0, 0, W, H);
    const d = img.data;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        // broad tonal blotches + fine powder-coat grain
        const n1 = Math.sin(x * 0.045) * Math.cos(y * 0.038) * 6;
        const n2 = Math.sin((x + y) * 0.09) * 3;
        const fine = (rng() - 0.5) * 20;
        const v = n1 + n2 + fine;
        d[i] = Math.max(0, Math.min(255, 62 + v));
        d[i + 1] = Math.max(0, Math.min(255, 68 + v));
        d[i + 2] = Math.max(0, Math.min(255, 76 + v * 1.04));
        d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    // pressed sheet-metal panel seams
    g.strokeStyle = 'rgba(18, 21, 25, 0.55)';
    g.lineWidth = 3;
    g.strokeRect(2, 2, W - 4, H - 4);
    g.beginPath();
    g.moveTo(W * 0.5, 0);
    g.lineTo(W * 0.5, H);
    g.stroke();
    // subtle bright edge highlight next to seam
    g.strokeStyle = 'rgba(128, 138, 152, 0.16)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(W * 0.5 + 3, 0);
    g.lineTo(W * 0.5 + 3, H);
    g.stroke();

    // faint vertical oil/airstream streaks
    for (let s = 0; s < 26; s++) {
      const sx = rng() * W;
      const sw = 3 + rng() * 14;
      const alpha = 0.02 + rng() * 0.04;
      const gr = g.createLinearGradient(sx, 0, sx, H);
      gr.addColorStop(0, `rgba(10,12,15,${alpha})`);
      gr.addColorStop(0.5, `rgba(10,12,15,0)`);
      gr.addColorStop(1, `rgba(14,16,20,${alpha * 1.2})`);
      g.fillStyle = gr;
      g.fillRect(sx, 0, sw, H);
    }
  });

  const roughCv = makeCanvas(W, H, (g) => {
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const px = (i / 4) % W;
      const py = ((i / 4) / W) | 0;
      const wave = Math.sin(px * 0.06) * Math.cos(py * 0.05) * 14;
      const v = Math.max(85, Math.min(245, 148 + wave + (rng() - 0.5) * 55));
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });

  const bumpCv = makeCanvas(W, H, (g) => {
    const img = g.createImageData(W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 105 + rng() * 50;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // seam grooves in bump
    g.strokeStyle = '#383838';
    g.lineWidth = 4;
    g.strokeRect(2, 2, W - 4, H - 4);
    g.beginPath();
    g.moveTo(W * 0.5, 0);
    g.lineTo(W * 0.5, H);
    g.stroke();
  });

  return {
    map: toTex(mapCv, { color: true, rx: 6, ry: 4 }),
    roughnessMap: toTex(roughCv, { rx: 6, ry: 4 }),
    bumpMap: toTex(bumpCv, { rx: 6, ry: 4 }),
  };
}

/**
 * Hex-perforated server bezel grille: white = solid sheet metal, black = open hole.
 * High open area (~64%) so the datacenter racks, lights, and LEDs read crisply through it.
 */
export function makeHexGrilleTexture() {
  const cv = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#000000';
    const dx = 32;
    const dy = 28;
    const r = 13.8;
    for (let row = -1; row <= h / dy + 1; row++) {
      for (let col = -1; col <= w / dx + 1; col++) {
        const x = col * dx + (row & 1 ? dx / 2 : 0);
        const y = row * dy;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3;
          const px = x + r * Math.cos(a);
          const py = y + r * Math.sin(a);
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      }
    }
  });
  return toTex(cv, { repeat: true, color: false });
}

/**
 * 42U Server Rack Front (cold aisle or hot aisle).
 * Includes 1U/2U/4U GPU nodes, NVMe drive bays, pull handles, perforated mesh bezels,
 * brushed rack rails with U markings, blue/orange drive release tabs, LCD status readouts.
 * emissiveMap bakes soft aisle lighting onto the rack fronts so they read clearly with ZERO extra real-time lights.
 */
export function makeRackFaceTextures({ mode = 'cold', tint = 0xcfe8ff, seed = 202 } = {}) {
  const rng = mulberry32(seed);
  const W = 512;
  const H = 1024;
  const isCold = mode === 'cold';
  const tintCol = new THREE.Color(tint);
  const tr = Math.round(tintCol.r * 255);
  const tg = Math.round(tintCol.g * 255);
  const tb = Math.round(tintCol.b * 255);

  const mapCv = makeCanvas(W, H, (g) => {
    // cabinet outer frame
    g.fillStyle = '#0e1115';
    g.fillRect(0, 0, W, H);
    // vertical brushed mounting rails
    const railGradL = g.createLinearGradient(0, 0, 26, 0);
    railGradL.addColorStop(0, '#101318');
    railGradL.addColorStop(0.55, '#2b313a');
    railGradL.addColorStop(1, '#12151a');
    g.fillStyle = railGradL;
    g.fillRect(4, 0, 22, H);
    const railGradR = g.createLinearGradient(W - 26, 0, W, 0);
    railGradR.addColorStop(0, '#12151a');
    railGradR.addColorStop(0.45, '#2b313a');
    railGradR.addColorStop(1, '#101318');
    g.fillStyle = railGradR;
    g.fillRect(W - 26, 0, 22, H);

    // rack U cage-nut holes & subtle tick marks
    const uH = H / 42;
    g.fillStyle = '#080a0c';
    for (let u = 0; u < 42; u++) {
      const y = u * uH;
      g.fillRect(10, y + 4, 4, 4);
      g.fillRect(10, y + uH - 8, 4, 4);
      g.fillRect(W - 14, y + 4, 4, 4);
      g.fillRect(W - 14, y + uH - 8, 4, 4);
    }

    // populate 42U with realistic server mix
    let u = 0;
    const ledMeta = [];
    while (u < 42) {
      const roll = rng();
      let size = 1;
      if (u <= 38 && roll < 0.14) size = 4; // 4U GPU chassis
      else if (u <= 40 && roll < 0.50) size = 2; // 2U storage/compute
      else size = 1; // 1U compute node

      const y = u * uH;
      const sh = size * uH - 2.5;
      const sx = 28;
      const sw = W - 56;

      // occasional blanking plate or switch
      const isBlank = size === 1 && rng() < 0.08;
      const isSwitch = size === 1 && !isBlank && rng() < 0.12;

      if (isBlank) {
        g.fillStyle = '#15181c';
        g.fillRect(sx, y + 1, sw, sh);
        g.fillStyle = '#242930';
        g.fillRect(sx + 2, y + 2, sw - 4, 2);
      } else {
        // chassis bezel base
        const baseShade = 24 + ((rng() * 14) | 0);
        g.fillStyle = `rgb(${baseShade},${baseShade + 3},${baseShade + 7})`;
        g.fillRect(sx, y + 1, sw, sh);

        // brushed top highlight edge on each server front (critical for readability at distance!)
        g.fillStyle = `rgba(195,212,230,${isCold ? 0.28 : 0.16})`;
        g.fillRect(sx + 2, y + 2, sw - 4, 2);
        g.fillStyle = 'rgba(0,0,0,0.65)';
        g.fillRect(sx + 2, y + sh - 1, sw - 4, 2);

        // aluminum ear handles on left/right
        g.fillStyle = '#4b535d';
        g.fillRect(sx + 2, y + 3, 14, sh - 4);
        g.fillRect(sx + sw - 16, y + 3, 14, sh - 4);
        g.fillStyle = '#7b8694';
        g.fillRect(sx + 5, y + 5, 3, sh - 8);
        g.fillRect(sx + sw - 10, y + 5, 3, sh - 8);

        // tiny anodized release tab on ear
        g.fillStyle = isCold ? '#2e88d8' : '#c46a22';
        g.fillRect(sx + 4, y + sh * 0.4, 10, Math.min(7, sh * 0.28));

        const innerX = sx + 22;
        const innerW = sw - 74;

        if (!isCold) {
          // HOT AISLE: rear of servers — exhaust vents, redundant PSU blocks, power strips
          g.fillStyle = '#121417';
          g.fillRect(innerX, y + 3, innerW, sh - 5);
          // honeycomb-like exhaust bars
          g.fillStyle = '#25282d';
          for (let rx = innerX + 4; rx < innerX + innerW - 44; rx += 8) {
            g.fillRect(rx, y + 5, 4, sh - 9);
          }
          // PSU exhaust blocks on right
          const psuW = 42;
          g.fillStyle = '#32363c';
          g.fillRect(innerX + innerW - psuW - 2, y + 4, psuW, sh - 7);
          g.fillStyle = '#c85a1c';
          g.fillRect(innerX + innerW - psuW + 2, y + 6, 8, sh - 11);
          g.fillStyle = '#0d0f12';
          g.fillRect(innerX + innerW - psuW + 14, y + 6, psuW - 18, sh - 11);
        } else if (isSwitch) {
          // network ToR switch: dense RJ45/QSFP ports
          g.fillStyle = '#10141a';
          g.fillRect(innerX, y + 3, innerW, sh - 5);
          const ports = 20;
          const pw = (innerW - 8) / ports;
          for (let p = 0; p < ports; p++) {
            const px = innerX + 4 + p * pw;
            g.fillStyle = p % 4 === 3 ? '#1e354f' : '#252b34';
            g.fillRect(px, y + 5, pw - 2.5, sh - 9);
            g.fillStyle = '#07090b';
            g.fillRect(px + 1.5, y + 7, pw - 5.5, sh - 13);
            if (rng() < 0.72) ledMeta.push({ x: px + pw * 0.4, y: y + 4, col: '#38ff7a', size: 2.2 });
          }
        } else if (size === 4) {
          // 4U GPU server bezel: bold mesh grille + twin bank handles + small LCD strip
          g.fillStyle = '#15191f';
          g.fillRect(innerX, y + 4, innerW, sh - 7);
          // vertical slatted intake grille across lower half
          for (let gx = innerX + 6; gx < innerX + innerW - 6; gx += 12) {
            g.fillStyle = '#2d343d';
            g.fillRect(gx, y + sh * 0.34, 6, sh * 0.56);
            g.fillStyle = '#090b0d';
            g.fillRect(gx + 6, y + sh * 0.34, 6, sh * 0.56);
          }
          // top row: 8x NVMe bays
          const bays = 8;
          const bw = (innerW - 12) / bays;
          for (let b = 0; b < bays; b++) {
            const bx = innerX + 6 + b * bw;
            g.fillStyle = '#2c333c';
            g.fillRect(bx, y + 6, bw - 4, sh * 0.22);
            g.fillStyle = '#7c8795';
            g.fillRect(bx + 3, y + 8, bw * 0.26, sh * 0.14);
            g.fillStyle = rng() < 0.6 ? '#2d7dd2' : '#d27a2d';
            g.fillRect(bx + bw - 10, y + 8, 5, sh * 0.14);
            if (rng() < 0.85) ledMeta.push({ x: bx + 6, y: y + sh * 0.22, col: '#38ff7a', size: 2.8 });
          }
          // subtle silver horizontal cross-brace
          g.fillStyle = '#5a636f';
          g.fillRect(innerX + 2, y + sh * 0.29, innerW - 4, 3);
        } else {
          // 1U / 2U compute or storage node: crisp drive bay grid
          const bays = size === 2 ? 12 : 8;
          const rows = size === 2 ? 2 : 1;
          const bw = (innerW - 4) / bays;
          const bh = (sh - 6) / rows;
          for (let r = 0; r < rows; r++) {
            for (let b = 0; b < bays; b++) {
              const bx = innerX + 2 + b * bw;
              const by = y + 3 + r * bh;
              g.fillStyle = '#293038';
              g.fillRect(bx, by, bw - 3, bh - 2.5);
              // perforated drive carrier face
              g.fillStyle = '#101318';
              g.fillRect(bx + 3, by + 2.5, bw - 12, bh - 7.5);
              // bright metallic latch handle
              g.fillStyle = '#6f7b88';
              g.fillRect(bx + 2, by + 2, 4, bh - 6.5);
              // tiny orange/cyan drive lock tab
              g.fillStyle = b % 3 === 0 ? '#cf7728' : '#3184c9';
              g.fillRect(bx + bw - 9, by + 2.5, 4, Math.max(3, bh * 0.35));
              if (rng() < 0.55) {
                ledMeta.push({
                  x: bx + bw - 7,
                  y: by + bh - 4.5,
                  col: rng() < 0.38 ? '#ffa424' : '#38ff7a',
                  size: 2.2,
                });
              }
            }
          }
        }

        // right-side status control panel + tiny blue LCD / power LED cluster
        const ctrlX = sx + sw - 46;
        g.fillStyle = '#12161b';
        g.fillRect(ctrlX, y + 4, 24, sh - 7);
        if (rng() < 0.32 && isCold) {
          g.fillStyle = '#2d7cd6';
          g.fillRect(ctrlX + 3, y + 6, 18, Math.min(8, sh * 0.34));
          ledMeta.push({ x: ctrlX + 12, y: y + 10, col: '#69c2ff', size: 4.5 });
        }
        ledMeta.push({
          x: ctrlX + 7,
          y: y + sh - 7,
          col: rng() < 0.08 ? '#ff4232' : '#3cff7e',
          size: 2.8,
        });
        if (rng() < 0.65) {
          ledMeta.push({ x: ctrlX + 16, y: y + sh - 7, col: '#ffae2b', size: 2.5 });
        }
      }
      u += size;
    }

    // stash tiny baked LED glints onto albedo too
    for (const l of ledMeta) {
      g.fillStyle = l.col;
      g.fillRect(l.x - l.size * 0.5, l.y - l.size * 0.5, l.size, l.size);
    }
    // store for emissive pass
    g.canvas.__ledMeta = ledMeta;
  });

  // Emissive map = baked soft aisle lighting wash + crisp server bezel edge sheen + tiny LED pixels
  const emisCv = makeCanvas(W, H, (g) => {
    const wash = g.createLinearGradient(0, 0, 0, H);
    if (isCold) {
      wash.addColorStop(0.0, `rgb(${Math.round(tr * 0.85)},${Math.round(tg * 0.90)},${Math.round(tb * 0.98)})`);
      wash.addColorStop(0.35, `rgb(${Math.round(tr * 0.65)},${Math.round(tg * 0.72)},${Math.round(tb * 0.82)})`);
      wash.addColorStop(0.82, `rgb(${Math.round(tr * 0.42)},${Math.round(tg * 0.48)},${Math.round(tb * 0.56)})`);
      wash.addColorStop(1.0, `rgb(${Math.round(tr * 0.25)},${Math.round(tg * 0.30)},${Math.round(tb * 0.38)})`);
    } else {
      wash.addColorStop(0.0, `rgb(${Math.round(tr * 0.42)},${Math.round(tg * 0.28)},${Math.round(tb * 0.18)})`);
      wash.addColorStop(0.5, `rgb(${Math.round(tr * 0.28)},${Math.round(tg * 0.19)},${Math.round(tb * 0.12)})`);
      wash.addColorStop(1.0, `rgb(${Math.round(tr * 0.14)},${Math.round(tg * 0.09)},${Math.round(tb * 0.06)})`);
    }
    // Draw lifted rack face first so multiplying dark bezel albedo with the aisle wash preserves crisp contrast
    g.fillStyle = '#0e1115';
    g.fillRect(0, 0, W, H);
    g.filter = isCold ? 'brightness(2.2) contrast(1.18)' : 'brightness(1.5) contrast(1.12)';
    g.drawImage(mapCv, 0, 0);
    g.filter = 'none';
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    // slight boost to crisp baked micro-LEDs on bezel (real bokeh discs come from InstancedMesh LEDs)
    const ledMeta = mapCv.__ledMeta || [];
    for (const l of ledMeta) {
      g.fillStyle = l.col;
      g.globalAlpha = isCold ? 0.85 : 0.4;
      g.fillRect(l.x - l.size * 0.45, l.y - l.size * 0.45, l.size * 0.9, l.size * 0.9);
    }
    g.globalAlpha = 1;
  });

  const roughCv = makeCanvas(W, H, (g) => {
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, W, H);
    // rails & handles shinier
    g.fillStyle = '#555555';
    g.fillRect(4, 0, 22, H);
    g.fillRect(W - 26, 0, 22, H);
    g.fillStyle = '#686868';
    g.fillRect(30, 0, 14, H);
    g.fillRect(W - 44, 0, 14, H);
  });

  return {
    map: toTex(mapCv, { color: true, repeat: false }),
    emissiveMap: toTex(emisCv, { color: true, repeat: false }),
    roughnessMap: toTex(roughCv, { repeat: false }),
  };
}

/**
 * Raised perforated datacenter floor tiles (600x600mm grid with pedestal screws & supply vents).
 */
export function makeRaisedFloorTextures({ mode = 'cold', tint = 0xcfe8ff } = {}) {
  const isCold = mode === 'cold';
  const col = new THREE.Color(tint);
  const tr = Math.round(col.r * 255);
  const tg = Math.round(col.g * 255);
  const tb = Math.round(col.b * 255);
  const S = 512;
  const cells = 4;
  const cs = S / cells;

  const mapCv = makeCanvas(S, S, (g) => {
    g.fillStyle = isCold ? '#2a3038' : '#242120';
    g.fillRect(0, 0, S, S);
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const x = c * cs;
        const y = r * cs;
        const shade = ((r + c) % 2 ? 4 : -4);
        g.fillStyle = isCold
          ? `rgb(${48 + shade},${54 + shade},${62 + shade})`
          : `rgb(${42 + shade},${37 + shade},${34 + shade})`;
        g.fillRect(x + 2, y + 2, cs - 4, cs - 4);
        // bevel seam
        g.strokeStyle = '#0e1013';
        g.lineWidth = 3;
        g.strokeRect(x + 1.5, y + 1.5, cs - 3, cs - 3);
        // corner screw dots
        g.fillStyle = '#6c7682';
        for (const [ox, oy] of [[10, 10], [cs - 10, 10], [10, cs - 10], [cs - 10, cs - 10]]) {
          g.fillRect(x + ox - 2, y + oy - 2, 4, 4);
        }
        // alternating perforated cold-air supply tile row
        if (r === 1 || r === 3) {
          g.fillStyle = '#0c0f14';
          for (let py = y + 18; py < y + cs - 14; py += 10) {
            for (let px = x + 18; px < x + cs - 14; px += 10) {
              g.fillRect(px, py, 5.5, 5.5);
            }
          }
        }
      }
    }
  });

  const emisCv = makeCanvas(S, S, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    // soft bounce on solid tiles, deeper dark holes on perforated supply tiles
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const x = c * cs;
        const y = r * cs;
        const k = isCold ? 0.22 : 0.1;
        g.fillStyle = `rgb(${Math.round(tr * k)},${Math.round(tg * k)},${Math.round(tb * k)})`;
        g.fillRect(x + 4, y + 4, cs - 8, cs - 8);
        if (r === 1 || r === 3) {
          g.fillStyle = isCold ? `rgb(${Math.round(tr * 0.08)},${Math.round(tg * 0.12)},${Math.round(tb * 0.18)})` : '#080504';
          for (let py = y + 18; py < y + cs - 14; py += 10) {
            for (let px = x + 18; px < x + cs - 14; px += 10) {
              g.fillRect(px, py, 5.5, 5.5);
            }
          }
        }
      }
    }
  });

  return {
    map: toTex(mapCv, { color: true, rx: 10, ry: 4 }),
    emissiveMap: toTex(emisCv, { color: true, rx: 10, ry: 4 }),
  };
}

/**
 * Braided nylon cable sleeve: diagonal weave pattern for PSU/data looms.
 */
export function makeBraidedSleeveTextures() {
  const S = 256;
  const mapCv = makeCanvas(S, S, (g) => {
    g.fillStyle = '#121316';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = '#26292f';
    g.lineWidth = 4;
    for (let i = -S; i < S * 2; i += 14) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
      g.beginPath(); g.moveTo(i + S, 0); g.lineTo(i, S); g.stroke();
    }
    g.strokeStyle = 'rgba(72,78,88,0.45)';
    g.lineWidth = 1.5;
    for (let i = -S; i < S * 2; i += 14) {
      g.beginPath(); g.moveTo(i + 2, 0); g.lineTo(i + S + 2, S); g.stroke();
    }
  });

  const bumpCv = makeCanvas(S, S, (g) => {
    g.fillStyle = '#404040';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = '#e0e0e0';
    g.lineWidth = 5;
    for (let i = -S; i < S * 2; i += 14) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
      g.beginPath(); g.moveTo(i + S, 0); g.lineTo(i, S); g.stroke();
    }
  });

  return {
    map: toTex(mapCv, { color: true, rx: 14, ry: 3 }),
    bumpMap: toTex(bumpCv, { rx: 14, ry: 3 }),
  };
}

/**
 * Realistic server fan hub sticker (fictional "OC-FLOW 14038H").
 */
export function makeFanHubStickerTexture() {
  const S = 256;
  const cv = makeCanvas(S, S, (g) => {
    const cx = S / 2;
    const cy = S / 2;
    g.fillStyle = '#111316';
    g.fillRect(0, 0, S, S);

    // circular brushed sticker disc
    const grad = g.createRadialGradient(cx, cy, 8, cx, cy, 118);
    grad.addColorStop(0, '#363b42');
    grad.addColorStop(0.55, '#202429');
    grad.addColorStop(0.95, '#191c20');
    grad.addColorStop(1, '#0b0c0e');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, 118, 0, Math.PI * 2);
    g.fill();

    // metallic silver perimeter rings
    g.strokeStyle = '#9aa5b1';
    g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cy, 108, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#5c6672';
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, 86, 0, Math.PI * 2); g.stroke();

    // center bearing cap highlight
    g.fillStyle = '#8b95a0';
    g.beginPath(); g.arc(cx, cy, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#252a30';
    g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fill();

    // typography
    g.fillStyle = '#dde4ec';
    g.font = 'bold 26px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.fillText('OC-FLOW', cx, cy - 42);
    g.fillStyle = '#9fb0c4';
    g.font = 'bold 14px ui-monospace, Menlo, monospace';
    g.fillText('14038H-PWM', cx, cy - 26);

    g.fillStyle = '#c5ced8';
    g.font = '13px ui-monospace, Menlo, monospace';
    g.fillText('DC 12V === 3.4A', cx, cy + 44);
    g.fillStyle = '#7e8996';
    g.font = '11px ui-monospace, Menlo, monospace';
    g.fillText('DUAL BALL BEARING', cx, cy + 60);
    g.fillStyle = '#d4a33b';
    g.fillText('S/N: OF4-0927', cx, cy + 76);

    // rotation direction chevrons on left/right
    g.strokeStyle = '#9fb0c4';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, 97, -0.35, 0.35);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 97, Math.PI - 0.35, Math.PI + 0.35);
    g.stroke();
  });
  return toTex(cv, { color: true, repeat: false });
}

/**
 * Stamped fictional chassis labels atlas (4 quadrants):
 *   TL (0,0.5..0.5,1): PSU Spec Nameplate "OC-1600W 80+ PLATINUM"
 *   TR (0.5,0.5..1,1): Node Asset Tag "NODE-07 / 4U-HGX" + barcode
 *   BL (0,0..0.5,0.5): Airflow Stencil "AIRFLOW >>>" + caution
 *   BR (0.5,0..1,0.5): ESD + Slot Guide "DIMM A1-A12 / PCIE5"
 */
export function makeStampedLabelsTexture() {
  const W = 1024;
  const H = 512;
  const cv = makeCanvas(W, H, (g) => {
    // TL (0..512, 0..256): PSU Spec Nameplate
    g.fillStyle = '#14171b';
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#b4bec9';
    g.lineWidth = 4;
    g.strokeRect(12, 12, 488, 232);
    g.fillStyle = '#d8dee5';
    g.font = 'bold 42px ui-monospace, Menlo, monospace';
    g.fillText('OC-1600P', 30, 68);
    g.fillStyle = '#d4a33b';
    g.fillRect(300, 32, 178, 42);
    g.fillStyle = '#111316';
    g.font = 'bold 22px ui-monospace, Menlo, monospace';
    g.fillText('80+ PLATINUM', 310, 60);
    g.fillStyle = '#aeb8c4';
    g.font = '18px ui-monospace, Menlo, monospace';
    g.fillText('INPUT:  200-240V~ 50/60Hz 10A', 30, 114);
    g.fillText('OUTPUT: +12V === 133.3A MAX', 30, 144);
    g.fillText('MODEL:  OC-PWR-1600-R3   CE FC', 30, 174);
    // barcode
    g.fillStyle = '#d8dee5';
    g.fillRect(30, 192, 280, 34);
    g.fillStyle = '#111316';
    for (let x = 36; x < 304; x += 6) {
      g.fillRect(x, 195, (x * 7) % 5 === 0 ? 3.5 : 1.5, 28);
    }
    g.fillStyle = '#cfd6df';
    g.font = '14px ui-monospace, Menlo, monospace';
    g.fillText('SN:8841-R3-0092', 325, 215);

    // TR (512..1024, 0..256): Node Asset Tag (brushed slate aluminum plate — realistic, not glowing white)
    g.fillStyle = '#737d89';
    g.fillRect(512, 0, 512, 256);
    g.fillStyle = '#14181d';
    g.fillRect(528, 16, 480, 62);
    g.fillStyle = '#dde4ec';
    g.font = 'bold 38px ui-monospace, Menlo, monospace';
    g.fillText('NODE-07  //  4U-HGX', 548, 60);
    g.fillStyle = '#161a1f';
    g.font = 'bold 24px ui-monospace, Menlo, monospace';
    g.fillText('RACK: C04-U18   BAY: A', 548, 120);
    g.font = '20px ui-monospace, Menlo, monospace';
    g.fillText('CHASSIS: REV 4.2   P/N 702-4418', 548, 154);
    g.fillText('HOST:    gpu-c04-n07.local', 548, 184);
    // mini barcode
    for (let x = 548; x < 840; x += 5) {
      g.fillRect(x, 200, (x * 13) % 7 < 3 ? 3 : 1.5, 32);
    }
    // simple QR-like matrix block
    for (let ry = 0; ry < 7; ry++) {
      for (let rx = 0; rx < 7; rx++) {
        if (((rx * 5 + ry * 3) % 2 === 0) || (rx < 2 && ry < 2) || (rx > 4 && ry < 2)) {
          g.fillRect(900 + rx * 12, 108 + ry * 12, 10, 10);
        }
      }
    }

    // BL-TOP (0..512, 256..384): Right-wall Airflow Stencil (AIRFLOW >>>)
    g.fillStyle = '#1b1f24';
    g.fillRect(0, 256, 512, 128);
    g.fillStyle = '#d4a33b';
    g.fillRect(16, 264, 480, 10);
    g.fillRect(16, 366, 480, 10);
    g.fillStyle = '#e5ebf2';
    g.font = 'bold 46px ui-monospace, Menlo, monospace';
    g.fillText('AIRFLOW', 38, 336);
    g.fillStyle = '#5eb6ff';
    for (let k = 0; k < 3; k++) {
      const ax = 288 + k * 56;
      g.beginPath();
      g.moveTo(ax, 290);
      g.lineTo(ax + 24, 290);
      g.lineTo(ax + 48, 320);
      g.lineTo(ax + 24, 350);
      g.lineTo(ax, 350);
      g.lineTo(ax + 24, 320);
      g.closePath();
      g.fill();
    }

    // BL-BOT (0..512, 384..512): Left-wall Airflow Stencil (<<< AIRFLOW, readable non-mirrored!)
    g.fillStyle = '#1b1f24';
    g.fillRect(0, 384, 512, 128);
    g.fillStyle = '#d4a33b';
    g.fillRect(16, 392, 480, 10);
    g.fillRect(16, 494, 480, 10);
    g.fillStyle = '#5eb6ff';
    for (let k = 0; k < 3; k++) {
      const ax = 90 + k * 56;
      g.beginPath();
      g.moveTo(ax, 418);
      g.lineTo(ax - 24, 418);
      g.lineTo(ax - 48, 448);
      g.lineTo(ax - 24, 478);
      g.lineTo(ax, 478);
      g.lineTo(ax - 24, 448);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#e5ebf2';
    g.font = 'bold 46px ui-monospace, Menlo, monospace';
    g.fillText('AIRFLOW', 240, 464);

    // BR (512..1024, 256..512): ESD / DIMM / PCIe Legend
    g.fillStyle = '#1d2228';
    g.fillRect(512, 256, 512, 256);
    g.fillStyle = '#e0ad38';
    g.beginPath();
    g.moveTo(582, 294); g.lineTo(632, 384); g.lineTo(532, 384); g.closePath();
    g.fill();
    g.fillStyle = '#14171b';
    g.font = 'bold 54px sans-serif';
    g.fillText('!', 572, 372);
    g.fillStyle = '#e5ebf2';
    g.font = 'bold 28px ui-monospace, Menlo, monospace';
    g.fillText('CAUTION: HOT SURFACE', 654, 330);
    g.fillStyle = '#9aa6b4';
    g.font = '20px ui-monospace, Menlo, monospace';
    g.fillText('ESD SENSITIVE DEVICE', 654, 366);
    g.fillStyle = '#c5d0dc';
    g.font = 'bold 22px ui-monospace, Menlo, monospace';
    g.fillText('DIMM A1-A12  |  DDR5-6400 ECC', 540, 430);
    g.fillText('PCIE5 x16    |  RISER SLOT 1-4', 540, 466);
  });
  return toTex(cv, { color: true, repeat: false });
}

/**
 * Brushed gunmetal ribbed RAM heat-spreader texture.
 */
export function makeDimmSpreaderTextures() {
  const W = 256;
  const H = 128;
  const mapCv = makeCanvas(W, H, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#5a636e');
    gr.addColorStop(0.18, '#2b3038');
    gr.addColorStop(0.55, '#1d2127');
    gr.addColorStop(1, '#313740');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // vertical brushed streaks + stamped cooling ribs
    for (let x = 8; x < W - 8; x += 12) {
      g.fillStyle = 'rgba(0,0,0,0.48)';
      g.fillRect(x, 8, 4, H * 0.44);
      g.fillStyle = 'rgba(175,190,208,0.22)';
      g.fillRect(x + 4, 8, 2, H * 0.44);
    }
    // tiny white manufacturer spec label on side
    g.fillStyle = '#dce2e8';
    g.fillRect(W * 0.56, H * 0.58, W * 0.34, H * 0.24);
    g.fillStyle = '#1b1f24';
    g.fillRect(W * 0.58, H * 0.64, W * 0.22, 4);
    g.fillRect(W * 0.58, H * 0.72, W * 0.28, 3);
    // subtle accent line along top edge
    g.fillStyle = '#7c8896';
    g.fillRect(0, 0, W, 5);
  });

  const bumpCv = makeCanvas(W, H, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, W, H);
    for (let x = 8; x < W - 8; x += 12) {
      g.fillStyle = '#202020';
      g.fillRect(x, 8, 4, H * 0.44);
      g.fillStyle = '#e0e0e0';
      g.fillRect(x + 4, 8, 3, H * 0.44);
    }
  });

  return {
    map: toTex(mapCv, { color: true, repeat: false }),
    bumpMap: toTex(bumpCv, { repeat: false }),
  };
}

/**
 * PCIe riser card PCB texture: matte dark green solder mask, parallel copper trace groups,
 * gold edge fingers, white silkscreen markings.
 */
export function makeRiserPcbTexture() {
  const W = 256;
  const H = 256;
  const cv = makeCanvas(W, H, (g) => {
    g.fillStyle = '#0e2c1e';
    g.fillRect(0, 0, W, H);
    // subtle under-mask copper bus traces
    g.strokeStyle = '#194932';
    g.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const y = 24 + i * 9;
      g.beginPath();
      g.moveTo(10, y);
      g.lineTo(140, y);
      g.lineTo(170, y + (i % 2 ? 12 : -12));
      g.lineTo(246, y + (i % 2 ? 12 : -12));
      g.stroke();
    }
    // white silkscreen outlines & legends
    g.strokeStyle = 'rgba(220,232,226,0.7)';
    g.lineWidth = 2;
    g.strokeRect(18, 22, 160, 42);
    g.strokeRect(18, 92, 180, 38);
    g.fillStyle = 'rgba(230,238,234,0.82)';
    g.font = 'bold 16px ui-monospace, Menlo, monospace';
    g.fillText('PCIE5-RISER R2', 24, 182);
    g.font = '12px ui-monospace, Menlo, monospace';
    g.fillText('J1  X16  GEN5', 24, 202);
    // gold ENIG contact fingers along bottom edge
    g.fillStyle = '#d8ae48';
    for (let x = 14; x < W - 14; x += 6) {
      g.fillRect(x, H - 22, 3.5, 22);
    }
    // small SMD capacitor strips
    g.fillStyle = '#9c7f5a';
    for (let x = 24; x < 180; x += 14) {
      g.fillRect(x, 146, 7, 10);
      g.fillRect(x, 72, 6, 8);
    }
  });
  return toTex(cv, { color: true, repeat: false });
}
