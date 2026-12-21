# REVIEW LOG — optimisation pass and find-and-fix loop

Started 2026-12-21 at the owner's request: optimise the game, then loop. Each round a separate review agent with fresh eyes
reads the code read-only and reports issues; the lead fixes them, runs the tests, pushes to PR #1 and starts the next round.
The dash stays LONG SKID until the owner picks.

## Optimisation pass (before round A)

| Area | Before | After | How |
|---|---|---|---|
| Download (`dist`) | 21 MB | 14 MB | PBR textures re-encoded (9.2 → 3.3 MB, 34.5–49.6 dB PSNR), one unused 940 KB map removed |
| Boot | physics WASM, then renderer | both in parallel | `main.js` `Promise.all` |
| First paint | black page while 4.6 MB of JS loads | "LOADING HARDWARE…" line in plain HTML | `index.html` `#boot` |
| Voice memory / latency | unbounded, fetched on demand | per-zone preload, 64-clip LRU | round 17 |

## Round A (2026-12-21)

Review agent: 15 findings (1 P0, 6 P1, 8 P2). It also confirmed all 287 lines have clips and every bank id matches.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P0: REPLAY FINALE from the share card spawned you into an unlit, invisible level (the reveal hides the arena) | the share card's retry rebuilds the finale | fixed, checked headless (`ra-finale-replay.jpg`) |
| 2 | P1: checkpoints respawned you inside grown coolant leaks in all three zones; BOARD checkpoint 1 was 1.6 m from a bug | leaks moved 4.4–4.7 m away; BOARD checkpoint 1 moved to z 1.5 (6 m from the bug) | fixed (positions probed) |
| 3 | P1: RESTART SECTOR from pause left the music muffled | `sfx.setPaused(false)` on every zone start | fixed |
| 4 | P1: Esc inside pause → SETTINGS closed the whole menu and resumed play | Esc/START resume only from the pause main list (`screens.isPauseRoot`) | fixed, checked headless |
| 5 | P1: dying/restarting/quitting mid set piece played its "it's over" lines | set piece resets emit `event:end { aborted: true }`; narrator and the surge lull ignore it | fixed |
| 6 | P1: EXIT TO TITLE mid-BROWNOUT froze the title backdrop dark | title resets the board's events, enemies, tokens, pickups, banks, duck and ghost | fixed |
| 7 | P1: BOM screen had no gamepad input and no way to buy with keys; holding Space skipped it | list navigation over INSTALL + continue + retry, gamepad d-pad/stick + A, key repeat ignored | fixed |
| 8 | P2: BOARD CITY drew ~895k triangles | bevels under 3 cm are plain boxes; decor-chip solder balls off; solder spheres 40 tris | 894k → 599k (headless) |
| 9 | P2: the finale clear line was cut in the same tick by the reveal | finale skips its clear line | fixed |
| 10 | P2: R / M pressed in a menu fired again on the first frame of play | `clearQueues` clears restart and mute | fixed |
| 11 | P2: Esc out of photo mode opened pause | photo close clears input queues | fixed |
| 12 | P2: falling re-armed spent cap banks (free cooling) | a spent bank stays spent; only a launch that ends in a fall within 4 s re-arms the sled | fixed |
| 13 | P2: THERMAL RUNAWAY wall could be ahead of you after a respawn | wall pulled back 12 m behind the respawn point | fixed |
| 14 | P2: per-frame DOM and object churn | markers write the DOM only on change; bug ray reused; prompt text only on change | fixed (tokens/pickups scratch arrays left) |
| 15 | P2, unverified: showing a hidden set-piece light could recompile materials mid-play | BROWNOUT and RUNAWAY lights stay in the light list at intensity 0 | fixed |

Tests after round A: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK.
