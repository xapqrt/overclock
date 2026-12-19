/**
 * OVERCLOCK — central gameplay tuning.
 *
 * Every movement, camera-feel, input and heat constant lives here. Systems read these values at the moment they
 * use them (never copy them into module constants), so the dev tuning panel (`?tune=1`, src/ui/tuningPanel.js)
 * can change them while the game runs. Units are SI: metres, seconds, m/s, °C.
 *
 * Documented in docs/GAME_FEEL.md (table "Tuning keys"). Change values here, not in the systems.
 */

export const TUNING = {
  move: {
    walkSpeed: 8.8, // m/s
    sprintSpeed: 10.6, // m/s
    accelTime: 0.12, // s from 0 to max speed on the ground
    decelTime: 0.08, // s from max speed to 0 on the ground with no input
    airControl: 0.65, // fraction of ground acceleration available in the air
    airDecel: 4.0, // m/s² drag in the air with no input
    airOverspeedDecay: 45, // m/s² decay of air speed above run speed, applied with or without input (MOVEMENT_DESIGN.md)
  },
  jump: {
    velocity: 10.6, // m/s first jump (apex ≈ 2.3 m with apex hang)
    doubleHeightRatio: 0.85, // second jump height as a fraction of the first
    gravity: -24, // m/s² player gravity
    apexHangSpeed: 2.8, // |vy| below which apex hang applies while jump is held
    apexHangScale: 0.5, // gravity multiplier during apex hang
    fallGravityScale: 1.6, // gravity multiplier while falling
    terminalVelocity: 34, // m/s
    releaseCut: 0.4, // upward velocity kept when jump is released early
    coyoteTime: 0.1, // s
    bufferTime: 0.12, // s (jump, dash and pound presses are all buffered this long)
    airJumpCarry: 0.85, // horizontal speed kept by a redirected air jump
  },
  wallJump: {
    upSpeed: 10.2, // m/s
    outSpeed: 5.9, // m/s away from the wall (≈ 60° push)
    steerSpeed: 1.8, // m/s added along the stick direction
    lockTime: 0.15, // s of steering lock-out towards the wall
  },
  dash: {
    duration: 0.16, // s
    distance: 5.0, // m
    cooldown: 0.9, // s (Capacitor Dash upgrade multiplies by 0.65)
    hitstop: 3 / 60, // s
    fovKick: 8, // degrees, eases back over fovKickTime
    fovKickTime: 0.25, // s
    // Speed the dash leaves you with (m/s). 0 = keep full dash speed and skid to a stop, which is the shipped
    // behaviour: total travel from standstill ≈ 9.4 m (5 m dash + ~4.4 m skid). Set to walkSpeed (8.8) for a
    // crisp ~5.4 m dash. Needs a playtest before changing: some gaps may rely on the skid.
    exitSpeed: 0,
  },
  pound: {
    hangTime: 0.08, // s freeze in the air before the fall
    fallSpeed: 32, // m/s
    keepHorizontal: 0.25, // fraction of horizontal speed kept when the pound starts
    hitstop: 0.06, // s on impact
    reboundWindow: 0.2, // s after a pound landing in which a jump becomes a rebound jump (buffered presses count)
    reboundScale: 1.05, // rebound jump velocity × this (measured apex 1.26 × a normal jump, apex hang included)
  },
  stomp: {
    bounceSpeed: 9.5, // m/s upward after stomping an enemy
  },
  camera: {
    bobVertical: 0.025, // m at full walk speed
    bobLateral: 0.014, // m
    bobRate: 1.45, // phase per metre travelled
    strafeRoll: 0.022, // rad at full strafe
    landDipMax: 0.06, // m
    landDipPerSpeed: 0.0025, // m per m/s of fall speed
    landDipSpring: 220,
    landDipDamping: 24,
    sprintFovBoost: 2.5, // degrees while sprinting on the ground
    mouseScale: 0.0022, // rad per pixel at sensitivity 1.0
    pitchLimit: 1.48, // rad
  },
  shake: {
    pound: { amp: 0.12, time: 0.25 },
    stomp: { amp: 0.06, time: 0.2 },
    knockback: { amp: 0.1, time: 0.22 },
  },
  gamepad: {
    deadzone: 0.15, // radial, both sticks
    lookSpeed: 3.2, // rad/s at full right-stick deflection, sensitivity 1.0
    lookExponent: 2.0, // response curve: 1 = linear, 2 = fine control near centre
  },
  heat: {
    sprintRate: 2.2, // °C/s added while sprinting
    dashRate: 10.0, // °C/s added while dashing (≈ +1.6 °C per dash)
    heatsinkScale: 0.75, // Bigger Heatsink upgrade multiplies all heat gain
  },
};

/** Deep copy of the defaults, taken at module load, so the panel can reset. */
export const TUNING_DEFAULTS = JSON.parse(JSON.stringify(TUNING));

/** Apply a (partial) nested object onto TUNING, ignoring unknown keys and non-finite numbers. */
export function applyTuning(patch, target = TUNING) {
  if (!patch || typeof patch !== 'object') return;
  for (const k of Object.keys(patch)) {
    if (!(k in target)) continue;
    const v = patch[k];
    if (v && typeof v === 'object' && typeof target[k] === 'object') applyTuning(v, target[k]);
    else if (typeof v === 'number' && Number.isFinite(v) && typeof target[k] === 'number') target[k] = v;
  }
}

export function resetTuning() {
  applyTuning(TUNING_DEFAULTS);
}
