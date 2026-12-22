# HANDOFF — for the next agent (e.g. on the owner's Mac)

Branch `claude/project-thread-jmzn19` = PR #1 head `arena/f21411e2-overclock`. Milestone commits on top of
`10e72ac`; each is self-contained and can be reverted alone:

| Commit | Milestone | Touches |
|---|---|---|
| `d1d63b6` | Audit + docs | `docs/**`, `tools/qa/webkit/**` only |
| `ada1937` | Game feel 1: moving platforms | `controller.js`, `board.js`, physics test |
| `610fa4d` | Game feel 2–5 | `tuning.js`, `bindings.js`, `input.js`, `controller.js`, `game.js`, `settings.js`, `screens.js`, `tuningPanel.js` |
| `d258375` | Visuals | `microSurface.js`, kit mats/core, viewmodel, finale/intake textures, renderer (flood cap, F3/F4), share card |
| `27b41cb` | Audio | `sfx.js`, `samples.js`, settings volume rows, game.js wiring |
| `e81cb5c` | Quality review | loading/compile, BOM camera, narrator timing, controls screen, credits, fonts, styles |
| `d9bc683` | Design audit (probe-photo direction) | `docs/**`, `tools/qa/measure-moves.mjs` |
| `475635c` | M1 telemetry + movement | `telemetry.js`, `heat.js` sources, `controller.js` over-speed decay + pound rebound |
| `f756b86` | M2 discharge + story | `interactables.js`, `controller.launch`, `input.js`/`bindings.js` interact, `story.js`, `narrator.js`, `intake.js` config |
| `4409d8d` | M3 INTAKE + FAN SURGE v2 | `events/intakeFanSurge.js`, `zones/storyProps.js`, `intake.js` |
| `c2e0af4` | M4 ending photograph | `render/probePhoto.js`, `finale.js` reveal, `game.js` share image, `screens.js` copy |
| `bb058de` | M5 cast + voiced dialogue | `story.js` (scenes, speakers), `audio/voice.js`, `narrator.js`, `sfx.js` dialogue bus, `tools/voice/**`, `public/assets/voice/**` |
| `635727e` | M6 story in BOARD + FINALE | `board.js`, `finale.js`, `zones/storyProps.js` (dead drones, Holt note, die image), `story.js` anchors/records |
| `c2e5ffc` | M7 cleaner UI | `narrator.js` subtitles, `styles.js` HUD pass (also fixes `formatDeltaMs`) |
| `2d5e1e5` | RB Review round B (13 findings) | see `docs/REVIEW_LOG.md` |
| `0aa1ae5` | RC Review round C (12 findings) | see `docs/REVIEW_LOG.md` |
| `3e52be5` | RD Review round D (10 findings) | see `docs/REVIEW_LOG.md` |
| `1e6c36a` | RE Review round E (8 findings) | see `docs/REVIEW_LOG.md` |
| `7fb9ca2` | RF Review round F (12 findings) | see `docs/REVIEW_LOG.md` |
| `253ba82` | RG Review round G (8 findings) | see `docs/REVIEW_LOG.md` |
| `aa777fd` | Realism pass 1: FRAME COMPLETE bay walls | see `docs/REVIEW_LOG.md` |
| `e3c9fe4` | Realism pass 2: connector sockets | see `docs/REVIEW_LOG.md` |
| `4b70895` | RH Review round H: realism (8 fixes) | see `docs/REVIEW_LOG.md` |
| `1102288` | RI Review round I: realism follow-up | see `docs/REVIEW_LOG.md` |
| `456e205` | RJ Round J: lit dust, lens fringe | see `docs/REVIEW_LOG.md` |
| `4c921aa` | RK Round K: cold boot, BMC screen, cap bank gauge | see `docs/REVIEW_LOG.md` |
| `36ac759` | RL Round L: FAN SURGE lint | see `docs/REVIEW_LOG.md` |
| `0975c44` | RM Round M: K–L fixes, power rail, collar latches | see `docs/REVIEW_LOG.md` |
| `b91d33e` | RN Round N: dock and lift timing lights | see `docs/REVIEW_LOG.md` |
| `79647a7` | RO Review round O: placement fixes | see `docs/REVIEW_LOG.md` |
| `506a10b` | RP Review round P: leaks, lint, collar, boot, screen, cost | see `docs/REVIEW_LOG.md` |
| `2b1bbb8` | RQ Review round Q: power-back timing, hold-up rings, POST lamps | see `docs/REVIEW_LOG.md` |
| `4988685` | RR Round R: heat labels on the drone and the wrecks | see `docs/REVIEW_LOG.md` |
| `fbd0a1d` | RS Review round S: lamp glow, label reset, die bumps and seal ring | see `docs/REVIEW_LOG.md` |
| `514eb0d` | RT Round T: solder fillets on BOARD parts | see `docs/REVIEW_LOG.md` |
| `1bc3080` | RU Review round U: die edge cues, lamp fog, footsteps, dust | see `docs/REVIEW_LOG.md` |
| `(next commit)` | RW Review rounds V–W: fogged emissive, surface dust, die smudges | see `docs/REVIEW_LOG.md` |
| `417e935` | RA Optimisation pass + review round A (15 findings) | see `docs/REVIEW_LOG.md` |
| `77158b0` | R19 Ghost overtake reaction | `ghost.js` position getter, `game.js` ghostBehind/ghostPassed, `story.js` ghost:passed |
| `15fe1c5` | R18 Level select: per-zone memos and duck | `screens.js` `renderLevelSelect` |
| `e2ce464` | R17 Voice preload per zone + LRU cache | `audio/voice.js` `touch`/`MAX_BUFFERS`, `story.js` `zoneVoiceLines`, `narrator.js` level:start preload |
| `d324884` | R16 Story polish, memo lines survive interruptions | `narrator.js` keep/front queue flags + all-memos scene, `story.js` banter, `controller.js` launch:land |
| `89b10ae` | R15 Feel: DASH setting, launch FOV/streaks; title fixes | `controller.js` applySettings + launch FOV/blur, `settings.js` dashStyle, `screens.js` DASH row, title D-07 + duck count + USE key |
| `df07b3d` | R14 Bug sweep: scrolling menus | `styles.js` `.oc-menu-list`, `screens.js` `applySelection` |
| `879a827` | R13 THERMAL RUNAWAY push-back + warnings | `finaleThermalRunaway.js`, `story.js` runaway banks, `narrator.js` |
| `230cb36` | R12 Readability + BROWNOUT flare | `hud.js` markers under subtitles, `screens.js`/`narrator.js` loading offset, `boardBrownout.js` pound flare, `game.js` duck toast |
| `bac83e2` | R11 Cap banks in BOARD + FINALE, launch landing catch | `board.js`, `finale.js` interactables, `controller.js` `launchCatch`, `story.js` zone-keyed discharge/launch lines |
| `84c44b6` | M10 Repeat-clear reactions + post-credits | `story.js` fun:newbest/bigbest/flawless + postcredits, `narrator.js` level:complete handler, `game.js` prevBest + postcredits timer |
| `8a87851` | M9 fun: comic reactions + rubber ducks | `funMonitor.js`, `ducks.js`, `story.js` fun/duck banks, `narrator.js` (critical lines drop the interrupted scene), `sfx.js` squeak, level `duck:` entries, share card DUCKS |
| `24b4f19` | M8 sound, menus, subtitles | `screens.js` gamepad menus + subtitle rows + loading tips, `settings.js` subtitle fields, `sfx.js` zone beds / heat ticks / surge lull, `game.js` wiring |

