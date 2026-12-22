/**
 * WebAudio sound effects, dynamic GPU fan/coil-whine ambience and the game's mixer.
 * Initializes lazily on first user gesture. Synthesized by default; any sound listed in
 * public/assets/audio/manifest.json is played from its file instead (src/audio/samples.js).
 *
 * Mixer (docs/AUDIO_DIRECTION.md, docs/AUDIO_ASSETS.md):
 *   verbs / pickups / critical  -> sfxBus -> soft saturation ─────────────────┐
 *   fan, whine                  -> ambienceBus ──────────────────────────────┤
 *   spatial emitters (fan, coil, bugs, packets) -> spatialBus (ambience vol) ┤
 *   music.js                    -> musicBus -> musicLP (pause) -> musicDuck ─┼-> compressor -> master -> out
 *   UI, comms blip              -> uiBus ────────────────────────────────────┤
 *   any voice                   -> reverbSend -> HPF -> chassis IR ──────────┘
 * Volumes (master/music/sfx/ambience/ui, 0..1) persist in localStorage `overclock_audio_v1`.
 * Music ducks under narrator lines (-4 dB), throttle (-3 dB) and pause (-6 dB + 800 Hz low-pass).
 * One-shots are voice-limited per category (oldest wins, new voice dropped) and pitch-varied ±3 %.
 *
 * Backward compatible with existing gameplay calls, plus additive getters
 * (getContext, getMusicDestination, getSpatialDestination) for music.js / spatial.js.
 */

import {
  clamp,
  createImpulseResponse,
  createNoiseBuffer,
  createSoftClipCurve,
  safeDisconnect,
  safeStop,
} from './dsp.js';

const MUTE_KEY = 'overclock_muted_v1';
const VOL_KEY = 'overclock_audio_v1';

/** @typedef {{ master: number, music: number, sfx: number, ambience: number, ui: number }} Volumes */
export const DEFAULT_VOLUMES = { master: 1, music: 0.8, sfx: 1, ambience: 0.9, ui: 0.8, voice: 1 };

/** @returns {Volumes} */
export function loadVolumes() {
  const v = { ...DEFAULT_VOLUMES };
  try {
    const p = JSON.parse(localStorage.getItem(VOL_KEY) || 'null');
    for (const k of Object.keys(v)) if (typeof p?.[k] === 'number') v[k] = Math.max(0, Math.min(1, p[k]));
  } catch {
    /* defaults */
  }
  return v;
}

// voice limits per category (simultaneous one-shots) — critical cues are never starved by spam
const VOICE_LIMIT = { verb: 6, pickup: 4, critical: 4, ui: 3, step: 2 };
const VOICE_LEN = { verb: 0.35, pickup: 0.45, critical: 0.6, ui: 0.2, step: 0.12 };

/**
 * Create the audio controller.
 * @returns {ReturnType<typeof createAudioController>}
 */
export function createAudio() {
  return createAudioController();
}

