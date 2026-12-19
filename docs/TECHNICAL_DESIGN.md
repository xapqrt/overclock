# TECHNICAL_DESIGN — OVERCLOCK

## Decisions
| Decision | Choice | Why |
|---|---|---|
| Engine | Keep three 0.187 WebGPU/TSL + WebGL2 fallback | Pipeline already does MRT, GTAO, TRAA, DoF, guards; rewriting costs the deadline |
| Physics | Keep Rapier KCC; **all moving platforms kinematic-position bodies**; player carried in `prePhysicsStep` | Exact riding; the dynamic-body workaround drifts |
| Loop | Fixed 1/60 s sim, accumulator ≤ 4 steps; raise `rawDt` cap 0.05 → 0.1 s; add render interpolation of the camera | Correct below 20 fps; smooth at 120 Hz |
| Tuning | One module `src/game/tuning.js`, plain object, read every frame | No framework; runtime-editable |
| Debug | `window.__overclock` only with `?debug=1` (today it is also exposed on every `localhost`, which is fine for dev, but the capture of state should never ship to a public host by accident) | |
| Architecture | No ECS. Split `game.js` (1,106 lines) into `run.js` (state machine), `levelSession.js` (per-level entities), `presentation.js` (HUD/audio/VFX glue) only if a milestone needs to touch all three | Avoid churn before Dec 25 |
| Bundle | Dynamic-import capture mode and photo mode; keep Rapier compat (inline WASM) | First interaction < 3 s |
| Save | `localStorage`, keys suffixed `_v1`; bump suffix on schema change and migrate | |

## Testing
- **Node unit/physics**: `node tools/qa/physics-kinematic.mjs` (runs anywhere). Add `feel-framerate.mjs` (milestone 2).
- **Screenshot regression (Linux)**: `tools/qa/webkit/` — Xvfb + WebKitWebDriver + MiniBrowser, WebGL2 low path. Scenario JSON drives the debug API. Use it for before/after frames.
- **Mac (target)**: existing Playwright scripts in `tools/qa/` with `--use-angle=metal` for WebGPU high path.
- Delete `tools/qa/_dbg*.mjs` scratch files (8) once their findings are captured.

## Platform matrix
| Browser | Backend | Status |
|---|---|---|
| Chrome (macOS) | WebGPU high | target, unverified by this audit |
| Safari 26 (macOS) | WebGPU | must test |
| Any, no WebGPU | WebGL2 low | observed working (software) |

## Acceptance
- No console errors on boot or zone change on all three rows.
- `npx vite build` passes; JS ≤ 4.6 MB raw after code-splitting.
