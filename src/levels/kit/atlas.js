import * as THREE from 'three/webgpu';
import { rng } from './geo.js';

/**
 * Canvas texture atlases for the kit. A handful of draw calls cover every chip top,
 * silkscreen label and capacitor sleeve in the level. All part numbers are invented.
 */

const MAKERS = ['KRYON', 'HELIX', 'VANTA', 'OSMIUM', 'TERRAX', 'NOVALINE'];

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finish(canvas, { srgb = true, aniso = 8, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

function datamatrix(g, x, y, s, rand) {
  const n = 10;
  const cell = s / n;
  g.fillStyle = 'rgba(150,156,164,0.55)';
  for (let i = 0; i < n; i++) {
    g.fillRect(x, y + i * cell, cell, cell); // L finder
    g.fillRect(x + i * cell, y + (n - 1) * cell, cell, cell);
  }
  for (let i = 1; i < n - 1; i++) {
    for (let j = 1; j < n - 1; j++) if (rand() > 0.5) g.fillRect(x + i * cell, y + j * cell, cell, cell);
  }
}

/** One 512x512 chip-top cell: matte epoxy, laser-etched text, pin-1 dot, data matrix, speckle. */
function drawChipTop(g, ox, oy, variant) {
  const R = rng(9100 + variant * 71);
  const S = 512;
  g.save();
  g.translate(ox, oy);
  g.beginPath();
  g.rect(0, 0, S, S);
  g.clip();
  g.fillStyle = '#0d0f13';
  g.fillRect(0, 0, S, S);
  // fine mould speckle
  for (let i = 0; i < 2600; i++) {
    const v = 14 + Math.floor(R() * 20);
    g.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    g.fillRect(R() * S, R() * S, 1 + R() * 1.6, 1 + R() * 1.6);
  }
  // marking area (very slightly lighter laser-cleaned frame)
  g.strokeStyle = 'rgba(160,172,184,0.20)';
  g.lineWidth = 3;
  g.strokeRect(20, 20, S - 40, S - 40);
  // pin 1 dimple
  g.fillStyle = 'rgba(170,178,188,0.55)';
  g.beginPath();
  g.arc(52, 52, 11, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.arc(52, 52, 5, 0, Math.PI * 2);
  g.fill();

  const maker = MAKERS[variant % MAKERS.length];
  const week = 2400 + Math.floor(R() * 99);
  const lot = `${String.fromCharCode(65 + Math.floor(R() * 26))}${Math.floor(R() * 9)}${String.fromCharCode(65 + Math.floor(R() * 26))}${100 + Math.floor(R() * 899)}`;
  const part = `${['G7X', 'M5R', 'K9D', 'H3Q'][variant % 4]}${16 + (variant % 3) * 8}${['A', 'B', 'C'][variant % 3]}-${20 + Math.floor(R() * 12)}HC`;
  g.fillStyle = 'rgba(150,154,160,0.7)'; // round H, 4: laser etch is a soft mid-grey, not white paint
  g.textBaseline = 'alphabetic';
  g.font = '700 54px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(maker, 92, 98);
  g.font = '600 40px "IBM Plex Mono", ui-monospace, monospace';
  g.fillStyle = 'rgba(140,146,152,0.62)';
  g.fillText(part, 40, 190);
  g.fillText(`${week} ${lot}`, 40, 244);
  g.font = '500 30px "IBM Plex Mono", ui-monospace, monospace';
  g.fillStyle = 'rgba(140,148,156,0.45)';
  g.fillText(`${(variant % 2 ? '1.35V' : '1.10V')} 21Gbps FBGA-${180 + variant * 12}`, 40, 292);
  g.fillText(`SN ${Math.floor(R() * 99999999).toString().padStart(8, '0')}`, 40, 336);
  datamatrix(g, 40, 372, 104, R);
  // tiny emblem: nested squares
  g.strokeStyle = 'rgba(150,156,164,0.45)';
  g.lineWidth = 4;
  for (let i = 0; i < 3; i++) g.strokeRect(404 + i * 9, 372 + i * 9, 70 - i * 18, 70 - i * 18);
  g.font = '500 24px "IBM Plex Mono", ui-monospace, monospace';
  g.fillStyle = 'rgba(150,160,172,0.55)';
  g.fillText('MADE IN TAIWAN-TYPE', 168, 446);
  g.restore();
}

/**
 * Chip-top atlas: 4x4 cells of 512px => 2048x2048. `rect(i)` gives UV bounds for variant i (0..15).
 */
export function createChipAtlas(count = 8) {
  const canvas = mkCanvas(2048, 2048);
  const g = canvas.getContext('2d');
  g.fillStyle = '#0d0f13';
  g.fillRect(0, 0, 2048, 2048);
  for (let i = 0; i < Math.min(16, count); i++) {
    drawChipTop(g, (i % 4) * 512, Math.floor(i / 4) * 512, i);
  }
  const texture = finish(canvas, { aniso: 8 });
  const rect = (i) => {
    const c = i % 4;
    const r = Math.floor(i / 4) % 4;
    const e = 0.0015;
    return { u0: c * 0.25 + e, u1: (c + 1) * 0.25 - e, v0: 1 - (r + 1) * 0.25 + e, v1: 1 - r * 0.25 - e };
  };
  return { texture, rect, canvas };
}

/**
 * Silkscreen atlas: transparent background, warm-white ink. Labels are allocated on demand.
 * 1024x1024, cells 128x32 => 8 columns x 32 rows = 256 labels.
 */
export function createSilkAtlas() {
  const W = 1024;
  const H = 1024;
  const CW = 128;
  const CH = 32;
  const canvas = mkCanvas(W, H);
  const g = canvas.getContext('2d');
  const cache = new Map();
  let next = 0;
  let texture = null;
  const api = {
    get texture() {
      if (!texture) texture = finish(canvas, { aniso: 8 });
      return texture;
    },
    /** Returns UV rect (and aspect w/h) for a label; draws it the first time it is requested. */
    label(text, { ink = '#efeadf', weight = 700 } = {}) {
      const key = `${text}|${ink}`;
      if (cache.has(key)) return cache.get(key);
      const cols = W / CW;
      const c = next % cols;
      const r = Math.floor(next / cols);
      next++;
      if (r >= H / CH) throw new Error('silk atlas full');
      g.save();
      g.beginPath();
      g.rect(c * CW, r * CH, CW, CH);
      g.clip();
      g.clearRect(c * CW, r * CH, CW, CH);
      g.fillStyle = ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `${weight} 26px "Barlow Condensed", "Arial Narrow", "IBM Plex Mono", monospace`;
      g.fillText(text, c * CW + CW / 2, r * CH + CH / 2 + 1, CW - 6);
      g.restore();
      if (texture) texture.needsUpdate = true;
      const e = 0.0008;
      const rect = {
        u0: (c * CW) / W + e,
        u1: ((c + 1) * CW) / W - e,
        v0: 1 - ((r + 1) * CH) / H + e,
        v1: 1 - (r * CH) / H - e,
        aspect: CW / CH,
      };
      cache.set(key, rect);
      return rect;
    },
    /** Solid white rectangle texel (for outlines etc.) */
    dispose() {
      texture?.dispose();
    },
  };
  return api;
}

/**
 * Capacitor sleeve atlas: 4 variants side by side (each 256x512, u wraps around the can).
 * Printed legend runs along the can height, polarity band with minus signs.
 */
export function createSleeveAtlas() {
  const S = 512;
  const canvas = mkCanvas(S * 4, S);
  const g = canvas.getContext('2d');
  const palettes = [
    { base: '#101c4a', band: '#c9d3e6', ink: '#e9eef8', accent: '#59a8ff', name: 'SOLIDX', spec: '1000µF 16V' },
    { base: '#111317', band: '#d8ae4e', ink: '#f2ead0', accent: '#d8ae4e', name: 'KRYON', spec: '470µF 25V' },
    { base: '#2a0f16', band: '#d9d4c7', ink: '#f6e7e0', accent: '#ff6a5c', name: 'OSMIUM', spec: '2200µF 10V' },
    { base: '#0d2a1f', band: '#cfe6dc', ink: '#e3f4ec', accent: '#2cff9a', name: 'TERRAX', spec: '680µF 35V' },
  ];
  const R = rng(4242);
  palettes.forEach((p, i) => {
    const ox = i * S;
    g.save();
    g.beginPath();
    g.rect(ox, 0, S, S);
    g.clip();
    g.fillStyle = p.base;
    g.fillRect(ox, 0, S, S);
    // soft vertical sheen on the heat-shrink wrap
    const grad = g.createLinearGradient(ox, 0, ox + S, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.05)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.0)');
    g.fillStyle = grad;
    g.fillRect(ox, 0, S, S);
    // polarity band (right 17%)
    g.fillStyle = p.band;
    g.fillRect(ox + S * 0.83, 0, S * 0.17, S);
    g.fillStyle = p.base;
    g.font = '700 54px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let k = 0; k < 6; k++) g.fillText('−', ox + S * 0.915, 46 + k * 84);
    // legend runs along the can height (bottom to top)
    g.translate(ox + S * 0.4, S / 2);
    g.rotate(-Math.PI / 2);
    g.fillStyle = p.ink;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = '700 96px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.fillText(p.name, 0, -24);
    g.fillStyle = p.accent;
    g.fillRect(-224, -4, 448, 6);
    g.fillStyle = p.ink;
    g.font = '600 50px "IBM Plex Mono", monospace';
    g.fillText(p.spec, 0, 56);
    g.font = '500 30px "IBM Plex Mono", monospace';
    g.fillStyle = p.accent;
    g.fillText(`105°C  LOW-ESR  ${2300 + Math.floor(R() * 99)}`, 0, 104);
    g.restore();
  });
  const texture = finish(canvas, { aniso: 8 });
  texture.wrapS = THREE.RepeatWrapping;
  const rect = (i) => ({ u0: i * 0.25 + 0.002, u1: (i + 1) * 0.25 - 0.002, v0: 0, v1: 1 });
  return { texture, rect, canvas };
}

/** Solder-mask street texture: dark glossy green-black with fine copper grain and tiled pad/trace motifs. */
export function createMaskTexture() {
  const S = 1024;
  const canvas = mkCanvas(S, S);
  const g = canvas.getContext('2d');
  const R = rng(777);
  g.fillStyle = '#0e251b';
  g.fillRect(0, 0, S, S);
  // mottled lacquer
  for (let i = 0; i < 9000; i++) {
    const v = R();
    g.fillStyle = `rgba(${20 + v * 20},${48 + v * 40},${38 + v * 26},${0.05 + R() * 0.09})`;
    const s = 2 + R() * 22;
    g.fillRect(R() * S, R() * S, s, s * (0.3 + R()));
  }
  // faint under-mask copper pour hatch (very low contrast, it reads as depth)
  g.strokeStyle = 'rgba(12,64,48,0.35)';
  g.lineWidth = 1;
  for (let i = -S; i < S * 2; i += 14) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + S, S);
    g.stroke();
  }
  // under-mask traces (45° bends)
  g.strokeStyle = 'rgba(44,122,80,0.55)'; // round H, 7: raised traces read under the mask
  g.lineWidth = 5;
  for (let k = 0; k < 22; k++) {
    let x = R() * S;
    let y = R() * S;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      const len = 40 + R() * 160;
      const dir = Math.floor(R() * 8) * (Math.PI / 4);
      x += Math.cos(dir) * len;
      y += Math.sin(dir) * len;
      g.lineTo(x, y);
    }
    g.stroke();
    // a faint copper tint along the trace's centre
    g.save();
    g.strokeStyle = 'rgba(160,124,70,0.12)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }
  const t = finish(canvas, { aniso: 8, repeat: true });
  return t;
}

