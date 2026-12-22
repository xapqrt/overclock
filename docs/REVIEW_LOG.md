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

## Round B (2026-12-21)

Review agent (fresh session): 13 findings (5 P1, 8 P2). It confirmed round A's plain-box change keeps UVs and normals
correct, and that settings, ducking and storage loaders are sound.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1, regression from A: Esc in pause SETTINGS went back and also resumed play | the paused loop only resumes on gamepad START (`consumePadPause`); keyboard Esc is the menu's | fixed, checked headless (stays paused; Esc at the main list resumes) |
| 2 | P1: a stick held when a menu opened moved the selection (BOM: could buy or retry by accident) | sticks must return to neutral before they navigate (pause/title menus and BOM) | fixed |
| 3 | P1: throttle frame holding permanently lowered render resolution on 60 Hz screens | held frames are reported to the renderer and don't count as slow; a lost step returns after 10 s steady, not within 30 s of a slow spell | fixed |
| 4 | P1: RESET SAVE DATA fired on one press (even ←/→), left ghosts/ducks/memos/heard lines, and LEVEL SELECT kept old PBs | two presses within 3 s (press only); clears all progress keys and heard-line state; save mutated in place | fixed |
| 5 | P1: REDUCE FLASHING didn't cover BROWNOUT | steady fade instead of blinks, pound flare ramps in and peaks at 6 (was 16), power-on surge 1.1 (was 1.55) | fixed |
| 6 | P2: heatsink upgrade ignored set-piece heat | the heat system holds the heatsink flag and applies it to every heat gain | fixed |
| 7 | P2: bug skitter kept playing over BOM, share card, photo mode and pause | world sources mute outside play (`sfx.setWorldAudible`) | fixed |
| 8 | P2: BOARD checkpoint 1 still inside the court bug's chase range; no grace after respawn | 1.5 s respawn grace: no contact damage, bugs don't start a chase | fixed |
| 9 | P2: REPLAY FINALE added to the previous run's time, retries, peak and splits | a finale replay starts its own tally | fixed |
| 10 | P2: every pause restarted the music from its intro (and the pause low-pass was never heard) | music keeps playing under the pause low-pass; `start()` is a no-op for the same zone | fixed |
| 11 | P2: respawn during a launch kept launch FOV/blur and no air control | `teleport` clears the launch timer | fixed |
| 12 | P2: per-frame allocations in HUD and update loops | HUD projection vector reused | partly (enemy/pickup result objects left; small) |
| 13 | P2: a corrupted ghost row threw every frame | ghost loader keeps only valid, time-ordered rows | fixed |

Tests after round B: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless smoke run through INTAKE pause
and BOARD with a pound and a shutdown: no script errors.

## Round C (2026-12-21)

Review agent (fresh session): 12 findings (3 P1, 9 P2), no crash or softlock. It checked round B's fixes as sound, with two
small nits (both fixed below).

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1: important story lines cut each other off (BOARD and finale openings, anchors, FAN SURGE hint) | story scenes queue behind a story scene that is still speaking; danger lines (death, throttle, runaway, events) still cut in, and the story line they interrupted resumes after them | fixed, checked headless (anchor waits for the opening; a fall line cuts in, then the opening resumes) |
| 2 | P1: the BROWNOUT "ground pound for light" hint came after the dark had already started | the hint is now the second line of the BROWNOUT scene itself | fixed |
| 3 | P1: after resuming with Esc or START the mouse wasn't captured and nothing said so; heat kept rising with the window in the background | "CLICK TO CAPTURE THE MOUSE" shows while playing without capture (not on gamepad); losing window focus pauses | fixed, hint checked headless |
| 4 | P2: pause and photo mode wiped every queued story line | soft hide: the current story line and queued story lines wait and restart on resume | fixed, checked headless |
| 5 | P2: adaptive resolution still swung up and down | a level that keeps proving slow is blocked for 30, then 60, then 120 s; both raise paths obey it | fixed |
| 6 | P2: share card: NEW RUN said [ENTER], R did nothing, held Enter re-downloaded the frame, no gamepad on the photo plate | labels fixed, R replays the finale, held keys don't repeat a row, A/B/START skip the plate | fixed |
| 7 | P2: pause menu showed ESC on EXIT TO TITLE, but Esc resumes | RESUME shows [ESC]; EXIT TO TITLE shows MENU | fixed |
| 8 | P2: enemy and hazard death lines can't happen (only falls and shutdowns kill) but were decoded on every level start | only fall and shutdown lines are preloaded | fixed |
| 9 | P2: lines that contradict the game (canyon outside INTAKE, ghost "back at the fan" on BOARD, D-04 named early, "eighty degrees", "a third" of 12 tokens) | lines rewritten, refusal lines keyed by zone, 6 new clips voiced (288 total) | fixed |
| 10 | P2: RETRY SECTOR from the parts screen left the replayed clear in the run's splits | that split is dropped before the retry | fixed |
| 11 | P2: buying a part moved the selection to CONTINUE | focus stays on the parts list | fixed |
| 12 | P2: RESET SAVE DATA kept saying PRESS AGAIN after the 3 s window | label redraws when the window ends | fixed |
| nit | bug respawn grace survived a level reset; a huge yaw in a saved ghost could stall the angle loop | grace cleared on reset; ghost rows with absurd yaw are dropped | fixed |

