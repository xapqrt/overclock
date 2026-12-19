/**
 * OVERCLOCK — capture camera paths.
 *
 * Everything in here is plain data in metres so it can be edited by hand without touching code.
 * Each shot is a list of keyframes:
 *
 *   { t, pos: [x, y, z], look: [x, y, z], fov, focus, roll }
 *
 *   t     normalised shot time 0..1 (omit for even spacing)
 *   pos   camera position in world metres
 *   look  point the camera aims at (the look target is its own spline, so the aim can drift
 *         independently of the move — this is what makes a shot feel operated, not orbited)
 *   fov   vertical field of view in degrees (carried forward until the next key sets it)
 *   focus depth-of-field focus distance in metres (carried forward)
 *   roll  dutch angle in degrees (carried forward)
 *
 * Position and look target are each a THREE.CatmullRomCurve3 through the keys. The curve is
 * parameterised per segment, and key `t` values map onto segment boundaries, so a key at
 * t = 0.5 really is half way through the shot in time.
 *
 * `ease` shapes the whole shot (slow in / slow out), `dof` sets the lens, `reveal` hands the
 * camera to the finale cinematic instead of driving it.
 */

export const FIXED_DT = 1 / 60;

/** Global shot easing curves. `u` is 0..1. */
export const EASINGS = {
  linear: (u) => u,
  inSine: (u) => 1 - Math.cos((u * Math.PI) / 2),
  outSine: (u) => Math.sin((u * Math.PI) / 2),
  inOutSine: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
  inCubic: (u) => u * u * u,
  outCubic: (u) => 1 - Math.pow(1 - u, 3),
  inOutCubic: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  inQuint: (u) => u * u * u * u * u,
  outQuint: (u) => 1 - Math.pow(1 - u, 5),
  inOutQuint: (u) => (u < 0.5 ? 16 * u * u * u * u * u : 1 - Math.pow(-2 * u + 2, 5) / 2),
};

export const ZONES = [
  { id: 'intake', label: 'ZONE 01 — INTAKE' },
  { id: 'board', label: 'ZONE 02 — BOARD CITY' },
  { id: 'finale', label: 'ZONE 03 — FRAME COMPLETE' },
];

/**
 * The shot list. Two or more shots per zone; every one is a self-contained clip.
 * @type {Array<{
 *   id: string, zone: string, label: string, duration: number, ease?: string,
 *   dof?: { focalLength?: number, bokeh?: number },
 *   driveCamera?: boolean, reveal?: boolean, curveType?: string, tension?: number,
 *   fov?: number, focus?: number,
 *   keys: Array<{ t?: number, pos: number[], look?: number[], target?: number[], fov?: number, focus?: number, roll?: number }>
 * }>}
 */
