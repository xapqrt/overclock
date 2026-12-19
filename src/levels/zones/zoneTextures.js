/**
 * Procedural 2D CanvasTextures for OVERCLOCK zones (INTAKE & FRAME COMPLETE).
 * Follows ART_DIRECTION.md ("real hardware, photographed"):
 *   - SECC galvanized chassis sheet metal, brushed aluminium streaks, matte PBT grain
 *   - Realistic GPU fan hub label with fake part number
 *   - Organic green/black PCB substrate with ENIG gold pads, vias & silkscreen designators
 *   - Mirror silicon wafer lithography maps
 *   - Procedural glyph signs & wet asphalt for the Frame Complete reveal
 * All textures <= 512px, zero copyrighted/trademarked logos, tracked for disposal.
 */

/**
 * Realistic matte server-fan hub label with fake engineering part number & specs.
 */
export function createFanHubStickerTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  // Matte dark-graphite foil label stock
  const grad = g.createRadialGradient(256, 256, 18, 256, 256, 256);
  grad.addColorStop(0, '#22262b');
  grad.addColorStop(0.65, '#171a1e');
  grad.addColorStop(1, '#101215');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  // Subtle concentric lathe spin lines
  for (let r = 36; r < 244; r += 4) {
    g.strokeStyle = r % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.14)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }

  // Printed silver border ring & technical arc ticks
  g.strokeStyle = '#9aa3ad';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(256, 256, 228, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = '#c87e3c';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(256, 256, 212, 0.25, Math.PI * 1.75);
  g.stroke();

  // Minimal geometric impeller emblem (original)
  g.strokeStyle = '#d4d8dc';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(256, 132, 22, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 - 0.5;
    g.beginPath();
    g.arc(256 + Math.cos(a) * 10, 132 + Math.sin(a) * 10, 10, a, a + 1.8);
    g.stroke();
  }

  // Industrial label typography
  g.textAlign = 'center';
  g.fillStyle = '#e2e5e8';
  g.font = 'bold 28px monospace';
  g.fillText('DELTAFLOW INDUSTRIAL', 256, 194);

  g.fillStyle = '#d2aa58';
  g.font = 'bold 23px monospace';
  g.fillText('MODEL: DF-14038B-12H', 256, 232);

  g.fillStyle = '#a4adb6';
  g.font = 'bold 18px monospace';
  g.fillText('DC 12V == 1.80A · 5400 RPM', 256, 268);
  g.fillText('DUAL BALL BEARING · PBT-GF30', 256, 296);

  // Barcode stripes
  g.fillStyle = '#cfd4d8';
  let bx = 138;
  const widths = [4, 2, 6, 3, 2, 8, 3, 5, 2, 4, 7, 2, 3, 6, 2, 5, 3, 4, 2, 6, 3, 4];
  for (let i = 0; i < widths.length; i++) {
    if (i % 2 === 0) g.fillRect(bx, 318, widths[i] * 2.1, 28);
    bx += widths[i] * 2.55;
  }

  g.fillStyle = '#8b959e';
  g.font = 'bold 16px monospace';
  g.fillText('PN 0426-OC-8819  REV 3B', 256, 376);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * SECC galvanized / brushed server chassis sheet metal (non-tiled real metal look).
 */
export function createChassisMetalTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  g.fillStyle = '#40464e';
  g.fillRect(0, 0, 512, 512);

  // Fine rolled steel grain & subtle galvanized spangle
  for (let i = 0; i < 4000; i++) {
    const x = (i * 173) % 512;
    const y = (i * 311 + (i % 29) * 11) % 512;
    const w = 6 + (i % 18);
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    g.fillRect(x, y, w, 1.5);
  }

  // Subtle stamped sheet-metal seam line & rivet dots
  g.strokeStyle = 'rgba(20, 24, 28, 0.35)';
  g.lineWidth = 2;
  g.strokeRect(4, 4, 504, 504);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Fine anisotropic brushed-aluminium streaks for heatsink fins.
 */
export function createBrushedAluTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  g.fillStyle = '#c4ccd4';
  g.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const v = 182 + Math.round(Math.sin(y * 0.45) * 14 + Math.cos(y * 1.3) * 10);
    g.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    g.fillRect(0, y, 512, 1.5);
  }

  // Tiny milling micro-scratches
  for (let i = 0; i < 800; i++) {
    const x = (i * 137) % 512;
    const y = (i * 251) % 512;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(40,50,60,0.06)';
    g.fillRect(x, y, 28 + (i % 40), 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Matte black PBT-GF30 engineering plastic micro-grain for fan blades & shroud.
 */
export function createPBTPlasticTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext('2d');

  g.fillStyle = '#1b1e23';
  g.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3600; i++) {
    const x = (i * 89) % 256;
    const y = (i * 197 + (i % 19) * 7) % 256;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    g.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Organic dark-green/black GPU package PCB substrate with subtle fiberglass weave,
 * raised same-color solder-mask traces, gold ENIG test pads, vias & silkscreen designators.
 */
export function createSubstratePCBTexture(THREE, { repeatX = 4, repeatY = 4 } = {}) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = size;
  diffC.height = size;
  const dg = diffC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rg = roughC.getContext('2d');

  // Deep organic solder-mask green-black
  dg.fillStyle = '#0c2218';
  dg.fillRect(0, 0, size, size);

  rg.fillStyle = '#484848'; // satin solder mask (~0.28 roughness)
  rg.fillRect(0, 0, size, size);

  // Subtle fiberglass weave
  dg.strokeStyle = 'rgba(18, 52, 36, 0.35)';
  dg.lineWidth = 1;
  for (let i = 0; i < size; i += 8) {
    dg.beginPath();
    dg.moveTo(i, 0);
    dg.lineTo(i, size);
    dg.stroke();
    dg.beginPath();
    dg.moveTo(0, i);
    dg.lineTo(size, i);
    dg.stroke();
  }

  // Differential-pair traces under the solder mask (same color, slightly brighter/glossier!)
  dg.strokeStyle = '#153a28';
  rg.strokeStyle = '#262626';
  rg.lineWidth = 3;
  dg.lineWidth = 3;
  for (let t = 0; t < 16; t++) {
    const y = 24 + t * 30;
    const jog = 120 + (t % 4) * 55;
    for (const ctx2d of [dg, rg]) {
      ctx2d.beginPath();
      ctx2d.moveTo(0, y);
      ctx2d.lineTo(jog, y);
      ctx2d.lineTo(jog + 18, y + 12);
      ctx2d.lineTo(size, y + 12);
      ctx2d.stroke();
    }
  }

  // Gold ENIG pads & solder vias
  for (let k = 0; k < 48; k++) {
    const vx = ((k * 83) % 468) + 22;
    const vy = ((k * 139) % 468) + 22;
    dg.fillStyle = '#cfa042';
    dg.beginPath();
    dg.arc(vx, vy, 4.5, 0, Math.PI * 2);
    dg.fill();
    dg.fillStyle = '#07110c';
    dg.beginPath();
    dg.arc(vx, vy, 2.0, 0, Math.PI * 2);
    dg.fill();
    rg.fillStyle = '#181818';
    rg.beginPath();
    rg.arc(vx, vy, 4.5, 0, Math.PI * 2);
    rg.fill();
  }

  // Crisp white PCB silkscreen designators & component outlines
  dg.strokeStyle = 'rgba(226, 224, 214, 0.55)';
  dg.lineWidth = 1.5;
  dg.fillStyle = 'rgba(228, 226, 216, 0.78)';
  dg.font = 'bold 14px monospace';
  const labels = ['C107', 'R42', 'U3', 'C214', 'FB12', 'TP9', 'L4', 'J18'];
  for (let i = 0; i < labels.length; i++) {
    const lx = 36 + (i % 4) * 118;
    const ly = 56 + Math.floor(i / 4) * 230;
    dg.strokeRect(lx - 4, ly + 6, 48, 22);
    dg.fillText(labels[i], lx, ly);
  }

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/**
 * Blue-grey silicone thermal interface pad texture with micro-grid compression & TIM spec.
 */
export function createThermalPadTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  g.fillStyle = '#476e86';
  g.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193 + (i % 17) * 13) % 512;
    g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(10,20,30,0.06)';
    g.fillRect(x, y, 2, 2);
  }

  g.strokeStyle = 'rgba(25, 45, 62, 0.35)';
  g.lineWidth = 2;
  for (let p = 0; p < 512; p += 32) {
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, p);
    g.lineTo(512, p);
    g.stroke();
  }

  g.fillStyle = 'rgba(220, 240, 250, 0.52)';
  g.font = 'bold 20px monospace';
  g.fillText('TIM-14W/mK · 1.5MM', 28, 44);
  g.fillText('SILICONE INTERFACE PAD', 28, 476);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft vertical + edge fade texture for realistic dusty light shafts.
 */
