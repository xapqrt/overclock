# KNOWN_ISSUES — OVERCLOCK

Status as of 2026-12-19, branch `claude/project-thread-jmzn19`. P0 = must fix before submission.

| # | Pri | Issue | Evidence | Milestone |
|---|---|---|---|---|
| 1 | P0 | Three photo JPGs have no source/licence; fonts lack OFL notices | `CREDITS.md`, `ASSET_REQUIREMENTS.md` | owner + 5 |
| 2 | P0 | Jump from a rotating/moving kinematic platform doesn't land back on it | `physics-kinematic.mjs` 6/7 | 2 |
| 3 | P0 | No performance measurement on the reference device | `PERFORMANCE_BUDGET.md` | owner + 3 |
| 4 | P0 | Reduce flashing does not stop throttle frame-holding, post-FX tear or finale white flood | `heat.js:99–112`, `renderer.js` screenFX, finale reveal | 5 |
| 5 | P1 | Board ferries are dynamic bodies, ~0.41 m rider drift per 10 s | headless test, `board.js:203` | 2 |
| 6 | P1 | Dash/pound presses dropped instead of buffered | `input.js:179–186` | 2 |
| 7 | P1 | No gamepad, no rebinding | grep | 2 / 5 |
| 8 | P1 | No volume sliders (on/off only) | `screens.js` | 4 |
| 9 | P1 | Flat untextured foreground decks dominate gameplay frames | baseline `03`, `04`, `01` | 3 |
| 10 | P1 | Viewmodel rods/rail clutter bottom edge, overlap temp gauge | baseline `04` | 3 |
| 11 | P1 | UI pile-up in the first second of each zone | baseline `03`, `04` | 5 |
| 12 | P1 | Completion white flood lasts long and reads as a crash | baseline `08a` | 3 |
| 13 | P2 | Finale bond-wire "hoops" and torus exit portal break art direction | baseline `c4`, `08b` | 3 |
| 14 | P2 | F3 overlay EMA ignores frames > 250 ms | `renderer.js:650` | 3 |
| 15 | P2 | Game runs in slow motion below 20 fps (`rawDt` cap 0.05) | `game.js` loop | 2 |
| 16 | P2 | Debug API exposed on any localhost | `game.js:705` | 5 |
| 17 | P2 | 8 scratch `tools/qa/_dbg*.mjs` files; Mac-only QA scripts | `tools/qa/` | 5 |
| 18 | P2 | `game.js` 1,106 lines owns run, level and presentation | | later |
| 19 | info | WebGPU high path never observed by this audit (software WebGL2 only) | `AUDIT.md` | owner |
