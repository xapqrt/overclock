# THERMAL_SYSTEMS — OVERCLOCK

Owns the heat economy and the proposed **thermal discharge** mechanic. `GAME_DESIGN.md` points here for heat numbers.
Values live in `src/game/tuning.js` (`heat` group) and `src/game/heat.js`; level heat rates in each level file.

## The economy today (read from code 2026-12-19)
| Term | Value | Notes |
|---|---|---|
| Start | 45 °C, **reset at every zone start** | `heat.resetLevel()` in `loadLevel` |
| Passive | 1.05 / 1.35 / 1.5 °C/s (INTAKE / BOARD / FINALE) | |
| Sprint | +2.2 °C/s | |
| Dash | +10 °C/s × 0.16 s ≈ +1.6 °C | |
| Leak hazard | level-defined °C/s | |
| Cooler | −15 °C, single use per life | |
| Heatsink upgrade | every gain × 0.75 | permanent after purchase |
| Throttle | ≥ 90 °C: simulation × 0.6 and held frames (presentation only; reduce-flashing aware) | |
| Shutdown | 100 °C → zone restart | |

## Derived costs (computed from the values above and `MOVEMENT_DESIGN.md` measurements)
| Action | Time vs walking | Heat cost | Heat per second saved |
|---|---|---|---|
| Sprint 10 m instead of walking (INTAKE) | 0.94 s vs 1.14 s (−0.20 s) | 3.07 °C vs 1.19 °C (+1.88) | **≈9.7 °C per s saved** |
| Ground dash 9.4 m instead of walking | 0.47 s vs 1.07 s (−0.60 s) | +1.6 °C (+ passive) | **≈2.7 °C per s saved** |
| Idle headroom to throttle, no actions | INTAKE 43 s · BOARD 33 s · FINALE 30 s | | |
| With all coolers used | INTAKE +57 s (4 coolers) · BOARD +44 s · FINALE +30 s | | |

What this says:
- **Sprint is a bad trade** compared to dash (3.5× the heat for each second saved). Expert routes will dash-chain and
  barely sprint. That is fine, but sprint then needs a reason (it is the only sustained speed; keep it for long straights).
- **Coolers are almost mandatory** for an expected 45–70 s first clear of INTAKE (43 s idle headroom). They are not a choice
  today because **all four INTAKE coolers sit on the main line at x = 0** (`intake.js` level config). The "cool line vs hot
  line" described in `LEVEL_DESIGN.md` does not exist yet: no zone has an alternate route in code.
- Heat resets per zone, so nothing banks across zones. Keep it: it makes every zone a clean heat puzzle and restarts fair.

## Thermal discharge (proposal)
**Fiction.** D-07 carries a thermoelectric module. Pressing **INTERACT** at a compatible receptor converts stored heat into
charge (the Seebeck effect, the same physics as real thermoelectric generators) and the receptor does work with it.

**Rules (v1, deliberately small)**
1. One new action: **INTERACT** (default `E`, gamepad `Y`/top face button), contextual, shown only within 2.2 m of a receptor.
   Also used for records (`INTERACTION_DESIGN.md`). No other new binding.
2. A receptor has a **charge requirement** `C` (°C) and is either *uncharged* or *charged*.
3. Discharging is allowed only when `temp − C ≥ 45` (you cannot go below the start temperature, so it can never be
   used as a free cooler from a cold state). On discharge `temp −= C`, the receptor charges.
4. Each receptor works **once per life**; respawning at a checkpoint resets receptors after it. No cooling loops.
5. Receptors only ever open **optional** routes or advantages. Every required path has a no-discharge alternative, and
   heat is always player-generatable (dash, sprint), so a receptor can never softlock a run.
6. Heatsink upgrade conflict: the heatsink reduces *gains*, not discharge, so with it you reach a receptor colder.
   Rule: receptors check `temp − C ≥ 45`, and C values are tuned so the heatsink run can still meet them with ≤ 3 dashes.
   The heatsink stays a net advantage (more headroom) while the no-heatsink run gets more discharge opportunities.

**The decision it creates.** A cooler before a receptor removes 15 °C you might need for the receptor; arriving hot risks
throttling on the way. A good route spends heat *on purpose*: sprint into the receptor, discharge, skip the cooler.

**INTAKE v1 receptor: CAP BANK launcher (proposal).** At the heatsink canyon entrance, a capacitor bank on a spring-loaded
maintenance sled. C = 20 °C. Charged, it launches the drone to the upper manifold bridge (z ≈ −61), skipping the wall-jump
canyon (≈ 6–9 s saved, inferred). Uncharged, the canyon wall-jump route is the normal path. The canyon mid-ledge cooler
(z = −46) sits *on the canyon route*, so the launcher route gives up that cooler: that is the trade.

