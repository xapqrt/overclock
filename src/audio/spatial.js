/**
 * 3D positional HRTF audio loops for OVERCLOCK hardware landmarks and entities.
 * Zero external files, zero ScriptProcessorNode.
 *
 * Kinds:
 *   'fan'    — blade-pass whoosh synced to rotation speed (param 0..1)
 *   'coil'   — capacitor / VRM inductor whine (param 0..1 load)
 *   'bug'    — digital-insect skitter clicks & chirps (param 0..1 activity)
 *   'packet' — high-speed data-packet zip along traces (param 0..1 rate)
 *
 * Usage:
 *   const src = createSpatialSource(audioCtx, 'fan', destination);
 *   src.setPosition(mesh.position);
 *   src.setParam(fanSpeedNorm);
 *   // each frame:
 *   updateListener(camera);
 *   // on level dispose:
 *   src.dispose();
 */

import { clamp, createNoiseBuffer, safeDisconnect, safeStop } from './dsp.js';

/** @type {AudioContext | null} */
let defaultAudioCtx = null;

/** @type {WeakMap<AudioContext, { pink: AudioBuffer, white: AudioBuffer }>} */
const bufferCache = new WeakMap();

function getBuffers(ctx) {
  let entry = bufferCache.get(ctx);
  if (!entry) {
    entry = {
      pink: createNoiseBuffer(ctx, 2.0, 'pink', 2401),
      white: createNoiseBuffer(ctx, 1.0, 'white', 8821),
    };
    bufferCache.set(ctx, entry);
  }
  return entry;
}

/**
 * Optionally set the default AudioContext used when calling updateListener(camera).
 * Automatically called whenever createSpatialSource(audioCtx, ...) runs.
 * @param {AudioContext} audioCtx
 */
export function setSpatialContext(audioCtx) {
  defaultAudioCtx = audioCtx;
}

/**
 * Sync the WebAudio listener position and orientation to a Three.js camera.
 * Uses the modern AudioParam API with legacy fallback for older Safari builds.
 * @param {{ position: {x:number,y:number,z:number}, quaternion?: any, matrixWorld?: { elements: ArrayLike<number> }, getWorldDirection?: Function, up?: {x:number,y:number,z:number} }} camera
 * @param {AudioContext} [audioCtx] Optional explicit context; otherwise uses context from createSpatialSource.
 */
export function updateListener(camera, audioCtx) {
  const ctx = audioCtx || defaultAudioCtx;
  if (!ctx || !camera) return;
  const listener = ctx.listener;
  if (!listener) return;

  const px = camera.position?.x ?? 0;
  const py = camera.position?.y ?? 0;
  const pz = camera.position?.z ?? 0;

  // Derive forward & up vectors without allocating Three objects
  let fx = 0;
  let fy = 0;
  let fz = -1;
  let ux = 0;
  let uy = 1;
  let uz = 0;

  const m = camera.matrixWorld?.elements;
  if (m && m.length >= 11) {
    // Three.js camera looks down local -Z; column 2 is +Z, column 1 is +Y
    ux = m[4];
    uy = m[5];
    uz = m[6];
    fx = -m[8];
    fy = -m[9];
    fz = -m[10];
  } else if (camera.quaternion) {
    // Rotate (0,0,-1) and (0,1,0) by quaternion {x,y,z,w}
    const { x, y, z, w } = camera.quaternion;
    const xx = x * x;
    const yy = y * y;
    const zz = z * z;
    const xy = x * y;
    const xz = x * z;
    const yz = y * z;
    const wx = w * x;
    const wy = w * y;
    const wz = w * z;
    fx = -2 * (xz + wy);
    fy = -2 * (yz - wx);
    fz = -(1 - 2 * (xx + yy));
    ux = 2 * (xy - wz);
    uy = 1 - 2 * (xx + zz);
    uz = 2 * (yz + wx);
  }

  const now = ctx.currentTime;
  if (listener.positionX) {
    listener.positionX.setTargetAtTime(px, now, 0.02);
    listener.positionY.setTargetAtTime(py, now, 0.02);
    listener.positionZ.setTargetAtTime(pz, now, 0.02);
    listener.forwardX.setTargetAtTime(fx, now, 0.02);
    listener.forwardY.setTargetAtTime(fy, now, 0.02);
    listener.forwardZ.setTargetAtTime(fz, now, 0.02);
    listener.upX.setTargetAtTime(ux, now, 0.02);
    listener.upY.setTargetAtTime(uy, now, 0.02);
    listener.upZ.setTargetAtTime(uz, now, 0.02);
  } else if (typeof listener.setPosition === 'function') {
    listener.setPosition(px, py, pz);
    listener.setOrientation(fx, fy, fz, ux, uy, uz);
  }
}

