/**
 * OVERCLOCK — spoken dialogue playback (docs/AUDIO_DIRECTION.md "Voice").
 *
 * Voice files are generated offline from the script (tools/voice/generate.py, Kokoro-82M via kokoro-onnx) into
 * public/assets/voice/<lineId>.ogg with a manifest. The narrator asks this module to speak a line; it plays the clip
 * through the mixer's voice bus (which ducks music and ambience) and reports the clip length so subtitles and the next
 * line can follow the audio. Lines without a clip stay silent text (see docs for the placeholder list).
 */
import { lineId } from '../game/story.js';

const BASE = `${import.meta.env?.BASE_URL ?? '/'}assets/voice/`;

let manifest = null; // { lines: { [id]: { file, dur, speaker } } }
let loading = null;
let audioCtx = null;
let dest = null;
/** @type {{ onStart?: (speaker: string, dur: number) => void, onEnd?: () => void }} */
let hooks = {};
const buffers = new Map(); // id -> AudioBuffer | Promise
let current = null; // { src, id, endAt }

export function loadVoiceManifest() {
  if (manifest) return Promise.resolve(manifest);
  if (loading) return loading;
  loading = fetch(`${BASE}manifest.json`)
    .then((r) => (r.ok ? r.json() : { lines: {} }))
    .catch(() => ({ lines: {} }))
    .then((m) => {
      manifest = m && m.lines ? m : { lines: {} };
      return manifest;
    });
  return loading;
}

/**
 * Wire the output (called by game.js once the mixer exists).
 * @param {AudioContext} ctx
 * @param {AudioNode} node voice bus input
 * @param {{ onStart?: (speaker: string, dur: number) => void, onEnd?: () => void }} [h] ducking hooks
 */
export function setVoiceOutput(ctx, node, h = {}) {
  audioCtx = ctx;
  dest = node;
  hooks = h;
}

/** @returns {{ id: string, dur: number } | null} clip info if this line has a voice file */
export function voiceInfo(speaker, text) {
  if (!manifest) return null;
  const id = lineId(speaker, text);
  const e = manifest.lines[id];
  return e ? { id, dur: e.dur } : null;
}

const MAX_BUFFERS = 64; // decoded clips kept (~40 MB at 48 kHz); least recently used are dropped (round 17)

function touch(id, v) {
  buffers.delete(id);
  buffers.set(id, v);
  if (buffers.size > MAX_BUFFERS) {
    for (const [k, b] of buffers) {
      if (buffers.size <= MAX_BUFFERS) break;
      if (!(b instanceof Promise) && k !== id) buffers.delete(k);
    }
  }
}

function getBuffer(id) {
  const have = buffers.get(id);
  if (have) {
    if (!(have instanceof Promise)) touch(id, have);
    return have instanceof Promise ? have : Promise.resolve(have);
  }
  const e = manifest?.lines[id];
  if (!e || !audioCtx) return Promise.resolve(null);
  const p = fetch(`${BASE}${e.file}`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((ab) => audioCtx.decodeAudioData(ab))
    .then((buf) => {
      touch(id, buf);
      return buf;
    })
    .catch(() => {
      buffers.delete(id);
      return null;
    });
  buffers.set(id, p);
  return p;
}

/** Warm the cache for lines likely to play soon (e.g. a zone's opening scene). */
export function preloadVoice(lines) {
  if (!manifest || !audioCtx) return;
  for (const l of lines) {
    const info = voiceInfo(l.speaker, l.text);
    if (info) getBuffer(info.id);
  }
}

/**
 * Speak a line. Resolves when playback starts (or fails). Returns the expected duration in seconds, or 0 if silent.
 * @param {string} speaker
 * @param {string} text
 */
export function speakLine(speaker, text) {
  const info = voiceInfo(speaker, text);
  if (!info || !audioCtx || !dest) return 0;
  stopVoice();
  const token = {};
  current = { token, src: null, endAt: performance.now() + info.dur * 1000 };
  getBuffer(info.id).then((buf) => {
    if (!buf || !current || current.token !== token) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(dest);
    src.onended = () => {
      if (current && current.token === token) {
        current = null;
        hooks.onEnd?.();
      }
    };
    current.src = src;
    current.endAt = performance.now() + buf.duration * 1000;
    hooks.onStart?.(speaker, buf.duration);
    src.start();
  });
  return info.dur;
}

/** Stop the line that is playing (skip, critical interruption, pause, title). */
export function stopVoice() {
  if (!current) return;
  const c = current;
  current = null;
  try {
    c.src?.stop();
  } catch {
    /* already stopped */
  }
  hooks.onEnd?.();
}

/** ms until the current clip ends (0 if none). */
export function voiceRemainingMs() {
  return current ? Math.max(0, current.endAt - performance.now()) : 0;
}

/** QA snapshot. */
export function voiceDebug() {
  return {
    manifestLines: manifest ? Object.keys(manifest.lines).length : null,
    wired: Boolean(audioCtx && dest),
    ctxState: audioCtx?.state ?? null,
    playingMs: Math.round(voiceRemainingMs()),
    cached: buffers.size,
  };
}
