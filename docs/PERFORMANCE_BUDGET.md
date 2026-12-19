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
