/**
 * Shared procedural WebAudio DSP helpers for OVERCLOCK.
 * Zero external audio assets; deterministic buffers for consistent sound across reloads.
 */

/**
 * Deterministic PRNG (Mulberry32).
 * @param {number} seed
 * @returns {() => number}
 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Clamp a value to [min, max].
 * @param {number} v
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Convert MIDI note number to frequency in Hz.
 * @param {number} midi
 * @returns {number}
 */
export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Generate a reusable noise AudioBuffer ('white', 'pink', or 'brown').
 * Pink uses Paul Kellet's 7-pole approximation for warm airflow/fans/hats.
 * @param {BaseAudioContext} ctx
 * @param {number} [seconds=2.0]
 * @param {'white'|'pink'|'brown'} [type='white']
 * @param {number} [seed=1337]
 * @returns {AudioBuffer}
 */
export function createNoiseBuffer(ctx, seconds = 2.0, type = 'white', seed = 1337) {
  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.floor(sr * seconds));
  const buffer = ctx.createBuffer(1, len, sr);
  const out = buffer.getChannelData(0);
  const rand = seededRandom(seed);

  if (type === 'white') {
    for (let i = 0; i < len; i++) {
      out[i] = rand() * 2 - 1;
    }
    return buffer;
  }

  if (type === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = rand() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      out[i] = clamp(last * 3.2, -1, 1);
    }
    return buffer;
  }

  // Pink noise (Paul Kellet)
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    out[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }
  const norm = peak > 0 ? 0.92 / peak : 1;
  for (let i = 0; i < len; i++) out[i] *= norm;

  // Short crossfade at loop seam to prevent clicks
  const fade = Math.min(512, Math.floor(len * 0.02));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const tailIdx = len - fade + i;
    const mixed = out[tailIdx] * (1 - t) + out[i] * t;
    out[i] = mixed;
    out[tailIdx] = mixed;
  }
  return buffer;
}

/**
 * Generate a stereo synthetic impulse response modeling a brushed-aluminum GPU shroud:
 * crisp early metallic reflections followed by a dark, damped exponential tail.
 * @param {BaseAudioContext} ctx
 * @param {{ duration?: number, decay?: number, dampHz?: number, preDelay?: number, seed?: number }} [opts]
 * @returns {AudioBuffer}
 */
export function createImpulseResponse(ctx, opts = {}) {
  const duration = opts.duration ?? 2.0;
  const decay = opts.decay ?? 2.9;
  const dampHz = opts.dampHz ?? 3400;
  const preDelay = opts.preDelay ?? 0.011;
  const seed = opts.seed ?? 42071;

  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.floor(sr * duration));
  const preSamples = Math.floor(sr * preDelay);
  const buffer = ctx.createBuffer(2, len, sr);
  const rand = seededRandom(seed);

  // One-pole lowpass coefficient for progressive HF damping in tail
  const alpha = clamp(Math.exp((-2 * Math.PI * dampHz) / sr), 0.1, 0.995);

  // Discrete early reflection taps (seconds, left gain, right gain)
  const earlyTaps = [
    [0.012, 0.55, 0.22],
    [0.019, 0.20, 0.52],
    [0.029, 0.42, 0.30],
    [0.041, 0.26, 0.44],
    [0.058, 0.30, 0.24],
    [0.079, 0.18, 0.28],
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = preSamples; i < len; i++) {
      const t = (i - preSamples) / (len - preSamples);
      const env = Math.pow(1 - t, decay) * Math.min(1, (i - preSamples) / (sr * 0.018));
      const white = rand() * 2 - 1;
      lp = lp * (1 - alpha * (0.25 + 0.75 * t)) + white * (alpha * (0.25 + 0.75 * t));
      data[i] = lp * env * 0.58;
    }

    for (let k = 0; k < earlyTaps.length; k++) {
      const [tapSec, gL, gR] = earlyTaps[k];
      const idx = Math.floor(tapSec * sr);
      if (idx >= 0 && idx < len - 3) {
        const g = (ch === 0 ? gL : gR) * (0.9 + rand() * 0.2);
        data[idx] += g * 0.45;
        data[idx + 1] -= g * 0.18;
      }
    }
  }

  return buffer;
}

/**
 * Create a smooth soft-clip saturation curve (tanh-based) for WaveShaperNode.
 * @param {number} [drive=1.6]
 * @param {number} [samples=512]
 * @returns {Float32Array}
 */
export function createSoftClipCurve(drive = 1.6, samples = 512) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

/**
 * Smoothly schedule a gain node's safe disconnect/stop without throwing.
 * @param {AudioNode | null | undefined} node
 */
export function safeDisconnect(node) {
  if (!node) return;
  try {
    node.disconnect();
  } catch {
    // ignore already disconnected
  }
}

/**
 * Safely stop an AudioScheduledSourceNode.
 * @param {AudioScheduledSourceNode | null | undefined} node
 * @param {number} [when]
 */
export function safeStop(node, when) {
  if (!node) return;
  try {
    if (when !== undefined) node.stop(when);
    else node.stop();
  } catch {
    // ignore already stopped / not started
  }
}
