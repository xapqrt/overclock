/**
 * Adaptive procedural score for OVERCLOCK.
 * 100% WebAudio, no ScriptProcessorNode.
 *
 * Backward-compatible API:
 *   createMusic(ctx, dest).start(id) / setIntensity / setThrottle /
 *   stinger / stop / dispose
 */

import {
  clamp,
  createImpulseResponse,
  createNoiseBuffer,
  createSoftClipCurve,
  midiToFreq,
  safeDisconnect,
  safeStop,
} from './dsp.js';

const LOOKAHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 25;
const SECTIONS = ['INTRO', 'BUILD', 'DROP / MAIN', 'BREAKDOWN', 'MAIN 2', 'OUTRO'];

const ZONES = {
  intake: {
    id: 'intake',
    bpm: 104,
    root: 38,
    barsPerSection: 8,
    chords: [[50,57,60,64],[46,53,57,62],[43,50,53,57],[45,50,55,64]],
    motif: [62,65,67,64,62,60,57,60],
    bass: [0,null,null,12,null,0,null,-5,0,null,12,null,7,null,-2,null],
    arp: [0,2,3,1,2,3,0,1],
    kick: [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
    hat: [0,0,0.55,0,0,0,0.65,0,0,0,0.55,0,0,0,0.7,0],
    openHat: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.7,0],
    rim: [0,0,0,0,0,0,0,0,0,0,0,0,0.8,0,0,0],
  },
  board: {
    id: 'board',
    bpm: 124,
    root: 36,
    barsPerSection: 8,
    chords: [[48,55,58,62],[44,51,55,60],[41,48,51,55],[43,49,53,58]],
    motif: [67,70,72,75,72,70,68,63],
    bass: [0,null,0,12,null,0,null,-2,0,null,0,7,null,0,-5,null],
    arp: [0,3,1,2,3,1,2,0],
    kick: [1,0,0,0,0.9,0,0,0,1,0,0,0,0.9,0,0,0.35],
    hat: [0.3,0.25,0.7,0.28,0.3,0.25,0.75,0.28,0.3,0.25,0.7,0.28,0.35,0.28,0.8,0.32],
    openHat: [0,0,0.65,0,0,0,0.6,0,0,0,0.65,0,0,0,0.75,0],
    rim: [0,0,0,0,0.85,0,0,0.35,0,0,0,0,0.85,0,0.4,0],
  },
  finale: {
    id: 'finale',
    bpm: 116,
    root: 41,
    barsPerSection: 8,
    chords: [[41,48,51,55],[49,53,56,63],[44,51,55,60],[48,53,58,62]],
    motif: [72,75,77,80,77,75,72,68],
    bass: [0,null,null,0,null,null,7,null,0,null,null,0,null,12,null,-2],
    arp: [0,2,1,3,2,3,1,3],
    kick: [1,0,0,0,0,0,0.65,0,0.95,0,0,0,0,0,0.7,0],
    hat: [0.35,0.25,0.65,0.3,0.35,0.25,0.65,0.3,0.35,0.25,0.7,0.3,0.4,0.3,0.8,0.35],
    openHat: [0,0,0,0,0.55,0,0,0,0,0,0,0,0.6,0,0,0.45],
    rim: [0,0,0,0,0.9,0,0,0,0,0,0.45,0,0.9,0,0,0.4],
  },
};

