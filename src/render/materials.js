import * as THREE from 'three/webgpu';
import { texture, positionWorld, normalViewGeometry, normalWorldGeometry, cameraViewMatrix, vec3, vec4, abs, normalize } from 'three/tsl';

const texLoader = new THREE.TextureLoader();

/**
 * Load a repeating PBR texture map from /assets/textures/.
 * Falls back gracefully if a texture fails to decode.
 */
function loadMap(path, { colorSpace = THREE.NoColorSpace, repeatX = 1, repeatY = 1 } = {}) {
  const tex = texLoader.load(path);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Create a crisp procedural canvas texture for PCB silkscreen, VRAM laser etching,
 * or micro-trace grids (kept small, 512px, sharp mipmaps).
 */
export function createSilkscreenTexture({
  bg = '#0b1014',
  ink = '#cfd8dc',
  accent = '#28f0d4',
  lines = ['GDDR7 · 32Gbps', 'REV 4.2 // VRM-X', 'DIE-CORE 2.95GHz'],
  windows = false,
  traces = false,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 512);

  if (traces) {
    // Subtle dark solder-mask grid + copper/gold micro-traces
    g.strokeStyle = 'rgba(20, 58, 42, 0.55)';
    g.lineWidth = 2;
    for (let i = 0; i < 512; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
    g.strokeStyle = 'rgba(216, 174, 78, 0.55)';
    g.lineWidth = 3;
    for (let k = 0; k < 14; k++) {
      const y = 24 + k * 34;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(140 + (k % 3) * 60, y);
      g.lineTo(180 + (k % 3) * 60, y + 14);
      g.lineTo(512, y + 14);
      g.stroke();
    }
    // Tiny solder vias
    g.fillStyle = '#d4dde6';
    for (let k = 0; k < 28; k++) {
      const vx = ((k * 97) % 480) + 16;
      const vy = ((k * 137) % 480) + 16;
      g.beginPath();
      g.arc(vx, vy, 3.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  if (windows) {
    // Tiny skyscraper-like micro-LED status pads along chip package flanks
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 10; col++) {
        const lit = ((row * 7 + col * 13) % 5) === 0;
        if (!lit) continue;
        g.fillStyle = (row + col) % 3 === 0 ? accent : '#ffaa2b';
        g.fillRect(36 + col * 44, 44 + row * 38, 18, 6);
      }
    }
  }

  // Laser-etched border & pin-1 dot
  g.strokeStyle = 'rgba(220, 226, 230, 0.22)';
  g.lineWidth = 4;
  g.strokeRect(18, 18, 476, 476);

  g.fillStyle = ink;
  g.beginPath();
  g.arc(46, 46, 9, 0, Math.PI * 2);
  g.fill();

  // Technical datasheet typography
  g.fillStyle = ink;
  g.font = 'bold 30px monospace';
  lines.forEach((line, idx) => {
    g.fillText(line, 44, 118 + idx * 46);
  });

  // Registration crosshairs
  g.strokeStyle = accent;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(436, 42);
  g.lineTo(468, 42);
  g.moveTo(452, 26);
  g.lineTo(452, 58);
  g.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Create an emissive mask texture for PCB traces or chip status windows.
 */
export function createEmissiveWindowTexture(accentA = '#00f0ff', accentB = '#ff9d2e') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 256, 512);

  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 8; col++) {
      const h = (row * 17 + col * 31) % 11;
      if (h > 3) continue;
      g.fillStyle = h === 0 ? accentB : accentA;
      g.fillRect(18 + col * 28, 22 + row * 24, 14, 5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Fill a canvas from a tileable height field and return { normal, height } CanvasTextures.
 * @param {number} w
 * @param {number} h
 * @param {(x:number, y:number) => number} heightFn  0..1, must tile on [0,w)×[0,h)
 * @param {number} strength  normal steepness
 */
function heightFieldTextures(w, h, heightFn, strength) {
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = heightFn(x, y);
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  const nc = document.createElement('canvas');
  nc.width = w;
  nc.height = h;
  const hc = document.createElement('canvas');
  hc.width = w;
  hc.height = h;
  const nImg = nc.getContext('2d').createImageData(w, h);
  const hImg = hc.getContext('2d').createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      nImg.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      nImg.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255; // OpenGL convention (+Y up)
      nImg.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      nImg.data[i + 3] = 255;
      const v = Math.max(0, Math.min(255, at(x, y) * 255));
      hImg.data[i] = hImg.data[i + 1] = hImg.data[i + 2] = v;
      hImg.data[i + 3] = 255;
    }
  }
  nc.getContext('2d').putImageData(nImg, 0, 0);
  hc.getContext('2d').putImageData(hImg, 0, 0);
  const mk = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { normal: mk(nc), height: mk(hc) };
}

/** FR-4 fiberglass plain weave (warp/weft bundles with filament striations), 256² tile, 8×8 crossings. */
function createWeaveTextures() {
  const C = 32;
  return heightFieldTextures(256, 256, (x, y) => {
    const i = Math.floor(x / C);
    const j = Math.floor(y / C);
    const fx = (x % C) / C;
    const fy = (y % C) / C;
    const warpTop = (i + j) % 2 === 0;
    const across = (f) => Math.pow(Math.max(0, Math.sin(Math.PI * f)), 0.6);
    const bulge = (f, top) => (top ? 0.62 + 0.38 * Math.sin(Math.PI * f) : 0.62 - 0.38 * Math.sin(Math.PI * f));
    const warp = across(fx) * bulge(fy, warpTop) + 0.04 * Math.sin(fx * Math.PI * 10);
    const weft = across(fy) * bulge(fx, !warpTop) + 0.04 * Math.sin(fy * Math.PI * 10);
    return Math.max(warp, weft);
  }, 2.2);
}

/** Brushed metal: long horizontal streaks (U direction). Height used as roughness variation + normal. */
function createBrushedTextures() {
  const W = 512;
  const Hh = 256;
  const rows = new Float32Array(Hh);
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < Hh; y++) rows[y] = rnd();
  // a few long scratches + per-row grain, slowly varying along x so streaks fade in and out
  const phase = new Float32Array(Hh).map(() => rnd() * Math.PI * 2);
  return heightFieldTextures(W, Hh, (x, y) => {
    const along = 0.75 + 0.25 * Math.sin((x / W) * Math.PI * 2 * 3 + phase[y]);
    const r = rows[y] * 0.7 + rows[(y + 1) % Hh] * 0.3;
    return 0.35 + 0.5 * r * along;
  }, 0.9);
}

/**
 * World-space XZ projected normal perturbation (for horizontal boards: the weave keeps a constant
 * physical size no matter how a level's box UVs are stretched). Returns a view-space normal node.
 */
function worldXZNormal(normalTex, frequency, strength) {
  const t = texture(normalTex, positionWorld.xz.mul(frequency)).xy.mul(2.0).sub(1.0).mul(strength);
  const pertView = cameraViewMatrix.mul(vec4(t.x, 0.0, t.y.negate(), 0.0)).xyz;
  return normalize(normalViewGeometry.add(pertView.mul(abs(normalWorldGeometry.y))));
}

/**
 * Shared PBR material library backed by Poly Haven CC0 1K textures.
 * Cached once per app session so levels share materials & textures cleanly.
 */
let _cache = null;

export function getSharedMaterials() {
  if (_cache) return _cache;

  const mpDiff = loadMap('/assets/textures/metal_plate/diff.jpg', { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 2 });
  const mpRough = loadMap('/assets/textures/metal_plate/rough.jpg', { repeatX: 2, repeatY: 2 });
  const mpNor = loadMap('/assets/textures/metal_plate/nor_gl.jpg', { repeatX: 2, repeatY: 2 });
  const mpMetal = loadMap('/assets/textures/metal_plate/metal.jpg', { repeatX: 2, repeatY: 2 });

  const aluDiff = loadMap('/assets/textures/metal_plate_02/diff.jpg', { colorSpace: THREE.SRGBColorSpace, repeatX: 2, repeatY: 2 });
  const aluRough = loadMap('/assets/textures/metal_plate_02/rough.jpg', { repeatX: 2, repeatY: 2 });
  const aluNor = loadMap('/assets/textures/metal_plate_02/nor_gl.jpg', { repeatX: 2, repeatY: 2 });
  const aluMetal = loadMap('/assets/textures/metal_plate_02/metal.jpg', { repeatX: 2, repeatY: 2 });

  const concDiff = loadMap('/assets/textures/brushed_concrete/diff.jpg', { colorSpace: THREE.SRGBColorSpace, repeatX: 8, repeatY: 8 });
  const concRough = loadMap('/assets/textures/brushed_concrete/rough.jpg', { repeatX: 8, repeatY: 8 });
  const concNor = loadMap('/assets/textures/brushed_concrete/nor_gl.jpg', { repeatX: 8, repeatY: 8 });

  const rustRough = loadMap('/assets/textures/rusty_metal_04/rough.jpg', { repeatX: 2, repeatY: 2 });
  const rustNor = loadMap('/assets/textures/rusty_metal_04/nor_gl.jpg', { repeatX: 2, repeatY: 2 });

  const pcbTraceTex = createSilkscreenTexture({
    bg: '#081b14',
    ink: '#c5d6cc',
    accent: '#2ef2c8',
    lines: ['PCB-MAIN // 14-LAYER', 'IMPEDANCE 50 OHM', 'PG-141 REV A'],
    traces: true,
  });
  pcbTraceTex.repeat.set(6, 8);

  const chipSilkTex = createSilkscreenTexture({
    bg: '#101318',
    ink: '#cfd6dc',
    accent: '#00f0ff',
    lines: ['GDDR7 · 32Gbps', 'FBGA-266 // CH-A', '0.95V · TEMP OK'],
    windows: true,
  });

  const chipWinEmissive = createEmissiveWindowTexture('#00e5ff', '#ff9d2e');

  const materials = {
    brushedAlu: new THREE.MeshStandardMaterial({
      color: 0xd4dde5,
      map: aluDiff,
      roughnessMap: aluRough,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalnessMap: aluMetal,
      metalness: 0.92,
      roughness: 0.34,
    }),
    darkChassis: new THREE.MeshStandardMaterial({
      color: 0x262c34,
      map: mpDiff,
      roughnessMap: mpRough,
      normalMap: mpNor,
      normalScale: new THREE.Vector2(0.65, 0.65),
      metalnessMap: mpMetal,
      metalness: 0.82,
      roughness: 0.46,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xd97942,
      roughnessMap: aluRough,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.35, 0.35),
      metalness: 0.96,
      roughness: 0.24,
    }),
    oxidizedCopper: new THREE.MeshStandardMaterial({
      color: 0xb66033,
      roughnessMap: rustRough,
      normalMap: rustNor,
      normalScale: new THREE.Vector2(0.4, 0.4),
      metalness: 0.88,
      roughness: 0.38,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xf4be4b,
      roughnessMap: aluRough,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.25, 0.25),
      metalness: 0.98,
      roughness: 0.16,
    }),
    solder: new THREE.MeshStandardMaterial({
      color: 0xdce4ec,
      roughnessMap: aluRough,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.15, 0.15),
      metalness: 0.98,
      roughness: 0.08,
    }),
    pcbDarkGreen: new THREE.MeshStandardMaterial({
      color: 0x0b261b,
      map: pcbTraceTex,
      roughnessMap: concRough,
      normalMap: concNor,
      normalScale: new THREE.Vector2(0.25, 0.25),
      metalness: 0.22,
      roughness: 0.56,
    }),
    pcbBlack: new THREE.MeshStandardMaterial({
      color: 0x101419,
      map: concDiff,
      roughnessMap: concRough,
      normalMap: concNor,
      normalScale: new THREE.Vector2(0.3, 0.3),
      metalness: 0.18,
      roughness: 0.62,
    }),
    siliconDie: new THREE.MeshStandardMaterial({
      color: 0x0d1522,
      roughnessMap: aluRough,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.12, 0.12),
      metalness: 0.92,
      roughness: 0.1,
    }),
    vramPackage: new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      map: chipSilkTex,
      roughnessMap: concRough,
      normalMap: concNor,
      normalScale: new THREE.Vector2(0.18, 0.18),
      emissive: new THREE.Color(0xffffff),
      emissiveMap: chipWinEmissive,
      emissiveIntensity: 1.45,
      metalness: 0.15,
      roughness: 0.52,
    }),
    capacitorBody: new THREE.MeshStandardMaterial({
      color: 0x192136,
      roughnessMap: mpRough,
      normalMap: mpNor,
      normalScale: new THREE.Vector2(0.3, 0.3),
      metalness: 0.55,
      roughness: 0.35,
    }),
    neonCyan: new THREE.MeshStandardMaterial({
      color: 0x103540,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 2.3,
      roughness: 0.2,
      metalness: 0.3,
    }),
    neonAmber: new THREE.MeshStandardMaterial({
      color: 0x3b2208,
      emissive: new THREE.Color(0xff9a24),
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.3,
    }),
    neonGold: new THREE.MeshStandardMaterial({
      color: 0x453208,
      emissive: new THREE.Color(0xffcc44),
      emissiveIntensity: 2.0,
      roughness: 0.18,
      metalness: 0.5,
    }),
    neonEmerald: new THREE.MeshStandardMaterial({
      color: 0x0a3824,
      emissive: new THREE.Color(0x18ff8a),
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.3,
    }),
    neonMagenta: new THREE.MeshStandardMaterial({
      color: 0x380b2a,
      emissive: new THREE.Color(0xff2ec4),
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.3,
    }),
  };

  // ---------- v2 "real hardware" materials (ART_DIRECTION.md) ----------
  const weave = createWeaveTextures();
  const brushed = createBrushedTextures();
  brushed.normal.repeat.set(2, 6);
  brushed.height.repeat.set(2, 6);

  const solderMask = (color) => {
    const m = new THREE.MeshPhysicalNodeMaterial({
      color,
      roughness: 0.62, // the base layer under the coat (fiberglass + copper show through as weave relief)
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.09,
    });
    // weave at ~0.25 m period in world units; clearcoat keeps its own smooth geometric normal
    m.normalNode = worldXZNormal(weave.normal, 4.0, 0.22);
    return m;
  };

  Object.assign(materials, {
    // matte black chip package (mold compound): micro-rough, no metal
    epoxy: new THREE.MeshStandardMaterial({
      color: 0x141518,
      roughness: 0.55,
      metalness: 0.0,
      normalMap: concNor,
      normalScale: new THREE.Vector2(0.08, 0.08),
    }),
    solderMask: solderMask(0x0d2a1d),
    solderMaskBlack: solderMask(0x0a0b0c),
    // ENIG: immersion gold over nickel — satin, slightly pale gold
    enig: new THREE.MeshStandardMaterial({
      color: 0xdcb46c,
      metalness: 1.0,
      roughness: 0.27,
      normalMap: aluNor,
      normalScale: new THREE.Vector2(0.08, 0.08),
    }),
    // tinned SMD terminations / solder fillets
    tin: new THREE.MeshStandardMaterial({
      color: 0xc3c6c8,
      metalness: 1.0,
      roughness: 0.3,
    }),
    // raw brushed aluminium (heatsink fins): true anisotropic GGX along U
    aluminiumBrushed: new THREE.MeshPhysicalMaterial({
      color: 0xc9cdd1,
      metalness: 1.0,
      roughness: 0.3,
      roughnessMap: brushed.height,
      normalMap: brushed.normal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      anisotropy: 0.75,
      anisotropyRotation: 0,
    }),
    // nickel-plated copper heat pipe (streaks along the pipe on CylinderGeometry)
    heatPipe: new THREE.MeshPhysicalMaterial({
      color: 0xcbc5bb,
      metalness: 1.0,
      roughness: 0.2,
      anisotropy: 0.45,
      anisotropyRotation: Math.PI / 2,
    }),
    // matte black PBT fan plastic with a faint dust sheen at grazing angles
    fanPlastic: new THREE.MeshPhysicalMaterial({
      color: 0x0e0f11,
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0x5c5b58),
    }),
    // polished silicon die: mirror-like, thin-film rainbow sheen at grazing angles
    silicon: new THREE.MeshPhysicalMaterial({
      color: 0x3b414a,
      metalness: 1.0,
      roughness: 0.07,
      iridescence: 1.0,
      iridescenceIOR: 1.7,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 560,
    }),
    // powder-coated chassis steel: fine orange-peel texture, dielectric paint
    powderSteel: new THREE.MeshStandardMaterial({
      color: 0x2a2d31,
      roughness: 0.66,
      metalness: 0.0,
      normalMap: mpNor,
      normalScale: new THREE.Vector2(0.12, 0.12),
    }),
  });

  _cache = {
    materials,
    textures: [
      mpDiff, mpRough, mpNor, mpMetal,
      aluDiff, aluRough, aluNor, aluMetal,
      concDiff, concRough, concNor,
      rustRough, rustNor,
      pcbTraceTex, chipSilkTex, chipWinEmissive,
      weave.normal, weave.height, brushed.normal, brushed.height,
    ],
  };

  return _cache;
}
