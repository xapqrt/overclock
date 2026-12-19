# INTERACTION_DESIGN — OVERCLOCK

How the drone touches the world. Today the only interactions are contact-based: stomp a bug, touch a cooler, token or
checkpoint, enter a leak (`src/game/pickups.js`, `src/game/enemies/**`). There is no "use" action.

## Principles
1. **One contextual action.** INTERACT (`E` / gamepad `Y`) covers every deliberate interaction. Everything else stays
   contact-based or verb-based (stomp, pound).
2. **Never stop the player.** No interaction takes control away for more than 0.35 s or requires standing still while heat
   rises. Records play as text while you keep moving.
3. **Verbs are interactions.** Ground pound, dash and landing impacts can trigger machinery (breaker plates, loose panels),
   so mastery of movement *is* interaction.
4. **Every interaction has three responses:** world (something moves or lights), sound (spatial), and HUD only if it
   changes heat or progress.
5. **Readable at a glance.** Interactive objects share one visual language: a datasheet tag on a thin leader line and a
   single status LED (blue idle, amber active, off spent). Nothing decorative gets that tag.

## Prompt
Within 2.2 m and roughly facing (±50°): a small tag near the object, `[E] DISCHARGE · CAP BANK · 20 °C` in IBM Plex Mono,
gamepad glyph when a gamepad was the last input (`input.gamepadActive` exists). No full-screen prompts, no outlines.

## Candidate interactions (from the brief), with verdicts
| Interaction | Serves | Exists? | Verdict | Notes |
|---|---|---|---|---|
| Thermal discharge receptors | decisions | No | **Slice (1)** | `THERMAL_SYSTEMS.md` |
| Airflow volumes | movement, immersion | Partly (surge tailwind) | **Slice** | Box volumes with a direction and strength; dust shows them |
| Adjustable fan speed | movement | No | Folded into FAN SURGE | Not a free control: the surge sets it, breakers settle it |
| Breaker plates (pound to trip) | movement, decisions | No | **Slice** | Pound verb gets a world use; 3 plates in the surge section |
| Memory terminals / records | story | No | **Slice (1 record)**, more in P1 | INTERACT starts text in the narrator log; you can keep moving |
| Interactive dead drones | story | No | **Slice (1, D-06)** | Proximity line, no interaction needed |
| Cooling valves | decisions | No | P1 (BOARD) | Risk of being a second cooler; needs the same rules as receptors |
| Conductive rails | movement | No | Postpone | New traversal mode; scope |
| Switchable power circuits | decisions | No | P1 (BROWNOUT) | The BOARD version of discharge |
| Dynamic maintenance platforms | movement | Ferries (kinematic, fixed) | Keep | Already fair after milestone 2 |
| Heat-powered machinery | decisions | No | = receptors | |
| Environmental impact reactions | immersion | Landing dust only | **Slice (cheap)** | Loose screws/lint puffs on hard landings near them; ≤ 40 particles |

## Technical shape (proposal)
- `src/game/interactables.js`: registry of `{ id, position, radius, kind, canUse(state), use(state), reset() }`, ticked
  in the fixed step. Levels register entries in their config next to `coolers`/`checkpoints`.
- Input: add `interact` to `src/game/bindings.js` `ACTIONS` (rebindable, persisted) and a buffered `consumeInteract()` in
  `input.js` like jump/dash.
- Reset: entries after the active checkpoint reset on respawn, all reset on zone restart (same rule as coolers).
- Telemetry: every use logs `{ id, t, tempBefore, tempAfter }` to the dev run report (`PERFORMANCE_BUDGET.md`).
- Save data: none needed; interactions are per run. Story "seen" flags go to `overclock_story_v1` (`NARRATIVE_BIBLE.md`).

## Acceptance
- A new player uses the CAP BANK without being told the key (prompt only) in 3 of 5 tests.
- No interaction can be triggered twice per life; respawn restores them.
- Controller: every prompt shows the gamepad glyph after any gamepad input.
