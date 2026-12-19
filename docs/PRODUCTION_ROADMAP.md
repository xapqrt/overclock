# PRODUCTION_ROADMAP — OVERCLOCK

Replaces `ROADMAP.md` (renamed). Contest closes **2026-12-25**; today is 2026-12-19. Each milestone: its own commit(s) on
PR #1, tests run, before/after screenshots where visual, a written report, and **the owner's go-ahead before the next one
starts**.

## Done (polish round, 2026-12-19)
| Commit | Milestone |
|---|---|
| `d1d63b6` | Audit + 11 production docs |
| `ada1937`, `610fa4d` | Game feel: platform carry, kinematic ferries, buffers, gamepad, tuning panel, comfort settings |
| `d258375` | Visuals: micro-surface, viewmodel, licensing fix, bond wires, reduce flashing, F3/F4 |
| `27b41cb` | Audio: bus mixer, volumes, ducking, voice limits, landings, steps, sample pipeline |
| `e81cb5c` | Quality review: shader compile on load, controls screen, credits, narrator timing |
| this commit | Design audit for the probe-photo direction (docs only) |

## The 17 milestones from the brief, assessed
| # | Milestone | Pri | Already partly done | Size | Fits before Dec 25? |
|---|---|---|---|---|---|
| 01 | Performance baseline and diagnostics | P0 | F3/F4, draw calls (milestone 3) | S | **Yes** |
| 02 | Movement physics and game feel | P0 | Most (milestone 2); dash consistency open | S–M | **Yes** |
| 03 | Heat balancing and route analysis | P0 | Numbers derived (`THERMAL_SYSTEMS.md`) | S | **Yes** (with 01) |
| 04 | Thermal discharge prototype | P0 | — | M | **Yes** |
| 05 | Narrative architecture | P0 | Narrator queue, cooldown, critical lines | M | **Yes** |
| 06 | INTAKE environmental redesign | P0 | Strong base | M | **Yes** |
| 07 | Fan Surge set piece | P0 | Passive tailwind exists | M–L | **Yes, tight** |
| 08 | Materials, lighting, atmosphere (INTAKE) | P0 | Micro-surface | M | Partly |
| 09 | Audio production pass | P0 | Mixer done; all synthesized | M | Partly (synth only) |
| 10 | Playable introduction | P0 | Zone card, narrator timing | S | **Yes** (inside 05/06) |
| 11 | BOARD CITY and Brownout | P1 | Brownout exists (passive) | L | No |
| 12 | FRAME COMPLETE and Thermal Runaway | P1 | Runaway exists (passive) | L | No, except the die image |
| 13 | Upgrade rework | P1 | 3 upgrades | M | No |
| 14 | Controller menus and accessibility | P1 | Gamepad in play, not menus | S–M | Maybe |
| 15 | Ending and downloadable photograph | P1 → **P0 for the pitch** | Share card + capture | M | **Yes**: without it the new story has no payoff |
| 16 | Ghost racing and practice mode | P2 | Ghost exists | M | No |
| 17 | Optimization and release testing | P0 | — | S–M | **Yes** (last) |

## Proposed schedule (realistic, one agent, owner tests on the Mac)
| Day | Milestones | Exit criteria |
|---|---|---|
| Dec 19 | This design audit | Owner approves direction, dash plan, FAN SURGE (a)/(b), ending detail |
| Dec 20 | **01 + 03** diagnostics and run telemetry · **02** movement consistency | Run report JSON; reach table asymmetry ≤ 5 %; tests green |
| Dec 21 | **04** discharge + INTERACT (greybox) · **05** narrative system + new script | Receptor works, cannot softlock; all lines rewritten to the new story |
| Dec 22 | **06** INTAKE environment · **07** FAN SURGE v2 | Slice playable end to end |
| Dec 23 | **15** ending photograph + share card · **08/09** INTAKE polish | Reveal shows the planet; before/after shots |
| Dec 24 | **17** release testing on the Mac (owner), fixes, **14** if time | No P0 in `KNOWN_ISSUES.md`; Mac numbers recorded |
| Dec 25 | Submit (owner) | Build, link, demo video |

Risk: any one milestone slipping a day pushes 15 or 17. If that happens, cut in this order: 08 polish → 09 polish → FAN SURGE
breaker plates (keep airflow) → completionist photo detail. Never cut 15 or 17.

## Cut list (unchanged and extended)
New zones, procedural levels, multiplayer, online leaderboards, crafting, open world, combat, RPG trees, engine migration,
mandatory external services, slide verb, perfect-landing mechanic, voice acting, banking heat across zones.

## Owner-only items
Mac performance numbers (procedure in `PERFORMANCE_BUDGET.md`), the WebGPU visual check, the dash candidate playtest,
headphone audio pass, the 5-player slice playtest, the demo video, the final submission.
