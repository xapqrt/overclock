import { createHeatLabelTexture } from '../../player/heatLabel.js';
/**
 * Story props (docs/ENVIRONMENTAL_STORYTELLING.md): every one is plausible hardware at 4 mm scale.
 *   buildDeadDrone   a failed maintenance drone (D-0x): chassis, bent rotor arms, scorched, with a maintenance tag
 *   buildAssetSticker  a printed asset-tag sticker (canvas texture), e.g. "RECON CLUSTER — DO NOT POWER OFF"
 * All geometry/materials are registered with the level builder `b` so they dispose with the level.
 */

/**
 * @param {typeof import('three')} THREE
 * @param {any} b level builder (trackGeo / trackMat / root)
 * @param {{ position: import('three').Vector3, yaw?: number, tilt?: number, tag: string, scale?: number }} opts
 */
export function buildDeadDrone(THREE, b, opts) {
  const g = new THREE.Group();
  g.name = `dead-drone-${opts.tag}`;
  g.position.copy(opts.position);
  g.rotation.set(opts.tilt ?? 0.32, opts.yaw ?? 0, -0.22);
  g.scale.setScalar(opts.scale ?? 1);

  const scorchedAlu = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x5b5f63, metalness: 0.82, roughness: 0.58 }));
  const soot = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.3, roughness: 0.85 }));
  const rotorMat = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.5, roughness: 0.5 }));
  const deadLed = b.trackMat(new THREE.MeshStandardMaterial({ color: 0x220806, emissive: 0x3a0a04, emissiveIntensity: 0.25 }));

  // Chassis: flat hexagonal-ish body (cylinder with 6 segments), dented top
  const body = new THREE.Mesh(b.trackGeo(new THREE.CylinderGeometry(0.42, 0.46, 0.16, 6)), scorchedAlu);
  g.add(body);
  const cap = new THREE.Mesh(b.trackGeo(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), soot);
  cap.position.y = 0.07;
  cap.scale.set(1, 0.45, 1);
  g.add(cap);
  // Four rotor arms, two bent
  const armGeo = b.trackGeo(new THREE.BoxGeometry(0.62, 0.05, 0.07));
  const ringGeo = b.trackGeo(new THREE.TorusGeometry(0.2, 0.018, 6, 20));
  const bends = [0, 0.55, -0.12, 0.9];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const arm = new THREE.Mesh(armGeo, scorchedAlu);
    arm.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5);
    arm.rotation.set(0, -a, bends[i]);
    g.add(arm);
    const ring = new THREE.Mesh(ringGeo, rotorMat);
    ring.position.set(Math.cos(a) * 0.82, Math.sin(bends[i]) * 0.3, Math.sin(a) * 0.82);
    ring.rotation.x = Math.PI / 2 + bends[i] * 0.8;
    g.add(ring);
  }
  // Dead status LED
  const led = new THREE.Mesh(b.trackGeo(new THREE.BoxGeometry(0.07, 0.03, 0.05)), deadLed);
  led.position.set(0.3, 0.06, 0.2);
  g.add(led);
  // Round R: its heat label, every dot black: this one cooked
  const cookedTex = createHeatLabelTexture(THREE, 5).texture;
  const cooked = new THREE.Mesh(
    b.trackGeo(new THREE.PlaneGeometry(0.22, 0.055)),
    b.trackMat(new THREE.MeshStandardMaterial({ map: cookedTex, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 })),
  );
  cooked.rotation.x = -Math.PI / 2;
  cooked.position.set(0, 0.082, 0.31); // on the lid, clear of the dome (r 0.24) and inside the hex top
  g.add(cooked);
  // Maintenance tag on a short wire
  const tagTex = b.trackTex ? b.trackTex(makeTagTexture(THREE, opts.tag)) : makeTagTexture(THREE, opts.tag);
  const tagMat = b.trackMat(new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }));
  const tag = new THREE.Mesh(b.trackGeo(new THREE.PlaneGeometry(0.34, 0.17)), tagMat);
  tag.position.set(-0.2, -0.13, 0.5);
  tag.rotation.set(-0.5, 0.25, 0.05);
  g.add(tag);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  cooked.castShadow = false; // round S: a 2 mm sticker: no shadow pass, no acne on the lid
  g.userData.textures = [tagTex, cookedTex];
  b.root.add(g);
  return g;
}

