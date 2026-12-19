# OVERCLOCK — repository audit (Phase 0–3)

Audit date: 2026-12-19. Branch: `claude/project-thread-jmzn19` (= PR #1 head `arena/f21411e2-overclock` @ `10e72ac`).
Contest deadline (from `AGENTS_BRIEF.md`): **2026-12-25**. That is six days, and it shapes every plan below.

## How this audit was done (observed vs inferred)

| Evidence | Status |
|---|---|
| `npm ci` + `npx vite build` | **Observed**: builds clean, 77 modules, 1 JS chunk of 4.55 MB (1.74 MB gzip), `dist/` 20 MB. |
| Running the game | **Observed in a software renderer only.** Headless WebKitGTK (MiniBrowser via WebKitWebDriver) on Xvfb + Mesa llvmpipe. No WebGPU there, so the renderer takes its **WebGL2 / `low` quality** path (no GTAO, no TRAA, normal-buffer MRT off). The intended target path (WebGPU `high` on an M4 MacBook Air) was **not observed**. |
| Frame rate / feel | **Not observable here.** The software rasterizer runs at roughly 3 fps (game clock advanced ~0.65 s per 4 s of wall time; `rawDt` is capped at 0.05 s). No performance number in this repo is backed by a measurement on the reference device. |
| Screenshots | **Observed**: 10 gameplay/menu screens + 6 capture-mode shots in `docs/audit/baseline/`. Scripted with the `window.__overclock` debug API (teleport, setHeat, pause, startLevel). |
| Physics | **Observed**: `node tools/qa/physics-kinematic.mjs` → 6/7 pass. Failing: *jump from rotating blade and land back on it* (player flies off the platform; never lands within 3 s). |
| Other QA scripts (`gameplay-verify.mjs`, `shot.mjs`, `intake-verify.mjs`, …) | **Not run**: they need Playwright Chromium with `--use-angle=metal` (macOS only); no Chromium is available in this environment. |
| Everything else | Read from source; marked *inferred* where behaviour was not seen running. |

Harness used for the screenshots: `tools/qa/webkit/` (committed with this audit so later milestones can re-shoot the same frames).

## Stack and architecture

- **Vite 8, three 0.187 (`three/webgpu` + TSL), Rapier 0.21 compat (WASM inlined)**, plain ES modules + JSDoc. ~22,200 lines of JS in `src/`.
- `src/main.js` boots Rapier, `createRenderer()`, a tiny event bus, then `startGame(ctx)` (or `startCapture` with `?capture`).
- **Game loop** (`src/game/game.js`, 1,106 lines): one `setAnimationLoop`; `rawDt = min(frame Δ, 0.05)`; level `update` once per frame; physics at a **fixed 1/60 s** with an accumulator capped at 4 steps; `prePhysicsStep → world.step → player.fixedUpdate`. Camera, HUD, VFX, audio per frame. State machine: `loading | title | playing | paused | photo | upgrade | transitioning | share`.
- **Render pipeline** (`src/render/renderer.js`): MRT scene pass (beauty, emissive, normals, velocity) → GTAO (high) → selective bloom from the emissive buffer → TRAA (high) / FXAA (low) → macro DoF with auto-focus readback → heat shimmer, throttle tear, edge CA, dash blur → split-tone grade → vignette → ACES → grain. NaN/Inf guards on every MRT output. Dynamic resolution between 0.85× and 1.5× DPR. Procedural studio IBL per zone (`zoneLook.js`).
- **Levels**: three hand-built linear zones made of procedural geometry + a kit (`src/levels/kit/**`) + a far datacenter backdrop (`src/levels/env/**`, 2,100 lines). No glTF models. Textures: 4 Poly Haven CC0 sets, procedural canvas textures, and three 2048-px JPG "photos".
- **Audio**: 100% Web Audio synthesis (no samples): `sfx.js`, a generative adaptive score `music.js`, HRTF spatial emitters `spatial.js`.
- **UI**: DOM overlay (`src/ui/**`), "datasheet" styling, a typewriter narrator (`AGENT/7B`, 38 line banks), photo mode, share card.
- **Persistence**: `localStorage` for settings, best times, upgrades and best-run ghosts.

## The game as it exists

**Loop (observed through the debug API, inferred for real input):** title (live scene) → ZONE 01 INTAKE (128 m route) → bill-of-materials upgrade screen → ZONE 02 BOARD CITY (167 m) → upgrade screen → ZONE 03 FRAME COMPLETE (82 m) → white flood → "rendered frame" diorama → share card with grade, splits and PB.

**Verbs:** run 8.8 m/s, sprint 10.6, jump (10.6 m/s, g = −24), double jump, wall jump, dash (0.16 s, ~5 m, 0.9 s cooldown), ground pound, coyote 0.10 s, jump buffer 0.12 s, apex hang, variable jump.

**The clock is heat.** Core temperature starts at 45 °C and rises 1.05 / 1.35 / 1.5 °C/s by zone. Sprint adds 2.2 °C/s, a dash adds ~1.6 °C (10 °C/s for 0.16 s). Coolers drop 15 °C. ≥ 90 °C throttles: simulation at 0.6× and only every 2nd or 3rd frame is drawn. 100 °C = thermal shutdown = level restart. Enemies: patrolling *bug* (stomp), *leak* (heat zone), *bitflip* (inverts controls for 2 s). 32 tokens across the run buy three upgrades (24 tokens total). One set-piece event per zone (fan surge, brownout, thermal runaway). Best-run ghost, splits, grade S+…B.

**Strongest mechanic:** heat-as-clock coupled to the movement verbs. Every fast verb costs heat, coolers are route nodes, and throttle is a soft fail you can recover from. That is a real routing decision on every screen, and it is what makes the game more than "run to the exit". The ghost + splits + grade layer exists to exploit it.

**Identity:** "real hardware, photographed" — a 4 mm repair drone inside a datacenter GPU, macro-lens look, datasheet UI, a wry AI narrator whose frame you are rendering. It is coherent and original. Keep it.

## What is functional, incomplete, broken, placeholder

| Area | State | Evidence |
|---|---|---|
| Menus, settings, pause, level select, share card | Functional (observed) | `docs/audit/baseline/01,02,07,08c` |
| Kill plane respawn, thermal shutdown restart | Functional (observed via `setHeat(100)`); the 150 ms cut was too fast to catch at 3 fps | `06` |
| Moving platforms (board ferries) | Works but drifts: ferries are gravity-free **dynamic** bodies steered by velocity (workaround comment in `board.js:203`); a headless test measured 0.41 m rider drift over 10 s | `board.js:203–220` |
| Jumping on rotating/kinematic platforms | **Broken** (test fails) | `physics-kinematic.mjs` |
| Gamepad | **Missing** (no `getGamepads` anywhere) | grep |
| Rebinding | **Missing**; keys hard-coded in `input.js:41–47` | |
| Volume control | **Missing**; settings only has AUDIO ON/OFF | `screens.js:160–170` |
| Reduce flashing | **Partial**: hides the damage vignette and HUD tear, but not the throttle frame-holding (`heat.js:110`), the post-FX tear shader, or the finale white flood | `hud.js:170,351` |
| F3 perf overlay | Misleading below 4 fps: the EMA ignores frames > 250 ms | `renderer.js:650` |
| Below 20 fps | Game slows down rather than dropping frames (`rawDt` cap 0.05) | `game.js` loop |
| Asset licensing | **Gap**: `die-wafer.jpg`, `pcb-macro.jpg`, `rendered-frame.jpg` (3.7 MB, 2048² / 2720×1530, no EXIF) have **no source or licence in CREDITS.md**. The two font families (OFL) are not credited either. | `CREDITS.md` |
| QA scripts | Partly dead: eight `_dbg*.mjs` scratch files; real tests are Mac-only | `tools/qa/` |
| Multi-agent scaffolding | `OWNERSHIP.md`, `AGENTS_BRIEF.md` describe a team that no longer exists | root |

## Phase 1 — creative direction

**Pitch:** *You are a 4 mm repair drone racing heat through a server GPU to finish one frame before the silicon cooks.*

- **Genre / audience:** first-person precision platformer / speedrun-lite. Players of Neon White, Ghostrunner, Celeste speedrun culture, and hardware enthusiasts who will recognise every part. 10–20 minute sessions, retry-heavy.
- **Core fantasy:** being tiny and fast inside a machine you own but have never seen this close.
- **Pillars:** (1) **Heat is the clock** — every decision is spend-heat-or-save-it. (2) **Real hardware, photographed** — accuracy is the spectacle. (3) **Instant retry, readable mastery** — death costs < 0.4 s; splits, ghosts and grades show improvement.
- **USP:** a resource-timer platformer where the resource is a believable physical system, in a setting no one has built at this scale and fidelity.
- **Core loop (10–60 s):** read the route → choose sprint/dash vs. coolers → execute → hit exit or throttle. **Secondary loop (run):** collect tokens → install one part → next zone → grade + PB. **Long term:** S+ grades, ghost races, all tokens.
- **Moment-to-moment decisions:** dash now (+1.6 °C, ~0.4 s saved) or walk; detour to a cooler (−15 °C) or push through; stomp or avoid a bug; take the token off-line.
- **Skill ceiling:** dash-chains, wall-kick shortcuts, throttle-surfing at 89 °C, cooler skips. The ghost makes it visible.
- **Failure / retry:** fall → checkpoint in < 0.4 s; shutdown → level restart; `R` instant. Keep it.
- **Emotional pacing:** calm wonder (intake) → busy city (board) → heat-haze climb and release (finale reveal).
- **Sound identity:** fan wash and coil whine you can feel; a score that tightens with temperature and "tape-stops" at throttle.
- **Environmental storytelling:** silkscreen labels, dust, an AI narrator who is the job you are rendering.

### Three directions

| | A. **Thermal Time Trial** (polish what exists) | B. **Overclock Arcade** (score-attack, procedural sector remixes) | C. **Repair Story** (narrative, more zones, puzzles) |
|---|---|---|---|
| Idea | Same 3 zones, made excellent: tuned heat economy, ghost racing, grades, leaderboard-ready splits | Short sectors re-sequenced per run, score multipliers for heat-risk | 6–8 zones, repair tasks, branching narrator |
| Originality | High (heat-as-clock is the hook) | Medium | Medium |
| Feasibility by Dec 25 | **High** | Low (generator + new content) | Very low |
| Cost | Low–medium | High | Very high |
| Depth | High per minute | Medium (randomness dilutes routing) | Medium |
| Visual potential | Highest (hand-composed shots) | Low (kit-bashed) | High but thin |
| Replayability | High (PBs, ghosts, S+) | High | Low |
| Solo-dev fit | **Best** | Poor | Poor |

**Recommendation: A, Thermal Time Trial.** It uses everything that already works, puts all effort into the frames a judge and a trailer see, and deepens the one mechanic that is original. B and C both add content the project cannot finish to the bar in six days. The cut list in `PRODUCTION_ROADMAP.md` follows from this. *(2026-12-19: direction revisited in `CREATIVE_DIRECTION.md`.)*

## Phase 2 — production quality audit

Scores are not given (nothing was measured on the target). Priority: P0 = blocks a credible submission, P1 = visible to every player, P2 = polish.

| Category | Current | Deficiencies (evidence) | Target / acceptance | Complexity | Priority |
|---|---|---|---|---|---|
| Core gameplay | Heat clock + 6 verbs + tokens + upgrades | Heat economy never tuned on a real run (no telemetry); unknown whether coolers are ever optional | A first clear ends at 80–88 °C peak on 2 of 3 zones; S+ needs ≥ 1 cooler skip. Verified by 5 human runs | M | P0 |
| Player movement | DESIGN.md numbers implemented in `controller.js` | Constants scattered (no tuning file); rotating-platform jump broken; board ferries drift 0.41 m/10 s | All tuning in one module; physics test 7/7; ferry drift < 0.02 m | M | P0 |
| Camera | Bob, land dip, FOV kick, roll, shake | No head-bob toggle (motion sickness); roll on strafe always on | Settings: camera bob, shake intensity 0–100 % | S | P1 |
| Input | Keyboard + pointer lock + drag-look fallback; jump buffer 0.12 s; pound/dash queued | No gamepad, no rebinding, Space-only jump buffer, mouse read per frame (fine) | Gamepad (standard mapping) + rebinding for 7 actions | M | P1 |
| Primary interactions | Stomp, cooler, token, checkpoint | Cooler/checkpoint feedback only via `vfx.js` bursts + synth sound; not observed in motion | Every interaction has sound + camera + world response (DESIGN §5 rule) | S | P1 |
| Physics | Rapier KCC + kinematic pinning hack | Hack flips body types every step (`controller.js:118–150`); dynamic ferries | Kinematic everywhere; keep pinning but test it | M | P0 |
| Animation | No skeletal animation; viewmodel arms procedural | Viewmodel reads as two thin rods and a chrome rail across the bottom 12 % of the screen (`04-normal`) and overlaps the temperature gauge | Viewmodel ≤ 8 % screen, never under HUD, idle sway + land/ dash reactions | M | P1 |
| Environment design | Rich procedural hardware kit, datacenter backdrop | Large flat untextured decks dominate lower half of frames (`03`, `04`); "nothing may look like a building" is mostly honoured | Every walkable surface has mask/weave/silkscreen breakup at gameplay distance | M | P1 |
| Level design | 3 linear corridors, 128/167/82 m, checkpoints, one event each | Routes are single-lane; few alternate lines for skill expression | ≥ 2 meaningful line choices per zone (cooler line vs. dash line) | M | P1 |
| Lighting | Key/rim + emissive LEDs + studio IBL | Low path looks flat and dim (`04`); high path unobserved | Per-zone key/fill/rim ratios documented and screenshot-verified on WebGPU | M | P1 |
| Materials | Procedural PBR, 4 CC0 sets, 3 photo JPGs | Photo JPGs unlicensed (P0 legal); repetition on decks | Every texture credited; no tiling visible at 3 m | S/M | **P0 (licence)** |
| VFX | Dash, landing dust, pound, token, cooler, checkpoint bursts; dust motes | Not observed in motion | Each effect ≤ 0.6 s, ≤ 200 particles, readable on both quality paths | S | P2 |
| Sound design | All synthesized, layered transients, convolver reverb | No samples (fan, foley, impacts sound "synth"); no volume mix | Mixer with master/music/sfx/ambience/ui; recorded or licensed foley for 8 key sounds | M | P1 |
| Music | Generative adaptive score with heat layers + throttle tape-stop | Unheard here (no audio device) | Human listen test | — | P2 |
| Interface | Datasheet HUD, narrator panel, zone card | First 3 s stack 6 HUD elements at once (`03`); narrator panel is an opaque box against DESIGN.md "prefer no panels"; share card is a stacked panel left of centre | Zone card and narrator never overlap; HUD elements fade by rule | S | P1 |
| Accessibility | Sens, invert Y, FOV, shake, reduce flashing | Reduce flashing misses frame-holding, tear shader, white flood; no subtitles toggle for narrator voice; no colour-blind check for amber/red only cue | Reduce flashing disables all four; temp also signalled by text "THROTTLE" (exists) | S | P0 (photosensitivity) |
| Progression | 3 upgrades, 24 of 32 tokens | Fine for scope | Keep; tune costs after playtest | S | P2 |
| Performance | Dynamic resolution, NaN guards, merged geometry | **No measurement on the M4 Air exists**; 4.5 MB single chunk | 60 fps p95 on M4 Air Chrome, measured with F3 + a 60 s capture; first frame < 3 s | M | P0 |
| Code architecture | Clear modules; `game.js` 1,106 lines owns too much | Globals via `window.__overclock`; debug API exposed on any `localhost` | Split game.js into run/level/presentation; gate debug API to `?debug=1` | M | P2 |
| Cohesion | Strong identity in docs | Finale exit ring and bond-wire hoops read "gamey"; "rendered frame" diorama style differs from the rest | Finale matches ART_DIRECTION table | M | P1 |

## Phase 3 — technical direction

The stack can carry direction A. No engine change, no ECS, no new framework.

- **Frame pacing:** fixed 1/60 s physics with accumulator (good). Keep `rawDt` cap but raise to 0.1 s so 10–20 fps devices don't run in slow motion; render interpolation is not needed at 60 Hz but is at 120 Hz ProMotion (player position is stepped at 60 Hz — *inferred* judder on 120 Hz displays; test on the Air's 60 Hz panel first).
- **Input:** buffer all action presses with timestamps, not only Space; sample gamepad once per frame before the fixed steps.
- **Physics consistency:** kinematic platforms everywhere + air-carry (draft exists, held for GAME FEEL).
- **Asset loading:** single 4.5 MB chunk; Rapier WASM inline. Split capture mode + photo mode into dynamic imports (−~0.3 MB, *inferred*). Real loading line exists (`assetLabelFromUrl`).
- **Draw calls / shaders / textures:** not measured. Add `renderer.info.render.drawCalls` and triangle count to the F3 overlay before optimising anything.
- **Spatial audio:** HRTF emitters exist for fan/coil/bug/packet.
- **Save system:** `localStorage`, versioned keys (`_v1`). Fine.
- **Debug tooling:** F3 overlay, `window.__overclock`, capture mode, photo mode. Add the tuning panel (GAME FEEL).
- **Automated testing:** physics test runs in Node (good). Screenshot regression now possible in Linux via `tools/qa/webkit/` (WebGL2 low path only).
- **Platform:** Chrome + Safari on macOS are the targets. Safari's WebGPU is newer; test both.
- **Reference device:** MacBook Air M4, 16 GB, Chrome stable, 1440×900 window, high quality. 60 fps p95.
