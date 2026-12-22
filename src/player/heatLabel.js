/**
 * Round R: irreversible temperature label, the kind stuck on real server parts. Five dots for 60/70/80/90/95 °C;
 * a dot turns black for good once the part has been that hot. Used on the drone's shoulder housings (they record
 * this attempt's peak) and, fully blackened, on the dead drones in the levels (they cooked).
 */
export const HEAT_LABEL_STEPS = [60, 70, 80, 90, 95];

/**
 * @param {any} THREE
 * @param {number} [blackened] how many dots are already black (0..5)
 */
export function createHeatLabelTexture(THREE, blackened = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 16;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  let drawn = -1;
  /** @param {number} n */
  function draw(n) {
    if (n === drawn) return;
    drawn = n;
    g.fillStyle = '#d8d4c6';
    g.fillRect(0, 0, 64, 16);
    g.fillStyle = '#b8402c';
    g.fillRect(0, 0, 64, 2);
    g.fillRect(0, 14, 64, 2);
    for (let i = 0; i < 5; i++) {
      const cx = 8 + i * 12;
      g.fillStyle = '#9a968a';
      g.beginPath();
      g.arc(cx, 8, 4.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = i < n ? '#141414' : '#eeeae0';
      g.beginPath();
      g.arc(cx, 8, 3.5, 0, Math.PI * 2);
      g.fill();
    }
    tex.needsUpdate = true;
  }
  draw(blackened);
  return { texture: tex, draw };
}

/** @param {number} peakC */
export function heatLabelCount(peakC) {
  let n = 0;
  for (const s of HEAT_LABEL_STEPS) if (peakC >= s) n++;
  return n;
}
