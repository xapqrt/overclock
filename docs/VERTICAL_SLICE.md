# VERTICAL_SLICE — OVERCLOCK

**Honest scope note.** The brief asks for a 10–15 minute slice. The existing three zones give a ~3–5 minute first clear (`LEVEL_DESIGN.md`). With 6 days to the contest, adding enough content to reach 10–15 minutes of *new* play would mean shipping it below the bar. The slice therefore = **the full three-zone run, finished to final quality**, where 10–15 minutes is the expected session: one first clear, retries, and one ghost race for a better grade. If a single environment must carry the slice, it is **BOARD CITY** (most content, ferries, brownout, densest hardware).

## Beat sheet
| Time | Beat | Must be true |
|---|---|---|
| 0:00 | Boot | real loading line with asset names; no spinner; title < 3 s |
| 0:03 | Title | live macro shot, composed foreground (not an empty deck); one-line pitch; `START RUN` focused |
| 0:05 | Hook | first frame of INTAKE: the fan, lit, turning; one narrator line; zone card that never covers the fan hub |
| 0:05–0:40 | Onboarding | jump → double → wall → dash, each shown before required; no text tutorial |
| ~0:45 | First decision | first cooler on/off line visible |
| ~1:10 | INTAKE exit | split + delta shown 2 s |
| | Upgrade | BOM screen, one choice, < 10 s |
| ~1:30–3:00 | BOARD CITY | ferries ride cleanly; brownout set piece; two lines |
| ~3:00–4:00 | FRAME COMPLETE climb | thermal runaway forces the hot line; climax |
| ~4:00 | Reveal | flood ≤ 1.5 s, frame reveal, share card ≤ 4 s after exit |
| 4:00–15:00 | Replay | `R` retry, ghost race, grade up |

## Required systems
Startup, menu, settings (incl. volume, reduce motion, bindings), pause, retry, save, accessibility (reduce flashing covers *all* flashing/frame-holding), audio mix, controller.

## Acceptance (all must hold on the reference device)
- 60 fps p95 (`PERFORMANCE_BUDGET.md`).
- 5 new players finish INTAKE without being told a control (except the keys line on the title).
- No placeholder text, no debug UI without `?debug=1`.
- Every asset in `CREDITS.md`.
- Before/after screenshot set for every visual change in `docs/audit/`.
