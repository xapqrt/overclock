# QUALITY_REPORT — OVERCLOCK commercial quality review (milestone 5)

Date 2026-12-19. Evidence: `docs/audit/quality/` (before/after, WebGL2 low path, software renderer, 1280×800 and 1280×720).

## Prioritised findings
| # | Pri | Finding | Evidence | Status |
|---|---|---|---|---|
| 1 | P0 | **First frame**: the title menu appeared over an empty grey gradient for the first seconds while the scene's shaders compiled; the first real frame then hitched. Same hitch on every zone entry | `before-00` | **Fixed**: each zone load ends with `renderer.compileAsync()` (capped 4 s) + one warm-up render behind a real loading line `COMPILING <ZONE> SHADERS` (`after-00`) |
| 2 | P0 | Pause → SETTINGS crashed (introduced in milestone 2) | milestone 4 | **Fixed** in milestone 4 |
| 3 | P1 | Bill-of-materials screen sat on a flat, blown-out cyan disc (camera left inside the exit vent) | `before-02` | **Fixed**: camera frames the cleared exit from 9 m back (`after-02`) |
| 4 | P1 | First second of a zone stacked zone card, narrator typing, timer, tokens, exit bracket, gauge | `before-03` | **Fixed**: the opening narrator line waits 1.5 s for the zone card (`after-03`) |
| 5 | P1 | No key rebinding | — | **Fixed**: SETTINGS → CONTROLS, click an action and press a key, RESET TO DEFAULTS, saved; title control line reads the live bindings (`after-04`) |
| 6 | P1 | Settings list (16 rows) ran off a 720 p window | — | **Fixed**: dense list style, scrolls if needed (`after-05`) |
| 7 | P1 | Credits listed 3 lines and omitted Poly Haven, Rapier licence, reference code | `before-06` | **Fixed**: full table; OFL licence texts shipped in `public/fonts/` (`after-06`) |
| 8 | P2 | Title copy broke mid-phrase ("THERMAL / SHUTDOWN.") | `before-01` | **Fixed**: three nowrap lines, gamepad mentioned (`after-01`) |
| 9 | P2 | Narrator panel overlapped the pause menu column | pause shots | **Fixed**: narrator hides on pause |
| 10 | P2 | 8 scratch `tools/qa/_dbg*.mjs` files | repo | **Removed** |
| 11 | P1 | UI sounds missing (menus silent) | — | **Fixed** in milestone 4 (move / confirm ticks) |

## Checked and fine (keep)
- Datasheet UI language is consistent: two families (Barlow Condensed, IBM Plex Mono), square corners, 1 px hairlines, copper selection tick, no emoji, no glassmorphism, no glow on UI text. Hover = keyboard selection (same inverted bar). Focus ring copper.
- Real loading line with asset names (no spinner). Instant retry (`R`), < 0.4 s respawn, no "you died" screen.
- Save handling: settings, bindings, volumes, best times, upgrades, ghosts in versioned `localStorage` keys; RESET SAVE DATA exists.
- Debug API (`window.__overclock`) only on localhost / `?debug=1`; tuning panel only with `?tune=1`.

## Remaining issues needing human review
1. **WebGPU high on the Mac** (all of the above was seen on WebGL2 low). Re-run the 8-screen pass there.
2. Share card and BOM screen are large framed panels (`.oc-menu-col.wide`); DESIGN.md prefers text on the image. A lighter layout is a design call.
3. F3/F4 perf overlays are available to players (common in PC games; remove if unwanted: `renderer.js`).
4. Gamepad: menus are mouse/keyboard only (gamepad drives gameplay and pause/resume, not menu navigation).
5. Colour-blind check: temperature uses amber/red plus the `THERMAL THROTTLE` text label, which helps; tokens gold vs coolers cyan untested.
6. Exit torus in the finale (art direction) and the dash length decision (`GAME_FEEL.md`).

## UI pass 2 (2026-12-20, milestone 7)
Owner asked for a cleaner, simpler UI. Changes (before/after: `docs/audit/slice/m7-hud-*.jpg`):
- Dialogue moved from a top-left terminal box to film-style subtitles at the bottom centre: speaker name above the line,
  no panel, two lines at most, older line dimmed. Speaker colours: AGENT/7B copper, WATCHDOG red, HOLT amber italics.
- Temperature: panel, CORE TEMP/TJMAX header, scope graph and tick labels removed. One big number and a thin bar; it is still
  the only element that changes colour.
- Timer smaller and dimmer; the segment/delta row shows only while racing a best time; token counter and event text dimmer.
- **Bug fixed:** since milestone 2 the interaction-prompt CSS had been pasted into `formatDeltaMs`'s template string, so split
  deltas carried CSS text and the prompt had no styling. Both corrected.

## Milestone 8 (2026-12-20): menus, subtitles, sound

- Menus take a standard gamepad: d-pad or left stick moves, A picks, B goes back. A button held when a menu opens is ignored until released.
- Settings gain SUBTITLE SIZE (small / medium / large) and SUBTITLE BACKING (dark band behind the lines). Screenshot: `docs/audit/slice/m8-subtitles-large-backing.jpg`.
- Loading screens show one tip, half controls and half world, with no spoilers past INTAKE. Screenshot: `docs/audit/slice/m8-loading-tip.jpg`.
- Zone beds, heat ticks and the post-surge quiet are described in `AUDIO_DIRECTION.md`. Headless check: `debugState()` reports `zone` and `zoneBed: true` in INTAKE and BOARD.
- Not tested: a real gamepad, and any of this by ear.

## Round 12 (2026-12-20): readability and BROWNOUT

- EXIT / COOL markers that fall on the subtitles fade to 12 % while someone is talking (band measured every 12th frame to avoid forced reflow).
- Subtitles sit higher while the loading box is open, so they no longer touch it.
- Finding a rubber duck shows a HUD line, RUBBER DUCK n/3.
- BROWNOUT: a ground pound in the dark flashes the drone's lamp for ~1.4 s (+1.5 °C each). It reuses the existing emergency light,
  so no light is added and no shader recompiles. AGENT/7B teaches it when the lights go out. Screenshots: `docs/audit/slice/m12-brownout-*.jpg`.

## Round 14 (2026-12-20): bug sweep

- Headless smoke run through all three zones with keyboard input, pause and settings navigation: no script errors or rejected promises.
- Fixed: the settings list (now 21 rows) ran off the bottom of a 760 px window and cut off BACK. Menu lists scroll and the selected row stays in view.
- Found, not fixable in code: a gamepad press can't unlock browser audio (see KNOWN_ISSUES 37).

## Round 15 (2026-12-20): feel and title

- Title said REPAIR DRONE UNIT-01; the story calls you D-07. Fixed. The controls line now lists E USE, and the title shows RUBBER DUCKS n/3 once you've found one.
- DASH setting (LONG SKID / CRISP) and launch-flight FOV + streaks: see `MOVEMENT_DESIGN.md`. Screenshots `m15-title.jpg`, `m15-launch-flight.jpg`.

## Round 18 (2026-12-20): level select

LEVEL SELECT rows are one width now, and each zone shows what you've found there once you've found it: memos heard (MEMO 1/2)
and the duck. Nothing shows for a zone you haven't explored, so the secrets stay secret. Screenshot `m18-level-select.jpg`.
