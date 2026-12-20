# MOVEMENT_DESIGN — OVERCLOCK

Owns *what each verb is for* and the design decisions about movement. `GAME_FEEL.md` owns the implementation, the tuning
keys (`src/game/tuning.js`) and the feel tests; numbers are not duplicated here except where measured for a decision.

## Verbs today (implemented, `src/player/controller.js`)
Run 8.8 m/s · sprint 10.6 m/s (+2.2 °C/s) · jump 10.6 m/s with apex hang and release cut · double jump (85 % height) ·
wall jump (10.2 up, 5.9 out, 0.15 s steer lock) · dash 0.16 s, cooldown 0.9 s (+≈1.6 °C) · ground pound (32 m/s) ·
stomp bounce 9.5 m/s · coyote 0.10 s · input buffer 0.12 s for jump, dash and pound · momentum carry off moving platforms.

## Measured: what each move covers (2026-12-19)
`node tools/qa/measure-moves.mjs` drives the real controller at 60 Hz on flat ground. Reach = horizontal distance from
take-off to landing at the same height (or, for the standstill dash, until stopped).

| Move | exitSpeed 0 (shipped) | exitSpeed 5 | exitSpeed 8.8 |
|---|---|---|---|
| Dash from standstill (ground, until stopped) | **9.39 m** / 0.47 s | 4.85 m / 0.22 s | 5.12 m / 0.25 s |
| Running jump (held) | 9.24 m / 1.05 s | 9.24 m | 9.24 m |
| Running jump + double jump at apex | 14.08 m / 1.60 s | 14.08 m | 14.08 m |
| Running jump + dash at apex (forward held) | **18.23 m** / 1.07 s | 12.57 m | 12.75 m |
| Running jump + double + dash (forward held) | **23.22 m** / 1.63 s | 17.56 m | 17.74 m |
| Running jump, forward *released*, dash at apex | **23.34 m** / 1.08 s | 10.15 m | 12.00 m |

Frame-rate independence for the shipped dash was already shown (`feel-framerate.mjs`, 7/7, ±0.22 % at 24–144 Hz).

## Finding: the dash problem is consistency, not length
1. With the shipped dash (exitSpeed 0) the drone keeps the full ~31 m/s dash speed and only air drag (4 m/s²) or air
   control removes it. **Holding forward** lets air control pull speed back toward 8.8 m/s, so a jump-dash carries 18 m.
   **Releasing the stick** leaves only the weak drag, so the same jump-dash carries **23 m**. Letting go of a key should
   never make you go further; players will find this and it will feel like a bug, not a skill.
2. On the ground the shipped dash travels 9.4 m in 0.47 s (5 m dash + skid). The 5 m design number is only reached with
   exitSpeed ≈ 5–8.8.
3. INTAKE's two teaching gaps are 3.8 m and 4.6 m under a 2.05 m baffle (`intake.js` section 4). Both are crossable with
   every candidate dash, so INTAKE does not force the decision. BOARD and FINALE gaps have **not** been measured yet.

## Recommendation (do not change the shipped value until the comparison below is done)
- First fix the inconsistency, independent of length: an **over-speed decay** in the air that applies whether or not the
  stick is held (speed above walk speed decays toward it at a fixed rate). This makes "release = shorter", never longer.
- Then compare three candidates in the tuning panel on all three zones: shipped (exitSpeed 0 + decay), **carry**
  (exitSpeed ≈ 12), and **crisp** (exitSpeed 8.8). Measure for each: reach table above, every gap on the main line still
  crossable without dash where the zone teaches it, heat per second saved, and route times from telemetry.
- My expectation: **carry** keeps the speed fantasy and the skill ceiling while removing the release exploit, and is the
  likely winner. This is a hypothesis until telemetry and a human playtest agree.

