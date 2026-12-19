# CREATIVE_DIRECTION — OVERCLOCK

Status: **proposal, waiting for owner approval** (2026-12-19). Supersedes the direction section of `AUDIT.md` Phase 1.
Root `DESIGN.md` stays the UI/feel bible and root `ART_DIRECTION.md` stays the hardware look bible. This file decides
*what the game is for*; the other docs say how.

## One line
You are the last 4 mm repair drone inside a failing server GPU, keeping it alive long enough to rebuild the only photograph
a lost space probe ever sent home.

## What changes from the current game, and what doesn't
| Keep (works today, measured or seen) | Change | Add (small, one per zone at most) |
|---|---|---|
| Three zones, ~3–5 min first clear, instant retry | The *reason* for the run: a rainy street for an anonymous user becomes the probe photograph | One contextual **thermal discharge** interaction (INTAKE first) |
| Heat as the only fail clock (45 °C → 90 throttle → 100 shutdown) | AGENT/7B's arc: from dry job-runner to someone who has waited decades | Optional **records** and **dead drones** along the route, read while moving |
| Movement verbs, ghost, splits, grade | The ending image: a procedural planet photograph replaces the neon street diorama | Rework the three set pieces so the player *acts* in them, not just survives them |
| Datasheet UI, IBM Plex Mono + Barlow Condensed | Heat becomes a resource you sometimes want to keep, not only a countdown | Controller-navigable menus (missing today) |

## Previous recommendation, revisited honestly
The audit recommended "A. Thermal Time Trial" and rejected "C. Repair Story" because C meant **more zones and branching**
that cannot be finished by 2026-12-25. The new brief is different: it keeps three zones and no branching, and puts the story
into lines, props and one ending image. That is affordable. So the direction becomes **A with an authored spine**:
the time trial stays the game; the probe story is the reason to finish it once and the reason to show it to someone.

## Pillars (every feature must serve at least one, and none may hurt pillar 1)
1. **Movement mastery.** Responsive, momentum-honest movement with a visible skill ceiling (ghost, splits, grade).
2. **Thermal decision making.** Heat is spent, saved or converted. A good run is a series of heat decisions.
3. **A living computational world.** Machinery that works and reacts; you repair it, you don't just cross it.

## Emotional curve (target, per zone)
| Zone | Feeling | How the game produces it | Story beat |
|---|---|---|---|
| 01 INTAKE | Curiosity → exhilaration | Scale shot of the fan, first clean dash chain, FAN SURGE | "Routine job 1142." First dead drone. |
| 02 BOARD CITY | Exhilaration → attachment | Fast city traversal, BROWNOUT, the narrator starts answering questions nobody asked | Records show the job has run for decades. |
| 03 FRAME COMPLETE | Urgency → revelation | THERMAL RUNAWAY, the half-built image visible on the die, silence at the end | The probe, the planet, the frame. |

## Tone rules
- AGENT/7B is dry, precise and occasionally funny. It never explains its feelings; it changes what it pays attention to.
- No melodrama, no exposition dumps, no unskippable scenes, nothing that makes the player stand still while heat rises.
- Speedrun first: a player who ignores every record and every line loses nothing but story.
- The world is real manufactured hardware. The only "science fiction" is the scale and the job.

## Rejected or postponed (and why)
| Idea | Verdict | Reason |
|---|---|---|
| More zones, open areas, procedural levels | Rejected | Scope; quality of three zones first (brief agrees) |
| Combat / weapons | Rejected | Conflicts with pillar 3; bugs stay stomp-only |
| Slide as a new verb | Postponed | New verb = new tuning, animation, level space; movement depth comes from existing verbs first (`MOVEMENT_DESIGN.md`) |
| Branching story / multiple endings | Rejected | One ending, with a completionist detail (`NARRATIVE_BIBLE.md`) |
| Voice acting | Postponed | Text log is the established identity; no budget for VO quality |
| Online ghosts / leaderboards | Postponed | No external services before Dec 25 |
| Upgrade tree rework | Postponed to P1 | Needs telemetry first; one conflict with discharge is handled by a rule (`THERMAL_SYSTEMS.md`) |

## Success test for the direction
A first-time player finishes the run, reads the final frame, and wants to replay INTAKE to beat the ghost. If either half
fails, the direction failed. Both halves are measured in the playtest script in `VERTICAL_SLICE.md`.