export function createMusic(audioCtx, destination) {
  const ctx = audioCtx;
  const dest = destination || ctx.destination;
  const noiseBuf = createNoiseBuffer(ctx, 1.2, 'white', 9182);
  const pinkBuf = createNoiseBuffer(ctx, 1.5, 'pink', 5131);
  const irBuf = createImpulseResponse(ctx, { duration: 2.3, decay: 2.6, dampHz: 2900, seed: 7070 });

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.0001;
  const masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.value = 18000;
  masterFilter.Q.value = 0.7;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -6;
  compressor.knee.value = 8;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.16;
  masterFilter.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(dest);

  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0.24;
  const reverbHP = ctx.createBiquadFilter();
  reverbHP.type = 'highpass';
  reverbHP.frequency.value = 210;
  const convolver = ctx.createConvolver();
  convolver.buffer = irBuf;
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.32;
  reverbSend.connect(reverbHP);
  reverbHP.connect(convolver);
  convolver.connect(reverbReturn);
  reverbReturn.connect(masterFilter);

  const delaySend = ctx.createGain();
  delaySend.gain.value = 0.22;
  const delayL = ctx.createDelay(1);
  const delayR = ctx.createDelay(1);
  delayL.delayTime.value = 0.36;
  delayR.delayTime.value = 0.36;
  const delayFbL = ctx.createGain();
  const delayFbR = ctx.createGain();
  delayFbL.gain.value = 0.34;
  delayFbR.gain.value = 0.34;
  const delayLP = ctx.createBiquadFilter();
  delayLP.type = 'lowpass';
  delayLP.frequency.value = 2300;
  const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (panL) panL.pan.value = -0.62;
  if (panR) panR.pan.value = 0.62;
  delaySend.connect(delayLP);
  delayLP.connect(delayL);
  delayL.connect(delayFbL);
  delayFbL.connect(delayR);
  delayR.connect(delayFbR);
  delayFbR.connect(delayL);
  if (panL && panR) {
    delayL.connect(panL); panL.connect(masterFilter);
    delayR.connect(panR); panR.connect(masterFilter);
  } else {
    delayL.connect(masterFilter); delayR.connect(masterFilter);
  }

  const subBus = ctx.createGain();
  subBus.gain.value = 0.16;
  subBus.connect(masterFilter);
  const sidechainBus = ctx.createGain();
  sidechainBus.gain.value = 1;
  sidechainBus.connect(masterFilter);
  sidechainBus.connect(reverbSend);

  const padBus = ctx.createGain();
  padBus.gain.value = 0.18;
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 340;
  padFilter.Q.value = 1.5;
  padFilter.connect(padBus);
  padBus.connect(sidechainBus);
  padBus.connect(reverbSend);

  const arpBus = ctx.createGain();
  arpBus.gain.value = 0.0001;
  arpBus.connect(masterFilter);
  arpBus.connect(delaySend);
  arpBus.connect(reverbSend);

  const percBus = ctx.createGain();
  percBus.gain.value = 0.0001;
  const percSat = ctx.createWaveShaper();
  percSat.curve = createSoftClipCurve(1.35, 256);
  percSat.oversample = 'none';
  percBus.connect(percSat);
  percSat.connect(masterFilter);
  percBus.connect(reverbSend);

  const motifBus = ctx.createGain();
  motifBus.gain.value = 0.0001;
  motifBus.connect(masterFilter);
  motifBus.connect(delaySend);
  motifBus.connect(reverbSend);

  const stingerBus = ctx.createGain();
  stingerBus.gain.value = 0.48;
  stingerBus.connect(masterFilter);
  stingerBus.connect(reverbSend);
  stingerBus.connect(delaySend);

  const wobble = ctx.createOscillator();
  wobble.type = 'sine';
  wobble.frequency.value = 2.7;
  const wobbleDepth = ctx.createGain();
  wobbleDepth.gain.value = 0;
  wobble.connect(wobbleDepth);
  wobble.start();
  const flutter = ctx.createOscillator();
  flutter.type = 'triangle';
  flutter.frequency.value = 0.55;
  const flutterDepth = ctx.createGain();
  flutterDepth.gain.value = 0;
  flutter.connect(flutterDepth);
  flutter.start();

  const padVoices = [];
  let subOsc = null;
  let subHarm = null;
  let subHarmGain = null;
  let voicesStarted = false;
  let disposed = false;
  let playing = false;
  let zone = ZONES.intake;
  let intensity = 0.25;
  let throttle = 0;
  let pitchDropCents = 0;
  let stepIndex = 0;
  let nextStepTime = 0;
  let timerId = null;
  let sectionIndex = 0;
  let sectionName = 'INTRO';

  function ensureVoices() {
    if (voicesStarted || disposed) return;
    voicesStarted = true;
    subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = midiToFreq(zone.root - 12);
    subHarm = ctx.createOscillator();
    subHarm.type = 'triangle';
    subHarm.frequency.value = midiToFreq(zone.root);
    subHarmGain = ctx.createGain();
    subHarmGain.gain.value = 0.12;
    wobbleDepth.connect(subOsc.detune);
    flutterDepth.connect(subOsc.detune);
    wobbleDepth.connect(subHarm.detune);
    flutterDepth.connect(subHarm.detune);
    subOsc.connect(subBus);
    subHarm.connect(subHarmGain);
    subHarmGain.connect(subBus);
    subOsc.start();
    subHarm.start();

    const padLfo = ctx.createOscillator();
    padLfo.type = 'sine';
    padLfo.frequency.value = 0.14;
    const padLfoDepth = ctx.createGain();
    padLfoDepth.gain.value = 95;
    padLfo.connect(padLfoDepth);
    padLfoDepth.connect(padFilter.frequency);
    padLfo.start();

    const pans = [-0.72,-0.24,0.24,0.72];
    for (let i = 0; i < 4; i++) {
      const a = ctx.createOscillator();
      const b = ctx.createOscillator();
      a.type = 'sawtooth';
      b.type = 'triangle';
      const freq = midiToFreq(zone.chords[0][i]);
      a.frequency.value = freq;
      b.frequency.value = freq;
      a.detune.value = -11;
      b.detune.value = 11;
      wobbleDepth.connect(a.detune);
      wobbleDepth.connect(b.detune);
      flutterDepth.connect(a.detune);
      flutterDepth.connect(b.detune);
      const ga = ctx.createGain(); ga.gain.value = 0.105;
      const gb = ctx.createGain(); gb.gain.value = 0.055;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) pan.pan.value = pans[i];
      a.connect(ga); b.connect(gb);
      ga.connect(pan || padFilter); gb.connect(pan || padFilter);
      if (pan) pan.connect(padFilter);
      a.start(); b.start();
      padVoices.push({a,b,ga,gb,pan});
    }
  }

  function applyChord(chordIndex, time) {
    const chord = zone.chords[chordIndex % zone.chords.length];
    const glide = 0.22;
    for (let i = 0; i < padVoices.length; i++) {
      const f = midiToFreq(chord[i] || chord[0]);
      padVoices[i].a.frequency.setTargetAtTime(f, time, glide);
      padVoices[i].b.frequency.setTargetAtTime(f, time, glide);
    }
  }

  function updateMix() {
    if (disposed) return;
    const now = ctx.currentTime;
    const h = intensity;
    const th = throttle;
    pitchDropCents = -420 * Math.pow(th, 1.35);
    wobbleDepth.gain.setTargetAtTime(th * 38, now, 0.08);
    flutterDepth.gain.setTargetAtTime(th * 18, now, 0.12);
    wobble.frequency.setTargetAtTime(2.2 + th * 2.4, now, 0.1);
    masterFilter.frequency.setTargetAtTime(clamp(18000 * Math.pow(0.11, th ** 1.5), 1400, 18000), now, 0.1);
    padFilter.frequency.setTargetAtTime(300 + h * 3200, now, 0.18);
    padFilter.Q.setTargetAtTime(1.1 + h * 2.0, now, 0.2);
    padBus.gain.setTargetAtTime(0.14 + h * 0.19, now, 0.18);
    subBus.gain.setTargetAtTime(0.12 + h * 0.14, now, 0.16);
    arpBus.gain.setTargetAtTime(clamp((h - 0.12) * 0.52, 0.0001, 0.24), now, 0.2);
    percBus.gain.setTargetAtTime(clamp((h - 0.22) * 0.46, 0.0001, 0.34), now, 0.2);
    motifBus.gain.setTargetAtTime(sectionIndex === 0 ? 0.04 : 0.11 + h * 0.07, now, 0.22);
    delaySend.gain.setTargetAtTime(0.14 + h * 0.26, now, 0.2);
    reverbSend.gain.setTargetAtTime(0.22 + h * 0.12, now, 0.22);
    if (subOsc) subOsc.detune.setTargetAtTime(pitchDropCents, now, 0.08);
    if (subHarm) subHarm.detune.setTargetAtTime(pitchDropCents, now, 0.08);
    for (const v of padVoices) {
      v.a.detune.setTargetAtTime(-11 + pitchDropCents, now, 0.08);
      v.b.detune.setTargetAtTime(11 + pitchDropCents, now, 0.08);
    }
  }

  function triggerSub(midi, dur, time, accent) {
    if (!subOsc || !subHarm) return;
    const f = midiToFreq(clamp(midi, 28, 52));
    subOsc.frequency.setTargetAtTime(f, time, 0.025);
    subHarm.frequency.setTargetAtTime(f * 2, time, 0.025);
    if (subHarmGain) {
      subHarmGain.gain.setTargetAtTime(0.06 + accent * 0.08, time, 0.015);
      subHarmGain.gain.setTargetAtTime(0.035, time + dur * 0.5, 0.08);
    }
  }

  function triggerArp(midi, velocity, dur, time) {
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = zone.id === 'board' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);
    osc.detune.setValueAtTime(pitchDropCents + (Math.random()*2-1)*5, time);
    filt.type = 'lowpass';
    filt.Q.value = 2.2 + intensity * 2.8;
    const peakCut = 1000 + intensity * 5200;
    filt.frequency.setValueAtTime(peakCut, time);
    filt.frequency.exponentialRampToValueAtTime(260 + intensity * 1100, time + dur * 1.2);
    g.gain.setValueAtTime(0.0001,time);
    g.gain.linearRampToValueAtTime(0.035 + velocity * 0.065,time+0.004);
    g.gain.exponentialRampToValueAtTime(0.0001,time+dur*1.5);
    osc.connect(filt); filt.connect(g); g.connect(arpBus);
    osc.start(time); osc.stop(time+dur*1.55+0.03);
  }

  function triggerKick(velocity, time) {
    if (intensity < 0.35) return;
    const scale = 2 ** (pitchDropCents / 1200);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148*scale,time);
    osc.frequency.exponentialRampToValueAtTime(38*scale,time+0.08);
    g.gain.setValueAtTime(0.0001,time);
    g.gain.linearRampToValueAtTime(0.34*velocity,time+0.003);
    g.gain.exponentialRampToValueAtTime(0.0001,time+0.28);
    osc.connect(g); g.connect(percBus);
    osc.start(time); osc.stop(time+0.32);

    const side = ctx.createOscillator();
    const sg = ctx.createGain();
    side.type = 'triangle';
    side.frequency.setValueAtTime(900*scale,time);
    side.frequency.exponentialRampToValueAtTime(120*scale,time+0.012);
    sg.gain.setValueAtTime(0.06*velocity,time);
    sg.gain.exponentialRampToValueAtTime(0.0001,time+0.018);
    side.connect(sg); sg.connect(percBus);
    side.start(time); side.stop(time+0.022);

    sidechainBus.gain.cancelScheduledValues(time);
    sidechainBus.gain.setValueAtTime(1,time);
    sidechainBus.gain.linearRampToValueAtTime(0.58,time+0.012);
    sidechainBus.gain.exponentialRampToValueAtTime(1,time+0.22);
  }

  function triggerHat(velocity, open, time) {
    if (intensity < 0.25) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = open ? 'bandpass' : 'highpass';
    filt.frequency.value = open ? 6200 : 8400;
    filt.Q.value = open ? 1.8 : 0.8;
    const g = ctx.createGain();
    const dur = open ? 0.18 : 0.038;
    g.gain.setValueAtTime(0.0001,time);
    g.gain.linearRampToValueAtTime(0.09*velocity,time+0.002);
    g.gain.exponentialRampToValueAtTime(0.0001,time+dur);
    src.connect(filt); filt.connect(g); g.connect(percBus);
    src.start(time,Math.random()*0.4,dur+0.02);
  }

  function triggerRim(velocity,time) {
    if (intensity < 0.58) return;
    const src = ctx.createBufferSource();
    src.buffer = pinkBuf;
    const filt = ctx.createBiquadFilter();
    filt.type='bandpass'; filt.frequency.value=1900+intensity*700; filt.Q.value=4.4;
    const g=ctx.createGain();
    g.gain.setValueAtTime(0.0001,time);
    g.gain.linearRampToValueAtTime(0.12*velocity,time+0.002);
    g.gain.exponentialRampToValueAtTime(0.0001,time+0.06);
    src.connect(filt); filt.connect(g); g.connect(percBus);
    src.start(time,Math.random()*0.5,0.08);

    const carrier=ctx.createOscillator();
    const mod=ctx.createOscillator();
    const modGain=ctx.createGain();
    const mg=ctx.createGain();
    carrier.type='sine'; mod.type='square';
    carrier.frequency.value=850*2**(pitchDropCents/1200);
    mod.frequency.value=137;
    modGain.gain.value=310;
    mod.connect(modGain); modGain.connect(carrier.frequency);
    mg.gain.setValueAtTime(0.09*velocity,time);
    mg.gain.exponentialRampToValueAtTime(0.0001,time+0.07);
    carrier.connect(mg); mg.connect(percBus);
    carrier.start(time); mod.start(time);
    carrier.stop(time+0.08); mod.stop(time+0.08);
  }

  function triggerMotif(time, stepInBar, dur) {
    if (intensity < 0.12 || sectionIndex === 0 || sectionIndex === 5) return;
    const motifPos = stepInBar === 0 ? 0 : stepInBar === 4 ? 2 : stepInBar === 8 ? 4 : stepInBar === 12 ? 6 : -1;
    if (motifPos < 0) return;
    const barModulo = Math.floor(stepIndex / 16) % 4;
    const midi = zone.motif[motifPos + (barModulo === 3 ? 1 : 0)] || zone.motif[motifPos];
    const osc=ctx.createOscillator();
    const filt=ctx.createBiquadFilter();
    const g=ctx.createGain();
    osc.type=zone.id==='board'?'triangle':'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi),time);
    osc.detune.value=pitchDropCents;
    filt.type='lowpass'; filt.frequency.value=2600+intensity*2600; filt.Q.value=3;
    g.gain.setValueAtTime(0.0001,time);
    g.gain.linearRampToValueAtTime(0.075,time+0.012);
    g.gain.exponentialRampToValueAtTime(0.0001,time+dur*1.8);
    osc.connect(filt); filt.connect(g); g.connect(motifBus);
    osc.start(time); osc.stop(time+dur*1.9+0.03);
  }

  function triggerFill(time, dur) {
    for (let i=0;i<8;i++) {
      const t=time+i*dur/8;
      triggerHat(0.35+i*0.04,true,t);
    }
  }

  function triggerRiser(time,dur) {
    const src=ctx.createBufferSource();
    src.buffer=pinkBuf;
    const filt=ctx.createBiquadFilter();
    filt.type='bandpass'; filt.frequency.setValueAtTime(180,time);
    filt.frequency.exponentialRampToValueAtTime(4800,time+dur); filt.Q.value=2.8;
    const g=ctx.createGain();
    g.gain.setValueAtTime(0.0001,time);
    g.gain.exponentialRampToValueAtTime(0.16,time+dur);
    src.connect(filt); filt.connect(g); g.connect(stingerBus);
    src.start(time,0,dur);
  }

  function scheduleStep(step,time,stepDur) {
    const stepInBar=step%16;
    const bar=Math.floor(step/16);
    const nextSection=Math.floor(bar/zone.barsPerSection)%SECTIONS.length;
    if (nextSection!==sectionIndex) {
      sectionIndex=nextSection;
      sectionName=SECTIONS[sectionIndex];
      if (sectionIndex===1 || sectionIndex===2 || sectionIndex===4) triggerRiser(time,stepDur*16);
      if (sectionIndex===2 || sectionIndex===4) triggerFill(time,stepDur*16);
      updateMix();
    }
    const chordIndex=Math.floor(bar/2)%zone.chords.length;
    if (stepInBar===0) applyChord(chordIndex,time);

    const reduced=sectionIndex===0 || sectionIndex===3 || sectionIndex===5;
    const main=sectionIndex===2 || sectionIndex===4;
    const build=sectionIndex===1;
    const densityBoost=build?0.6:main?1:reduced?0.35:1;

    const bassOff=zone.bass[stepInBar];
    if (bassOff!==null && bassOff!==undefined && (!reduced || stepInBar%4===0)) {
      const chord=zone.chords[chordIndex];
      const midi=clamp((chord[0]-12+bassOff),28,52);
      triggerSub(midi,stepDur*3,time,stepInBar===0?1.15:0.82);
    }
    const arpVel=zone.arp[stepInBar%zone.arp.length];
    if (arpVel>0 && intensity>0.16 && (!reduced || build)) {
      const chord=zone.chords[chordIndex];
      const note=chord[zone.arp[stepInBar%zone.arp.length]%chord.length];
      triggerArp(note+(intensity>0.72?24:12),arpVel*densityBoost,stepDur,time);
    }
    const kick=zone.kick[stepInBar];
    if (kick>0 && (main || build || intensity>0.42) && !reduced) triggerKick(kick,time);
    const hat=zone.hat[stepInBar];
    if (hat>0 && (!reduced||intensity>0.48)) triggerHat(hat*(0.7+densityBoost*0.3),false,time);
    const open=zone.openHat[stepInBar];
    if (open>0&&main) triggerHat(open,true,time);
    const rim=zone.rim[stepInBar];
    if (rim>0&&main) triggerRim(rim,time);
    if (stepInBar===0 || stepInBar===8) triggerMotif(time,stepInBar,stepDur*4);
  }

  function schedulerTick() {
    if (!playing||disposed) return;
    if (ctx.state==='suspended') { nextStepTime=ctx.currentTime+0.05; return; }
    const effectiveBpm=zone.bpm*(1-throttle*0.24);
    const stepDur=60/effectiveBpm/4;
    if (nextStepTime<ctx.currentTime-0.15) nextStepTime=ctx.currentTime+0.03;
    while(nextStepTime<ctx.currentTime+LOOKAHEAD_SEC) {
      scheduleStep(stepIndex,nextStepTime,stepDur);
      stepIndex++;
      nextStepTime+=stepDur;
    }
  }

  let switchTimer=0;
  function start(zoneId='intake', fromFade=false) {
    if (disposed) return;
    const nextZone=ZONES[zoneId]||ZONES.intake;
    // Review B, 10: resuming from pause restarted the track from its intro; keep going if it's already this zone
    if (playing && zone===nextZone && !fromFade) {
      if (switchTimer) {
        // review G, 8: a dip toward another zone was cancelled; bring this track back up
        clearTimeout(switchTimer); switchTimer=0;
        const t=ctx.currentTime;
        masterGain.gain.cancelScheduledValues(t);
        masterGain.gain.setTargetAtTime(0.62,t,0.3);
      }
      return;
    }
    // Review F, 11: a zone change dips the old track out over ~0.5 s before the new one starts, instead of a hard cut
    if (playing && zone!==nextZone && !fromFade) {
      const t=ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(0,t,0.12);
      clearTimeout(switchTimer);
      switchTimer=setTimeout(()=>{ switchTimer=0; start(zoneId,true); },520);
      return;
    }
    zone=nextZone;
    ensureVoices();
    const now=ctx.currentTime;
    sectionIndex=0; sectionName='INTRO'; stepIndex=0;
    applyChord(0,now);
    updateMix();
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0.62,now,0.45);
    if (!playing) {
      playing=true;
      nextStepTime=now+0.06;
      const offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
      if (!offline) {
        if (timerId!==null) clearInterval(timerId);
        timerId=setInterval(schedulerTick,SCHEDULER_INTERVAL_MS);
      }
    }
  }

  function setIntensity(value) {
    intensity=clamp(Number(value)||0,0,1);
    if (voicesStarted) updateMix();
  }
  function setThrottle(value) {
    throttle=clamp(Number(value)||0,0,1);
    if (voicesStarted) updateMix();
  }

  function stinger(name) {
    if (disposed) return;
    const now=ctx.currentTime;
    if(name==='checkpoint') {
      [0,7,12].forEach((offset,i)=>{
        const t=now+i*0.055;
        const osc=ctx.createOscillator();
        const g=ctx.createGain();
        osc.type=i===2?'sine':'triangle';
        osc.frequency.value=midiToFreq(zone.root+12+offset);
        g.gain.setValueAtTime(0.0001,t);
        g.gain.linearRampToValueAtTime(0.14-i*0.022,t+0.008);
        g.gain.exponentialRampToValueAtTime(0.0001,t+0.55);
        osc.connect(g);g.connect(stingerBus);osc.start(t);osc.stop(t+0.6);
      });
      return;
    }
    if(name==='token') {
      const m=zone.motif[Math.floor(Math.random()*zone.motif.length)];
      const jitter=1+(Math.random()*2-1)*0.04;
      const osc=ctx.createOscillator();
      const g=ctx.createGain();
      osc.type='sine';osc.frequency.value=midiToFreq(m)*jitter;
      g.gain.setValueAtTime(0.0001,now);
      g.gain.linearRampToValueAtTime(0.16,now+0.004);
      g.gain.exponentialRampToValueAtTime(0.0001,now+0.34);
      osc.connect(g);g.connect(stingerBus);osc.start(now);osc.stop(now+0.38);
      return;
    }
    if(name==='fail') {
      const osc=ctx.createOscillator();
      const filt=ctx.createBiquadFilter();
      const g=ctx.createGain();
      osc.type='sawtooth';
      filt.type='lowpass';filt.frequency.setValueAtTime(1400,now);
      filt.frequency.exponentialRampToValueAtTime(100,now+0.62);
      osc.frequency.setValueAtTime(midiToFreq(zone.root+12),now);
      osc.frequency.exponentialRampToValueAtTime(36,now+0.62);
      g.gain.setValueAtTime(0.0001,now);
      g.gain.linearRampToValueAtTime(0.24,now+0.012);
      g.gain.exponentialRampToValueAtTime(0.0001,now+0.68);
      osc.connect(filt);filt.connect(g);g.connect(stingerBus);osc.start(now);osc.stop(now+0.72);
      for(let i=0;i<5;i++){
        const src=ctx.createBufferSource();src.buffer=noiseBuf;
        const gf=ctx.createGain();
        const t=now+i*0.018;
        gf.gain.setValueAtTime(0.07-i*0.009,t);
        gf.gain.exponentialRampToValueAtTime(0.0001,t+0.012);
        src.connect(gf);gf.connect(stingerBus);src.start(t,Math.random(),0.014);
      }
      return;
    }
    if(name==='reveal') {
      const rise=1.9, drop=now+rise;
      triggerRiser(now,rise);
      const impact=ctx.createOscillator();
      const ig=ctx.createGain();
      impact.type='sine';
      impact.frequency.setValueAtTime(110,drop);
      impact.frequency.exponentialRampToValueAtTime(34,drop+0.8);
      ig.gain.setValueAtTime(0.0001,drop);
      ig.gain.linearRampToValueAtTime(0.46,drop+0.012);
      ig.gain.exponentialRampToValueAtTime(0.0001,drop+1.9);
      impact.connect(ig);ig.connect(stingerBus);impact.start(drop);impact.stop(drop+2);
      const revealChord=[44,51,55,60,63,67,70];
      revealChord.forEach((m,i)=>{
        [-1,1].forEach(d=>{
          const osc=ctx.createOscillator();
          const g=ctx.createGain();
          osc.type=i<2?'triangle':'sawtooth';
          osc.frequency.value=midiToFreq(m);
          osc.detune.value=d*(6+i*1.4);
          g.gain.setValueAtTime(0.0001,drop);
          g.gain.linearRampToValueAtTime(i===0?0.12:0.07,drop+0.12);
          g.gain.setValueAtTime(i===0?0.11:0.065,drop+1.8);
          g.gain.exponentialRampToValueAtTime(0.0001,drop+5.8);
          osc.connect(g);g.connect(stingerBus);osc.start(drop);osc.stop(drop+6);
        });
      });
    }
  }

  function stop() {
    playing=false;
    clearTimeout(switchTimer); switchTimer=0;
    if(timerId!==null){clearInterval(timerId);timerId=null;}
    if(!disposed){
      const now=ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001,now,0.25);
    }
  }

  function dispose() {
    if(disposed)return;
    stop();disposed=true;
    for(const v of padVoices){
      safeStop(v.a);safeStop(v.b);
      safeDisconnect(v.ga);safeDisconnect(v.gb);safeDisconnect(v.pan);
    }
    padVoices.length=0;
    safeStop(subOsc);safeStop(subHarm);safeStop(wobble);safeStop(flutter);
    safeDisconnect(convolver);safeDisconnect(compressor);
    safeDisconnect(masterFilter);safeDisconnect(masterGain);
  }

  function renderOffline(duration=30) {
    if (typeof OfflineAudioContext === 'undefined') return null;
    ensureVoices();
    const stepDur=60/zone.bpm/4;
    const steps=Math.ceil(duration/stepDur);
    for(let i=0;i<steps;i++) scheduleStep(i,i*stepDur,stepDur);
    return Promise.resolve({ duration, sectionCount: SECTIONS.length });
  }

  return {
    start,setIntensity,setThrottle,stinger,stop,dispose,
    renderOffline,
    attachBus: null,
    get isPlaying(){return playing;},
    get zoneId(){return zone.id;},
    get section(){return sectionName;},
    get sectionIndex(){return sectionIndex;},
  };
}

/** Optionally wire gameplay bus events without touching game code. */
export function attachMusicToBus(music,bus) {
  if(!music||!bus||typeof bus.on!=='function') return ()=>{};
  const offs=[];
  const on=(event,fn)=>{bus.on(event,fn);offs.push(()=>bus.off?.(event,fn));};
  on('level:start',({id})=>music.start(id||'intake'));
  on('level:complete',()=>music.stop());
  on('player:death',()=>music.stinger('fail'));
  on('checkpoint',()=>music.stinger('checkpoint'));
  on('token',()=>music.stinger('token'));
  on('reveal:start',()=>music.stinger('reveal'));
  on('throttle:start',()=>music.setThrottle(1));
  on('throttle:end',()=>music.setThrottle(0));
  on('heat',({norm})=>typeof norm==='number'&&music.setIntensity(norm));
  return ()=>offs.forEach(off=>off());
}