export function createLightShaftTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');

  const vGrad = g.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  vGrad.addColorStop(0.16, 'rgba(255,255,255,0.65)');
  vGrad.addColorStop(0.55, 'rgba(255,255,255,0.30)');
  vGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  g.fillStyle = vGrad;
  g.fillRect(0, 0, 128, 256);

  g.globalCompositeOperation = 'multiply';
  for (let x = 0; x < 128; x += 2) {
    const streak = 0.62 + 0.38 * Math.sin(x * 0.28) * Math.cos(x * 0.11);
    const v = Math.round(streak * 255);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 2, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Soft organic fuzz texture for grey lint fibres & dust particles.
 */
export function createDustFuzzTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');

  g.clearRect(0, 0, 128, 128);
  const rad = g.createRadialGradient(64, 64, 3, 64, 64, 60);
  rad.addColorStop(0, 'rgba(130, 128, 124, 0.85)');
  rad.addColorStop(0.55, 'rgba(110, 108, 104, 0.45)');
  rad.addColorStop(1, 'rgba(95, 93, 90, 0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);

  g.strokeStyle = 'rgba(185, 182, 176, 0.45)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + (i % 3) * 0.15;
    const len = 36 + (i * 19) % 24;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10);
    g.quadraticCurveTo(
      64 + Math.cos(a + 0.2) * (len * 0.55),
      64 + Math.sin(a + 0.2) * (len * 0.55),
      64 + Math.cos(a - 0.1) * len,
      64 + Math.sin(a - 0.1) * len
    );
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pure soft radial mist/steam cloud texture for street vents (no lint lines).
 */
export function createSteamMistTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');

  g.clearRect(0, 0, 128, 128);
  const rad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  rad.addColorStop(0, 'rgba(215, 232, 245, 0.55)');
  rad.addColorStop(0.45, 'rgba(185, 212, 232, 0.25)');
  rad.addColorStop(1, 'rgba(160, 195, 220, 0.0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Mirror-like silicon wafer micro-architecture maps (subtle etched die blocks + faint clock shimmer).
 */
export function createSiliconWaferTextures(THREE) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = size;
  diffC.height = size;
  const dg = diffC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rg = roughC.getContext('2d');

  const emC = document.createElement('canvas');
  emC.width = size;
  emC.height = size;
  const eg = emC.getContext('2d');

  // Mirror dark obsidian silicon base
  dg.fillStyle = '#090e18';
  dg.fillRect(0, 0, size, size);

  rg.fillStyle = '#121212'; // mirror smooth (~0.07 roughness)
  rg.fillRect(0, 0, size, size);

  eg.fillStyle = '#000000';
  eg.fillRect(0, 0, size, size);

  // Lithographic SM/Cache sector tiles (8x8 die blocks)
  const block = 64;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const bx = col * block;
      const by = row * block;
      const tone = (row * 3 + col * 5) % 4;
      dg.fillStyle = tone === 0 ? '#0d1524' : tone === 1 ? '#111626' : '#0a141d';
      dg.fillRect(bx + 2, by + 2, block - 4, block - 4);

      rg.fillStyle = (row + col) % 2 === 0 ? '#1c1c1c' : '#0e0e0e';
      rg.fillRect(bx + 4, by + 4, block - 8, block - 8);

      // Fine diffraction grating ribs inside each block
      dg.fillStyle = 'rgba(130, 165, 210, 0.08)';
      rg.fillStyle = '#2d2d2d';
      for (let s = 8; s < block - 8; s += 4) {
        if ((row + col) % 2 === 0) {
          dg.fillRect(bx + 6, by + s, block - 12, 1.2);
          rg.fillRect(bx + 6, by + s, block - 12, 1.2);
        } else {
          dg.fillRect(bx + s, by + 6, 1.2, block - 12);
          rg.fillRect(bx + s, by + 6, 1.2, block - 12);
        }
      }

      // Subtle micro-bus divider hairlines
      dg.strokeStyle = 'rgba(195, 165, 95, 0.16)';
      dg.lineWidth = 1;
      dg.strokeRect(bx + 1, by + 1, block - 2, block - 2);
    }
  }

  // Ultra-faint warm-gold clock shimmer hairlines (restrained so mirror silicon dominates)
  for (let i = 0; i < 8; i += 2) {
    const pos = i * block;
    eg.fillStyle = 'rgba(255, 215, 130, 0.18)';
    eg.fillRect(pos, 0, 1.2, size);
    eg.fillRect(0, pos, size, 1.2);
  }

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 4);
  roughnessMap.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(4, 4);

  return { map, roughnessMap, emissiveMap };
}

