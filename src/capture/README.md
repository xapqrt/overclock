# OVERCLOCK — capture toolset (`src/capture/`)

Dev-only trailer / photo mode for recording the contest demo video and 4K-class stills on a
MacBook Air. It lives entirely inside `src/capture/`; nothing here is imported by the game
until `src/main.js` wires it in:

```js
import { startCapture } from './capture/index.js';

const params = new URLSearchParams(location.search);
if (params.has('capture')) {
  startCapture(ctx, { LEVELS }); // instead of startGame(ctx, …)
} else {
  startGame(ctx, …);
}
```

`startCapture(ctx, { LEVELS })` returns `Promise<{ dispose }>`. `LEVELS` is optional — when
omitted it is loaded dynamically from `src/levels/index.js`. `dispose()` cancels the loop,
removes listeners/panel, stops any recording and restores the renderer's `setSize` /
`setPixelRatio`.

## Files

| File | What it is |
|---|---|
| `index.js` | `startCapture()` — level lifecycle, fixed-step loop, camera driving, MediaRecorder, 2× PNG, keyboard, debug handle |
| `paths.js` | All shot data (`SHOTS`) + `sampleShot()` Catmull-Rom sampler. Plain data in metres — edit by hand |
| `freefly.js` | Free-fly camera (WASD/QE, drag look, wheel FOV) used for authoring keyframes |
| `panel.js` | DOM control panel + injected CSS, styled per `DESIGN.md` (hidden by default, `H` toggles) |
| `test.html`, `test.js` | Dev-only harness that boots the renderer + capture without touching `main.js`. Not part of the build |

## Entering capture mode

```
http://localhost:5187/?capture=1&level=intake&shot=intake-fan-sweep
```

| Param | Meaning |
|---|---|
| `capture=1` | enter capture mode (any value works; the key just has to be present) |
| `level=intake\|board\|finale` | zone to build (default: first level in `LEVELS`) |
| `shot=<shot id>` | shot to start on (default: first shot of the zone) |

Until the lead wires `main.js`, use the harness on the Vite dev server:

```
cd /Users/xapqrt/overclock && npx vite --port 5187 --strictPort --bypass-lock
open "http://localhost:5187/src/capture/test.html?capture=1"
```

(`--bypass-lock` is only needed when another Vite dev server is already running for this
repo. The harness mirrors `main.js`: it creates the renderer, bus, Rapier world and `ctx`,
then calls `startCapture(ctx, { LEVELS })`.)

Use **Chrome** (desktop, WebGPU enabled). MediaRecorder and WebGPU rendering are both
required; other browsers are untested.

## Controls

| Key | Action |
|---|---|
| `H` | show / hide the control panel (hidden on load) |
| `V` | start / stop recording (toggle). Stopping builds the WebM and downloads it |
| `Esc` | stop recording (same save path as `V`) |
| `K` | save a 2× PNG of the current frame |
| `Space` | play / pause the current shot |
| `R` | restart the current shot from `t = 0` |
| `F` | toggle free-fly camera |
| `P` | print the current pose as a pasteable keyframe line (console + clipboard) |
| `[` / `]` | previous / next shot in the zone |
| `,` / `.` | step one frame back / forward (1/60 s) |
| `1` / `2` | output resolution 1080p / 1440p |
| `W A S D`, `Q`/`E` | free-fly: move on the view plane, drop / rise |
| `Shift` / `Alt` | free-fly: fast (×3) / slow (×0.3) |
| drag (left mouse) | free-fly: look around |
| wheel | free-fly: FOV 20–110° |

Keys are ignored while a panel `<select>` has focus (except `Esc`), so typing in the panel
never triggers a recording.

### Panel

Top-left, 316 px wide, hidden by default. Datasheet style from `DESIGN.md`: `#0A0F0C` at 70 %,
1 px hairlines, square corners, IBM Plex Mono readouts, Barlow Condensed labels, copper
`#C9773A` for the selected / active state, red `#FF3B2F` while recording, gold `#D8AE4E` for
status and the saved-file link. No glow, gradients, pills or backdrop-filter.