/**
 * Create a 3D HRTF positional loop/emitter.
 * @param {AudioContext} audioCtx
 * @param {'fan'|'coil'|'bug'|'packet'} kind
 * @param {AudioNode} [destination] Optional bus; defaults to audioCtx.destination
 * @returns {{ setPosition: (v3: {x:number,y:number,z:number}) => void, setParam: (x:number) => void, dispose: () => void }}
 */
export function createSpatialSource(audioCtx, kind, destination) {
  defaultAudioCtx = audioCtx;
  const ctx = audioCtx;
  const dest = destination || ctx.destination;
  const buffers = getBuffers(ctx);

  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';

  const output = ctx.createGain();
  output.gain.value = 1;
  output.connect(panner);
  panner.connect(dest);

  /** @type {Array<AudioScheduledSourceNode>} */
  const sources = [];
  /** @type {Array<AudioNode>} */
  const nodes = [output, panner];
  /** @type {ReturnType<typeof setInterval> | null} */
  let intervalId = null;
  let disposed = false;
  let param = 0.5;

  function setPosition(v3) {
    if (disposed || !v3) return;
    const x = Number(v3.x) || 0;
    const y = Number(v3.y) || 0;
    const z = Number(v3.z) || 0;
    const now = ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(x, now, 0.025);
      panner.positionY.setTargetAtTime(y, now, 0.025);
      panner.positionZ.setTargetAtTime(z, now, 0.025);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
  }

  /** @type {(x:number) => void} */
  let applyParam = () => {};

  if (kind === 'fan') {
    panner.refDistance = 3.5;
    panner.maxDistance = 42;
    panner.rolloffFactor = 1.25;

    const airSrc = ctx.createBufferSource();
    airSrc.buffer = buffers.pink;
    airSrc.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 260;
    airFilter.Q.value = 0.9;

    // Blade-pass amplitude modulation
    const bladeGain = ctx.createGain();
    bladeGain.gain.value = 0.5;

    const bladeLfo = ctx.createOscillator();
    bladeLfo.type = 'sine';
    bladeLfo.frequency.value = 8;
    const bladeDepth = ctx.createGain();
    bladeDepth.gain.value = 0.28;

    // Subtle motor hum
    const motorOsc = ctx.createOscillator();
    motorOsc.type = 'triangle';
    motorOsc.frequency.value = 72;
    const motorGain = ctx.createGain();
    motorGain.gain.value = 0.07;

    const level = ctx.createGain();
    level.gain.value = 0.28;

    airSrc.connect(airFilter);
    airFilter.connect(bladeGain);
    bladeLfo.connect(bladeDepth);
    bladeDepth.connect(bladeGain.gain);
    bladeGain.connect(level);

    motorOsc.connect(motorGain);
    motorGain.connect(level);
    level.connect(output);

    airSrc.start();
    bladeLfo.start();
    motorOsc.start();
    sources.push(airSrc, bladeLfo, motorOsc);
    nodes.push(airFilter, bladeGain, bladeDepth, motorGain, level);

    applyParam = (x) => {
      const s = clamp(x, 0, 1);
      const now = ctx.currentTime;
      // Map speed to blade-pass rate (2 Hz idle -> 22 Hz turbine)
      bladeLfo.frequency.setTargetAtTime(2.0 + s * 20.0, now, 0.12);
      bladeDepth.gain.setTargetAtTime(0.14 + s * 0.26, now, 0.12);
      airFilter.frequency.setTargetAtTime(140 + s * 780, now, 0.15);
      motorOsc.frequency.setTargetAtTime(48 + s * 96, now, 0.15);
      level.gain.setTargetAtTime(0.08 + s * 0.34, now, 0.12);
    };
  } else if (kind === 'coil') {
    panner.refDistance = 1.6;
    panner.maxDistance = 20;
    panner.rolloffFactor = 1.85;

    // Inductor PWM whine: fundamental + 2nd harmonic + 120 Hz ripple modulation
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = 2780;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 5560;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;

    const rippleLfo = ctx.createOscillator();
    rippleLfo.type = 'square';
    rippleLfo.frequency.value = 120;
    const rippleDepth = ctx.createGain();
    rippleDepth.gain.value = 0.025;

    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 3400;
    filt.Q.value = 2.4;

    const level = ctx.createGain();
    level.gain.value = 0.045;

    osc1.connect(filt);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filt);
    filt.connect(level);
    rippleLfo.connect(rippleDepth);
    rippleDepth.connect(level.gain);
    level.connect(output);

    osc1.start();
    osc2.start();
    rippleLfo.start();
    sources.push(osc1, osc2, rippleLfo);
    nodes.push(osc2Gain, rippleDepth, filt, level);

    applyParam = (x) => {
      const load = clamp(x, 0, 1);
      const now = ctx.currentTime;
      const baseHz = 2100 + load * 2600;
      osc1.frequency.setTargetAtTime(baseHz, now, 0.14);
      osc2.frequency.setTargetAtTime(baseHz * 2.005, now, 0.14);
      filt.frequency.setTargetAtTime(baseHz * 1.1, now, 0.14);
      level.gain.setTargetAtTime(0.01 + load * 0.065, now, 0.14);
      rippleDepth.gain.setTargetAtTime(0.008 + load * 0.028, now, 0.14);
    };
  } else if (kind === 'bug') {
    panner.refDistance = 1.8;
    panner.maxDistance = 24;
    panner.rolloffFactor = 1.6;

    // Lookahead-ish sparse micro-click / digital-chitin skitter bursts
    let nextBurstTime = ctx.currentTime + 0.08;
    const scheduleBug = () => {
      if (disposed || ctx.state === 'suspended') {
        nextBurstTime = ctx.currentTime + 0.08;
        return;
      }
      if (param <= 0.02) {
        nextBurstTime = ctx.currentTime + 0.2;
        return;
      }
      if (nextBurstTime < ctx.currentTime - 0.1) {
        nextBurstTime = ctx.currentTime + 0.04;
      }
      while (nextBurstTime < ctx.currentTime + 0.12) {
        const t = nextBurstTime;
        const clickCount = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < clickCount; i++) {
          const ct = t + i * (0.028 + Math.random() * 0.028);
          // Metallic leg tap
          const src = ctx.createBufferSource();
          src.buffer = buffers.white;
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 3200 + Math.random() * 3400;
          f.Q.value = 6.5;
          const g = ctx.createGain();
          const peak = (0.06 + Math.random() * 0.08) * (0.4 + param * 0.7);
          g.gain.setValueAtTime(0.0001, ct);
          g.gain.linearRampToValueAtTime(peak, ct + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, ct + 0.022);
          src.connect(f);
          f.connect(g);
          g.connect(output);
          src.start(ct, Math.random() * 0.6, 0.03);
        }
        // Occasional eerie micro-chirp
        if (Math.random() < 0.35 + param * 0.25) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          const f0 = 1800 + Math.random() * 1400;
          osc.frequency.setValueAtTime(f0, t);
          osc.frequency.exponentialRampToValueAtTime(f0 * (Math.random() > 0.5 ? 1.5 : 0.62), t + 0.045);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.028 * param, t + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
          osc.connect(g);
          g.connect(output);
          osc.start(t);
          osc.stop(t + 0.06);
        }
        const pause = 0.22 + (1 - param) * 0.55 + Math.random() * 0.25;
        nextBurstTime += pause;
      }
    };
    intervalId = setInterval(scheduleBug, 45);
  } else if (kind === 'packet') {
    panner.refDistance = 2.2;
    panner.maxDistance = 30;
    panner.rolloffFactor = 1.45;

    // Periodic fast Doppler-like data zips along PCB traces
    let nextZip = ctx.currentTime + 0.12;
    const schedulePacket = () => {
      if (disposed || ctx.state === 'suspended') {
        nextZip = ctx.currentTime + 0.1;
        return;
      }
      if (param <= 0.02) {
        nextZip = ctx.currentTime + 0.25;
        return;
      }
      if (nextZip < ctx.currentTime - 0.1) {
        nextZip = ctx.currentTime + 0.05;
      }
      while (nextZip < ctx.currentTime + 0.14) {
        const t = nextZip;
        const dur = 0.09 + (1 - param) * 0.09 + Math.random() * 0.05;
        const up = Math.random() > 0.4;

        // Filtered noise whoosh
        const src = ctx.createBufferSource();
        src.buffer = buffers.white;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.Q.value = 3.6;
        filt.frequency.setValueAtTime(up ? 700 : 4800, t);
        filt.frequency.exponentialRampToValueAtTime(up ? 5200 : 620, t + dur);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(0.075 * (0.45 + param * 0.65), t + dur * 0.4);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(filt);
        filt.connect(ng);
        ng.connect(output);
        src.start(t, Math.random() * 0.5, dur + 0.02);

        // Clean telemetry harmonic zip
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(up ? 900 : 2800, t);
        osc.frequency.exponentialRampToValueAtTime(up ? 3400 : 540, t + dur);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.055 * (0.4 + param * 0.65), t + dur * 0.35);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(og);
        og.connect(output);
        osc.start(t);
        osc.stop(t + dur + 0.02);

        const gap = 0.28 + (1 - param) * 1.1 + Math.random() * 0.55;
        nextZip += gap;
      }
    };
    intervalId = setInterval(schedulePacket, 55);
  }

  function setParam(x) {
    if (disposed) return;
    param = clamp(Number(x) || 0, 0, 1);
    applyParam(param);
  }

  setParam(param);

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    for (let i = 0; i < sources.length; i++) {
      safeStop(sources[i]);
    }
    for (let i = 0; i < nodes.length; i++) {
      safeDisconnect(nodes[i]);
    }
  }

  return {
    setPosition,
    setParam,
    dispose,
  };
}
