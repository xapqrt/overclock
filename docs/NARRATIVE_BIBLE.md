# NARRATIVE_BIBLE — OVERCLOCK

Status: **proposal, waiting for owner approval**. Today the script (`src/game/story.js`, 38 line banks) tells a
different story: AGENT/7B renders "a rainy street at night" for an anonymous user, and the reveal is a neon street diorama
(`src/levels/finale.js` `buildRainyNeonStreetDiorama`). Everything below replaces that story; the *system* that delivers it
(`src/ui/narrator.js`) is kept and extended.

## Premise (canon)
- **The probe.** A small interstellar probe (working name **WREN**, fictional) travelled 47 years to a nearby star.
  On arrival it took one photograph of an Earth-like planet, transmitted it, and went silent. There will never be a
  second transmission. The signal reached Earth about three decades before the night of the game.
- **The signal.** It arrived corrupted: most blocks lost or scrambled. Reconstruction needs far more compute than anyone
  would fund, so the job has waited in low-priority queues for decades, moved from machine to machine.
- **AGENT/7B.** An old image-reconstruction model, the only system still assigned to the job. It has rebuilt the frame
  partially, many times, and never finished. It calls the job by its ticket number: **Job 1142**.
- **The server.** The last machine still running Job 1142: an ageing GPU in a half-decommissioned datacenter. Dust,
  dried thermal paste, a fan bearing going. Tonight the scheduler finally gives the job a full slot, and the hardware may
  not survive it.
- **The player.** Maintenance drone D-07, the last working one. D-01 to D-06 are visible along the route where they failed.
- **What the player believes at first.** Routine maintenance on a render job. Nothing tells them otherwise until BOARD CITY.

Physical-plausibility notes (keep consistent): the probe's distance and speed are never stated exactly in the game; the
image is a single still, colour, ~2 megapixels; "reconstruction" means inpainting lost blocks, which is why the frame
completes block by block on the die and in the reveal.

## AGENT/7B
| | Start (INTAKE) | Middle (BOARD) | End (FINALE) |
|---|---|---|---|
| How it talks | Ticket language, timings, mild contempt for the drone | Starts volunteering facts; asks the drone a question | Short sentences; stops reporting numbers |
| What it pays attention to | Throughput, temperatures | The previous drones, the age of the job | The image |
| Reveals | "Job 1142, priority low, again." | The job is older than the datacenter; the earlier drones | The probe, the planet, how long it has waited |

Never: says "I feel", explains the theme, addresses the player as a hero, uses company or product names, uses emoji.

## Structure (three acts = three zones; every beat is optional to *read*, none blocks movement)
| Zone | Required beats (shown on every first run) | Optional (records, dead drones, full sweeps) |
|---|---|---|
| INTAKE | Job boot · first dead drone (D-06, at the fan) · FAN SURGE · exit | D-06 maintenance tag; a sticker "RECON CLUSTER — DO NOT POWER OFF" |
| BOARD CITY | The job is old ("first queued before this board was made") · BROWNOUT · AGENT/7B asks what the drone would choose to see | Three archived records (old maintenance logs that mention the probe by name), D-03/D-04 |
| FRAME COMPLETE | The half-built image becomes visible on the die · THERMAL RUNAWAY · revelation line · reveal | Full sweep restores a final detail in the photograph (see Ending) |

## Ending
- The white flood (already capped and reduce-flashing aware) resolves into the **photograph**: a crescent of an
  Earth-like planet, blue limb, cloud bands, black space, a faint star field, the slight noise and block seams of a
  reconstructed transmission. Generated in-engine (no external asset, no licence risk); see `ART_DIRECTION.md`.
- AGENT/7B's last line arrives *after* the image is fully visible, then nothing for ~2 s. No music sting over it.
- The share card shows and downloads this photograph with the run's grade and time stamped on it like a datasheet margin.
- **Completionist detail (owner decision):** a full token sweep of all three zones restores one more block set, showing a
  faint pattern of lights on the planet's night side. Ordinary runs show a complete, beautiful image; the sweep adds a
  discovery, not a "real ending". If the owner prefers no implied inhabitants, the detail becomes a small moon instead.

