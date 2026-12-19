# KNOWN_ISSUES — OVERCLOCK

Status as of 2026-12-19, branch `claude/project-thread-jmzn19`. P0 = must fix before submission.

| # | Pri | Issue | Evidence | Milestone |
|---|---|---|---|---|
| 1 | P0 | ~~Three photo JPGs unlicensed~~ removed and replaced (milestone 3); fonts still lack OFL notices | `CREDITS.md` | 5 |
| 2 | ~~P0~~ fixed | ~~Jump from a rotating/moving kinematic platform doesn't land back on it~~ (milestone 2) | `physics-kinematic.mjs` 11/11 | 2 |
| 3 | P0 | No performance measurement on the reference device | `PERFORMANCE_BUDGET.md` | owner + 3 |
| 4 | ~~P0~~ fixed | ~~Reduce flashing incomplete~~ now covers frame-holding, tear and flood (milestone 3) | | 3 |
| 5 | ~~P1~~ fixed | ~~Board ferries drift~~ (kinematic now, 0.0000 m) | | 2 |
| 6 | ~~P1~~ fixed | ~~Dash/pound presses dropped~~ (buffered 0.12 s) | | 2 |
| 7 | P1 | Gamepad done (milestone 2); rebinding UI missing (module ready) | `bindings.js` | 5 |
| 8 | ~~P1~~ fixed | ~~No volume sliders~~ five bus volumes (milestone 4) | | 4 |
| 9 | P1 → review | Flat decks: micro-surface added (milestone 3); judge on the Mac | `docs/audit/visuals/` | human |
| 10 | ~~P1~~ fixed | ~~Viewmodel rail over the gauge~~ lowered (milestone 3) | | 3 |
| 11 | P1 | UI pile-up in the first second of each zone | baseline `03`, `04` | 5 |
| 12 | ~~P1~~ fixed | Flood is ~2.3 s (the 20 s seen was the software clock); capped at 0.85 / 0.3 | | 3 |
| 13 | P2 | Bond wires reshaped (milestone 3); torus exit portal unchanged | | human |
| 14 | ~~P2~~ fixed | F3 now shows p50/p95/p99 over all frames + draw calls; F4 60 s recorder | | 3 |
| 15 | ~~P2~~ fixed | ~~Slow motion below 20 fps~~ (now below 10 fps only) | | 2 |
| 16 | P2 | Debug API exposed on any localhost | `game.js:705` | 5 |
| 17 | P2 | 8 scratch `tools/qa/_dbg*.mjs` files; Mac-only QA scripts | `tools/qa/` | 5 |
| 18 | P2 | `game.js` 1,106 lines owns run, level and presentation | | later |
| 20 | P1 | Dash travels ~9.4 m (5 m + skid), not ~5 m as designed; `dash.exitSpeed` ready, needs playtest | `feel-framerate.mjs` | human |
| 21 | fixed | 1.4 % of running steps froze (KCC toi-0); land-dip spring diverged at 0.1 s frames | milestone 2 | 2 |
| 22 | P1 | No recorded/licensed audio; all synthesized (pipeline ready) | `docs/AUDIO_ASSETS.md` | owner |
| 23 | P2 | Surface sounds are per zone, not per collider | `game.js` SURFACE_BY_ZONE | later |
| 19 | info | WebGPU high path never observed by this audit (software WebGL2 only) | `AUDIT.md` | owner |