Tests after round C: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless BOARD run with pause,
resume, an anchor and a fall: no script errors.

## Round D (2026-12-21)

Review agent (fresh session): 10 findings (4 P1, 6 P2), no crash or softlock. It checked that all 288 script lines have a
matching clip, that per-level listeners and GPU resources are freed, and that round C's pause, share card and parts
screen changes behave.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1: a story scene cut off twice came back out of order, and a new scene could jump ahead of a half-finished one | every queued story line, resumed or not, comes back in order ahead of the queue; any queued story line makes new scenes wait | fixed, checked headless (two falls, then the opening resumes) |
| 2 | P1: RESTART SECTOR (pause or restart key) replayed the abandoned attempt's lines after the new opening | a restart clears the narrator first (silent shutdown retries keep the death line) | fixed, checked headless |
| 3 | P1: pausing in the first 1.5 s let the zone opening play under the pause menu; V while paused did the same | the pending opening is held and re-armed on resume; the voice toggle's status line doesn't release held lines | fixed, checked headless |
| 4 | P1: the mouse-capture hint stayed on over pause, title and other menus | the hint updates every frame in every state | fixed, checked headless |
| 5 | P2: a memo line the player chose was lost when a story scene cut in | the interrupted memo line comes back too | fixed |
| 6 | P2: holding Esc a little long acted twice (pause then resume; plate then share card then title) | repeated Esc is ignored in menus | fixed |
| 7 | P2: the HUD rewrote timers, token count, delta class and gauge width every frame | each is written only when its value changes | fixed |
| 8 | P2: menus showed and listened for R even after restart was rebound | pause, share card and parts screen use the bound key | fixed |
| 9 | P2: cap bank and launcher how-to lines waited behind long story scenes | they cut in like danger lines; the story scene resumes after | fixed |
| 10 | P2: adaptive resolution ignored frames slower than 55 ms, so the slowest machines never got help | frames up to 120 ms count; lone spikes over 3x the average are ignored | fixed |

Tests after round D: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless BOARD run with an early
pause, two falls and a restart from pause: no script errors.

## Round E (2026-12-21): gameplay, levels, physics, rendering