export const SHOTS = [
  // ── ZONE 01 · INTAKE — fan at (0, 4.6, 2.0), fin canyon z -34..-62, vent at (0, 12.9, -112.8) ──
  {
    id: 'intake-fan-sweep',
    zone: 'intake',
    label: 'INTAKE 01 · FAN SWEEP',
    duration: 11.0,
    ease: 'inOutSine',
    fov: 62,
    focus: 10,
    dof: { focalLength: 5.5, bokeh: 1.5 },
    keys: [
      { t: 0.0, pos: [0.0, 11.6, 31.0], look: [0.0, 5.4, 2.0], fov: 58, focus: 18.0 },
      { t: 0.22, pos: [3.0, 9.8, 20.0], look: [0.3, 4.9, 2.0], fov: 62, focus: 12.0 },
      { t: 0.45, pos: [7.4, 9.2, 9.5], look: [0.5, 4.7, 2.0], fov: 64, focus: 7.0 },
      { t: 0.65, pos: [7.8, 8.8, -3.0], look: [0.5, 4.7, 3.0], fov: 66, focus: 6.0 },
      { t: 0.85, pos: [2.4, 8.6, -8.0], look: [0.0, 4.9, 2.0], fov: 62, focus: 10.0 },
      { t: 1.0, pos: [0.6, 9.2, -16.2], look: [0.0, 5.0, 2.0], fov: 58, focus: 16.0 },
    ],
  },
  {
    id: 'intake-canyon-dolly',
    zone: 'intake',
    label: 'INTAKE 02 · CANYON DOLLY',
    duration: 9.0,
    ease: 'inOutSine',
    fov: 72,
    focus: 9,
    keys: [
      { t: 0.0, pos: [0.0, 5.8, -22.5], look: [0.0, 5.4, -36.0], fov: 72, focus: 10.0 },
      { t: 0.2, pos: [0.3, 5.6, -30.0], look: [0.0, 5.6, -42.0], fov: 74, focus: 10.0 },
      { t: 0.42, pos: [0.0, 6.2, -38.0], look: [0.0, 6.2, -50.0], fov: 74, focus: 9.0 },
      { t: 0.64, pos: [-0.4, 7.6, -47.0], look: [0.0, 7.6, -58.0], fov: 72, focus: 9.0 },
      { t: 0.84, pos: [0.0, 10.6, -57.0], look: [0.0, 10.2, -68.0], fov: 70, focus: 10.0 },
      { t: 1.0, pos: [0.0, 11.4, -64.0], look: [0.0, 12.4, -105.0], fov: 68, focus: 14.0 },
    ],
  },
  {
    id: 'intake-pipe-run',
    zone: 'intake',
    label: 'INTAKE 03 · PIPE RUN TO VENT',
    duration: 9.0,
    ease: 'inOutSine',
    fov: 64,
    focus: 12,
    keys: [
      { t: 0.0, pos: [0.0, 11.0, -68.0], look: [0.0, 12.4, -110.0], fov: 62, focus: 14.0 },
      { t: 0.22, pos: [-1.8, 10.9, -76.0], look: [0.0, 12.6, -111.0], fov: 64, focus: 12.0 },
      { t: 0.46, pos: [0.0, 10.9, -85.0], look: [0.0, 12.8, -112.0], fov: 66, focus: 11.0 },
      { t: 0.7, pos: [2.0, 10.9, -93.5], look: [0.0, 12.8, -112.0], fov: 66, focus: 10.0 },
      { t: 0.88, pos: [0.0, 11.4, -100.0], look: [0.0, 12.9, -112.6], fov: 66, focus: 9.0 },
      { t: 1.0, pos: [0.0, 12.1, -104.5], look: [0.0, 12.9, -112.8], fov: 64, focus: 8.0 },
    ],
  },

  // ── ZONE 02 · BOARD CITY — PCB floor, avenue crane, die monolith ───────────────────────
  {
    id: 'board-trace-dolly',
    zone: 'board',
    label: 'BOARD 01 · TRACE DOLLY → DIE',
    duration: 12.0,
    ease: 'inOutSine',
    fov: 60,
    focus: 6,
    dof: { focalLength: 6.5, bokeh: 1.6 },
    keys: [
      { t: 0.0, pos: [5.75, -3.4, 34.0], look: [5.0, -3.2, 10.0], fov: 58, focus: 6.0 },
      { t: 0.2, pos: [5.7, -3.35, 22.0], look: [4.0, -2.6, -4.0], fov: 60, focus: 7.0 },
      { t: 0.42, pos: [6.4, -3.2, 8.0], look: [2.0, -0.5, -30.0], fov: 62, focus: 9.0 },
      { t: 0.6, pos: [8.8, -3.0, -6.0], look: [1.0, 4.0, -62.0], fov: 64, focus: 14.0 },
      { t: 0.8, pos: [9.6, -2.6, -24.0], look: [0.0, 9.0, -100.0], fov: 62, focus: 24.0 },
      { t: 0.88, pos: [9.3, -2.1, -35.0], look: [0.0, 10.0, -112.0], fov: 62, focus: 30.0 },
      { t: 1.0, pos: [8.2, -1.2, -44.0], look: [0.0, 11.0, -124.0], fov: 58, focus: 40.0 },
    ],
  },
  {
    id: 'board-avenue-crane',
    zone: 'board',
    label: 'BOARD 02 · AVENUE CRANE',
    duration: 10.0,
    ease: 'inOutCubic',
    fov: 62,
    focus: 20,
    keys: [
      { t: 0.0, pos: [16.0, 18.0, 36.0], look: [0.0, 4.0, -40.0], fov: 58, focus: 26.0 },
      { t: 0.3, pos: [10.0, 14.0, 20.0], look: [0.0, 6.0, -56.0], fov: 60, focus: 22.0 },
      { t: 0.62, pos: [4.0, 9.0, 2.0], look: [0.0, 8.0, -76.0], fov: 64, focus: 18.0 },
      { t: 0.85, pos: [-2.0, 6.5, -18.0], look: [0.0, 10.0, -104.0], fov: 64, focus: 20.0 },
      { t: 1.0, pos: [-4.0, 6.0, -30.0], look: [0.0, 11.0, -124.0], fov: 62, focus: 24.0 },
    ],
  },
  {
    id: 'board-die-push',
    zone: 'board',
    label: 'BOARD 03 · DIE PLAZA PUSH',
    duration: 9.0,
    ease: 'inOutSine',
    fov: 58,
    focus: 16,
    keys: [
      { t: 0.0, pos: [0.0, 12.5, -82.0], look: [0.0, 12.5, -124.0], fov: 56, focus: 20.0 },
      { t: 0.3, pos: [0.0, 12.6, -88.0], look: [0.0, 13.2, -125.0], fov: 57, focus: 18.0 },
      { t: 0.62, pos: [0.0, 12.8, -94.0], look: [0.0, 14.5, -126.0], fov: 58, focus: 16.0 },
      { t: 0.85, pos: [0.0, 12.9, -98.0], look: [0.0, 16.0, -126.0], fov: 56, focus: 14.0 },
      { t: 1.0, pos: [0.0, 13.0, -100.5], look: [0.0, 17.5, -125.0], fov: 54, focus: 13.0 },
    ],
  },

  // ── ZONE 03 · FRAME COMPLETE — climb z +36→−46, crown (0, 11.4, −42), halos (0, 14.8, −46.5) r 4.9 ──
  {
    id: 'finale-die-climb',
    zone: 'finale',
    label: 'FINALE 01 · DIE CLIMB',
    duration: 11.0,
    ease: 'inOutSine',
    fov: 62,
    focus: 12,
    keys: [
      { t: 0.0, pos: [0.0, 3.0, 37.0], look: [0.0, 3.0, 10.0], fov: 62, focus: 14.0 },
      { t: 0.25, pos: [2.5, 6.0, 24.0], look: [0.0, 4.5, 4.0], fov: 62, focus: 10.0 },
      { t: 0.5, pos: [4.0, 10.5, 6.0], look: [0.0, 8.0, -18.0], fov: 64, focus: 12.0 },
      { t: 0.75, pos: [5.5, 14.0, -12.0], look: [0.0, 11.5, -34.0], fov: 62, focus: 12.0 },
      { t: 1.0, pos: [4.5, 17.0, -30.0], look: [0.0, 14.2, -46.5], fov: 58, focus: 12.0 },
    ],
  },
  {
    id: 'finale-crown-orbit',
    zone: 'finale',
    label: 'FINALE 02 · CROWN ORBIT',
    duration: 10.0,
    ease: 'inOutSine',
    fov: 60,
    focus: 11,
    keys: [
      { t: 0.0, pos: [10.0, 15.5, -38.0], look: [0.0, 14.8, -46.5], fov: 58, focus: 11.0 },
      { t: 0.25, pos: [10.5, 17.5, -48.0], look: [0.0, 14.8, -46.5], fov: 60, focus: 10.5 },
      { t: 0.5, pos: [4.0, 19.0, -57.0], look: [0.0, 14.6, -46.5], fov: 62, focus: 10.0 },
      { t: 0.75, pos: [-7.0, 17.5, -54.0], look: [0.0, 14.6, -46.0], fov: 60, focus: 10.0 },
      { t: 1.0, pos: [-10.5, 14.5, -41.0], look: [0.0, 14.0, -45.5], fov: 58, focus: 11.0 },
    ],
  },
  {
    id: 'finale-frame-reveal',
    zone: 'finale',
    label: 'FINALE 03 · FRAME REVEAL',
    // level.reveal() runs 8.8 s (plus up to a short wait for the photograph); 9.2 holds the finished photo briefly.
    duration: 9.2,
    // The level's own reveal() cinematic drives the camera for this shot (keys are for reference only).
    driveCamera: false,
    reveal: true,
    keys: [
      { t: 0.0, pos: [0.0, 13.2, -38.5], look: [0.0, 10.5, -45.5] },
      { t: 0.434, pos: [5.2, 24.4, -14.5], look: [0.0, 8.0, -45.5] },
      { t: 0.434, pos: [0.45, 2.35, 16.5], look: [0.0, 3.2, -28.0] },
      { t: 1.0, pos: [0.0, 2.0, 8.5], look: [0.0, 3.2, -28.0] },
    ],
  },
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep01 = (s) => s * s * (3 - 2 * s);

export function shotsForZone(zoneId) {
  return SHOTS.filter((s) => s.zone === zoneId);
}

export function findShot(id) {
  return SHOTS.find((s) => s.id === id) ?? null;
}

export function zoneLabel(id) {
  return ZONES.find((z) => z.id === id)?.label ?? id;
}

/** @type {WeakMap<object, any>} */
const curveCache = new WeakMap();

/**
 * Build (and cache) the splines and scalar channels for one shot.
 * @param {any} THREE three/webgpu namespace (same instance the rest of the game uses)
 * @param {any} shot
 */
function buildShot(THREE, shot) {
  const cached = curveCache.get(shot);
  if (cached) return cached;

  const keys = shot.keys;
  const n = keys.length;
  const posPts = keys.map((k) => new THREE.Vector3(...(k.pos ?? [0, 2, 0])));
  const lookPts = keys.map((k) => new THREE.Vector3(...(k.look ?? k.target ?? [0, 2, -10])));
  const curveType = shot.curveType ?? 'centripetal';
  const tension = shot.tension ?? 0.5;

  // Scalar channels carry forward: a key that omits fov/focus/roll inherits the previous value.
  const fov = [];
  const focus = [];
  const roll = [];
  let f = shot.fov ?? 70;
  let fo = shot.focus ?? 12;
  let r = 0;
  for (let i = 0; i < n; i++) {
    const k = keys[i];
    if (typeof k.fov === 'number') f = k.fov;
    if (typeof k.focus === 'number') fo = k.focus;
    if (typeof k.roll === 'number') r = k.roll;
    fov.push(f);
    focus.push(fo);
    roll.push(r);
  }

  const built = {
    shot,
    n,
    times: keys.map((k, i) => (typeof k.t === 'number' ? k.t : i / Math.max(1, n - 1))),
    posCurve: new THREE.CatmullRomCurve3(posPts, false, curveType, tension),
    lookCurve: new THREE.CatmullRomCurve3(lookPts, false, curveType, tension),
    fov,
    focus,
    roll,
    out: {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      fov: fov[0],
      focus: focus[0],
      roll: 0,
      u: 0,
      progress: 0,
    },
  };
  curveCache.set(shot, built);
  return built;
}

/**
 * Sample a shot at normalised time.
 * Returns a cached object — copy what you need before sampling again.
 * @param {any} THREE
 * @param {any} shot
 * @param {number} t01 normalised shot time 0..1
 * @returns {{ position: any, target: any, fov: number, focus: number, roll: number, u: number, progress: number }}
 */
export function sampleShot(THREE, shot, t01) {
  const c = buildShot(THREE, shot);
  const tn = clamp01(Number.isFinite(t01) ? t01 : 0);
  const ease = EASINGS[shot.ease ?? 'inOutSine'] ?? EASINGS.inOutSine;
  const te = clamp01(ease(tn));
  const { n, times, out } = c;

  if (n === 1) {
    out.position.copy(c.posCurve.points[0]);
    out.target.copy(c.lookCurve.points[0]);
    out.fov = c.fov[0];
    out.focus = c.focus[0];
    out.roll = (c.roll[0] * Math.PI) / 180;
    out.u = 0;
    out.progress = tn;
    return out;
  }

  // Find the key segment for the (eased) time, then evaluate the spline inside that segment.
  let i = 0;
  while (i < n - 2 && te > times[i + 1]) i++;
  const span = Math.max(1e-6, times[i + 1] - times[i]);
  const s = clamp01((te - times[i]) / span);
  const u = (i + s) / (n - 1);

  c.posCurve.getPoint(u, out.position);
  c.lookCurve.getPoint(u, out.target);

  const blend = smoothstep01(s);
  out.fov = c.fov[i] + (c.fov[i + 1] - c.fov[i]) * blend;
  out.focus = c.focus[i] + (c.focus[i + 1] - c.focus[i]) * blend;
  out.roll = ((c.roll[i] + (c.roll[i + 1] - c.roll[i]) * blend) * Math.PI) / 180;
  out.u = u;
  out.progress = tn;
  return out;
}
