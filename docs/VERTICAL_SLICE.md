# VERTICAL_SLICE — ZONE 01: INTAKE

Status: **proposal, waiting for owner approval** (2026-12-19). Replaces the earlier plan that treated the whole three-zone run
as the slice. INTAKE becomes the quality bar; BOARD CITY and FRAME COMPLETE follow its standard afterwards.

## What the slice must prove
Excellent movement · strong identity · a playable introduction with no text tutorial · one thermal discharge interaction ·
a memorable FAN SURGE · environmental storytelling · polished feedback · stable performance · fast restarts.

## INTAKE today (read from `src/levels/intake.js`)
Route 128 m straight line, spawn (0, 5.85, 17.8) → exit (0, 10.4, −110.2). Sections: chassis + backlit fan (1–3), dash gaps
3.8 m and 4.6 m under a low baffle (4, z −16.5…−30), heatsink fin canyon with wall jumps (5), upper manifold bridge and
nickel heat-pipe bridges (6, z −61.5…−113), exit port (9). Four coolers and two checkpoints, all on the main line.
FAN SURGE today: a 6 s global tailwind triggered at 6 % of the route or 13 s in, plus dust and a light pulse; the player
does nothing in it. Heat rate 1.05 °C/s. One linear route.

## Slice beat sheet (target)
| # | Place (z) | Beat | Teaches / asks | New work |
|---|---|---|---|---|
| 1 | Spawn deck (+18) | Fan fills the view, blade shadows sweep the deck, sticker "RECON CLUSTER — DO NOT POWER OFF" | Look, move | Sticker; verify shadows |
| 2 | Fan crossing (+10…0) | Ride the blades; **D-06** wedged in the guard; one line | Jump, double jump | D-06 prop + line |
| 3 | Post-fan deck (+4) | Cooler moved 2 m onto a side ledge | First heat choice | Config change |
| 4 | Dash gaps (−16…−30) | Practice gap, then real gap | Dash | none |
| 5 | Canyon mouth (−34) | **CAP BANK** receptor: discharge 20 °C to launch to the upper bridge, or take the canyon | Thermal discharge | Receptor + launcher + INTERACT |
| 6 | Canyon (−36…−60) | Wall-jump route with the mid-ledge cooler | Wall jump | none |
| 7 | Upper bridge (−61…−70) | Checkpoint; **record #1** terminal 2 m off the line | Optional story | Terminal prop + text |
| 8 | Heat-pipe bridges (−70…−100) | **FAN SURGE v2**: the fan behind you over-speeds; airflow volumes push along and across the bridges; three **breaker plates** to pound, each steps the fan down | Pound; ride or calm the wind | Airflow volumes, plates, pound rebound, surge director rewrite |
| 9 | Pre-exit deck (−101) | Surge settles; 4–6 s of near quiet; last cooler | Breathe | Audio |
| 10 | Exit (−110) | Split, delta, AGENT/7B: "Routine," it says, not quite meaning it | — | Lines |

FAN SURGE v2 decision for the owner: **(a)** plates are optional (unpounded, the wind stays strong but crossable, faster for
experts, riskier for everyone), or **(b)** the surge keeps escalating until all three plates are tripped. I suggest (a): it
creates a choice and cannot softlock; (b) matches the brief's "must stabilize" wording more literally.

## Prioritized implementation plan (each step is its own reviewable commit; owner approves each milestone)
| Order | Work | Depends on | Size |
|---|---|---|---|
| 1 | Run telemetry + diagnostics (`PERFORMANCE_BUDGET.md`) | — | S |
| 2 | Movement: air over-speed decay, pound rebound, dash candidates in the panel, gap survey of all zones | 1 | S–M |
| 3 | INTERACT action + interactables registry + CAP BANK receptor (greybox first) | 1 | M |
| 4 | Narrative system extensions (priorities, persistence, proximity, first/repeat run, narrator setting) + new INTAKE lines | — | M |
| 5 | INTAKE environment: cooler move, D-06, sticker, terminal, paste/dust, verify fan shadows | 3, 4 | M |
| 6 | FAN SURGE v2: airflow volumes, breaker plates, director, dust, audio | 2, 3 | M–L |
| 7 | Materials/lighting/audio polish pass on INTAKE only, same-camera before/after | 5, 6 | M |
| 8 | Playtest round + tuning from telemetry | all | S |

## Acceptance (all on the reference Mac unless stated)
- p95 frame time ≤ 16.7 ms in INTAKE on WebGPU high; WebGL2 path runs without errors (Mac numbers pending today).
- Restart (death → control) ≤ 0.4 s measured by telemetry.
- 5 first-time players finish INTAKE without being told a control beyond the title line; 3 of 5 use the CAP BANK or say they
  saw it; 3 of 5 mention D-06; peak temp 80–88 °C on at least 3 runs.
- FAN SURGE: no tester falls more than twice in it on the first try; at least 2 testers trip all plates.
- Headless suites still green: `physics-kinematic.mjs`, `feel-framerate.mjs`, plus a new interactables test.
- Every visual change has a same-camera before/after in `docs/audit/`.

## Playtest script (owner, 10 minutes per tester)
Fresh profile (clear localStorage), say nothing but "play INTAKE". Note: first death place, whether they use the CAP BANK,
read the record, pound the plates, and what they say about the dead drone. Paste `__overclock.runReport()` afterwards.

## Build status (2026-12-19)
| Beat | State | Evidence |
|---|---|---|
| 1 Spawn asset tag | Done: printed tag on the spawn deck | `docs/audit/slice/m3-spawn-asset-tag.jpg` |
| 2 D-06 at the fan | Done: prop + proximity line (fired headless) | `m3-d06-at-fan.jpg` |
| 3 Off-line coolers | Done: post-fan cooler at x 3.0; bridge cooler at x −3.1 beside the leak | `intake.js` coolers |
| 5 CAP BANK launcher | Done (milestone 2) | `m2-capbank-prompt.jpg`, `launch-arc.mjs` |
| 7 Record #1 | Done: moved to x 3.1, z −63.4 so it doesn't sit on breaker 1 | `m2-record-read.jpg` |
| 8 FAN SURGE v2 | Done, option (a): starts at z ≤ −62.5, tailwind + crosswind gusts, dust, three pound plates step the fan down by thirds (all three end it), ends at the pre-exit deck | `m3-fan-surge-breaker.jpg`; headless: one real `C` pound tripped plate 1 (level 1 → 0.67) |
| 9 Quiet stretch | Partly: surge fades at z −99.5; no dedicated audio silence yet | |
| Aged paste / dust bunnies | Not done | |

Needs a human: whether the crosswind (7.5 m/s² peak in the air, 55 % on the ground, 2.6 s period) is fair on the 1.7 m pipe
bridges; whether players notice the plates without the narrator line.
