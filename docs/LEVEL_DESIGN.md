# LEVEL_DESIGN — OVERCLOCK

Three hand-built linear zones. Numbers below were read from the level files on 2026-12-19.

| Zone | Spawn → exit | Route length (straight line) | Heat rate | Tokens | Coolers | Checkpoints | Enemies | Event |
|---|---|---|---|---|---|---|---|---|
| INTAKE | (0,5.85,17.8) → (0,10.4,−110.2) | 128 m | 1.05 °C/s | 11 | 4 | 2 | bug ×2, leak, bitflip | Fan Surge |
| BOARD CITY | (0,pier,55) → (0,plaza,−112) | 167 m | 1.35 °C/s | 12 | 4 | 2 | bug ×3, leak ×2, bitflip | Brownout |
| FRAME COMPLETE | (0,0.85,36) → (0,11.9,−45.5) | 82 m (+ vertical climb) | 1.5 °C/s | 9 | 3 | 1 | bug ×2, leak, bitflip | Thermal Runaway |

Straight-line time at 8.8 m/s: 15 / 19 / 9 s. Expected first-clear times (inferred, needs playtest): 45–70 s / 60–90 s / 40–60 s. A full first run is therefore ~3–5 minutes plus retries.

## Rules
1. **Teach before test** (World 1-1): each verb is shown safely once before it is required. INTAKE already orders jump → double jump → wall jump → dash.
2. **Light leads**: the brightest non-collectible emissive on screen is on the route.
3. **Two lines per zone minimum**: a *cool line* (passes coolers, safe) and a *hot line* (dash chains, skips a cooler). Each line is readable from its branch point. **Not true in code today (checked 2026-12-19): every zone is one route and all INTAKE coolers sit on it at x = 0.** INTAKE's slice adds the first real choice (side-ledge cooler, CAP BANK launcher): `VERTICAL_SLICE.md`.
4. **No blind jumps**: the landing surface of every required jump is visible from the take-off point at FOV 75.
5. **Checkpoint spacing**: no more than ~25 s of play between checkpoints on the cool line.
6. **Kill planes** sit at least 2 m below the lowest walkable surface; falling always reads as falling, not as clipping.

## Per-zone work (vertical slice)
- **INTAKE**: superseded by the beat sheet in `VERTICAL_SLICE.md` (fan crossing kept, air carry fixed in milestone 2).
- **BOARD CITY**: ferries become kinematic (drift-free). Add one wall-kick shortcut between the sink and the overpass.
- **FRAME COMPLETE**: the climb is short (82 m). Make the thermal-runaway event the climax: rising floor heat forces the hot line.

## Acceptance
- Every zone has ≥ 2 lines that a new player notices (3 of 5 testers name both after one clear).
- No tester reports a blind jump.
- Peak-temp targets from `GAME_DESIGN.md` met on the cool line.