- **ZONE** / **SHOT** selects — switching zone builds that level fresh; the shot list updates.
- **REC** (toggles to **STOP**), **PNG 2×**, **FREE** (toggle), **PAUSE** / **PLAY**,
  **RESTART**, **HIDE**.
- **RES** 1080P / 1440P.
- Readout: `T+ mm:ss.mmm / mm:ss.mmm`, a 1 px progress line, `F nnnn` (rendered frames),
  `nn FPS` (live preview rate, not the recording rate), output size.
- Status line: what just happened (`RECORDING 1920×1080 · V TO STOP`,
  `SAVED 11.1 MB · overclock_intake_intake-fan-sweep_1080p_….webm`,
  `PNG 3840×2160 · 10.4 MB`, `SHOT END · …`).
- `FILE <name>` link after a recording — re-downloads the same blob if the automatic download
  was blocked.

The panel is DOM, not canvas: it is **never** in a recording or PNG.

## Shots

Nine shots, three per zone. Durations are seconds at 60 fps (so `duration × 60` frames).

| Zone | Shot id | Label | s | Notes |
|---|---|---|---|---|
| intake | `intake-fan-sweep` | INTAKE 01 · FAN SWEEP | 11.0 | establishing → over the fan → orbit → pull-back |
| intake | `intake-canyon-dolly` | INTAKE 02 · CANYON DOLLY | 9.0 | dolly through the fin canyon up the wall-jump rails to the vent |
| intake | `intake-pipe-run` | INTAKE 03 · PIPE RUN TO VENT | 9.0 | between the copper pipe bridges into the vent glow |
| board | `board-trace-dolly` | BOARD 01 · TRACE DOLLY → DIE | 12.0 | right-lane dolly past VRAM / capacitor towers toward the die |
| board | `board-avenue-crane` | BOARD 02 · AVENUE CRANE | 10.0 | high crane down the avenue, die framed under the overpass |
| board | `board-die-push` | BOARD 03 · DIE PLAZA PUSH | 9.0 | slow push on the die monolith through the arch |
| finale | `finale-die-climb` | FINALE 01 · DIE CLIMB | 11.0 | climb up the platforms toward the gold bond wires and halos |
| finale | `finale-crown-orbit` | FINALE 02 · CROWN ORBIT | 10.0 | half-orbit around the glowing crown / halos |
| finale | `finale-frame-reveal` | FINALE 03 · FRAME REVEAL | 7.6 | the level's own `reveal()` cinematic: crown pull-back → flood → rainy neon street |

`finale-frame-reveal` has `driveCamera: false, reveal: true`: the level's `reveal()` drives
the camera for 7.4 s and the shot holds the final frame until 7.6 s. Because `reveal()`
mutates the arena, every take (and `R`) rebuilds the finale level first and re-arms
`reveal()`. Switching back to a normal finale shot also rebuilds the zone.

## Recording a take (Chrome)

1. Open the capture URL (or the harness) in Chrome, `H` to show the panel.
2. Pick **ZONE** and **SHOT** (or `[` / `]`), pick **RES** (`1` = 1080p, `2` = 1440p).
   Resolution can only be changed while not recording.
3. Optional preview: `Space` pause, `,` / `.` step frames, `K` for a still.
4. Press `V` (or **REC**). The shot restarts from `t = 0` and the panel shows
   `RECORDING 1920×1080 · V TO STOP` with a red dot. Leave the tab in the foreground.
5. Wait for `SHOT END · …` (the shot stops itself at its duration). Press `V` (or `Esc`) to
   stop. The WebM is downloaded automatically as
   `overclock_<zone>_<shot>_<res>_<UTC stamp>.webm`; the panel shows `SAVED n MB · …` and a
   `FILE …` link.
6. Repeat for every shot. If Chrome asks to allow multiple downloads, allow it.

Why takes are reproducible:

- The loop advances the world and the shot by exactly `1/60 s` **per rendered frame**
  (`FIXED_DT`), never by wall-clock delta. `level.update(1/60, simTime)` sees the same
  sequence every take, and the camera is a pure function of the frame index.
