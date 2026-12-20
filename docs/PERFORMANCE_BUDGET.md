# PERFORMANCE_BUDGET — OVERCLOCK

**Reference device:** MacBook Air M4 (fanless, 16 GB), macOS, Chrome stable, browser window 1440×900, quality HIGH (WebGPU). Secondary: same machine, Safari.

**Nothing in this repo has been measured on the reference device yet.** The only runs available to this audit were software-rendered (~3 fps), which say nothing about the Mac. The first task of every visual milestone is to collect the numbers below on the Mac.

## Budgets
| Metric | Budget | How to measure |
|---|---|---|
| Frame time | p95 ≤ 16.7 ms, p99 ≤ 22 ms over a 60 s scripted run per zone | F3 overlay + `performance.now()` log (add a 60 s recorder to F3) |
| Dynamic resolution | ≥ 1.0× DPR for ≥ 90 % of frames | F3 `RES` line |
| Draw calls | ≤ 400 per frame (scene pass) | add `renderer.info.render.drawCalls` to F3 |
| Triangles | ≤ 1.5 M per frame | `renderer.info.render.triangles` |
| Post chain | ≤ 6 ms of the frame at 1.5× DPR (high) | toggle `?nopost`-style switch and diff |
| Texture memory | ≤ 512 MB GPU | count of loaded textures × size; Safari Web Inspector |
| Download | ≤ 25 MB total; today `dist/` = 20 MB | `du -sh dist` |
| JS | ≤ 4.6 MB raw / 1.8 MB gzip; today 4.55 / 1.74 | build output |
| Boot to title | ≤ 3 s on reference device, warm cache | stopwatch / performance mark |
| Zone load | ≤ 1.5 s | `waitForLoadingManager` already caps at 1.5 s |
| Thermal | no sustained throttling of the Air after 10 min (fanless!) | play 10 min, watch F3 p95 drift |

## Rules
- Measure before and after any optimisation; record both in the commit message.
- Dynamic resolution before dropping effects; dropping effects before dropping frames (the deliberate throttle effect excepted).
- Particle systems: ≤ 200 live particles per effect, ≤ 0.6 s lifetime.

## Diagnostics needed for the new milestones (proposal, 2026-12-19)
Already exists: F3 overlay (p50/p95/p99 frame time over 600 frames, draw calls, triangles, resolution scale) and F4
(60 s record, JSON to clipboard), `window.__ocPerf`.

Added in milestone 1 (`src/game/telemetry.js`; report on localhost or `?debug=1`; F4 JSON includes it as `run`):
| Metric | How | Why |
|---|---|---|
| 1 % low FPS and long frames (> 33 ms) count | from the existing frame-time ring | Stutter matters more than averages |
| Physics step time (ms, p95) | `performance.now()` around `world.step` + controller | Rapier cost on the Air is unknown |
| Restart latency (death → first controllable frame) | timestamps on `player:death` and first input-accepting frame | The "< 0.4 s" claim has never been measured |
| Heat by source per zone (passive, sprint, dash, leak, coolers, discharge) | counters in `heat.js` | Tuning `THERMAL_SYSTEMS.md` |
| Route time, splits, deaths per checkpoint, coolers used, receptors used | run report object | Level and heat tuning |
| Upgrade state per run | from save | Compare heatsink vs not |

Output: `__overclock.runReport()` returns JSON; F4 JSON includes it. No network, no external service.

## Budget for new features
| Feature | Budget |
|---|---|
| Airflow volumes | ≤ 8 boxes per zone, tested in the fixed step: < 0.05 ms |
| Airflow dust | ≤ 300 points per zone, one draw call per volume group |
| Receptors / terminals / dead drones | ≤ 4 draw calls each, merged geometry |
| Photograph render (ending) | one 2048×1152 render target, once; must not hitch > 50 ms (measure) |
| Story system | no per-frame allocation; proximity checks at 10 Hz |

**Benchmark procedure for the Mac (results pending, nothing fabricated):** quit other apps, plug in power, Chrome stable,
window 1440×900, quality HIGH; load each zone from LEVEL SELECT, wait 5 s, press F4, play the main line normally for 60 s,
paste the JSON into this file with date, browser version and macOS version. Repeat in Safari, then once with `?webgl`.

**Milestone 1 check (software WebGL2, not the Mac):** `__overclock.runReport()` returned frame percentiles, physics step
p50 0.17 ms / p95 2.5 ms (llvmpipe CPU, meaningless for the Air), and for INTAKE two attempts with a shutdown and a fall,
heat by source and restart latency 346 ms (= one 3 fps frame here, so the number only proves the measurement works).

## Round 17 (2026-12-20): voice memory and latency

- Voice clips used to be fetched and decoded only when a line started, so a death line could begin a fetch late, and decoded
  clips were never released (a full run could hold ~150 clips, ~90 MB of PCM at 48 kHz).
- Now each zone start decodes its likely lines in the background (opening scenes, set piece, cap bank, deaths, throttle:
  41–45 clips), and the cache keeps the 64 most recently used clips (~40 MB). Headless: 41 cached after INTAKE starts, 58 after BOARD.
- Download is unchanged (21 MB `dist`, voice 4.5 MB of it).