/**
 * Procedural emissive sign panel with original made-up geometric glyphs
 * (zero copyrighted art or real brand names) for the Frame Complete street reveal.
 */
export function createGlyphSignTexture(THREE, {
  bg = '#070b14',
  fg = '#00f0ff',
  accent = '#ff38b8',
  seed = 1,
  vertical = true,
} = {}) {
  const w = vertical ? 128 : 512;
  const h = vertical ? 512 : 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');

  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  g.strokeStyle = fg;
  g.lineWidth = 4;
  g.strokeRect(8, 8, w - 16, h - 16);

  g.strokeStyle = accent;
  g.lineWidth = 2;
  g.strokeRect(16, 16, w - 32, h - 32);

  const count = 5;
  const cellW = vertical ? w - 44 : (w - 56) / count;
  const cellH = vertical ? (h - 56) / count : h - 44;

  let rng = (seed * 7919 + 104729) % 65536;
  const nextRand = () => {
    rng = (rng * 1103515245 + 12345) & 0x7fffffff;
    return rng / 0x7fffffff;
  };

  for (let i = 0; i < count; i++) {
    const gx = vertical ? 22 : 28 + i * cellW;
    const gy = vertical ? 28 + i * cellH : 22;
    const cw = cellW - 10;
    const ch = cellH - 12;

    g.strokeStyle = i === 0 ? accent : fg;
    g.lineWidth = 5;
    g.lineCap = 'square';
    g.lineJoin = 'miter';

    const pts = [];
    const strokes = 3 + Math.floor(nextRand() * 3);
    for (let s = 0; s < strokes; s++) {
      const x0 = gx + (Math.floor(nextRand() * 3) / 2) * cw;
      const y0 = gy + (Math.floor(nextRand() * 3) / 2) * ch;
      const x1 = gx + (Math.floor(nextRand() * 3) / 2) * cw;
      const y1 = gy + (Math.floor(nextRand() * 3) / 2) * ch;
      pts.push([x0, y0, x1, y1]);
    }
    g.beginPath();
    for (const [x0, y0, x1, y1] of pts) {
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
    }
    g.stroke();

    if (nextRand() > 0.35) {
      g.fillStyle = accent;
      g.fillRect(gx + cw * 0.65, gy + ch * 0.12, 8, 8);
    }
  }

  g.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let y = 0; y < h; y += 6) {
    g.fillRect(0, y, w, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Rain-slicked asphalt & puddle roughness maps for crisp SSR street reflections.
 */
export function createWetAsphaltTextures(THREE) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = size;
  diffC.height = size;
  const dg = diffC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rg = roughC.getContext('2d');

  dg.fillStyle = '#0c1018';
  dg.fillRect(0, 0, size, size);

  rg.fillStyle = '#5c5c5c';
  rg.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 131) % size;
    const y = (i * 257 + (i % 23) * 7) % size;
    dg.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    dg.fillRect(x, y, 2, 2);
  }

  const puddles = [
    [130, 140, 88, 52],
    [370, 210, 96, 60],
    [210, 380, 115, 58],
    [410, 420, 74, 48],
    [95, 310, 65, 42],
  ];
  for (const [px, py, rx, ry] of puddles) {
    const pGrad = rg.createRadialGradient(px, py, 8, px, py, Math.max(rx, ry));
    pGrad.addColorStop(0, '#080808');
    pGrad.addColorStop(0.65, '#121212');
    pGrad.addColorStop(1, 'rgba(92,92,92,0)');
    rg.fillStyle = pGrad;
    rg.beginPath();
    rg.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    rg.fill();

    dg.fillStyle = 'rgba(5, 8, 14, 0.45)';
    dg.beginPath();
    dg.ellipse(px, py, rx * 0.9, ry * 0.9, 0.3, 0, Math.PI * 2);
    dg.fill();
  }

  dg.fillStyle = 'rgba(205, 175, 110, 0.25)';
  dg.fillRect(250, 24, 12, 110);
  dg.fillRect(250, 276, 12, 110);

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 6);
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 6);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}
