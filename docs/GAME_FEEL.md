# GAME_FEEL — OVERCLOCK

Root `DESIGN.md` §5 holds the original feel table. This file records what the code actually does, what is wrong, and the plan for the GAME FEEL milestone.

## Current values (read from `src/player/controller.js`, `src/player/input.js`)
| Parameter | DESIGN.md | Code | Note |
|---|---|---|---|
| Max speed / sprint | — | 8.8 / 10.6 m/s | |
| Ground accel / decel | 0.12 s / 0.08 s | 0.12 s / 0.08 s | ✓ |
| Air control | 65 % | 65 % accel, air decel 4 m/s² | |
| Gravity | — | −24 m/s² | |
| Jump v / double jump | — / 85 % height | 10.6 / 10.6·√0.85 m/s | ✓ |
| Coyote / jump buffer | 0.10 / 0.12 s | 0.10 / 0.12 s | buffer only for Space |
| Variable jump | release → 40 % | ✓ | |
| Apex hang | ×0.5 | ×0.5 when \|vy\| < 2.8 and held | ✓ |
| Fall gravity / terminal | ×1.6 / capped | ×1.6 / −34 m/s | ✓ |
| Wall jump | 60°, 0.15 s lock | vy 10.2, out 5.9, lock 0.15 s | ✓ |
| Dash | 0.16 s, ~5 m, 0.9 s cd, 3-frame hitstop, +8° FOV | ✓ | |
| Ground pound | 0.08 s freeze, fast fall, 0.06 s hitstop | ✓ (fall −32 m/s) | |
| Landing dip | max 6 cm | ✓ spring 220/24 | |
| Head bob | — | 2.5 cm vertical, 1.4 cm lateral | no toggle |
| Strafe roll | — | 0.022 rad | no toggle |

## Problems found
1. **Constants scattered** across `controller.js`, `heat.js`, `input.js`, `game.js`. No runtime tuning.
2. **Moving platforms**: jump off a rotating/translating kinematic platform does not land back on it (test fails); board ferries are dynamic bodies and drift ~0.41 m per 10 s under a standing player (headless measurement).
3. **Input**: only jump is buffered by time. Dash and pound are booleans consumed on the next fixed step whether or not they fire (`input.js:179–186`, `controller.js` dash/pound blocks), so a dash pressed 1 frame before the cooldown ends, or a pound pressed 1 frame before leaving the ground, is silently dropped. No gamepad. No rebinding.
4. **Frame-rate**: below 20 fps the game slows down (rawDt cap 0.05 s). On 120 Hz displays the camera follows a 60 Hz-stepped body (*inferred* judder).
5. **Motion comfort**: head bob, strafe roll and throttle frame-holding cannot be turned off.

## Plan (milestone 2, one subsystem at a time)
1. `src/game/tuning.js`: single exported object for movement, camera, heat, feedback; controller/heat read from it live.
2. Dev tuning panel (`?tune=1` only, never in a normal build path): sliders for every tuning key, copy-as-JSON button.
3. Physics: kinematic ferries + air-carry (draft patch exists, held from the audit commit). Extend `physics-kinematic.mjs` to 8+ cases incl. the board ferry.
4. Input: timestamped buffers for jump/dash/pound (expire at 0.12 s); gamepad (Standard Gamepad mapping, deadzone 0.15, right-stick look with acceleration curve); rebinding UI later (QUALITY milestone) if time allows.
5. Camera: render interpolation of the player position between fixed steps; settings for head bob and camera shake intensity.
6. Frame-rate tests: run the physics/feel tests at 30, 60, 120, 144 Hz simulated frame deltas; assert jump height and dash distance within 2 %.

## Acceptance
- `node tools/qa/physics-kinematic.mjs` all pass (≥ 8 cases).
- Jump apex height and dash distance identical within 2 % at 30/60/120/144 Hz (new test).
- Every value in the table above lives in `tuning.js` and is adjustable at runtime.
- Needs a human: 10 minutes of play on the Mac with a controller and with keyboard; report "floaty / sticky / fair" per verb.


---

## Milestone 2 results (2026-12-19)

