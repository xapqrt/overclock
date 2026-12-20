# ENVIRONMENTAL_STORYTELLING — OVERCLOCK

The world tells the story the narrator only hints at. Rule: **every story object is also real hardware** that would plausibly
be inside an old server, seen at 4 mm scale. No floating screens, no holograms.

## What exists today
Silkscreen text, warning stickers, "AIRFLOW" stencils, lint and dust clumps in dead-air corners (`intake.js` section 8),
a fictional fan maker "KESTREL THERMAL" on the fan hub. None of it refers to the job, the probe or earlier drones.

## Story objects (proposal)
| Object | Where | Says | How it's built | Slice? |
|---|---|---|---|---|
| **D-06** (dead drone) | INTAKE, wedged in the fan guard by the first crossing | Others came before; the fan kills | Reuse viewmodel parts as a crumpled prop + maintenance tag decal; proximity line | **Yes** |
| Asset sticker "RECON CLUSTER — DO NOT POWER OFF" | INTAKE, chassis wall at the spawn view | This machine matters to someone | Canvas decal in the existing sticker atlas | **Yes** |
| Fan shadows and dust in light shafts | INTAKE | The fan is alive; airflow is real | Backlight through blades exists; dust motes follow airflow volumes | **Yes** |
| Dried, cracked thermal paste and dust bunnies on the heatsink | INTAKE canyon | Decades without service | Roughness/colour variation + 2 instanced dust clumps | **Yes** |
| Maintenance record #1 (terminal) | INTAKE, upper manifold bridge | "Job 1142 migrated from host 3 to host 4. Priority: low." | A real-looking debug header / UART pin row with a status LED; INTERACT plays text | **Yes** |
| D-03, D-04 | BOARD CITY | The job has cost drones for years | Same prop, different damage | P1 |
| Records #2–#4 | BOARD CITY | The probe's name appears; the job is older than the board | Same terminal prop | P1 |
| Hand-written repair date on a capacitor | BOARD CITY | People cared once | Silkscreen-style decal with a pen stroke look | P1 |
| Partially reconstructed image on the die | FRAME COMPLETE | The frame is the planet; it is almost done | The die surface shows the photograph in blocks, more blocks fill in as you climb | P1 (big payoff) |
| Copper oxidation gradient by zone | all | Age | Material tint variation | P2 |

## Placement rules
- Required story objects sit **on** the main line, visible at running speed for ≥ 1.5 s, and never in a spot that makes the
  player slow down to see them.
- Optional records sit a short step off the line (≤ 3 m) and cost ≈ 1–2 s: a small, honest price in heat.
- Lights lead to the route, never to a story prop (`LEVEL_DESIGN.md` rule 2 still holds).

## Acceptance
- 3 of 5 first-time players mention the dead drone unprompted after INTAKE.
- No tester reports being slowed by a story object on the main line.
- Speedrun check: route time with and without reading the record differs by ≤ 2 s.

## Build status (2026-12-20, milestone 6)
| Object | Zone | State | Evidence |
|---|---|---|---|
| D-06, asset tag, Holt memo 1 | INTAKE | Done (milestones 3, 5) | `docs/audit/slice/m3-*` |
| D-03 on the court, D-04 on the island | BOARD | Done, with proximity lines (lines fired headless) | |
| Maren's repair note on capacitor C114 | BOARD | Done: "C114 REPLACED · M. HOLT / keep it running. it matters." | `m6-board-holt-note.jpg` |
| Holt memos 2 and 3 (record terminals) | BOARD | Done (court, plaza) | prompt not captured headless in the brownout dark |
| Half-built photograph over the summit | FINALE | Done: assembles from 25 % to 85 % of its blocks as the drone climbs; hidden at the reveal | `m6-finale-die-image.jpg` |
| D-01 at the summit | FINALE | Done, with proximity line | `m6-finale-d01.jpg` |
| Holt memo 4 | FINALE | Done (prompt seen headless) | `m6-finale-memo4.jpg` |
| Copper oxidation gradient, aged paste | all | Not done | |