## Run / test
```bash
# Owner's Mac, first time:  git clone -b arena/f21411e2-overclock https://github.com/xapqrt/overclock.git ~/overclock && ~/overclock/play.sh
# every time after:        ~/overclock/play.sh   (installs only if package-lock changed; Ctrl+C quits, nothing left running)
npm ci && npm run dev                      # http://localhost:5173
npx vite build                             # must pass
node tools/qa/physics-kinematic.mjs        # 11/11
node tools/qa/feel-framerate.mjs           # 7/7
node tools/qa/measure-moves.mjs            # move reach table (MOVEMENT_DESIGN.md)
node tools/qa/launch-arc.mjs               # CAP BANK launch lands on the INTAKE bridge
```
Voices: `node tools/voice/dump-lines.mjs > /tmp/lines.json && python tools/voice/generate.py /tmp/lines.json --models <dir>` (see the script header); `__overclock.voiceState()`.
Debug API additions: `__overclock.runReport()`, `.interact(id)`, `.eventState()`, `.probePhoto(cityLights)`, `.funState()`, `.emit(event, data)`. Reset ducks: `localStorage.removeItem('overclock_ducks_v1')`.
URL switches: `?tune=1` live tuning panel (`` ` `` toggles) · `?capture=1&level=board&shot=board-trace-dolly` trailer camera ·
`?webgl` force WebGL2 · `?debug=1` exposes `window.__overclock` off localhost. Keys: F3 perf overlay, F4 60 s perf record (JSON copied).

## If something breaks — where to look first
| Symptom | Likely cause | File |
|---|---|---|
| Player sticks / jitters on moving platforms | air carry or ground probe | `controller.js` `prePhysicsStep`, `airBodyBelow`, grounded hysteresis |
| Running hitches | KCC floor retry | `controller.js` "Rapier KCC hitch" block |
| Camera jumps after respawn | interpolation guard (> 2 m) | `controller.js` `syncCamera` |
| A material renders black / shader error | `microSurface` on that material (WebGPU node compile) | `src/render/microSurface.js`; remove the `micro(...)` wrapper in `kit/mats.js` or the `MICRO_SHARED` entry in `kit/core.js` |
| Share card has no picture | `toDataURL` after the reveal returned nothing (browser policy) | `game.js` after `currentLevel.reveal()`; falls back to "OUTPUT BUFFER NOT READABLE" |
| Zone takes long to start | `compileAsync` (capped 4 s) | `game.js` `loadLevel` |
| No sound / wrong balance | bus volumes in localStorage `overclock_audio_v1`; `__overclock.audio.debugState()` | `sfx.js` |
| Settings/controls menu errors | shared `buildSettingsRows` / `renderControls` | `screens.js` |
| E does nothing / no prompt | range 3.2 m + facing check, binding `interact` | `interactables.js` `pickFocus`, `bindings.js` |
| BOARD / FINALE launch misses | targets in the level configs; landing catch keeps 25 % speed | `board.js` / `finale.js` `capBank`, `controller.js` `launchCatch` |
| CAP BANK launch misses the bridge | arc solver assumes gravity −24 and fall ×1.6 | `interactables.js` `solveLaunch`; `node tools/qa/launch-arc.mjs` |
| FAN SURGE never starts / never ends | `level.surge.triggerZ` / `endZ`; breakers listen to the `pound` bus event | `intakeFanSurge.js`, `intake.js` |
| Ending shows black or the old frame | photo not ready after 4 s, or `getRevealImage` empty | `probePhoto.js`, `finale.js` `reveal()` |
| No voices / voices cut off | manifest not loaded, voices toggled off (`V`, localStorage `overclock_voice_v2`), or no user gesture yet | `audio/voice.js`, `narrator.js` `beginLine` |
| A line starts late / memory grows | per-zone preload + 64-clip LRU | `voice.js`, `story.js` `zoneVoiceLines` |
| Music too loud under voices | `voice` duck −8 dB | `sfx.js` `setVoiceActive` |
| Zone sounds wrong / missing | `setAmbienceZone` not called, or `zoneBed` false in `__overclock.audio.debugState()` | `sfx.js` `buildZoneBed`, `game.js` `startPlayingCurrentLevel` |
| Gamepad moves two menu rows at once | stick repeat timing (380 ms first, then 140 ms) | `screens.js` `startMenuGamepad` |
| Subtitles too small / unreadable | SUBTITLE SIZE / SUBTITLE BACKING settings, `<html data-sub-size data-sub-backing>` | `settings.js` `applySubtitleSettings`, `narrator.js` CSS |
| A duck can't be picked up / is in a wall | `duck.position` in the level config is the floor point; pickup radius 1.35 m from the drone's centre | `ducks.js`, `intake.js` / `board.js` / `finale.js` `duck:` |
| Jokes never fire | `fun:*` events once per zone attempt; idle needs 25 s still; `__overclock.funState()`, `__overclock.emit('fun:hops')` | `funMonitor.js` |
| Two conversations mixed together | a critical line must drop the rest of the interrupted scene | `narrator.js` `push` critical branch |
| Narrator silent | setting NARRATOR OFF/STORY, or strict banks with an unknown id | `narrator.js` `narratorMode`, `story.js` `STRICT_SCOPE` |

## Owner TODO (only possible on real hardware)
1. F4 in each zone on the M4 Air (Chrome, then Safari); paste results into `docs/PERFORMANCE_BUDGET.md`.
2. Walk the visual checklist at the end of `docs/ART_DIRECTION.md` and the playtest list in `docs/GAME_FEEL.md` (dash length!).
3. Headphone pass: `docs/AUDIO_DIRECTION.md` "Needs a human", including all three voices and the zone beds.
4. Record the demo video in capture mode.

Open issues with priorities: `docs/KNOWN_ISSUES.md`. Everything about why: `docs/AUDIT.md`.

## New direction (proposal, waiting for owner approval)
Start at `docs/CREATIVE_DIRECTION.md`, then `NARRATIVE_BIBLE.md`, `MOVEMENT_DESIGN.md`, `THERMAL_SYSTEMS.md`,
`INTERACTION_DESIGN.md`, `ENVIRONMENTAL_STORYTELLING.md`, `VERTICAL_SLICE.md` (INTAKE) and `PRODUCTION_ROADMAP.md`
(replaces `ROADMAP.md`). No gameplay code changed in that round. Movement measurements: `node tools/qa/measure-moves.mjs`.
