/**
 * Procedural 2D CanvasTextures specific to INTAKE ("real hardware, photographed").
 * Zero copyrighted/trademarked logos or real brand names; all maker labels are fictional.
 */

/**
 * Realistic matte server-fan hub label for fictional maker KESTREL THERMAL.
 */
export function createFanHubStickerTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  // Matte dark-graphite foil label stock
  const grad = g.createRadialGradient(256, 256, 18, 256, 256, 256);
  grad.addColorStop(0, '#252930');
  grad.addColorStop(0.65, '#171a1f');
  grad.addColorStop(1, '#0f1115');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  // Subtle concentric lathe spin rings
  for (let r = 34; r < 246; r += 4) {
    g.strokeStyle = r % 8 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.16)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }

  // Printed silver outer ring & copper technical arc
  g.strokeStyle = '#a4adb8';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(256, 256, 228, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = '#c9773a';
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(256, 256, 212, 0.28, Math.PI * 1.72);
  g.stroke();

  // Original geometric kestrel-wing / impeller emblem
  g.strokeStyle = '#dce2e8';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(256, 130, 22, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 - 0.5;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 6, 130 + Math.sin(a) * 6);
    g.lineTo(256 + Math.cos(a + 0.45) * 18, 130 + Math.sin(a + 0.45) * 18);
    g.stroke();
  }

  // Industrial datasheet typography (fictional maker)
  g.textAlign = 'center';
  g.fillStyle = '#f5f2e8';
  g.font = 'bold 31px monospace';
  g.fillText('KESTREL THERMAL', 256, 194);

  g.fillStyle = '#f0c458';
  g.font = 'bold 25px monospace';
  g.fillText('MODEL: KT-12038-HS', 256, 232);

  g.fillStyle = '#c2cbd4';
  g.font = 'bold 18px monospace';
  g.fillText('DC 12V == 2.40A · 6200 RPM', 256, 268);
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
  g.fillText('PN 0426-KT-8819  REV 2A', 256, 376);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Fictional industrial warning sticker atlas (2 stacked decals on one 512x512 sheet).
 * Top half: yellow/black impeller hazard; Bottom half: hot heatsink / ESD notice.
 */
export function createWarningStickerTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  // Top decal (y = 0..256): high-RPM fan caution
  g.fillStyle = '#181a1d';
  g.fillRect(0, 0, 512, 256);

  // Hazard header bar
  g.fillStyle = '#d8a62a';
  g.fillRect(16, 16, 480, 62);
  g.fillStyle = '#141517';
  for (let x = -40; x < 520; x += 38) {
    g.beginPath();
    g.moveTo(x, 16);
    g.lineTo(x + 18, 16);
    g.lineTo(x + 4, 78);
    g.lineTo(x - 14, 78);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#d8a62a';
  g.fillRect(138, 22, 236, 50);
  g.fillStyle = '#141517';
  g.font = 'bold 30px monospace';
  g.textAlign = 'center';
  g.fillText('CAUTION // FAN', 256, 57);

  g.strokeStyle = '#d8a62a';
  g.lineWidth = 4;
  g.strokeRect(16, 16, 480, 224);

  g.fillStyle = '#e9e6dc';
  g.font = 'bold 23px monospace';
  g.fillText('HIGH-STATIC ROTOR · 6200 RPM', 256, 122);
  g.fillStyle = '#aeb5bd';
  g.font = 'bold 18px monospace';
  g.fillText('DISCONNECT PWM-4P BEFORE SERVICE', 256, 160);
  g.fillText('KESTREL THERMAL · SPEC KT-W01', 256, 206);

  // Bottom decal (y = 256..512): thermal & ESD notice
  g.fillStyle = '#1c1e22';
  g.fillRect(0, 256, 512, 256);

  g.fillStyle = '#c94c2c';
  g.fillRect(16, 272, 480, 56);
  g.fillStyle = '#f2ede2';
  g.font = 'bold 28px monospace';
  g.fillText('HOT SURFACE // >85 C', 256, 310);

  g.strokeStyle = '#c94c2c';
  g.lineWidth = 4;
  g.strokeRect(16, 272, 480, 224);

  g.fillStyle = '#e9e6dc';
  g.font = 'bold 22px monospace';
  g.fillText('FIN STACK & HEAT PIPE ARRAY', 256, 372);
  g.fillStyle = '#aeb5bd';
  g.font = 'bold 18px monospace';
  g.fillText('ESD SENSITIVE · 12V BUSBAR', 256, 412);
  g.fillText('HELIOS-RACK NODE 04 · REV B', 256, 456);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Stamped brushed aluminium texture with subtle pressed stiffening dimples/ribs for heatsink fins.
 */
export function createStampedFinTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const g = canvas.getContext('2d');

  g.fillStyle = '#c6ced6';
  g.fillRect(0, 0, 512, 512);

  // Brushed horizontal streaks
  for (let y = 0; y < 512; y += 2) {
    const v = 184 + Math.round(Math.sin(y * 0.42) * 12 + Math.cos(y * 1.25) * 9);
    g.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    g.fillRect(0, y, 512, 1.5);
  }

  // Stamped airflow louver indentations & rivet embosses
  g.strokeStyle = 'rgba(70, 82, 95, 0.35)';
  g.fillStyle = 'rgba(235, 242, 248, 0.25)';
  g.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    const y = 64 + row * 112;
    g.fillRect(48, y, 168, 18);
    g.strokeRect(48, y, 168, 18);
    g.fillRect(284, y, 168, 18);
    g.strokeRect(284, y, 168, 18);
  }

  // Stamped alignment arrow + lot code
  g.fillStyle = 'rgba(65, 76, 88, 0.42)';
  g.font = 'bold 16px monospace';
  g.fillText('AL-1100 // FIN-0.4MM', 48, 488);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Leading-edge grey-white dust accumulation texture for fan blades.
 */
export function createBladeDustTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');

  g.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 900; i++) {
    const u = (i * 73) % 256;
    const vNorm = Math.pow(((i * 137) % 128) / 128, 1.5);
    const v = Math.round(vNorm * 124);
    const alpha = (1 - vNorm) * (0.28 + ((i % 7) / 7) * 0.45);
    g.fillStyle = `rgba(178, 182, 186, ${alpha.toFixed(2)})`;
    g.fillRect(u, v, 2 + (i % 5), 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