### What changed
| Subsystem | Change | Files |
|---|---|---|
| Moving platforms | Air carry (jump/step off a kinematic platform keeps its horizontal frame while it is below, ≤ 2.2 s, then hands over its point velocity); ground probe at edges; board ferries kinematic | `controller.js`, `board.js` |
| Running hitch | Rapier KCC sometimes hit the floor at toi 0 and cancelled the whole move: **1.4 % of running steps froze** on flat ground (28 of 1,979 measured). Retry without the downward part when every contact is floor. Now 0 | `controller.js` |
| Ground flicker | KCC occasionally pops the capsule a few cm up for one step → air deceleration → +0.3 m post-dash skid. Grounded hysteresis (ray ≤ 12 cm) | `controller.js` |
| Tuning | `src/game/tuning.js`: every movement, camera, shake, gamepad and heat constant; systems read it live | `tuning.js`, `controller.js`, `heat.js`, `input.js` |
| Tuning UI | `?tune=1` panel (separate 3 kB chunk), `` ` `` toggles, changed values highlighted, COPY CHANGES → JSON, persists in `localStorage.overclock_tuning_dev`; console `__ocTuning` | `src/ui/tuningPanel.js`, `main.js` |
| Input buffering | Jump, dash and pound presses all buffered for `jump.bufferTime` (0.12 s) and only consumed when they fire | `input.js`, `controller.js` |
| Gamepad | Standard mapping: left stick move (analog speed), right stick look (`gamepad.lookSpeed`, response curve), A jump, X/RB/RT dash, B/R3 pound, LT/L3 sprint, Start pause/resume, Back restart. Radial deadzone 0.15 | `input.js`, `game.js` |
| Bindings | `src/game/bindings.js`: rebindable keyboard actions saved to `localStorage.overclock_bindings_v1` (UI for rebinding comes in the quality milestone) | `bindings.js`, `input.js` |
| Camera | Render interpolation between fixed steps (smooth at 120/144 Hz); land-dip spring sub-stepped (stable at any frame time); FOV/roll smoothing made frame-rate independent | `controller.js`, `game.js` |
| Comfort | Settings: SCREEN SHAKE OFF/LOW/FULL, CAMERA BOB ON/OFF (bob + strafe roll). Title and pause settings share one list | `screens.js`, `settings.js` |
| Slow frames | Frame Δ cap 0.05 → 0.1 s and accumulator 4 → 6 steps: the game no longer runs in slow motion between 10 and 20 fps | `game.js` |

### Verified
- `node tools/qa/physics-kinematic.mjs` → **11/11 pass** (was 6/7): static, kinematic still/translating walk; stand on translating platform; ride rotating blade; jump on rotating blade and land back; run-jump onto static ground; stand on board ferry 10 s (drift 0.0000 m, was ~0.41 m); jump in place on ferry; walk off moving platform keeps momentum (2.91 of 3 m/s); 30 s run with no freeze steps.
- `node tools/qa/feel-framerate.mjs` → **7/7 pass**: 30, 60, 120, 144 Hz, 60 and 144 Hz with ±35 % frame-time jitter, 24 Hz ±20 %. Jump apex 2.570 m at every rate; dash travel within 0.22 %; 10 m run in 1.200 s (72 steps) at every rate.
- In the browser (WebKit, software WebGL2): game boots with and without `?tune=1`, no console errors; settings show the new rows; real key events (W held, Space) move and jump the drone.
- Found and fixed during this check: the land-dip spring diverged at 0.1 s frame times (camera flew to y = 7×10⁶ in the software renderer).

### Tuning keys (`src/game/tuning.js`)
| Group | Keys |
|---|---|
| move | walkSpeed 8.8, sprintSpeed 10.6, accelTime 0.12, decelTime 0.08, airControl 0.65, airDecel 4, airOverspeedDecay 45 |
| jump | velocity 10.6, doubleHeightRatio 0.85, gravity −24, apexHangSpeed 2.8, apexHangScale 0.5, fallGravityScale 1.6, terminalVelocity 34, releaseCut 0.4, coyoteTime 0.1, bufferTime 0.12, airJumpCarry 0.85 |
| wallJump | upSpeed 10.2, outSpeed 5.9, steerSpeed 1.8, lockTime 0.15 |
| dash | duration 0.16, distance 5, cooldown 0.9, hitstop 0.05, fovKick 8, fovKickTime 0.25, exitSpeed 0 |
| pound | hangTime 0.08, fallSpeed 32, keepHorizontal 0.25, hitstop 0.06, reboundWindow 0.2, reboundScale 1.05 |
| stomp | bounceSpeed 9.5 |
| camera | bobVertical 0.025, bobLateral 0.014, bobRate 1.45, strafeRoll 0.022, landDipMax 0.06, landDipPerSpeed 0.0025, landDipSpring 220, landDipDamping 24, sprintFovBoost 2.5, mouseScale 0.0022, pitchLimit 1.48 |
| shake | pound 0.12/0.25, stomp 0.06/0.2, knockback 0.1/0.22 (amp m / time s) |
| gamepad | deadzone 0.15, lookSpeed 3.2, lookExponent 2 |
| heat | sprintRate 2.2, dashRate 10, heatsinkScale 0.75 |

Defaults are unchanged from the shipped feel except where a bug was fixed. No value was re-tuned without a human playing.

### Needs a human (on the Mac)
1. **Dash length.** Measured total travel from standstill is **~9.4 m** (5 m dash + ~4.4 m skid at ground deceleration), not the ~5 m in DESIGN.md. `dash.exitSpeed = 8.8` gives a crisp ~5.4 m dash. Play both; some gaps may rely on the skid.
2. Air carry on the fan blades and ferries: does landing back feel natural or "magnetic"? Tune `AIR_CARRY_MAX` in `controller.js` if needed.
3. Gamepad: look speed and curve (`gamepad.lookSpeed`, `lookExponent`), button layout. Not testable here (no controller).
4. Render interpolation on the Air's 60 Hz panel and an external 120 Hz display: any added input lag noticeable?
5. Shake LOW vs FULL, camera bob off.

### Still open
- Rebinding UI (bindings module is ready) → quality milestone.
- Haptics (gamepad `vibrationActuator`) not added; browser support is uneven.