Review agent (fresh session): 8 findings (5 P1, 3 P2), no crash, softlock or impossible jump. It worked out jump reach
against every gap and climb in all three zones (all reachable without precise input), checked heat budgets (no forced
shutdown on a careful run), launch arcs, pickups, set-piece endings and level disposal.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1: checkpoints only fired within 2.1 m of their centre, so BOARD checkpoint 2 was easy to walk past; in INTAKE a respawn behind the FAN SURGE line kept the wind blowing | checkpoints are gates across the walkway (2.1 m deep, 5.2 m either side); a respawn behind the surge line calms it (tripped breakers stay), crossing again restarts it | fixed, checked headless (checkpoint at x 3.6 fires; surge goes idle on respawn and restarts) |
| 2 | P1: chasing bugs walked off their platforms through the air and through walls, knocking the drone off small ledges | a chasing bug only steps where its floor ray finds ground within 0.35 m of its height | fixed |
| 3 | P1: a jump pressed during a ground dash (or a coyote jump right after dashing off a ledge) was eaten | the ground jump ends the dash and keeps sprint-level speed | fixed, controller tests pass |
| 4 | P1: checkpoint respawns put the drone 17 cm into the floor until its first jump (it could snag on small steps) | respawn point lifted to the capsule's standing height | fixed, checked headless (respawn y = deck + 0.64, same as normal standing) |
| 5 | P1: coolant leaks never slowed the drone (the slow was reset every frame before physics read it) | slow carried from the last enemy update; set to 0.7x so a takeoff through a leak is a penalty, not a wall | fixed, needs a playtest |
| 6 | P2: BROWNOUT started while riding ferry 1 | triggers at the court, and only when standing on solid, still ground | fixed |
| 7 | P2: shader warm-up skipped hidden and off-screen objects (event walls, beams, VFX, the lit checkpoint LED) | warm-up shows everything and turns culling off, then restores; the lit LED material has a hidden warm-up mesh | fixed, BOARD and INTAKE load with no errors |
| 8 | P2: new rays and result objects every physics step or frame | controller probe rays, heat presentation result and HUD cooler list reused | fixed (token and enemy result objects left; small) |

Tests after round E: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless BOARD and INTAKE probes:
no script errors.

## Round F (2026-12-21): audio, visuals, first-time player