function createAudioController() {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {GainNode | null} */
  let master = null;
  /** @type {DynamicsCompressorNode | null} */
  let compressor = null;
  /** @type {GainNode | null} */
  let sfxBus = null;
  /** @type {GainNode | null} */
  let reverbSend = null;
  /** @type {GainNode | null} */
  let musicBus = null;
  /** @type {GainNode | null} */
  let spatialBus = null;
  /** @type {WaveShaperNode | null} */
  let saturator = null;
  /** @type {ConvolverNode | null} */
  let convolver = null;
  /** @type {GainNode | null} */
  let ambienceBus = null;
  /** @type {GainNode | null} */
  let uiBus = null;
  let dialogueBus = null; // spoken dialogue (src/audio/voice.js); ducks music and ambience while a line plays
  let voiceActive = false;
  /** @type {GainNode | null} */
  let musicDuck = null;
  /** @type {BiquadFilterNode | null} */
  let musicLP = null;
  /** @type {AudioNode | null} where playTone/playNoise route (switched per category) */
  let voiceDest = null;
  /** pitch multiplier for the one-shot being built (variation) */
  let voiceJitter = 1;
  let vol = loadVolumes();
  /** @type {Record<string, number>} active music duck amounts in dB, by source */
  const ducks = {};
  let paused = false;
  /** @type {Record<string, number[]>} end times of live one-shots per category */
  const liveVoices = { verb: [], pickup: [], critical: [], ui: [], step: [] };
  /** @type {null | { has: (id: string) => boolean, play: (id: string, dest: AudioNode, opts?: any) => boolean }} */
  let samples = null;

  // Ambience nodes
  /** @type {GainNode | null} */
  let fanGain = null;
  /** @type {BiquadFilterNode | null} */
  let fanFilter = null;
  /** @type {OscillatorNode | null} */
  let fanOsc = null;
  /** @type {OscillatorNode | null} */
  let fanSubOsc = null;
  /** @type {OscillatorNode | null} */
  let whineOsc = null;
  /** @type {OscillatorNode | null} */
  let whineOsc2 = null;
  /** @type {GainNode | null} */
  let whineGain = null;

  // Reusable noise buffers
  /** @type {AudioBuffer | null} */
  let whiteNoise = null;
  /** @type {AudioBuffer | null} */
  let pinkNoise = null;
  /** @type {AudioBuffer | null} */
  let brownNoise = null;

  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }

  let alarmTimer = 0;
  let pitchScale = 1;
  let ambienceStarted = false;
  let worldAudible = true; // review B, 7
  // Zone beds + detail one-shots (milestone 8): each zone gets its own room tone under the shared fan/whine bed.
  let zoneId = 'intake';
  let zoneBed = null;
  let zoneDetailTimer = 2;
  let heatTickTimer = 3;
  let lullStart = 0;
  let lullEnd = 0;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return true;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    ctx = new AudioCtx();

    // Master output gain (handles mute cleanly with short ramp)
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.50 * vol.master;

    // Master bus compressor for transient glue and peak safety
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 2;
    compressor.ratio.value = 20.0;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.08;

    // Subtle analog saturation on SFX bus (light drive for punch)
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.85;
    saturator = ctx.createWaveShaper();
    saturator.curve = createSoftClipCurve(1.45, 512);
    saturator.oversample = 'none';

    // Subtle convolution reverb from synthetic brushed-aluminum chassis IR
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.24;
    const revHP = ctx.createBiquadFilter();
    revHP.type = 'highpass';
    revHP.frequency.value = 260;
    convolver = ctx.createConvolver();
    convolver.buffer = createImpulseResponse(ctx, {
      duration: 1.55,
      decay: 3.3,
      dampHz: 3200,
      preDelay: 0.009,
      seed: 10913,
    });
    const revWet = ctx.createGain();
    revWet.gain.value = 0.26;

    // Dedicated additive buses for music.js and spatial.js (share master mute + compressor)
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.50 * vol.music;
    musicLP = ctx.createBiquadFilter();
    musicLP.type = 'lowpass';
    musicLP.frequency.value = 20000;
    musicLP.Q.value = 0.5;
    musicDuck = ctx.createGain();
    musicDuck.gain.value = 1;
    spatialBus = ctx.createGain();
    spatialBus.gain.value = 0.78 * vol.ambience;
    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = vol.ambience;
    uiBus = ctx.createGain();
    uiBus.gain.value = 0.9 * vol.ui;
    dialogueBus = ctx.createGain();
    dialogueBus.gain.value = 1.15 * vol.voice;
    sfxBus.gain.value = 0.85 * vol.sfx;
    voiceDest = sfxBus;
    const spatialVerb = ctx.createGain();
    spatialVerb.gain.value = 0.18;

    sfxBus.connect(saturator);
    saturator.connect(compressor);

    reverbSend.connect(revHP);
    revHP.connect(convolver);
    convolver.connect(revWet);
    revWet.connect(compressor);

    musicBus.connect(musicLP);
    musicLP.connect(musicDuck);
    musicDuck.connect(compressor);
    ambienceBus.connect(compressor);
    uiBus.connect(compressor);
    dialogueBus.connect(compressor);
    spatialBus.connect(compressor);
    spatialBus.connect(spatialVerb);
    spatialVerb.connect(revHP);

    compressor.connect(master);
    master.connect(ctx.destination);

    // Reusable deterministic noise buffers
    whiteNoise = createNoiseBuffer(ctx, 1.5, 'white', 3301);
    pinkNoise = createNoiseBuffer(ctx, 2.0, 'pink', 6619);
    brownNoise = createNoiseBuffer(ctx, 2.0, 'brown', 9907);

    startFanAmbience();
    import('./samples.js')
      .then((m) => m.loadSamples(ctx))
      .then((lib) => {
        samples = lib;
      })
      .catch(() => {});
    return true;
  }

  // ---------------- mixer ----------------
  function ramp(param, value, tc = 0.05) {
    if (!ctx || !param) return;
    param.setTargetAtTime(value, ctx.currentTime, tc);
  }

  function applyVolumes() {
    if (!ctx) return;
    ramp(master?.gain, muted ? 0 : 0.5 * vol.master, 0.03);
    ramp(musicBus?.gain, 0.5 * vol.music);
    ramp(sfxBus?.gain, 0.85 * vol.sfx);
    const ambK = (paused ? 0.3 : 1) * (voiceActive ? 0.6 : 1); // ambience dips ~4.4 dB under dialogue
    ramp(ambienceBus?.gain, vol.ambience * ambK, 0.12);
    // world sources (bugs, leaks, fans) go silent outside play: BOM screen, reveal, share card, photo mode, pause
    ramp(spatialBus?.gain, worldAudible && !paused ? 0.78 * vol.ambience * ambK : 0, 0.12);
    ramp(uiBus?.gain, 0.9 * vol.ui);
    ramp(dialogueBus?.gain, 1.15 * vol.voice);
  }

  /** @param {Partial<Volumes>} next */
  function setVolumes(next) {
    for (const k of Object.keys(vol)) if (typeof next?.[k] === 'number') vol[k] = Math.max(0, Math.min(1, next[k]));
    try {
      localStorage.setItem(VOL_KEY, JSON.stringify(vol));
    } catch {
      /* ignore */
    }
    applyVolumes();
  }

  function getVolumes() {
    return { ...vol };
  }

  function applyDucks() {
    if (!ctx || !musicDuck) return;
    let db = 0;
    for (const v of Object.values(ducks)) db += v;
    ramp(musicDuck.gain, Math.pow(10, Math.max(-24, db) / 20), 0.08);
  }

  /**
   * Duck the music bus by `db` (negative) for the named source; `holdSec` > 0 releases it automatically.
   * @param {string} key @param {number} db @param {number} [holdSec]
   */
  function duck(key, db, holdSec = 0) {
    ducks[key] = db;
    applyDucks();
    if (holdSec > 0) {
      clearTimeout(duck['_t_' + key]);
      duck['_t_' + key] = setTimeout(() => unduck(key), holdSec * 1000);
    }
  }

  /** Dialogue line started / ended: music −8 dB and ambience dip while someone speaks. */
  function setVoiceActive(on) {
    voiceActive = Boolean(on);
    if (voiceActive) duck('voice', -8);
    else unduck('voice');
    applyVolumes();
  }

  function unduck(key) {
    if (!(key in ducks)) return;
    delete ducks[key];
    applyDucks();
  }

  /** Review B, 7: bug skitter kept playing over the BOM screen, the share card and photo mode. */
  function setWorldAudible(on) {
    worldAudible = Boolean(on);
    applyVolumes();
  }

  /** Pause: music low-passed to 800 Hz and ducked 6 dB, ambience to 30 %, world sources off; resume restores. */
  function setPaused(on) {
    paused = Boolean(on);
    if (!ctx) return;
    ramp(musicLP?.frequency, paused ? 800 : 20000, 0.05);
    if (paused) duck('pause', -6);
    else unduck('pause');
    applyVolumes();
  }

  /** Run `fn` as one voice of `cat` (dropped when the category is full) with ±`vary` pitch variation. */
  function voice(cat, fn, vary = 0.03, dest = null) {
    return (...args) => {
      if (!ensureContext() || !ctx || muted) return;
      const now = ctx.currentTime;
      const list = liveVoices[cat];
      for (let i = list.length - 1; i >= 0; i--) if (list[i] <= now) list.splice(i, 1);
      if (list.length >= VOICE_LIMIT[cat]) return;
      list.push(now + VOICE_LEN[cat]);
      const prevDest = voiceDest;
      voiceDest = dest || sfxBus;
      voiceJitter = 1 + (Math.random() * 2 - 1) * vary;
      try {
        fn(...args);
      } finally {
        voiceJitter = 1;
        voiceDest = prevDest;
      }
    };
  }

  /** Sample override: if a file for `id` is loaded, play it and skip the synthesized version. */
  function sampleOr(id, cat, synth, vary = 0.03, dest = null, surfaceArg = -1) {
    const synthVoice = voice(cat, synth, vary, dest);
    return (...args) => {
      if (samples?.has(id) && ensureContext() && ctx && !muted) {
        const d = dest || sfxBus;
        // round U: a recorded step or landing is pitched by the surface it lands on (aluminium rings higher, the
        // board sounds duller), so the per-surface footsteps survive when samples replace the synth
        const surf = surfaceArg >= 0 ? SURFACE_DETUNE[args[surfaceArg]] ?? 0 : 0;
        if (d && samples.play(id, d, { detune: surf + (Math.random() * 2 - 1) * vary * 1200 })) return;
      }
      synthVoice(...args);
    };
  }
  const SURFACE_DETUNE = { alu: 120, pcb: -260, silicon: 320 };

  function startFanAmbience() {
    if (!ctx || !sfxBus || !pinkNoise || !brownNoise || ambienceStarted) return;
    ambienceStarted = true;

    // Airflow bed (pink noise shaped by sweeping bandpass)
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = pinkNoise;
    airSrc.loop = true;

    fanFilter = ctx.createBiquadFilter();
    fanFilter.type = 'bandpass';
    fanFilter.frequency.value = 180;
    fanFilter.Q.value = 0.95;

    // Low chassis rumble (brown noise)
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = brownNoise;
    rumbleSrc.loop = true;
    const rumbleLP = ctx.createBiquadFilter();
    rumbleLP.type = 'lowpass';
    rumbleLP.frequency.value = 135;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.28;

    fanGain = ctx.createGain();
    fanGain.gain.value = 0.04;

    // Dual-oscillator brushless motor hum
    fanOsc = ctx.createOscillator();
    fanOsc.type = 'triangle';
    fanOsc.frequency.value = 64;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.06;

    fanSubOsc = ctx.createOscillator();
    fanSubOsc.type = 'sine';
    fanSubOsc.frequency.value = 32;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.08;

    // Dual-harmonic electrical coil whine rising with GPU heat
    whineOsc = ctx.createOscillator();
    whineOsc.type = 'sine';
    whineOsc.frequency.value = 1150;
    whineOsc2 = ctx.createOscillator();
    whineOsc2.type = 'triangle';
    whineOsc2.frequency.value = 2300;
    const whine2Gain = ctx.createGain();
    whine2Gain.gain.value = 0.22;

    whineGain = ctx.createGain();
    whineGain.gain.value = 0.0;

    airSrc.connect(fanFilter);
    fanFilter.connect(fanGain);
    rumbleSrc.connect(rumbleLP);
    rumbleLP.connect(rumbleGain);
    rumbleGain.connect(fanGain);
    fanOsc.connect(oscGain);
    oscGain.connect(fanGain);
    fanSubOsc.connect(subGain);
    subGain.connect(fanGain);
    fanGain.connect(ambienceBus || sfxBus);

    whineOsc.connect(whineGain);
    whineOsc2.connect(whine2Gain);
    whine2Gain.connect(whineGain);
    whineGain.connect(ambienceBus || sfxBus);

    airSrc.start();
    rumbleSrc.start();
    fanOsc.start();
    fanSubOsc.start();
    whineOsc.start();
    whineOsc2.start();
    buildZoneBed();
  }

  function bufSource(buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  }

  /** Continuous room tone for the current zone, faded in under the fan bed. */
  function buildZoneBed() {
    if (!ctx || !ambienceStarted || !pinkNoise || !brownNoise) return;
    const out = ambienceBus || sfxBus;
    if (!out) return;
    if (zoneBed) {
      const old = zoneBed;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      setTimeout(() => {
        for (const n of old.nodes) {
          try { n.stop?.(); } catch { /* already stopped */ }
          try { n.disconnect(); } catch { /* ignore */ }
        }
        try { old.gain.disconnect(); } catch { /* ignore */ }
      }, 3000);
      zoneBed = null;
    }
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(out);
    const nodes = [];
    const add = (...n) => nodes.push(...n);
    if (zoneId === 'board') {
      // VRM buzz: a 100 Hz sawtooth band-passed into a dry, electrical hum, plus a faint inductor sing.
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 100;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;
      bp.Q.value = 2.4;
      const og = ctx.createGain();
      og.gain.value = 0.045;
      o.connect(bp); bp.connect(og); og.connect(g);
      const sing = ctx.createOscillator();
      sing.type = 'sine';
      sing.frequency.value = 7350;
      const sg = ctx.createGain();
      sg.gain.value = 0.0045;
      sing.connect(sg); sg.connect(g);
      const air = bufSource(brownNoise);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const ag = ctx.createGain();
      ag.gain.value = 0.18;
      air.connect(lp); lp.connect(ag); ag.connect(g);
      o.start(); sing.start(); air.start();
      add(o, bp, og, sing, sg, air, lp, ag);
    } else if (zoneId === 'finale') {
      // Die-level drone: two detuned low sines beating slowly, an octave above, and pressure noise.
      for (const [f, a] of [[41, 0.11], [41.6, 0.09], [82.4, 0.035]]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = a;
        o.connect(og); og.connect(g);
        o.start();
        add(o, og);
      }
      const press = bufSource(brownNoise);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 90;
      const pg = ctx.createGain();
      pg.gain.value = 0.35;
      press.connect(lp); lp.connect(pg); pg.connect(g);
      press.start();
      add(press, lp, pg);
    } else {
      // INTAKE: slow airflow gusts, a low-passed pink noise whose level breathes with a very slow LFO.
      const air = bufSource(pinkNoise);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 560;
      const ag = ctx.createGain();
      ag.gain.value = 0.06;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const depth = ctx.createGain();
      depth.gain.value = 0.045;
      lfo.connect(depth); depth.connect(ag.gain);
      air.connect(lp); lp.connect(ag); ag.connect(g);
      air.start(); lfo.start();
      add(air, lp, ag, lfo, depth);
    }
    zoneBed = { gain: g, nodes };
  }

  /** @param {string} id zone id ('intake' | 'board' | 'finale') */
  function setAmbienceZone(id) {
    const next = id === 'board' || id === 'finale' ? id : 'intake';
    if (next === zoneId && zoneBed) return;
    zoneId = next;
    zoneDetailTimer = 1.5 + Math.random() * 2;
    buildZoneBed();
  }

  /** Fan spin-down after a set piece: ambience drops, then climbs back over `seconds`. */
  function ambienceLull(seconds = 7) {
    if (!ctx) return;
    lullStart = ctx.currentTime;
    lullEnd = lullStart + Math.max(1, seconds);
  }

  function lullFactor(now) {
    if (now >= lullEnd) return 1;
    const k = (now - lullStart) / (lullEnd - lullStart);
    return k < 0.55 ? 0.3 : 0.3 + 0.7 * ((k - 0.55) / 0.45);
  }

  /** One filtered noise grain on the ambience bus (ticks, crackle, rattles). */
  function grain(delay, { dur = 0.006, freq = 4000, q = 1.2, type = 'bandpass', gain = 0.05, pan = 0 } = {}) {
    const out = ambienceBus || sfxBus;
    if (!ctx || !whiteNoise || !out || muted) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      last = p;
    }
    src.connect(f); f.connect(g); last.connect(out);
    src.start(t, Math.random() * 1.2, dur + 0.02);
  }

  /** Metallic thermal-expansion tick: heatsink fins and solder settling as the die heats. */
  function heatTink(pan) {
    const out = ambienceBus || sfxBus;
    if (!ctx || !out || muted) return;
    const t = ctx.currentTime;
    const f = 2700 + Math.random() * 1600;
    for (const [mul, amp] of [[1, 0.03], [2.76, 0.012]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      let last = g;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p);
        last = p;
      }
      o.connect(g); last.connect(out);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  function zoneDetails(dt, heatNorm) {
    zoneDetailTimer -= dt;
    const pan = () => Math.random() * 1.6 - 0.8;
    if (zoneDetailTimer <= 0) {
      if (zoneId === 'board') {
        if (Math.random() < 0.18) {
          // relay: two clicks a few ms apart
          const p = pan();
          grain(0, { dur: 0.008, freq: 2200, q: 0.9, gain: 0.07, pan: p });
          grain(0.011, { dur: 0.006, freq: 3100, q: 0.9, gain: 0.05, pan: p });
        } else {
          grain(0, { dur: 0.004, freq: 3800 + Math.random() * 2400, q: 1.6, gain: 0.04 + heatNorm * 0.03, pan: pan() });
        }
        zoneDetailTimer = 0.7 + Math.random() * 2.4 * (1 - heatNorm * 0.5);
      } else if (zoneId === 'finale') {
        const n = 3 + Math.floor(Math.random() * (4 + heatNorm * 8));
        const p = pan();
        for (let i = 0; i < n; i++) {
          grain(Math.random() * 0.35, { dur: 0.003 + Math.random() * 0.004, freq: 1800 + Math.random() * 5000, q: 0.8, gain: 0.02 + heatNorm * 0.035, pan: p + (Math.random() - 0.5) * 0.3 });
        }
        zoneDetailTimer = 1.0 + Math.random() * 3.2 * (1 - heatNorm * 0.65);
      } else {
        // dust rattling in the fan shroud
        const p = pan();
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) grain(i * (0.03 + Math.random() * 0.03), { dur: 0.005, freq: 1600 + Math.random() * 900, q: 2, gain: 0.025, pan: p });
        zoneDetailTimer = 4 + Math.random() * 6;
      }
    }
    if (heatNorm > 0.4) {
      heatTickTimer -= dt;
      if (heatTickTimer <= 0) {
        heatTink(pan());
        heatTickTimer = (5.5 - heatNorm * 4.2) * (0.6 + Math.random() * 0.8);
      }
    } else {
      heatTickTimer = 2 + Math.random() * 2;
    }
  }

  function unlock() {
    ensureContext();
  }

  /**
   * @param {boolean} nextMuted
   */
  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.50 * vol.master, ctx.currentTime, 0.03);
    }
  }

  function isMuted() {
    return muted;
  }

  /**
   * Update continuous fan hum, high thermal coil whine, throttle detuning, and thermal alarm.
   * @param {number} tempC Current GPU temperature in Celsius
   * @param {number} dt Frame delta seconds
   * @param {boolean} active Whether gameplay is active
   */
  function updateAmbience(tempC, dt, active) {
    const throttled = tempC >= 90;
    pitchScale = throttled ? 0.78 : 1.0;
    if (throttled && active) {
      if (!('throttle' in ducks)) duck('throttle', -3);
    } else if ('throttle' in ducks) unduck('throttle');

    if (!ctx || !fanGain || !fanFilter || !fanOsc || !fanSubOsc || !whineOsc || !whineOsc2 || !whineGain) {
      return;
    }
    const now = ctx.currentTime;
    const heatNorm = clamp((tempC - 45) / 55, 0, 1);

    const lull = lullFactor(now);
    const targetGain = (active ? 0.038 + heatNorm * 0.14 : 0.014) * lull;
    if (zoneBed) zoneBed.gain.gain.setTargetAtTime((active ? 1 + heatNorm * 0.45 : 0.3) * (0.5 + 0.5 * lull), now, 0.4);
    if (active) zoneDetails(dt, heatNorm);
    fanGain.gain.setTargetAtTime(targetGain, now, 0.12);
    fanFilter.frequency.setTargetAtTime((160 + heatNorm * 680) * pitchScale, now, 0.15);
    fanOsc.frequency.setTargetAtTime((62 + heatNorm * 92) * pitchScale, now, 0.15);
    fanSubOsc.frequency.setTargetAtTime((31 + heatNorm * 46) * pitchScale, now, 0.15);

    const whineTarget = active ? Math.pow(heatNorm, 1.85) * 0.028 : 0;
    whineGain.gain.setTargetAtTime(whineTarget, now, 0.15);
    const whineHz = (960 + heatNorm * 2400) * pitchScale;
    whineOsc.frequency.setTargetAtTime(whineHz, now, 0.15);
    whineOsc2.frequency.setTargetAtTime(whineHz * 2.004, now, 0.15);

    if (active && tempC >= 85) {
      const interval = tempC >= 92 ? 0.34 : 0.65;
      alarmTimer -= dt;
      if (alarmTimer <= 0) {
        alarmTimer = interval;
        playAlarmBeep(throttled);
      }
    } else {
      alarmTimer = 0;
    }
  }

  function routeVoice(node, wet = 0) {
    const dest = voiceDest || sfxBus;
    if (!dest) return;
    node.connect(dest);
    if (wet > 0 && reverbSend && ctx) {
      const send = ctx.createGain();
      send.gain.value = wet;
      node.connect(send);
      send.connect(reverbSend);
    }
  }

  function playTone(
    freqStart,
    freqEnd,
    duration,
    type = 'sine',
    gainPeak = 0.22,
    delay = 0,
    wet = 0.08,
    attack = 0.004,
  ) {
    if (!ensureContext() || !ctx || !sfxBus || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    const ps = pitchScale * voiceJitter;
    osc.frequency.setValueAtTime(Math.max(20, freqStart * ps), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * ps), t + duration);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(g);
    routeVoice(g, wet);
    osc.start(t);
    osc.stop(t + duration + 0.025);
  }

  function playNoise(
    freqStart,
    freqEnd,
    filterType,
    duration,
    gainPeak = 0.24,
    q = 1.4,
    delay = 0,
    wet = 0.1,
    usePink = false,
  ) {
    const buf = usePink ? pinkNoise : whiteNoise;
    if (!ensureContext() || !ctx || !sfxBus || !buf || muted) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    const ps = pitchScale * voiceJitter;
    filter.frequency.setValueAtTime(Math.max(40, freqStart * ps), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * ps), t + duration);
    filter.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    routeVoice(g, wet);
    src.start(t, Math.random() * 0.4, duration + 0.025);
  }

  function playClick(freq = 2800, gainPeak = 0.14, delay = 0) {
    playNoise(freq, freq * 0.65, 'bandpass', 0.018, gainPeak, 2.8, delay, 0.06);
  }

  function playJump() {
    // Crisp servo click + tight chassis thump + airy lift
    playClick(2600, 0.1, 0);
    playTone(135, 72, 0.065, 'sine', 0.14, 0, 0.04, 0.002);
    playTone(230, 540, 0.105, 'triangle', 0.19, 0, 0.1, 0.005);
    playNoise(1100, 2800, 'bandpass', 0.075, 0.08, 1.8, 0.004, 0.08, true);
  }

  function playDoubleJump() {
    // Capacitor discharge chirp + dual-harmonic upward lift
    playClick(4200, 0.12, 0);
    playTone(380, 820, 0.095, 'sine', 0.2, 0, 0.16, 0.003);
    playTone(570, 1180, 0.115, 'triangle', 0.13, 0.022, 0.22, 0.004);
    playNoise(2400, 5200, 'highpass', 0.09, 0.09, 1.2, 0, 0.18);
  }

  function playWallJump() {
    // Metallic aluminum tap + spring push-off
    playClick(3400, 0.18, 0);
    playTone(620, 290, 0.045, 'square', 0.075, 0, 0.22, 0.001);
    playTone(190, 480, 0.085, 'triangle', 0.17, 0.006, 0.12, 0.003);
    playTone(340, 740, 0.105, 'sine', 0.14, 0.012, 0.14, 0.004);
  }

  function playDash() {
    // Pressurized pneumatic whoosh + punchy sub transient + electronic zip
    playClick(3600, 0.14, 0);
    playNoise(2600, 320, 'bandpass', 0.19, 0.34, 1.0, 0, 0.22, true);
    playNoise(5200, 1200, 'highpass', 0.11, 0.16, 0.9, 0, 0.16);
    playTone(195, 62, 0.13, 'sine', 0.26, 0, 0.08, 0.002);
    playTone(840, 240, 0.09, 'sawtooth', 0.06, 0.005, 0.15, 0.002);
  }

  function playPound() {
    // Heavy sub slam + crunch transient + metallic rattle tail
    playClick(1600, 0.24, 0);
    playTone(145, 31, 0.28, 'sine', 0.44, 0, 0.14, 0.002);
    playTone(280, 58, 0.11, 'triangle', 0.24, 0, 0.12, 0.002);
    playNoise(520, 82, 'lowpass', 0.22, 0.32, 0.85, 0, 0.22, true);
    playNoise(2400, 900, 'bandpass', 0.14, 0.1, 3.2, 0.018, 0.28);
  }

  /** Rubber duck squeak: a buzzy reed tone that jumps up and wobbles down, twice (squeeze, release). */
  function playSqueak() {
    if (!ensureContext() || !ctx || !sfxBus || muted) return;
    const t0 = ctx.currentTime;
    for (const [d, f0, f1, f2, len, amp] of [[0, 820, 1650, 1240, 0.16, 0.16], [0.2, 760, 1380, 980, 0.13, 0.11]]) {
      const t = t0 + d;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.03);
      o.frequency.exponentialRampToValueAtTime(f2, t + len);
      const wob = ctx.createOscillator();
      wob.frequency.value = 38;
      const wobG = ctx.createGain();
      wobG.gain.value = 55;
      wob.connect(wobG);
      wobG.connect(o.frequency);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100;
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.012);
      g.gain.setTargetAtTime(0.0001, t + len * 0.6, 0.03);
      o.connect(bp);
      bp.connect(g);
      routeVoice(g, 0.12);
      o.start(t);
      wob.start(t);
      o.stop(t + len + 0.15);
      wob.stop(t + len + 0.15);
    }
  }

  function playToken() {
    // ±6% random pitch variation per DESIGN.md; glassy gold chime with shimmer
    const jitter = 1 + (Math.random() * 2 - 1) * 0.06;
    playClick(5200, 0.065, 0);
    playTone(880 * jitter, 892 * jitter, 0.12, 'sine', 0.17, 0, 0.32, 0.003);
    playTone(1318.5 * jitter, 1326 * jitter, 0.19, 'triangle', 0.16, 0.048, 0.38, 0.003);
    playTone(2637 * jitter, 2630 * jitter, 0.22, 'sine', 0.075, 0.055, 0.42, 0.004);
  }

  function playCooler() {
    // Liquid-nitrogen/coolant hiss + crisp frosty downward/upward shimmer
    playClick(4600, 0.09, 0);
    playNoise(5400, 880, 'highpass', 0.36, 0.25, 0.85, 0, 0.3, true);
    playNoise(2800, 620, 'bandpass', 0.28, 0.18, 1.4, 0.015, 0.28);
    playTone(587.3, 880, 0.16, 'sine', 0.11, 0.03, 0.32, 0.01);
    playTone(880, 1174.7, 0.22, 'triangle', 0.08, 0.07, 0.36, 0.01);
  }

  function playDischarge() {
    // Thermoelectric dump into a capacitor bank: rising capacitor whine, relay clack, settling hum
    playTone(1900, 9200, 0.36, 'sine', 0.07, 0, 0.18, 0.02);
    playTone(950, 4600, 0.36, 'triangle', 0.05, 0, 0.12, 0.02);
    playNoise(2600, 7800, 'bandpass', 0.34, 0.07, 3.2, 0, 0.2);
    playClick(3400, 0.2, 0.36);
    playTone(118, 96, 0.5, 'sine', 0.16, 0.37, 0.2, 0.01);
  }

  function playDischargeRefused() {
    // Two short low buzzes: not enough heat to give
    playTone(150, 146, 0.09, 'square', 0.06, 0, 0.05, 0.003);
    playTone(150, 146, 0.09, 'square', 0.06, 0.14, 0.05, 0.003);
  }

  function playLaunch() {
    // Spring sled release: heavy thunk + rising whoosh
    playClick(1800, 0.24, 0);
    playTone(92, 48, 0.22, 'sine', 0.3, 0, 0.12, 0.002);
    playNoise(600, 4200, 'bandpass', 0.55, 0.16, 0.9, 0.02, 0.3, true);
  }

  function playBreaker() {
    // Heavy breaker throw: metallic clunk, relay chatter, the fan winding down a step
    playClick(1500, 0.26, 0);
    playTone(70, 42, 0.3, 'sine', 0.32, 0, 0.16, 0.002);
    playNoise(900, 300, 'bandpass', 0.2, 0.14, 1.2, 0.01, 0.2);
    playClick(3100, 0.1, 0.07);
    playTone(420, 260, 0.6, 'sawtooth', 0.035, 0.08, 0.22, 0.05);
  }

  function playCheckpoint() {
    // Precision hardware lock chime (fifth + octave shimmer)
    playClick(3800, 0.08, 0);
    playTone(523.25, 523.25, 0.13, 'triangle', 0.15, 0, 0.28, 0.004);
    playTone(783.99, 783.99, 0.22, 'sine', 0.16, 0.07, 0.36, 0.004);
    playTone(1046.5, 1046.5, 0.28, 'sine', 0.08, 0.12, 0.4, 0.005);
  }

  function playHurt() {
    // Electric arc crunch + low drop + brief static crackle
    playNoise(1800, 260, 'bandpass', 0.18, 0.28, 1.1, 0, 0.18);
    playTone(185, 52, 0.23, 'sawtooth', 0.24, 0, 0.14, 0.002);
    playTone(112, 38, 0.19, 'sine', 0.24, 0, 0.08, 0.002);
    playClick(2900, 0.18, 0.015);
  }

  function playBitflip() {
    // Digital telemetry glitch stutter
    playTone(960, 210, 0.18, 'sawtooth', 0.13, 0, 0.18, 0.002);
    playTone(240, 1040, 0.18, 'square', 0.07, 0.035, 0.22, 0.002);
    playTone(1480, 320, 0.11, 'triangle', 0.09, 0.09, 0.24, 0.002);
    playClick(4800, 0.14, 0.02);
    playClick(3200, 0.11, 0.075);
  }

  function playStomp() {
    // Crisp fault crush + elastic bounce upward
    playClick(2400, 0.18, 0);
    playTone(125, 44, 0.12, 'sine', 0.29, 0, 0.1, 0.002);
    playNoise(1400, 380, 'bandpass', 0.08, 0.16, 1.6, 0, 0.12);
    playTone(260, 680, 0.13, 'triangle', 0.21, 0.018, 0.16, 0.004);
  }

  function playAlarmBeep(critical = false) {
    // Engineering-grade dual-harmonic warning chirp (clear, non-piercing)
    const f = critical ? 1480 : 1120;
    const g = critical ? 0.085 : 0.052;
    playTone(f, f * (critical ? 0.92 : 0.98), 0.07, 'triangle', g, 0, 0.1, 0.003);
    playTone(f * 1.5, f * 1.5, 0.055, 'sine', g * 0.35, 0.012, 0.14, 0.003);
  }

  // ---------------- footsteps, landings, UI (new in the audio milestone) ----------------
  // Surface character per zone: brushed aluminium (intake), solder-mask PCB (board), silicon/gold (finale).
  const SURFACE = {
    alu: { tick: 3400, body: 180, q: 3.0, ring: 0.06 },
    pcb: { tick: 2200, body: 120, q: 1.6, ring: 0.0 },
    silicon: { tick: 4600, body: 210, q: 4.2, ring: 0.09 },
  };

  /** One drone foot contact. @param {'alu'|'pcb'|'silicon'} surface @param {number} speedNorm 0..1 */
  function playFootstep(surface = 'pcb', speedNorm = 1) {
    const sp = SURFACE[surface] || SURFACE.pcb;
    const g = 0.035 + 0.035 * Math.max(0, Math.min(1, speedNorm));
    playNoise(sp.tick, sp.tick * 0.7, 'bandpass', 0.022, g, sp.q, 0, 0.05);
    playTone(sp.body, sp.body * 0.6, 0.045, 'sine', g * 0.9, 0, 0.02, 0.002);
    if (sp.ring > 0) playTone(sp.tick * 1.9, sp.tick * 1.88, 0.09, 'sine', g * sp.ring * 4, 0.004, 0.12, 0.002);
  }

  /** Landing thump scaled by impact speed (m/s, positive). */
  function playLand(impact = 8, surface = 'pcb') {
    const k = Math.max(0, Math.min(1, (impact - 3.5) / 20));
    const sp = SURFACE[surface] || SURFACE.pcb;
    playNoise(900, 160, 'lowpass', 0.09 + k * 0.08, 0.1 + k * 0.18, 0.9, 0, 0.14, true);
    playTone(sp.body * 0.8, 40, 0.1 + k * 0.08, 'sine', 0.12 + k * 0.2, 0, 0.1, 0.002);
    playNoise(sp.tick, sp.tick * 0.5, 'bandpass', 0.03, 0.05 + k * 0.06, sp.q, 0.004, 0.08);
  }

  /** Menu cursor move / confirm / back: quiet relay clicks (datasheet UI: synthesis is the intended voice). */
  function playUi(kind = 'move') {
    if (kind === 'confirm') {
      playClick(3100, 0.06, 0);
      playTone(660, 990, 0.06, 'triangle', 0.045, 0.012, 0.04, 0.002);
    } else if (kind === 'back') {
      playClick(2200, 0.05, 0);
      playTone(520, 390, 0.06, 'triangle', 0.035, 0.01, 0.04, 0.002);
    } else {
      playClick(4200, 0.035, 0);
    }
  }

  /** AGENT/7B comms ping (was inline in game.js); also ducks the music under the line. */
  function playComms(alert = false) {
    const f = alert ? 520 : 880;
    playTone(f, alert ? 390 : 1120, 0.11, alert ? 'sawtooth' : 'triangle', alert ? 0.032 : 0.022, 0, 0.06, 0.01);
    duck('narrator', -4, alert ? 2.4 : 1.6);
  }

  /** @returns {AudioContext | null} */
  function getContext() {
    ensureContext();
    return ctx;
  }

  /** @returns {AudioNode | null} Shared music bus routed through master compressor & mute. */
  function getMusicDestination() {
    ensureContext();
    return musicBus;
  }

  /** @returns {AudioNode | null} Shared spatial bus routed through master compressor, subtle IR reverb & mute. */
  function getSpatialDestination() {
    ensureContext();
    return spatialBus;
  }

  function dispose() {
    if (!ctx) return;
    ambienceStarted = false;
    safeStop(fanOsc);
    safeStop(fanSubOsc);
    safeStop(whineOsc);
    safeStop(whineOsc2);
    safeDisconnect(sfxBus);
    safeDisconnect(musicBus);
    safeDisconnect(spatialBus);
    safeDisconnect(saturator);
    safeDisconnect(convolver);
    safeDisconnect(compressor);
    safeDisconnect(master);
    ctx.close().catch(() => {});
    ctx = null;
  }

  return {
    unlock,
    setMuted,
    isMuted,
    updateAmbience,
    setAmbienceZone,
    ambienceLull,
    // one-shots: voice-limited per category, pitch-varied, replaceable by a sample with the same id
    playJump: sampleOr('jump', 'verb', playJump, 0.03),
    playDoubleJump: sampleOr('double-jump', 'verb', playDoubleJump, 0.03),
    playWallJump: sampleOr('wall-jump', 'verb', playWallJump, 0.03),
    playDash: sampleOr('dash', 'verb', playDash, 0.025),
    playPound: sampleOr('pound', 'verb', playPound, 0.02),
    playStomp: sampleOr('stomp', 'verb', playStomp, 0.04),
    playLand: sampleOr('land', 'verb', playLand, 0.04, null, 1),
    playFootstep: sampleOr('footstep', 'step', playFootstep, 0.06, null, 0),
    playToken: sampleOr('token', 'pickup', playToken, 0), // token already varies ±6 % itself
    playSqueak: sampleOr('squeak', 'pickup', playSqueak, 0.03),
    playCooler: sampleOr('cooler', 'pickup', playCooler, 0.02),
    playDischarge: sampleOr('discharge', 'pickup', playDischarge, 0.02),
    playDischargeRefused: sampleOr('discharge-refused', 'ui', playDischargeRefused, 0),
    playLaunch: sampleOr('launch', 'verb', playLaunch, 0.03),
    playBreaker: sampleOr('breaker', 'verb', playBreaker, 0.03),
    playCheckpoint: sampleOr('checkpoint', 'pickup', playCheckpoint, 0),
    playHurt: sampleOr('hurt', 'critical', playHurt, 0.03),
    playBitflip: sampleOr('bitflip', 'critical', playBitflip, 0.02),
    playAlarmBeep: voice('critical', playAlarmBeep, 0),
    playUi: (kind) => voice('ui', playUi, 0.02, uiBus)(kind),
    playComms: (alert) => voice('ui', playComms, 0, uiBus)(alert),
    setVoiceActive,
    setWorldAudible,
    /** Input node for spoken dialogue (null until the audio context exists). */
    getDialogueBus: () => dialogueBus,
    /** QA snapshot: context state, volumes, active ducks, live voices per category, music duck/LPF targets. */
    debugState() {
      const now = ctx?.currentTime ?? 0;
      const live = {};
      for (const [k, list] of Object.entries(liveVoices)) live[k] = list.filter((t) => t > now).length;
      return {
        context: ctx?.state ?? 'none',
        volumes: { ...vol },
        ducks: { ...ducks },
        paused,
        zone: zoneId,
        zoneBed: Boolean(zoneBed),
        lull: ctx ? +lullFactor(ctx.currentTime).toFixed(2) : 1,
        live,
        musicDuck: musicDuck ? +musicDuck.gain.value.toFixed(3) : null,
        musicLP: musicLP ? Math.round(musicLP.frequency.value) : null,
        samples: samples?.ids ?? [],
      };
    },
    // mixer
    setVolumes,
    getVolumes,
    setPaused,
    duck,
    unduck,
    getContext,
    getMusicDestination,
    getSpatialDestination,
    dispose,
  };
}