function makeTagTexture(THREE, tag) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#d8cfb4';
  x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#b3261e';
  x.fillRect(0, 0, 256, 26);
  x.fillStyle = '#f4efe2';
  x.font = 'bold 18px "IBM Plex Mono", monospace';
  x.fillText('MAINT · DO NOT REUSE', 10, 19);
  x.fillStyle = '#23211c';
  x.font = 'bold 44px "Barlow Condensed", sans-serif';
  x.fillText(tag, 12, 76);
  x.font = '15px "IBM Plex Mono", monospace';
  x.fillText('JOB 1142 · LOST IN SERVICE', 12, 108);
  // Wear
  for (let i = 0; i < 300; i++) {
    x.fillStyle = `rgba(60,50,30,${Math.random() * 0.12})`;
    x.fillRect(Math.random() * 256, Math.random() * 128, 2 + Math.random() * 6, 1 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Flat asset-tag sticker lying on a surface (normal +Y by default).
 * @param {typeof import('three')} THREE
 * @param {any} b
 * @param {{ position: import('three').Vector3, yaw?: number, width?: number, lines: string[] }} opts
 */
export function buildAssetSticker(THREE, b, opts) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#e9e4d6';
  x.fillRect(0, 0, 512, 160);
  x.fillStyle = '#c8a227';
  for (let i = -160; i < 512; i += 36) {
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i + 18, 0);
    x.lineTo(i + 18 + 22, 22);
    x.lineTo(i + 22, 22);
    x.fill();
  }
  x.fillStyle = '#1f1d19';
  x.font = 'bold 50px "Barlow Condensed", sans-serif';
  x.fillText(opts.lines[0] || '', 18, 80);
  x.font = '22px "IBM Plex Mono", monospace';
  if (opts.lines[1]) x.fillText(opts.lines[1], 18, 116);
  if (opts.lines[2]) x.fillText(opts.lines[2], 18, 144);
  // Barcode-ish block on the right
  for (let i = 0; i < 40; i++) {
    if (Math.random() > 0.45) x.fillRect(400 + i * 2.6, 38, 1.6, 84);
  }
  for (let i = 0; i < 500; i++) {
    x.fillStyle = `rgba(80,70,50,${Math.random() * 0.1})`;
    x.fillRect(Math.random() * 512, Math.random() * 160, 2 + Math.random() * 8, 1 + Math.random() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (b.trackTex) b.trackTex(tex);
  const w = opts.width ?? 1.6;
  const mat = b.trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }));
  const mesh = new THREE.Mesh(b.trackGeo(new THREE.PlaneGeometry(w, w * (160 / 512))), mat);
  mesh.rotation.set(-Math.PI / 2, 0, opts.yaw ?? 0);
  mesh.position.copy(opts.position);
  mesh.receiveShadow = true;
  mesh.userData.textures = [tex];
  b.root.add(mesh);
  return mesh;
}

/**
 * The half-reconstructed photograph shown on the far wall of the die cavity (FRAME COMPLETE). More blocks resolve as the
 * drone climbs, so the player watches the picture assemble. Uses the finale's probe photo generator.
 * @param {typeof import('three')} THREE
 * @param {any} b
 * @param {{ position: import('three').Vector3, width: number, photo: any, yaw?: number }} opts
 * @returns {{ mesh: import('three').Object3D, setProgress: (k: number) => void, dispose: () => void }}
 */
export function buildDieImage(THREE, b, opts) {
  const w = opts.width;
  const h = w * (9 / 16);
  const group = new THREE.Group();
  group.position.copy(opts.position);
  group.rotation.y = opts.yaw ?? 0;
  const mat = b.trackMat(new THREE.MeshBasicMaterial({ color: 0xa6a6a6, toneMapped: false, transparent: true, opacity: 0 }));
  const mesh = new THREE.Mesh(b.trackGeo(new THREE.PlaneGeometry(w, h)), mat);
  const frame = new THREE.Mesh(
    b.trackGeo(new THREE.PlaneGeometry(w * 1.015, h * 1.03)),
    b.trackMat(new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.6, roughness: 0.5 })),
  );
  frame.position.z = -0.04;
  group.add(frame, mesh);
  b.root.add(group);

  let tex = null;
  let recon = null;
  let target = 0.25;
  let shown = 0;
  let acc = 0;
  opts.photo.ready.then(() => {
    const full = opts.photo.compose({ cityLights: false });
    recon = opts.photo.createReconstruction(full);
    tex = new THREE.CanvasTexture(recon.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    mat.map = tex;
    mat.needsUpdate = true;
  });

  return {
    mesh: group,
    /** k: 0..1 climb progress; the reconstruction follows it (25 % → 85 %), never backwards. */
    setProgress(k, dt = 0.016) {
      target = Math.max(target, 0.25 + 0.6 * Math.min(1, Math.max(0, k)));
      if (!recon || !tex) return;
      mat.opacity = Math.min(1, mat.opacity + dt * 0.8);
      acc += dt;
      // Upload at most ~3 times a second, and only when more blocks resolved
      if (acc < 0.33) return;
      acc = 0;
      if (target > shown + 0.004 && recon.progress(target)) {
        shown = target;
        tex.needsUpdate = true;
      }
    },
    dispose() {
      tex?.dispose();
    },
  };
}