## Dialogue system requirements (extend `narrator.js`; most rules partly exist)
| Requirement | Today | Needed |
|---|---|---|
| Contextual triggers | Bus events + `story:mid/late` at 38 %/72 % route or 22/42 s | Add proximity triggers (dead drones, records, image fragments) |
| Priority levels | 2 levels: critical bypasses the 6 s cooldown | 3 levels: `critical` (story beats, death), `normal`, `ambient` (records); ambient lines drop rather than queue |
| Cooldowns | 6 s global | Global 6 s + per-key cooldown; records exempt from global cooldown but never overlap |
| Interruption | Critical clears non-critical queue | Critical may cut an ambient line mid-type; never cut another critical line |
| Repetition protection | No same variant twice in a row (in memory only) | Persist seen line ids (`localStorage overclock_story_v1`); prefer unseen variants |
| Failure-aware | Death lines per cause | After 3 deaths at the same checkpoint: one supportive-but-dry line, then quiet for 30 s |
| Shortcut-aware | none | Lines keyed to taking the discharge shortcut / skipping a cooler |
| First vs repeat run | none | Required beats play in full on run 1; on later runs only the story beats not yet seen, and death/heat chatter shrinks |
| Speedrun mode | none | Setting `NARRATOR: FULL / STORY ONLY / OFF`; OFF still shows the ending image |
| Subtitles/accessibility | Text-only log (good); typewriter speed fixed | Text size option, typewriter-instant option, log readable in pause menu (last 10 lines) |

Data shape for new lines (proposal):
```js
{ id: 'intake.drone06.tag', zone: 'intake', trigger: { kind: 'proximity', anchor: 'drone06', r: 6 },
  priority: 'ambient', once: true, firstRunOnly: false, text: ['D-06. Bearing seized at 31 °C ambient. Logged, not recovered.'] }
```

## Writing samples (tone check, not final copy)
- INTAKE start: "Job 1142, priority low. It has been priority low for a long time. Move."
- D-06: "That was D-06. Fan caught it. You are D-07. Be a better number."
- BOARD: "This job was queued before this board was manufactured. I have moved house four times."
- BOARD question: "If you could see one thing you have never seen, what would you pick. Do not answer. Keep running."
- FINALE: "That shape on the die is the planet. Most of it. I have never seen the rest."
- After reveal: "Forty-seven years out. One picture. Thank you, D-07."

## Assets this needs
None external. New copy (~60 lines), three record texts, six drone tags, the procedural photograph, and the props in
`ENVIRONMENTAL_STORYTELLING.md`.

## Milestone 2 results (2026-12-19)
- `src/game/story.js` rewritten for the probe story (all zones, all events; new banks `story:anchor`, `record:read`,
  `interact:*`, `death:streak`, `reveal:end`). The finale diorama and share image still show the old street until
  milestone 4.
- Narrator system: unseen variants preferred across sessions (`localStorage overclock_story_v1`); setting
  `NARRATOR FULL / STORY / OFF` (STORY hides chatter, OFF hides everything but records the player chose to read); three
  deaths at one checkpoint give one supportive line and 30 s without death chatter; records play line by line without the
  6 s cooldown and survive critical interruptions; proximity anchors (`level.storyAnchors`) fire once per attempt.
- Not done: typewriter-instant and text-size options, pause-menu log. Needs a human: tone of the new lines.

## Milestone 4 results (2026-12-19): the ending
- The rainy-street diorama is gone from the finale. After the white flood the camera faces WREN's photograph in black
  space; its 16 px blocks resolve from corrupted, row-shifted data over 3 s, then it holds (~5 s total). Generated by
  `src/render/probePhoto.js` on a 2D canvas in 6 ms time slices from the moment the finale loads (no asset, identical on
  WebGPU and WebGL2).
- Share card, full-bleed plate and the download (`overclock-wren-frame-1.jpg`) use the photograph itself, captioned
  `WREN · FRAME 1/1 · RECONSTRUCTED BY AGENT/7B · JOB 1142`. The old canvas readback stays only as a fallback.
- Full token sweep of all three zones in one run adds the night-side city lights (fine specks along coasts). Easy to
  change: `fullSweep` in `game.js` `handleExitReached`, or `cityLights` in `probePhoto.compose()`; for a moon instead, draw
  it in `compose()`.
- Seen headless: `docs/audit/slice/m4-reveal-photograph.jpg`, `m4-share-card.jpg`, `m4-photo-full-sweep-city-lights.jpg`.
- Not measured: generation CPU time on the Mac. Headless it took 19 s of wall time because the software renderer's
  ~300 ms frames starve the time slices; on a 60 fps machine expect a few seconds, well inside the finale's ≥ 9 s.
