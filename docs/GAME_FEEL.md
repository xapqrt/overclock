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
