# GAME_DESIGN — OVERCLOCK

Direction: **Thermal Time Trial with an authored spine** (proposal, see `CREATIVE_DIRECTION.md`; story in `NARRATIVE_BIBLE.md`). Root `DESIGN.md` stays the UI/feel bible; this file owns run structure and scoring. Heat numbers and the discharge mechanic moved to `THERMAL_SYSTEMS.md`; movement decisions to `MOVEMENT_DESIGN.md`.

## Pitch
You are the last 4 mm repair drone inside a failing server GPU, keeping it alive long enough to rebuild the only photograph a lost space probe ever sent home.

## Pillars (every feature must serve one) — updated 2026-12-19
1. **Movement mastery.** Responsive, momentum-honest movement with a visible skill ceiling.
2. **Thermal decision making.** Heat is spent, saved or converted; temperature is still the only fail clock.
3. **A living computational world.** Real hardware that works and reacts; failure costs < 0.4 s.

## Run structure (as implemented, keep)
| Step | Content | Source |
|---|---|---|
| Title | live scene, `START RUN / LEVEL SELECT / SETTINGS / CREDITS` | `src/ui/screens.js` |
| Zone 01 INTAKE | fan + heatsink, teaches jump, double jump, wall jump, dash | `src/levels/intake.js` |
| Upgrade (BOM) | spend tokens on 1 of 3 parts | `src/ui/upgrades.js` |
| Zone 02 BOARD CITY | memory array + VRM, ferries, brownout event | `src/levels/board.js` |
| Upgrade (BOM) | | |
| Zone 03 FRAME COMPLETE | die climb, thermal runaway, core lift, reveal | `src/levels/finale.js` |
| Share card | grade, splits, PB, frame download (today: rainy-street capture; proposed: the probe photograph) | `src/ui/screens.js` |

## Heat economy
Moved to `THERMAL_SYSTEMS.md` (values, derived costs, discharge proposal). Design rule unchanged: a first clear on the
intended line peaks at 80–88 °C; a dash-heavy line must use a cooler or a receptor, or throttle.

## Decisions the player makes (keep each one live)
- Dash (≈ 0.4 s saved, +1.6 °C) vs. walk.
- Detour to a cooler vs. push through.
- Stomp a bug for a bounce shortcut vs. avoid.
- Off-line token vs. clean split.
- Throttle-surf (play at 90+ °C at 0.6× sim) vs. cool down.

## Scoring
Grade from time + peak temp + retries (`screens.js`). Keep S+/S/A/B. Acceptance: S+ requires beating the dev ghost on every zone; written thresholds live in `src/game/tuning.js` after GAME FEEL.

## Cut / not doing
Procedural levels, new zones, combat beyond stomp, inventory, story branching, multiplayer, online leaderboard (local only until after Dec 25). Full list in `PRODUCTION_ROADMAP.md`.
