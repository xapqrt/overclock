# GAME_DESIGN — OVERCLOCK

Direction: **Thermal Time Trial** (see `AUDIT.md` Phase 1). Root `DESIGN.md` stays the UI/feel bible; this file owns rules and the heat economy.

## Pitch
You are a 4 mm repair drone racing heat through a server GPU to finish one frame before the silicon cooks.

## Pillars (every feature must serve one)
1. **Heat is the clock.** No separate timer pressure; temperature is the only fail clock.
2. **Real hardware, photographed.** The world is accurate PC hardware at bug scale.
3. **Instant retry, readable mastery.** Failure costs < 0.4 s; splits, ghost and grade show improvement.

## Run structure (as implemented, keep)
| Step | Content | Source |
|---|---|---|
| Title | live scene, `START RUN / LEVEL SELECT / SETTINGS / CREDITS` | `src/ui/screens.js` |
| Zone 01 INTAKE | fan + heatsink, teaches jump, double jump, wall jump, dash | `src/levels/intake.js` |
| Upgrade (BOM) | spend tokens on 1 of 3 parts | `src/ui/upgrades.js` |
| Zone 02 BOARD CITY | memory array + VRM, ferries, brownout event | `src/levels/board.js` |
| Upgrade (BOM) | | |
| Zone 03 FRAME COMPLETE | die climb, thermal runaway, core lift, reveal | `src/levels/finale.js` |
| Share card | grade, splits, PB, frame download | `src/ui/screens.js` |

## Heat economy (current values → owner of tuning: `GAME_FEEL.md` tuning module)
| Term | Value | File |
|---|---|---|
| Start temp | 45 °C | `heat.js:5` |
| Base rate | 1.05 / 1.35 / 1.5 °C/s (intake/board/finale) | level `heatRate` |
| Sprint | +2.2 °C/s | `heat.js:69` |
| Dash | +10 °C/s for 0.16 s ≈ +1.6 °C per dash | `heat.js:70` |
| Leak zone | +level-defined °C/s | enemies |
| Cooler | −15 °C, single use | `heat.js:8` |
| Heatsink upgrade | all gains × 0.75 | `heat.js:72` |
| Throttle | ≥ 90 °C: sim × 0.6, frames held | `heat.js:99` |
| Shutdown | 100 °C: level restart | `game.js:1051` |

**Design rule:** a first clear walking the intended line ends at **80–88 °C** peak; a dash-heavy speed line must hit ≥ 1 cooler or throttle. Acceptance: 5 recorded human runs per zone, peak temp logged from the share card.

## Decisions the player makes (keep each one live)
- Dash (≈ 0.4 s saved, +1.6 °C) vs. walk.
- Detour to a cooler vs. push through.
- Stomp a bug for a bounce shortcut vs. avoid.
- Off-line token vs. clean split.
- Throttle-surf (play at 90+ °C at 0.6× sim) vs. cool down.

## Scoring
Grade from time + peak temp + retries (`screens.js`). Keep S+/S/A/B. Acceptance: S+ requires beating the dev ghost on every zone; written thresholds live in `src/game/tuning.js` after GAME FEEL.

## Cut / not doing
Procedural levels, new zones, combat beyond stomp, inventory, story branching, multiplayer, online leaderboard (local only until after Dec 25).