- Starting a recording resets `simTime`, `shotTime` and the frame counter to 0 and renders
  frame 0 before `MediaRecorder.start()`.
- The canvas backing store is pinned: pixel ratio forced to 1, `renderer.setSize` forced to
  1920×1080 or 2560×1440 regardless of the window, and `camera.aspect` forced to match. The
  canvas is CSS-letterboxed to the window; the panel overlays it.
- `canvas.captureStream(0)` + `track.requestFrame()` after each `ctx.render()`, so exactly
  one encoded frame per rendered frame — no duplicated or dropped frames from the capture
  side. Codec: VP9 → VP8 → WebM fallback; bitrate 40 Mbps at 1080p, 70 Mbps at 1440p.

If the Mac renders slower than 60 fps in real time, the take simply takes longer in wall
time — it still contains exactly `duration × 60` frames, and the ffmpeg step below re-times
them to true 60 fps.

## WebM → MP4 (ffmpeg)

MediaRecorder timestamps frames by wall clock, so the WebM plays back at whatever rate the
renderer actually managed and has **no duration header** (`ffprobe` reports `duration=N/A`
and `nb_frames=N/A` — that is normal and not a corrupt file). The frames themselves are
complete and in order. Re-time them from the frame count and encode H.264:

```bash
ffmpeg -y -i overclock_intake_intake-fan-sweep_1080p_<stamp>.webm \
  -vf "setpts=N/(60*TB)" -r 60 \
  -c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p \
  -movflags +faststart \
  overclock_intake_intake-fan-sweep_1080p.mp4
```

- `setpts=N/(60*TB)` gives frame *N* the timestamp *N*/60 s, so the MP4 is constant 60 fps
  with duration = frames / 60 = the shot's duration.
