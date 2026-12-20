# KNOWN_ISSUES — OVERCLOCK

Status as of 2026-12-20, branch `claude/project-thread-jmzn19`. P0 = must fix before submission.

| # | Pri | Issue | Evidence | Milestone |
|---|---|---|---|---|
| 1 | ~~P0~~ fixed | ~~Unlicensed JPGs~~ removed (milestone 3); OFL texts bundled (milestone 5) | `CREDITS.md` | 5 |
| 2 | ~~P0~~ fixed | ~~Jump from a rotating/moving kinematic platform doesn't land back on it~~ (milestone 2) | `physics-kinematic.mjs` 11/11 | 2 |
| 3 | P0 | No performance measurement on the reference device | `PERFORMANCE_BUDGET.md` | owner + 3 |
| 4 | ~~P0~~ fixed | ~~Reduce flashing incomplete~~ now covers frame-holding, tear and flood (milestone 3) | | 3 |
| 5 | ~~P1~~ fixed | ~~Board ferries drift~~ (kinematic now, 0.0000 m) | | 2 |
| 6 | ~~P1~~ fixed | ~~Dash/pound presses dropped~~ (buffered 0.12 s) | | 2 |
| 7 | ~~P1~~ fixed | Gamepad (milestone 2) + rebinding screen (milestone 5); menus gamepad-navigable (M8, untested on a real pad) | | M8 |
| 8 | ~~P1~~ fixed | ~~No volume sliders~~ five bus volumes (milestone 4) | | 4 |
| 9 | P1 → review | Flat decks: micro-surface added (milestone 3); judge on the Mac | `docs/audit/visuals/` | human |
| 10 | ~~P1~~ fixed | ~~Viewmodel rail over the gauge~~ lowered (milestone 3) | | 3 |
| 11 | ~~P1~~ fixed | Narrator waits for the zone card (milestone 5) | | 5 |
| 12 | ~~P1~~ fixed | Flood is ~2.3 s (the 20 s seen was the software clock); capped at 0.85 / 0.3 | | 3 |
| 13 | P2 | Bond wires reshaped (milestone 3); torus exit portal unchanged | | human |
| 14 | ~~P2~~ fixed | F3 now shows p50/p95/p99 over all frames + draw calls; F4 60 s recorder | | 3 |
| 15 | ~~P2~~ fixed | ~~Slow motion below 20 fps~~ (now below 10 fps only) | | 2 |
| 16 | P2 | Debug API exposed on any localhost | `game.js:705` | 5 |
| 17 | P2 | Scratch files removed; Playwright QA scripts still Mac-only (WebKit harness covers Linux) | `tools/qa/` | — |
| 18 | P2 | `game.js` 1,106 lines owns run, level and presentation | | later |
| 20 | P1 | Dash travels ~9.4 m (5 m + skid), not ~5 m as designed; `dash.exitSpeed` ready, needs playtest | `feel-framerate.mjs` | human |
| 21 | fixed | 1.4 % of running steps froze (KCC toi-0); land-dip spring diverged at 0.1 s frames | milestone 2 | 2 |
| 22 | P1 | No recorded/licensed audio; all synthesized (pipeline ready) | `docs/AUDIO_ASSETS.md` | owner |
| 23 | P2 | Surface sounds are per zone, not per collider | `game.js` SURFACE_BY_ZONE | later |
| 24 | ~~P0~~ fixed | First-frame / zone-entry shader-compile hitch (milestone 5) | `QUALITY_REPORT.md` | 5 |
| 25 | P2 | Share card / BOM are big framed panels (menus are gamepad-navigable since M8) | `QUALITY_REPORT.md` | human |
| 26 | ~~P1~~ fixed (milestone 1) | Releasing forward before an air dash carries it **further** (23.3 m vs 18.2 m held): air control bleeds dash speed only while a key is held | `tools/qa/measure-moves.mjs`, `MOVEMENT_DESIGN.md` | movement |
| 27 | ~~P1~~ fixed (round 11) | Every zone now has a cap bank launcher route: INTAKE (canyon), BOARD CITY (court → overpass), FRAME COMPLETE (checkpoint ledge → high right ledge) | `THERMAL_SYSTEMS.md` | slice |
| 28 | ~~P0~~ fixed (milestones 2 + 4) | Story script and finale diorama told the rainy-street story | `story.js`, `finale.js`; `NARRATIVE_BIBLE.md` | 05, 15 |
| 29 | ~~P2~~ fixed (milestone 1) | Ground pound has no movement use outside stomping (rebound jump added) | `MOVEMENT_DESIGN.md` | movement |
| 30 | P2 | `buildRainyNeonStreetDiorama` and its street textures are now unused code in `finaleProps.js` / `zoneTextures.js` (not bundled-in at runtime, but still in the source) | | later |
| 31 | ~~P2~~ fixed (rounds 12–13) | BROWNOUT: pound flare. THERMAL RUNAWAY: a cap bank discharge knocks the heat front back 10 m, and the cast warns when it is at your back | `ENVIRONMENTAL_STORYTELLING.md` | after Dec 25 |
| 32 | P1 | Nobody has listened to the 281 voice clips, the M8 zone beds or the duck squeak; synthetic voices (Kokoro-82M) may mispronounce names | `AUDIO_DIRECTION.md` Voice | owner |
| 33 | ~~P2~~ fixed (round 12) | Subtitles move up while the loading box is open | `docs/audit/slice/m8-loading-tip.jpg` | later |
| 34 | P2 | Duck spots were picked from probed floor heights, not by playing; the board and finale ducks may be too easy or too hard to spot | `ducks.js`, level configs | human |
| 35 | ~~P2~~ fixed (round 12) | EXIT / COOL markers drew over the subtitles; they now fade while a line is on screen | `hud.js` | 12 |
| 36 | ~~P1~~ fixed (round 14) | The settings list grew past short windows and cut off BACK; menus now scroll and keep the selected row in view | `docs/audit/slice/m14-settings-scrolled.jpg` | 14 |
| 37 | P2 | Starting from the title with a gamepad only: browsers don't count a gamepad press as a user gesture, so sound stays off until a key press or click | browser rule | — |
| 19 | info | WebGPU high path never observed by this audit (software WebGL2 only) | `AUDIT.md` | owner |