/** Soft radial glow sprite texture (additive haze / light spill). */
export function createGlowTexture() {
  const S = 256;
  const canvas = mkCanvas(S, S);
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return finish(canvas, { srgb: true, aniso: 1 });
}

/** 1-D soft edge falloff for light-spill strips (alpha across v). */
export function createStripTexture() {
  const W = 8;
  const H = 128;
  const canvas = mkCanvas(W, H);
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  return finish(canvas, { srgb: true, aniso: 1 });
}

/** Die shot: macro blocks with fine hatch patterns, routing channels and a seal ring (colour map for the mirror die). */
export function createDieTexture() {
  const S = 1024;
  const canvas = mkCanvas(S, S);
  const g = canvas.getContext('2d');
  const R = rng(31337);
  g.fillStyle = '#080d1a';
  g.fillRect(0, 0, S, S);
  const m = 22;
  const cols = 8;
  const rows = 8;
  const cw = (S - m * 2) / cols;
  const ch = (S - m * 2) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = m + c * cw + 5;
      const y = m + r * ch + 5;
      const w = cw - 10;
      const h = ch - 10;
      const tone = 10 + Math.floor(R() * 14);
      g.fillStyle = `rgb(${tone},${tone + 6},${tone + 20})`;
      g.fillRect(x, y, w, h);
      const kind = Math.floor(R() * 4);
      g.strokeStyle = `rgba(${90 + R() * 60},${130 + R() * 50},${190 + R() * 50},${0.18 + R() * 0.2})`;
      g.lineWidth = 1;
      if (kind === 0) for (let i = 0; i < w; i += 4) { g.beginPath(); g.moveTo(x + i, y); g.lineTo(x + i, y + h); g.stroke(); }
      else if (kind === 1) for (let j = 0; j < h; j += 4) { g.beginPath(); g.moveTo(x, y + j); g.lineTo(x + w, y + j); g.stroke(); }
      else if (kind === 2) {
        g.fillStyle = 'rgba(120,160,220,0.22)';
        for (let i = 0; i < w; i += 6) for (let j = 0; j < h; j += 6) g.fillRect(x + i, y + j, 2, 2);
      } else {
        g.strokeRect(x + 6, y + 6, w - 12, h - 12);
        g.fillStyle = 'rgba(140,175,230,0.12)';
        g.fillRect(x + w * 0.2, y + h * 0.2, w * 0.6, h * 0.6);
      }
    }
  }
  g.strokeStyle = 'rgba(170,190,230,0.45)';
  g.lineWidth = 6;
  g.strokeRect(10, 10, S - 20, S - 20);
  g.lineWidth = 2;
  g.strokeRect(18, 18, S - 36, S - 36);
  return finish(canvas, { aniso: 8 });
}

/** Brushed-aluminium streak map (fine lines along u). Used for colour and roughness. */
export function createBrushedTexture() {
  const W = 1024;
  const H = 512;
  const canvas = mkCanvas(W, H);
  const g = canvas.getContext('2d');
  const R = rng(5150);
  g.fillStyle = 'rgb(196,198,202)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 5200; i++) {
    const y = R() * H;
    const x = R() * W;
    const l = 60 + R() * 420;
    const v = R() < 0.5 ? 255 : 90;
    g.strokeStyle = `rgba(${v},${v},${v},${0.03 + R() * 0.07})`;
    g.lineWidth = 0.6 + R() * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y + (R() - 0.5) * 1.5);
    g.stroke();
  }
  const t = finish(canvas, { aniso: 8, repeat: true });
  return t;
}
