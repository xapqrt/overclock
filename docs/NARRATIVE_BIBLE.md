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

## Second pass (2026-12-20): why the first version read as "uninteresting", and what changed
Owner's verdict after playing: genuinely uninteresting, "a cheap subway surfer". Causes, from the build itself:
1. **No characters, only a log.** One unseen narrator typing in a corner box. Nobody to like, fear or argue with.
2. **No stakes.** Heat was a number. Nothing in the world *wanted* the run to fail, so nothing was at risk.
3. **Story only as text, only as chatter.** Most lines reacted to tokens and checkpoints; the few story lines were easy to miss
   while moving, and nothing was spoken.
4. **Story not tied to moments.** Beats fired at 38 % / 72 % of the route, not at the fan, the brownout or the climb.
5. **Two of three zones had no story in the world** (no props, no records) and passive set pieces.

### Cast (src/game/story.js `SPEAKERS`)
| Character | Who | Voice | Arc |
|---|---|---|---|
| **AGENT/7B** | The reconstruction model. Dry, precise. | `bm_george`, console-speaker treatment | Routine → attached → grateful |
| **WATCHDOG** | The scheduler's thermal supervisor. Not evil: it protects the datacenter and wants Job 1142 killed before the GPU dies. | `am_onyx`, lower, metallic | Policy → warnings → termination countdown → "logging an exception" |
| **MAREN HOLT** | The last human technician. Heard only in old voice memos (records). She wrote WREN's camera software. | `bf_emma`, voice-recorder band | Her four memos reveal the probe; her final memo plays over the photograph |
| D-07 | The player. Silent. | — | Becomes "a better number" |

### Spine (every beat tied to a level moment)
- **INTAKE:** WATCHDOG announces the termination policy as the zone opens; 7B dismisses it. D-06 at the fan. Holt memo 1
  ("it is not a render job"). FAN SURGE: WATCHDOG recommends termination, 7B declines; breakers. Surge end: "termination
  deferred".
- **BOARD CITY:** WATCHDOG flags the job; D-03, D-04 and Maren's handwritten repair note; Holt memos 2–3 (WREN, her camera
  software, the broken signal); BROWNOUT is WATCHDOG cutting 7B's power; 7B asks D-07 what it would choose to see.
- **FRAME COMPLETE:** the half-built photograph on the die; D-01 at the summit; Holt memo 4 ("tell it somebody looked");
  THERMAL RUNAWAY is a 60-second termination countdown ("Give it ninety." "Policy."); the reveal: WATCHDOG cancels the
  termination and logs an exception, 7B thanks D-07, Holt's last memo plays over the photograph.
- Shutdown deaths are WATCHDOG's warnings; throttle is WATCHDOG throttling everyone.

### Dialogue system
Scenes (ordered lines with speakers) are bank variants; first-run opening conversations, short repeat-run lines; each line
plays its voice file, the subtitle types over ~85 % of the clip, the next line waits for the voice; `Backspace` skips a line;
`V` toggles voices; NARRATOR FULL / STORY / OFF still apply (records the player chose to read always play); critical beats
interrupt; speaker colours in the log (WATCHDOG red, HOLT amber italics).

## Humour and surprises (milestone 9, 2026-12-20)

The owner asked for people to giggle. The comedy comes from the two machines' relationship, not from gags:
WATCHDOG is a literal, bureaucratic supervisor (incident reports, spreadsheets, policies), AGENT/7B answers it deadpan,
and the joke lands when WATCHDOG almost shows a feeling and denies it ("Logged as a morale improvement." / "Was that a joke?" / "No.").

| Trigger (once per zone attempt) | Bank | Example |
|---|---|---|
| Standing still 25 s | `fun:idle` | "Shall I terminate the job?" "No. It is thinking. Drones think." "Policy does not mention thinking." |
| 6 ground pounds in 5 s | `fun:pounds` | "Filing incident report four thousand and twelve." |
| 10 jumps in 6 s on one spot | `fun:hops` | "It is dancing, Watchdog." "Dancing is not in the maintenance manual." |
| 10th / 25th death of a session | `fun:deaths` | "Ten restarts. I have started a spreadsheet." |
| Death variants | `player:death` | "Gravity has been notified." "Gravity was already aware." |

**Rubber ducks.** One hidden per zone (INTAKE: behind you at spawn; BOARD CITY: left edge of the island; FRAME COMPLETE:
low left ledge of the first climb). Engineers explain bugs to rubber ducks, so the cast decides someone was debugging in
here, then that Maren left them. Finding all three gets WATCHDOG's only joke. Found ducks persist on the device, still
appear on later runs ("Squeak acknowledged."), and the share card shows DUCKS n/3, which gives players something to compare.

## Repeat clears and the post-credits scene (milestone 10)

- **Beat your ghost:** on a repeat clear of INTAKE or BOARD CITY that beats your best, `fun:newbest` replaces the zone line
  ("You beat your own ghost." "The ghost has been notified." "It took it well."). 15 % or more faster plays `fun:bigbest`.
- **No restarts:** a zone cleared with no deaths in that attempt adds a `fun:flawless` follow-up ("It is written. In a smaller font.").
- **Post-credits:** 2.6 s after the share card appears, WATCHDOG and AGENT/7B close the ticket. Three variants: default
  ("I did not wait. I was delayed."), all three ducks found ("I have also named them." "That information is classified."),
  and 25+ restarts ("And yet.").
- The zone clear line is no longer cut off by the upgrade line: `upgrade:open` now queues behind it.
- Overtaking the ghost mid-run: done in round 19 (`ghost:passed`, see below).

## Round 16 (2026-12-20): story polish

- Repeat zone starts open with a WATCHDOG/AGENT exchange as one of their variants ("I do not get tired. I get logs."); one new cooler joke.
- Hearing all four Holt memos on a device (tracked in `overclock_memos_v1`) adds a short scene after the fourth: "She recorded them anyway."
- Memo lines the player chose to hear now survive an interruption: a death line plays, then the memo carries on. A critical scene's
  own follow-ups go ahead of the memo, so the scene is never split.
- Launch landings make a stomp sound as well as the shake (`launch:land` event).

## Round 19 (2026-12-20): overtaking your ghost

Once per attempt, when your ghost has been at least 3 m ahead along the route and you get 1.5 m past it, `ghost:passed` plays
("Two drones on the board. One of them is a recording." "The slow one."). It is chatter: NARRATOR STORY hides it, and a
critical line arriving at the same moment (a story anchor, a death) replaces it. Headless: the event fires (`funState().ghost`).