- `-crf 16` keeps the high-bitrate source near-transparent; `-preset slow` if you have time.
- `-movflags +faststart` puts the index at the front for web preview.
- No audio track is recorded (the game's audio is not part of the trailer capture).
- Check: `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,profile,width,height,r_frame_rate,nb_frames:format=duration -of default=nw=1 out.mp4`
  → `h264 High`, 1920×1080 (or 2560×1440), `60/1`, `nb_frames` = duration × 60.

Verified on this machine: a 178-frame 1080p VP9 WebM remuxed to H.264 High 1920×1080 60 fps,
178 frames, 2.967 s.

## Stills (K / PNG 2×)

- Temporarily doubles the backing store (1080p → **3840×2160**, 1440p → **5120×2880**), renders
  one frame, calls `canvas.toBlob('image/png')`, restores the preset size and re-renders.
- Saved as `overclock_<zone>_<shot>_<res>_<stamp>.png` and downloaded immediately. Status
  shows `PNG 3840×2160 · n MB`.
- The PNG is the canvas only — no panel. To choose the exact frame, pause with `Space` and
  step with `,` / `.` (or seek in the console, below).
- Refused while recording (`STOP RECORDING BEFORE A STILL`) — the size change would corrupt
  the take. Stop first, take the still, then record again.
- In free-fly mode the still is taken from the free camera.

## Authoring shots

### Path format (`paths.js`)

Each shot is plain data:

```js
{
  id: 'intake-fan-sweep',        // unique; used in URLs, file names, panel
  zone: 'intake',                // intake | board | finale
  label: 'INTAKE 01 · FAN SWEEP',
  duration: 11.0,                // seconds; frames = duration * 60
  ease: 'inOutSine',             // whole-shot easing (see EASINGS)
  fov: 62, focus: 10,            // defaults before the first key
  dof: { focalLength: 44, bokeh: 1.5 },   // optional lens for renderCtrl.setDoF
  curveType: 'centripetal',      // optional: centripetal | chordal | catmullrom
  tension: 0.5,                  // optional, for catmullrom
  keys: [
    { t: 0.0, pos: [x, y, z], look: [x, y, z], fov: 58, focus: 18, roll: 0 },
    …
  ],
}
```

- `t` — normalised shot time 0..1. The position spline and the look-target spline are each a
  `THREE.CatmullRomCurve3` through the keys; `t` maps to segment boundaries, so a key at
  `t: 0.5` is reached half-way through the (eased) shot.
- `pos` — camera position in metres. `look` (alias `target`) — the point the camera aims at.
  The aim has its own spline, so it can lead, lag or drift independently of the move.
- `fov` (vertical degrees), `focus` (DoF focus distance, metres) and `roll` (degrees, applied
  after `lookAt`) carry forward from the previous key and blend with smoothstep inside a
  segment.
- `ease` shapes the whole shot: `linear`, `inSine`, `outSine`, `inOutSine`, `inCubic`,
  `outCubic`, `inOutCubic`, `inQuint`, `outQuint`, `inOutQuint`.
- `driveCamera: false` leaves the camera to the level (used by the reveal shot).

### Finding a shot with free-fly + `P`

1. Pause the shot (`Space`) at the time you want the key (the readout shows `T+`).
2. Press `F`, fly with `WASD`/`Q`/`E` (drag to look, wheel for FOV), press `F` again to leave
   free-fly if you want to inspect the same pose against the path.
3. Press `P`. The console prints, and the clipboard receives (when the page is allowed to
   write it), a ready-to-paste key:

   ```js
   { t: 0.408, pos: [3.80, 9.37, 9.37], look: [2.61, 4.77, -0.92], fov: 69, focus: 11.34 },
   ```

   `t` is the current shot time ÷ duration; `focus` is the raycast distance to whatever is
   under the centre of the screen (so `look` sits on a real surface; falls back to 8 m).
   Paste it into the shot's `keys` (keeping `t` ascending) and add the matching `pos`/`look`
   points to keep the curve smooth.

Shots must stay clear of level geometry — check with `,` / `.` stepping or by re-recording.
The shipped paths were laid out against the current level coordinates; if a level's layout
changes, re-check the affected shots (comments in `paths.js` note the landmarks each zone
uses).

## Console handle (authoring only)

`window.__overclockCapture` exposes:
`{ state, panel, freeFly, ctx, camera, level, restartShot, selectShot, seek, setRes, screenshot, printKeyframe, loadZone, shots(zone) }`.

Handy for stills at an exact time:

```js
const c = window.__overclockCapture;
c.seek(3.25);          // pause and jump to 3.25 s of the current shot
c.screenshot();        // saves the 2× PNG
c.selectShot('finale-frame-reveal');
c.loadZone('board');
```

`seek()` only drives the scripted camera; for the reveal shot use the real-time flow
(`selectShot('finale-frame-reveal')` rebuilds and plays it from 0).

## Known limitations / notes

- **Chrome desktop only.** MediaRecorder VP9/VP8 in WebM; Safari/Firefox are untested. No
  audio is recorded.
- **No duration header in the WebM** — by design of MediaRecorder; always run the ffmpeg
  remux above before using a clip. QuickTime will not open the raw WebM.
- **Output size is pinned** while capture mode is active: `renderer.setPixelRatio` is a no-op
  and `renderer.setSize` ignores its arguments. `dispose()` restores both.
- **Path coordinates are tied to level geometry.** They are plain numbers in `paths.js` and
  need a visual re-check if a level is reshaped.
- **Reveal takes are slow to start** — each `R` / `V` on `finale-frame-reveal` disposes and
  rebuilds the finale level (a few hundred ms) before recording begins.
- **The crown top and the intake vent glow can clip** at their brightest frames; the paths
  keep the camera back where possible (pipe-run ends 8.3 m from the vent ring).
- **`test.html` / `test.js`** are a dev harness only (they 404 on `favicon.ico`); they are not
  referenced by `index.html` and are not in the production build.
- BrowserOS (`~/.browser-agent/bin/neo`) was not installed on this machine, so verification
  was done with headless Chrome over the DevTools protocol (WebGPU enabled) rather than
  BrowserOS.
- `navigator.clipboard.writeText` needs a secure context / permission; in headless Chrome it
  was rejected and the status read `KEYFRAME PRINTED TO CONSOLE`. In normal Chrome on
  localhost it should copy as well.