**Feedback.** Receptor idle: dark copper coil with a cold blue status LED and a datasheet tag `CAP BANK · 20 °C`. In range:
tag highlights, HUD gauge shows a ghost tick at `temp − C`. Discharge: 0.35 s camera-free animation, gauge needle drops,
coil glows amber then white, rising capacitor whine (synth, spatial), mechanism moves. Not enough heat: tag shows
`NEED 65 °C`, short low buzz, nothing else happens.

## Feature assessment
| Feature | Exists? | Improves core | Affects | Complexity | Perf | Risk | Assets | Slice? |
|---|---|---|---|---|---|---|---|---|
| Thermal discharge (INTERACT + receptor) | No | Yes, pillar 2 | heat.js, input/bindings, HUD gauge, new receptor module, narrator, telemetry | M | negligible | Becoming a second cooler; mitigated by rules 3–4 | procedural coil prop, synth sounds | **Yes, one receptor** |
| Move 1–2 coolers off the main line | No | Yes, makes coolers a choice | intake.js config + a short side ledge | S | none | Harder first clear: telemetry check | none | **Yes** |
| Heat telemetry (heat per action, per zone) | No | Prerequisite | heat.js, dev overlay | S | none | none | none | **Yes (milestone 1)** |
| Receptors in BOARD (power routing) and FINALE | No | Yes | board.js, finale.js | M each | small | Scope | props | P1, after slice |
| Banking heat across zones | No | No: unfair restarts | — | — | — | — | — | **Reject** |
| Upgrade rework around discharge | No | Maybe | upgrades.js | M | none | Needs telemetry | — | P1 |

## Acceptance (slice)
- Telemetry shows, over 5 human first clears of INTAKE: peak temp 80–88 °C on at least 3, at least one run that skips a
  cooler, and the launcher used on at least one run.
- No softlock possible: an automated check teleports to each receptor at 45 °C and confirms the alternative route exists.
- Discharge cannot lower temp below 45 °C (unit test on heat.js).

## Milestone 2 results (2026-12-19)
Implemented as proposed: `src/game/interactables.js` (registry, prompt, CAP BANK, record), INTERACT action (`E`,
gamepad `Y`, rebindable), `heat.addHeat(-C, false, 'discharge')` with the 45 °C floor, `player.launch()` (ballistic, no air
control or over-speed decay for the flight, no apex hang), level config `interactables` in `intake.js`.
- **Checked headless (software WebGL2):** at 52 °C the tag reads `CAP BANK · NEED 65 °C`; at 76.7 °C it reads
  `[E] DISCHARGE 20 °C · CAP BANK · → 57 °C`; a real `E` key press dropped the drone to 57.8 °C; standing on the sled
  launched it onto the upper manifold bridge (rest at z −67.8, y 10.54). Frames: `docs/audit/slice/m2-*.jpg`.
- **Checked in Node:** `node tools/qa/launch-arc.mjs` rebuilds the canyon colliders and lands the real controller on the
  bridge with and without jump held (2.7 m margin before the bridge end).
- Once per life: receptors reset on respawn and zone restart. Telemetry logs every use (`interactions`).
- Not yet true: the trade "launcher route gives up the mid-ledge cooler" holds, but both routes reach the bridge cooler at
  z −66; that cooler moves off the line in milestone 3. Heat values (C = 20) still need human runs.

## Cap banks in every zone (round 11, 2026-12-20)

| Zone | Bank | Charge | Sled → target | Skips |
|---|---|---|---|---|
| INTAKE | left of the canyon mouth | 20 °C | thermal pad → upper manifold bridge | wall-kick canyon and its cooler |
| BOARD CITY | right side of the court | 22 °C | court (z −7.5) → overpass (z −43.5) | cap row 1, the heat sink, cap row 2 (3 tokens, 1 cooler) |
| FRAME COMPLETE | checkpoint ledge | 24 °C | ledge (z −7) → high right ledge (z −28.5) | memo 4 and two middle ledges; the summit climb stays |

Launch landings now keep 25 % of horizontal speed on touchdown (`controller.js` `launchCatch`), so the drone stops within
~1 m of the aim point instead of skidding 4–6 m. Headless checks: BOARD rests at (−1.0, 6.4, −43.6), FINALE at (1.8, 10.6, −28.1);
`launch-arc.mjs` still passes for INTAKE. The FINALE bank first aimed at the summit; that landed next to the exit and skipped the
whole climb, so it was moved.

## THERMAL RUNAWAY interplay (round 13)

A discharge at the FRAME COMPLETE cap bank during the chase pushes the heat front back 10 m (`finaleThermalRunaway.js`), so the
bank is both a shortcut and a breather. When the front gets within 4 m the first time in an attempt, WATCHDOG and AGENT/7B warn
you (`runaway:close`, critical). The push scene replaces the discharge line in the same tick (`runaway:pushed`, critical).
