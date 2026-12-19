# OVERCLOCK Audio Engine

Zero external audio assets — 100% WebAudio procedural synthesis, no `ScriptProcessorNode`, lookahead-scheduled (`25 ms` interval / `120 ms` ahead).

## Modules

- **`dsp.js`** — shared deterministic noise buffers (`white`, `pink`, `brown`), synthetic brushed-aluminum chassis impulse response (`ConvolverNode`), soft-clip tanh saturation curves, MIDI helpers.
- **`sfx.js`** — backward-compatible `createAudio()` controller with upgraded layered transients, soft-clip saturation, master compressor, and subtle convolution reverb. Also exposes `getContext()`, `getMusicDestination()`, and `getSpatialDestination()` so `music.js` and `spatial.js` share the same `AudioContext`, master compressor, and mute toggle.
- **`music.js`** — adaptive generative score (`createMusic(audioCtx, destination)`). Three zones (`intake`, `board`, `finale`), persistent reused pad/sub voice bank, sidechained sub bass, modular 16th arp with dotted-8th ping-pong delay, synthesized kick/hats/micro-rim, heat-driven filter & layer fades, thermal-throttle tape-stop pitch drop + wow/flutter wobble, and zone-keyed stingers.
- **`spatial.js`** — 3D positional HRTF emitters (`createSpatialSource(audioCtx, kind, destination)`) and `updateListener(camera)`. Kinds: `'fan'`, `'coil'`, `'bug'`, `'packet'`.

## Wiring into `src/game/game.js`

The audio modules are intentionally decoupled from gameplay so the lead can wire them cleanly:

```js
import { createAudio } from '../audio/sfx.js';
import { createMusic } from '../audio/music.js';
import { createSpatialSource, updateListener } from '../audio/spatial.js';

const sfx = createAudio();
/** @type {ReturnType<typeof createMusic> | null} */
let music = null;

function ensureMusicStarted(zoneId) {
  sfx.unlock();
  const audioCtx = sfx.getContext();
  if (!audioCtx) return;
  if (!music) {
    music = createMusic(audioCtx, sfx.getMusicDestination());
  }
  music.start(zoneId);
}
```

### 1. User gesture & zone transitions

Call `ensureMusicStarted(currentLevel.id)` on first user gesture (e.g. clicking `START RUN`) and whenever `loadLevel(idx)` switches levels (`'intake' | 'board' | 'finale'`). Calling `music.start(nextZoneId)` while playing crossfades smoothly.

On title/pause you can either lower intensity (`music.setIntensity(0.15)`) or call `music.stop()` / restart when resuming.

### 2. Per-frame heat & throttle sync

Inside the animation loop in `src/game/game.js`:

```js
const heatNorm = Math.max(0, Math.min(1, (heat.temp - 45) / 55));
const throttleNorm = heat.temp >= 90
  ? Math.max(0, Math.min(1, (heat.temp - 90) / 10))
  : 0;

if (music) {
  music.setIntensity(heatNorm);
  music.setThrottle(throttleNorm);
}
sfx.updateAmbience(heat.temp, rawDt, state === 'playing');
updateListener(ctx.camera);
```

### 3. Stingers

Trigger alongside existing `sfx` calls:

| Event | Call |
|---|---|
| Token pickup | `sfx.playToken(); music?.stinger('token');` (or use `sfx.playToken()` alone if you want the classic chime only) |
| Checkpoint reached | `sfx.playCheckpoint(); music?.stinger('checkpoint');` |
| Finale reveal (`currentLevel.reveal?.()`) | `music?.stinger('reveal');` — 1.9 s riser into a resolving chord swell with sub impact |
| Shutdown / hurt reboot | `music?.stinger('fail');` |

### 4. Spatial 3D loops

Create once per level landmark or entity when `sfx.getContext()` is available, update position/param each frame, and dispose on level unload:

```js
const audioCtx = sfx.getContext();
const spatialBus = sfx.getSpatialDestination();

// Intake fan blade whoosh (param = normalized rotation speed 0..1)
const fanAudio = createSpatialSource(audioCtx, 'fan', spatialBus);
fanAudio.setPosition(fanWorldPos);
fanAudio.setParam(0.7);

// Near VRM / capacitor banks (param = load intensity 0..1)
const coilAudio = createSpatialSource(audioCtx, 'coil', spatialBus);
coilAudio.setPosition(capWorldPos);
coilAudio.setParam(heatNorm);

// Patrol bug skitter (param = movement speed / alertness 0..1)
const bugAudio = createSpatialSource(audioCtx, 'bug', spatialBus);
bugAudio.setPosition(bugMesh.position);
bugAudio.setParam(0.8);

// Board City data-packet trace zips (param = traffic rate 0..1)
const packetAudio = createSpatialSource(audioCtx, 'packet', spatialBus);
packetAudio.setPosition(traceAnchorPos);
packetAudio.setParam(0.5 + heatNorm * 0.5);

// On level dispose:
fanAudio.dispose();
coilAudio.dispose();
bugAudio.dispose();
packetAudio.dispose();
```

### 5. `updateListener(camera)`

Call `updateListener(ctx.camera)` once per frame after `player.updateCamera(...)`. It automatically uses the `AudioContext` passed to the most recent `createSpatialSource(...)`, or you can pass it explicitly: `updateListener(ctx.camera, sfx.getContext())`. It handles both the modern `AudioParam` listener API and Safari's legacy `setPosition`/`setOrientation` fallback.

## CPU & Browser Notes

- Target budget: **< 3% CPU** on an M4 MacBook Air (Chrome & Safari).
- Pad & sub oscillators are **reused** across chords with smooth `setTargetAtTime` glides (no node churn per chord).
- All noise buffers and convolution impulse responses are generated once and cached.
- `WaveShaperNode.oversample` is `'none'` to avoid unnecessary resampling overhead.
- Do not call `getContext()` before a user gesture if you want to avoid browser autoplay warnings; `sfx.unlock()` initializes lazily on first click/key.

## Standalone Test Page

Run `npx vite --port 5185` and open:

`http://localhost:5185/src/audio/test.html`
