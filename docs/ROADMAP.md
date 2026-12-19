# ROADMAP — OVERCLOCK (to the 2026-12-25 contest close)

One milestone at a time; each ends with its own commit on PR #1, tests run, before/after screenshots and a written report.

| # | Milestone | Scope | Exit criteria |
|---|---|---|---|
| 1 | **Audit + docs** (this) | `docs/**`, baseline screenshots, WebKit screenshot harness. No gameplay code. | docs reviewed by owner |
| 2 | **Game feel** | `tuning.js`; `?tune=1` panel; kinematic ferries + air-carry; timestamped input buffers; gamepad; render interpolation; comfort toggles; frame-rate tests | `GAME_FEEL.md` acceptance |
| 3 | **Visuals** | the five issues in `docs/ART_DIRECTION.md`, in that order, each with same-camera before/after; F3 gets draw calls/triangles | ART_DIRECTION acceptance; perf numbers from the Mac |
| 4 | **Audio** | bus mixer + settings sliders, ducking, voice limits, pause behaviour, surface footsteps; audio asset manifest; integrate any licensed/recorded files the owner supplies | AUDIO_DIRECTION acceptance |
| 5 | **Quality review** | first 30 s, UI language, reduce-flashing completeness, credits/licences, debug gating, remove dead code and scratch QA files | KNOWN_ISSUES has no P0 |
| — | Submission | build, deploy link (owner), 60–90 s demo video from capture mode (owner records on the Mac) | owner |

## Owner-only items (cannot be done from this environment)
- Confirm origin/licence of the three photo JPGs.
- Measure frame times on the M4 Air (F3) and send the numbers.
- Record the demo video and play-test on real hardware.

## Cut list (explicitly not doing before Dec 25)
New zones, procedural levels, online leaderboard, story branches, rebinding UI if milestone 2 runs long (gamepad first), Safari-specific optimisation beyond "no errors".