## Movement depth proposals
| Feature | Exists? | Improves core? | Systems touched | Complexity | Perf | Risk | Slice? |
|---|---|---|---|---|---|---|---|
| Momentum-preserving landings | Partly (ground accel snaps speed above max down in 0.08 s) | Yes, pillar 1 | controller ground accel | S | none | Overspeed through tight routes | Yes, with over-speed decay |
| Jump buffering / coyote | Yes (0.12 s / 0.10 s) | — | — | — | — | — | Keep |
| Air control | Yes (65 %) | — | Fix release asymmetry above | S | none | — | Yes |
| Ground-pound rebound | No | Yes: gives pound a movement use, feeds FAN SURGE breakers | controller pound landing, input buffer | S | none | Height creep: cap at 1.25 × jump | **Yes** |
| Dash → wall-jump redirection | Unmeasured (wall jump sets fixed velocities, so dash speed is probably lost) | Yes, skill ceiling | wallJump | S | none | Wall-climb loops: keep 0.15 s lock | Yes if cheap |
| Slide → jump transfer | No | Medium | New verb, animation, crouch collider | L | none | Scope, tuning | **No** (postpone) |
| Perfect landing | No | Medium | Land timing window, VFX/SFX | M | none | Invisible mechanic unless taught | No (postpone) |
| Context airflow | Only FAN SURGE tailwind (`intakeFanSurge.js applyWindPush`) | Yes, pillar 3 | new `AirflowVolume`, controller external velocity | M | small (box tests) | Fighting player control | **Yes** (FAN SURGE) |
| Consistent collision | KCC hitch fix, hysteresis, platform carry done (milestone 2) | — | — | — | — | — | Keep tests green |
| First-person camera | Land dip, FOV kick, bob/shake toggles done | — | — | — | — | — | Keep |

## Acceptance (movement milestone)
- Release-vs-hold asymmetry ≤ 5 % in the reach table.
- Every reach number reproduced at 30/60/144 Hz within 1 %.
- All main-line gaps in all zones listed with their minimum required verb, and still crossable after the dash decision.
- `physics-kinematic.mjs` 11/11 and `feel-framerate.mjs` 7/7 still pass.
- Human playtest (owner): the three dash candidates, 5 min each, choice recorded in `GAME_FEEL.md`.

## Milestone 1 results (2026-12-19)
- **Air over-speed decay** (`move.airOverspeedDecay` = 45 m/s²): above run speed in the air, the excess decays at one rate
  whether or not a key is held; input only steers, pulling back brakes. Measured with the shipped dash (exitSpeed 0):

  | Move | Before | After |
  |---|---|---|
  | Running jump + dash, forward held | 18.23 m | 18.53 m |
  | Running jump + dash, forward released | 23.34 m | **18.22 m** |
  | Running jump + double + dash | 23.22 m | 23.53 m |
  | Ground dash from standstill | 9.39 m | 9.39 m (ground untouched) |

  Release-vs-hold asymmetry went from 28 % to 1.7 %, and the held distances every zone was built around moved ≤ 1.6 %.
  45 was picked from a sweep (14 / 22 / 30 / 45 / 60) as the value that keeps held reach where it was.
- **Dash length:** unchanged on purpose (exitSpeed 0, ~9.4 m on the ground). The three candidates are still one key in
  `?tune=1`; the choice needs the owner's playtest.
- **Ground-pound rebound:** a jump pressed up to 0.12 s before (buffered) or 0.2 s after a pound landing jumps 1.26 × as high
  (3.23 m vs 2.57 m apex). A jump press during the pound now stays buffered for the landing instead of turning into a
  double jump mid-pound. Feedback: second shockwave ring + stomp click.
- Tests: `physics-kinematic.mjs` 11/11, `feel-framerate.mjs` 7/7, `measure-moves.mjs` table above.
- Needs a human: whether 45 feels like "momentum" or "brakes"; whether the rebound is discoverable without a hint.

## Round 15 (2026-12-20): DASH setting for the playtest

Settings → DASH switches the two candidates without code: **LONG SKID** (shipped, `exitSpeed 0`, 9.4 m from standstill,
jump-dash 18.2 m) and **CRISP** (`exitSpeed 8.8`, 5.1 m, jump-dash 12.8 m). Default stays LONG SKID until the owner picks.
BOARD and FINALE gaps are still unmeasured with CRISP, so a gap that needs the skid may become a wall-jump or a miss.
Launch flight now widens the FOV by 11° and draws light speed streaks (0.55 of the dash blur) until landing.