Review agent (fresh session): 12 findings (4 P1, 8 P2), no crash. It checked the audio buses, voice caps and limiter, mute
covering voice clips, spatial source cleanup, PMREM caching, colour pipeline order, REDUCE FLASHING coverage, subtitle
settings and round E's changes.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1: only INTAKE applied its zone look, so BOARD, FINALE and the title kept INTAKE's blue grade, reflections and bloom | every zone load applies its own look | fixed, before/after screenshots checked (BOARD nearly unchanged, FINALE a little warmer) |
| 2 | P1: the browser speech fallback ignored mute, volume and pause, and kept talking under menus | fallback off (every line has a clip; a missing clip shows a subtitle only); `?tts=1` keeps it for writing new lines; hiding the narrator also stops speech | fixed |
| 3 | P1: START RUN asked for the mouse only after the level loaded, when the browser no longer counts the click | the run start and the parts screen's CONTINUE ask for the mouse inside the click | fixed |
| 4 | P1: controls were never taught in play | the first two INTAKE runs show a controls strip for 22 s, built from the player's bindings (pad buttons on a gamepad) | fixed, checked headless (shows in INTAKE, hides on pause and in other zones) |
| 5 | P2: volume rows wrapped on ←/→ (100 % to 0 %, 0 % to 100 %) | arrows stop at the ends; only a click wraps | fixed |
| 6 | P2: round E's shader warm-up didn't warm the post chain's own render target | one real frame is drawn while hidden objects are shown | fixed |
| 7 | P2: blocked storage could throw inside a bus listener and stop the rest of that frame | each listener runs in its own try/catch; the story storage check moved inside its try | fixed |
| 8 | P2: the interact prompt and loading tips said E even after rebinding | they use the bound key | fixed |
| 9 | P2: a gamepad-only player could stay silent (pad buttons don't unlock browser audio) | "PRESS ANY KEY OR CLICK FOR SOUND" shows on a pad while audio is still locked | fixed, needs a pad test |
| 10 | P2: QUALITY could never go back to AUTO | cycles AUTO, LOW, HIGH; AUTO picks low on WebGL2 and high on WebGPU | fixed |
| 11 | P2: the title kept the last zone's ambience bed; zone music cut hard | title sets the board bed; zone music dips out over about 0.5 s before the new track | fixed |
| 12 | P2: a renderer or startup failure left "LOADING HARDWARE…" forever | a plain message says the browser couldn't start it, with the error | fixed |
| nit | walking back through an earlier checkpoint gate moved the respawn back | only later checkpoints activate | fixed |

Tests after round F: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless INTAKE, BOARD and FINALE
loads: no script errors.

## Round G (2026-12-22): regressions from D to F, and the full-run flow

Review agent (fresh session): 8 findings (1 P1, 7 P2), no crash. It traced a whole run (title, INTAKE, parts, BOARD, parts,
FINALE, reveal, share card, NEW RUN / REPLAY FINALE / TITLE, LEVEL SELECT) and found time, deaths, splits, tokens, ghost,
events and audio reset correctly, and that round F's shader warm-up restores every hidden object.

| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | P1: a dash-jump went about 9 m when jump and dash were pressed together, but about 14 m one frame later | the ground jump just ends the dash, with no speed cap, so both take off the same and air overspeed decay trims both | fixed, controller tests pass |
| 2 | P2: a memo line cut by a story line was still lost (round D, 5 only covered danger lines) | the cut line always comes back | fixed |
| 3 | P2: capture mode (trailer and pitch stills) skipped the per-zone look | capture applies it too | fixed |
| 4 | P2: REPLAY FINALE asked for the mouse only after the rebuild | asked inside the click | fixed |
| 5 | P2: restarts used up the controls strip's two showings | only a fresh run counts and shows it | fixed |
| 6 | P2: the "ten restarts" lines counted deaths across the whole session | counted per run, like the share card | fixed |
| 7 | P2: RETRY SECTOR after buying a part could wipe unspent tokens or allow a second purchase | RETRY SECTOR is offered only until something is bought | fixed |
| 8 | P2: a cancelled music dip could leave the track silent | the track comes back up when the dip is cancelled | fixed |

Tests after round G: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless INTAKE and BOARD: no script
errors.

## Realism pass 1 (2026-12-22): FRAME COMPLETE bay

Screenshots of every zone showed the FINALE's chassis bay reading as flat black: the chassis texture was stretched to one
tile per ~58 m over 176 m walls, and fully metallic steel only reflected the dark room. The walls now have UVs scaled to
their size (one panel every 8 m), painted-steel shading, brushed-steel ribs every 8 m with seam bands, warm LED cove strips
along both walls, and four pairs of exhaust grilles glowing in the backplane. +3 draw calls, +1.3k triangles.
Before/after: `docs/shots/realism-finale-bay-before-after.jpg`.

## Realism pass 2 (2026-12-22): connector sockets

The BOARD CITY spawn (the 8-pin power connector you start on) had its pin holes drawn as flat, unlit black rectangles,
which read as stickers. The holes now use a lit near-black material with a little sheen, and each socket has a moulded
rim, so they read as recesses with the gold contacts inside. Shared by every connector prop. Before/after:
`docs/shots/realism-board-spawn-before-after.jpg`.

## Round H (2026-12-22): realism review

Art-direction review agent (fresh session): 8 low-risk realism gaps, all fixed. Net +2 draw calls, +2k triangles.
Before (left) and after (right): `docs/shots/realism-round-h-before-after.jpg`.

| # | Gap | Fix |
|---|---|---|
| 1 | INTAKE chassis walls, floor and ceilings stretched one tile per ~55 m and were fully metallic, so they read as black | UVs scaled per face, painted-steel shell material |
| 2 | BOARD CITY die used its dark die-shot map as albedo, a 0.1 % mirror | silicon-grey mirror with the zone's environment; the die shot still glows through |
| 3 | SMD terminations used mirror solder and read black (backwards from real parts) | satin tinned silver on capacitors, resistors and polymer caps, in BOARD and FINALE |
| 4 | Chip-top laser marking looked like white paint | soft mid-grey etch, matte epoxy tops |
| 5 | GPU plaza used a labelled PCB tile repeated about 48 times | the street's solder mask |
| 6 | Ceramic and ferrite were partly metallic; the polymer cap read as cardboard | dielectrics at no metalness, lighter MLCC tan, amber moulded tantalum body |
| 7 | Solder mask showed no copper under it | lighter green raised traces with a faint copper centre, non-metal lacquer |
| 8 | FINALE ceilings and 110 m bracket bars kept stretched textures | UVs scaled, painted steel |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; all six capture shots render with no script errors.

## Round I (2026-12-22): realism regressions and more realism

Review agent (fresh session): no P0 or P1. It confirmed the new kit materials batch and dispose correctly and that the zone
environment exists where the die and tin use it. Before (left) and after (right): `docs/shots/realism-round-i-before-after.jpg`.

| # | Finding | Fix |
|---|---|---|
| A1–2 | socket rims covered the spawn's gold route rim and overlapped on 6-pin rows (z-fighting underfoot) | rim width clamped to the pin pitch and the housing edge |
| A3 | pin holes caught a lighter sheen than the housing | darker, rougher hole material |
| A4 | finale cove strips bloomed and competed with the gold goal | cooler white, under the bloom threshold |
| A5 | finale bracket bars and the INTAKE rear header still had stretched UVs (round H's log said otherwise) | UVs scaled |
| A6 | plaza mask used one stretched tile; tin read chalk-white; the tantalum step matched its own gold rim | planar UVs per 22 m; tin and tantalum toned down |
| B1 | chassis walls still about 1 % albedo, so black under any light | dielectric painted steel at about 12 % |
| B3 | the BOARD die read like a monitor | the reflection leads (stronger environment and iridescence), the die shot glows less |
| B4 | the three zone grades were almost the same | cold steel INTAKE, PCB-green BOARD, warm-gold FINALE |
| B6 | pure-black backgrounds cut out distant silhouettes | INTAKE and FINALE background and fog lifted slightly |

Not done this round: light-masked dust (B2) and corner lens fringe (B5).

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; all capture shots render with no script errors.

## Round J (2026-12-22): light-shaft dust and lens fringe

- Dust motes can take light volumes (`addFloatingMotes({ litBy })`): bright where a light falls, a faint floor elsewhere. INTAKE
  uses the fan's light shaft and the canyon key, so motes no longer glow in the black corners.
- A faint macro-lens colour fringe at the frame corners in every zone (`chroma` in each zone look, 0.12); heat and throttle
  still add theirs on top.

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; INTAKE capture renders with no script errors.

## Round K (2026-12-22): new design beats for the first minute

A design review (fresh session) traced the first three minutes of INTAKE and proposed six new beats; three are in. It
also re-checked rounds I and J and found no regressions.

- **Cold boot:** at each INTAKE start the fan spins up hard (peak 0.42 rad/s at 0.9 s, while the drone is still about 3 s
  from the blades), then settles to its cruise speed; the light shafts flicker with each blade pass and the fan's roar
  follows the spin.
- **BMC status screen:** a small OLED on the fan shroud shows live core temperature (amber at 80, red at 90), fan RPM
  counting through the boot overshoot, a PWM bar and the job number, in chunky real-OLED pixels.
  Shot: `docs/shots/round-k-intake-boot-oled.jpg`.
- **Cap bank charge gauge:** a 5-segment LED bar on every cap bank fills with the drone's temperature and turns amber when a
  discharge is possible; the launch sled's rim then pulses faintly so it can be spotted from afar. The prompt reads
  "CHARGING 61/65 °C" instead of "NEED 65 °C". Not checked on screen yet (the headless camera couldn't be placed on the pad).

Still open from the review: surge-blown lint on the bridges, a power-on LED sweep along the route, heat labels on the drone.

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless INTAKE start: no script errors.

## Round L (2026-12-22): FAN SURGE lint

Eight grey lint clumps rest on the bridges ahead of the surge (each placed on the surface under it by a ray at load). When
the gust reaches them they lift and tumble toward the exit, swinging with the same crosswind that pushes the drone, so the
wind's direction and rhythm show a moment before it hits. A respawn behind the surge line or a reset puts them back.
One draw call. Checked headless: they rest on the bridge, no script errors.

## Round M (2026-12-22): fixes to rounds K–L, and new beats for BOARD and FINALE

Review agent (fresh session) re-checked rounds K and L and proposed six beats for the later zones; two are in.

| # | Finding | Fix |
|---|---|---|
| 1 | P2: the surge lint could stay hidden all zone (rays miss colliders until one physics step has run) | placement retries until a ray lands |
| 2 | lint read as pebbles and sank through the deck after lifting | squashed clumps that skid along the deck |
| 3 | a restart stopped the fan blades dead for a frame before the boot | the boot blends from the current speed |
| 4 | the fan's cruise hum was quieter than before round K | cruise back to the old level; the boot peak goes above it |
| 5 | the cap bank gauge's last segment merged with the status LED; segments cast shadows | segments moved clear; no shadows |

New:
- **BOARD CITY power rail:** at the zone start, and again when BROWNOUT's power comes back, a bright front runs along the
  copper route traces at 34 m/s, dim ahead of it, so the route lights up in the first seconds.
- **FRAME COMPLETE collar latches:** nine latches ride on the exit collar and light warm white as this zone's tokens come
  in (with a flash on each pickup), so the goal reads as a frame being filled and the collar's spin is visible.
  Shot: `docs/shots/round-m-finale-latches.jpg`.

Still open: shuttle dock lights, core-lift level lights, bulk-cap hold-up rings in BROWNOUT, collar seating at the crown.

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless BOARD and FINALE: no script errors.

## Round N (2026-12-22): timing lights for the moving platforms

- **BOARD CITY dock lights:** a lamp pair on each landing edge served by the two lengthwise shuttles (the can before the
  court, the court, the island and the plaza). Each frame the gap between the shuttle's edge and the landing is worked
  out from the shuttle's own motion: amber while it closes in, green while it's at its nearest (within 0.7 m of its
  closest approach). One draw call.
- **FRAME COMPLETE lift lights:** "LO" lamps on the lower deck's back edge and "HI" lamps on the upper deck's front edge go
  amber as the core-clock lift nears that deck and green while it's level with it. One draw call.

Neither has been seen on screen yet (the headless camera couldn't be placed to frame them), and the thresholds need a
playtest. Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; BOARD and FINALE load with no
script errors.

## Round O (2026-12-22): placement check of rounds M–N

Review agent (fresh session) worked the new lamps and props against the real platform geometry.

| # | Finding | Fix |
|---|---|---|
| 1 | P1: all eight BOARD dock lamps hung in the air past their landing edges | each dock has its own lamp spot on the deck: inboard on the court and plaza, on the gold glow ring of the round cans (turned to follow it) |
| 2 | P1: the FINALE lift lamps sat just off their decks; the left HI lamp sat inside a coolant leak | on the deck tops, clear of the gold rails; the left HI lamp moved clear of the leak |
| 3 | P2: the shuttle rails lit before the power-on front reached them | traces can start their length count where they meet the main route (`u0`) |
| 4 | P2: three surge lint homes were over gaps, and the skid test treated the whole corridor as deck | homes moved onto real decks; the skid uses the five real deck rectangles |
| 5 | P2: the exit collar and its latches passed through the crown floor every turn | collar raised 2.6 m so it clears the floor |

Checked sound: dock timing against the true edges (green lasts about ±0.6 s around the closest approach and is an easy
jump), lift thresholds (green means within about half a metre of level), trace UVs in metres, the trace uniform reaching
the drawn material, disposal and listeners. Not done: starting the post-BROWNOUT sweep near the player.

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless FINALE collar and INTAKE lint shots,
no script errors.

## Round P (2026-12-22): play-feel and cost check of rounds K–O

Review agent (fresh session) played through the new pieces as a first-time player and looked at their per-frame cost.

| # | Finding | Fix |
|---|---|---|
| 1 | P1: the three coolant leaks were sized for open floor and spilled over deck edges and chip pads | each spawn has its own size cap and lift; INTAKE, BOARD and FINALE leaks moved onto clear deck |
| 2 | P1: surge lint froze in mid-air when the gust ended | live tufts keep falling, drag to a stop on the deck and settle there; reset puts them back home |
| 3 | P2: the raised exit collar now cut across the eye line on the crown | back at eye level (14.8) and moved 2.7 m back, past the crown deck's edge, so its lower arc drops off the edge |
| 4 | P2: the INTAKE fan's boot peak came after a sprinter reached the blades | peak at 0.4 s, back to cruise by 0.9 s; the blade angle resets with each attempt |
| 5 | P2: after BROWNOUT the copper ahead of the drone stayed dark for seconds | the power-on front restarts 8 m behind the drone (nearest point on the route) |
| 6 | P2: the BMC screen's fan bar crossed the job line, and the screen sat under the title card | bar on its own row, shorter job line, screen raised above the card; it only redraws when a reading changes |
| 7 | P3: dock lamps, lift lamps and lint uploaded their buffers every frame | uploads only when a lamp changes state or a tuft moves |
| 8 | P3: the cap bank gauge rewrote five materials every frame | repaints only when a segment changes |
| 9 | P2: FAN SURGE's warning light and breaker LED blinked with REDUCE FLASHING on | both hold steady under that setting |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shots of the FINALE collar, the
INTAKE and BOARD leaks and the BMC screen, no script errors.

## Round Q (2026-12-22): round P check, two new set pieces

Review agent (fresh session) checked round P and proposed designs; all five fixes and two of the three designs are in.

| # | Finding | Fix |
|---|---|---|
| 1 | P2: the BOARD copper stayed lit through the blackout, then dimmed 0.85 s after the lights came back, which read as a second power cut | the copper goes dark with the blackout and is held there; the power-on front restarts behind the drone the moment the rails return (`brownout:power`); an aborted blackout puts it straight back |
| 2 | P2: the moved BOARD leak left 0.14 m to the token beside it | moved 0.6 m back: 0.74 m clear of the token, still on the deck |
| 3 | P3: the INTAKE leak's wobble reached past the manifold deck's edge | size cap 1.5 m |
| 4 | P3: the inner exit halo's tilt dipped 3 cm into the crown deck's corner | moved back 0.2 m |
| 5 | P3: the fan boot comment still gave the old timing | updated |
| 6 | Design: BROWNOUT had no visible countdown | **bulk-capacitor hold-up rings:** every can top on the board glows amber when the rail drops and fades as the stored charge drains (time constant 2.2 s), flashes once when the power returns, then goes dark. One draw call, hidden outside the event |
| 7 | Design: the INTAKE route had no start-up moment | **power-on self-test lamps:** the route-lip status lamps (now ten, down to the manifold) light in order down the route at 30 m/s at each zone start, amber first and then steady cyan. One draw call, repaints only on a change |
| 8 | Design: heat labels on the drones | not done yet |
| 9 | P3: the HUD heat bar and dash bar changed their width, which forces a page layout | both use `scaleX` and skip unchanged writes |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shots of the INTAKE lamp sweep (amber,
then cyan) and the BOARD hold-up rings, no script errors.

## Round R (2026-12-22): heat labels

The last design from round Q's review.

- **Drone heat label:** a real-style irreversible temperature label on the chassis lip, next to the left status LED. Five
  dots for 60, 70, 80, 90 and 95 °C; a dot turns black for good once the drone has been that hot on this attempt, so the
  lip shows how close the run came. It redraws only when a dot changes and starts clean at each level start.
- **Dead drones:** the four D-0x wrecks carry the same label on their lids with every dot black: they cooked.

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shot at 83.5 °C shows three
black dots on the lip and a fully black label on D-06, no script errors.

## Round S (2026-12-22): rounds Q–R check, silicon die detail

Review agent (fresh session) checked rounds Q–R and proposed realism work; all eight findings and two of the three
designs are in.

| # | Finding | Fix |
|---|---|---|
| 1 | P2: the drone's heat label never cleared on a retry or a reboot after shutdown | it clears on every attempt start (`level:start`), not only when the viewmodel is made |
| 2 | P2: the hold-up rings, POST lamps and the older dock, lift and latch lamps wrote nothing to the emissive target, so they got no bloom and HIGH's ambient occlusion darkened them | one shared instanced-lamp material (`kit/lampMat.js`) drives the emissive output from each lamp's instance colour |
| 3 | P3: the hold-up rings flashed with REDUCE FLASHING on | under that setting they just go out when the power returns |
| 4 | P3: the hold-up fade looked finished 2.5 s before the power came back | the rings drain over the whole 7 s blackout |
| 5 | P3: the island can's ring ran through the D-04 wreck lying on it | that can has no ring (it is dead) |
| 6 | P3: the heat label relied on draw order luck against the aluminium | own render order between the aluminium and the LEDs |
| 7 | P3: shuttles, the FINALE lift and the INTAKE blades allocated new objects for Rapier every frame | reused scratch objects |
| 8 | P3: the dead-drone label cast a shadow; a comment still said "shoulder housings" | no shadow; comment fixed |
| 9 | Design: the die risers had gold box "bumps" | **flip-chip solder bumps:** two staggered rows of satin tin-silver domes on every silicon riser (one instanced draw) |
| 10 | Design: silicon decks had gold edge rails, which bare dies don't | **seal ring and saw street:** a bright metal ring inset 0.22 m from each silicon deck's edge and a matte saw band at the very edge; the gold rails stay on the package substrate only |
| 11 | Design: solder fillets on BOARD SMD parts | not done yet |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shots of the die risers and a die
top, the INTAKE lamps (now blooming) and the BOARD rings, no script errors.

## Round T (2026-12-22): solder fillets

The last design from round S's review.

- **Reflowed solder joints on BOARD CITY parts:** SMD resistors, polymer caps and chokes now stand on the concave
  satin-tin fillet that a real reflowed joint leaves between a terminal and its pad (heights 0.45–0.6 of the terminal,
  running 0.5–0.6 m out). Smooth along the curve, hard at the end caps. The kit merges each prop's meshes, so the
  draw-call count is unchanged; colliders are unchanged too (the fillets are low and visual only).

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless close-ups of the r2 choke and the
r1 polymer cap, no script errors.

## Round U (2026-12-22): rounds S–T check, footsteps and dust

Review agent (fresh session) checked rounds S–T. No P1. Correction to round T: `smdResistor` is not placed anywhere in
the game yet, so only the polymer-cap and choke fillets are on screen.

| # | Finding | Fix |
|---|---|---|
| 1 | P2: removing the gold rails left the L1 terrace's take-off edge (the 2.3 m jump to bridge 1) and the crown's front edge with no bright cue | white-gold step lamps on both, the saw band lightened, and a thin bright chamfer along every silicon drop line that catches the key light |
| 2 | P3: the new lamp material's emissive skipped the fog, so distant lamps were about a quarter too bright | the emissive fades with the scene's exp2 fog (follows BROWNOUT's fog change too) |
| 3 | P3: lamps still ran the full lighting loop and showed an environment sheen when off | unlit lamp material |
| 4 | P3: the FINALE lift lamps sat over the new seal rings | moved 0.2 m clear |
| 5 | P3: the fillet helper disposed the geometry it then returned | only disposes a replaced geometry |
| 6 | P3: round T's log overstated the resistor fillets | corrected above |
| 7 | P3: the hold-up rings stepped visibly near the end of the drain | logarithmic steps (about 2.5 %) |
| 8 | P3: instance buffers outlived each level rebuild | the level builder disposes every InstancedMesh |
| 9 | Design: every step in a zone sounded the same | **per-surface footsteps:** FINALE's substrate, lift and gold bridges and INTAKE's PCB decks get their own step and landing sound; recorded samples are pitched per surface too |
| 10 | Design: INTAKE steel looked factory clean | **dust film:** up-facing steel blends toward grey dust, rougher and less metallic; walls and the painted shell stay clean |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shots of the INTAKE manifold
(dust on the deck tops) and the FINALE L1 edge, no script errors.

## Round W (2026-12-22): rounds T–U check, fog on every glow

Review agent (fresh session) checked rounds T–U: lamps still reach the emissive target with lighting off, the fog
uniform reads the scene, the dust film keeps the texture's colour space and tiling. Round V before it was a check of a
white band on the FINALE L1 deck in a headless shot: the checkpoint pulse, frozen because headless time runs slow.

| # | Finding | Fix |
|---|---|---|
| 1 | P2: the instanced lamps were fogged twice on LOW | the renderer now fogs the emissive target for every material (below), so the lamp no longer fogs its own |
| 2 | P3: five INTAKE PCB pads still sounded like aluminium | a separate pad list for footsteps, so they sound like board without getting deck dressing |
| 3 | P3: the dust film slid around the spinning fan bezel ring | the ring uses plain aluminium |
| 4 | Design: every LED and glow bloomed at full strength through the haze | **fogged emissive target:** the scene pass fades emissive with the same exp2 fog as the beauty, so distant glows stop haloing and HIGH's ambient-occlusion composite stays exact; the kit's own per-material fog factors are gone |
| 5 | Design: landing dust was the same everywhere | **landing dust by surface:** a big puff on dusty INTAKE steel, a little on board, almost none on the die |
| 6 | Design: the die was a perfect mirror | **handling smudges:** the silicon's clearcoat carries faint world-space smudge haze in its reflections; base, iridescence and wafer map unchanged |
| 7 | Polish: the die seal ring read as a white stripe close up | darker, rougher metal; the saw band darker and rougher |

Tests: physics-kinematic 11/11, feel-framerate 7/7, launch-arc 2/2, build OK; headless shots of the die, the BOARD start
and the INTAKE start, no script errors.
