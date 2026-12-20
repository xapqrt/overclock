# AUDIO_DIRECTION — OVERCLOCK

## What exists (read from `src/audio/**`; not heard: this environment has no audio device)
- `sfx.js`: master compressor, convolution reverb from a synthetic chassis impulse, layered synthesized transients for jump, double jump, wall jump, dash, pound, token (±6 % pitch), cooler, hurt, checkpoint, UI.
- `music.js`: generative adaptive score per zone, heat-driven filter/layer fades, throttle tape-stop + wow/flutter, stingers.
- `spatial.js`: HRTF panners for fan, coil, bug, packet.
- Settings: AUDIO ON/OFF and `M` mute only.

## Direction
- **The machine is the instrument.** Fan wash, coil whine, capacitor ticks and relay clicks are the bed; the score sits under them and tightens with heat.
- **Heat is audible**: rising high whine above 80 °C, detune at throttle (exists), silence + single click at shutdown.
- **Feedback over music**: jump/land/dash/token/cooler/checkpoint/danger cues always win the mix.

## Hierarchy and mix (target for milestone 4)
| Bus | Contents | Default | Ducked by |
|---|---|---|---|
| Master | everything | 0 dB | — |
| Music | score + stingers | −10 dB | narrator −4 dB, throttle −3 dB |
| SFX | player verbs, pickups, enemies | −4 dB | — |
| Ambience | fan, coil, datacenter room tone | −12 dB | dash −3 dB for 0.2 s |
| UI | menu, typewriter, shutter | −8 dB | — |
| Narrator blip | comms ping | −6 dB | — |

Voice priority (max simultaneous): critical cues (shutdown, damage, throttle onset) 4; verbs 6; pickups 4; ambience 6 emitters. Oldest-lowest-priority voice is stolen.

## Gaps
- No recorded or licensed sounds at all. Synthesized beeps are acceptable for UI (datasheet direction justifies it) but **not** for footsteps, landings, fan, metal impacts. See `ASSET_REQUIREMENTS.md` audio table.
- No per-bus volume settings, no pause behaviour spec (music should low-pass and duck on pause; *inferred* current behaviour unknown).
- No surface-dependent footsteps (aluminium / PCB mask / silicon / copper).

## Acceptance
- Settings has Master, Music, SFX, Ambience, UI sliders (0–100 %), saved.
- Pause: music low-passed to 800 Hz and −6 dB within 150 ms; resume restores.
- A tester can hear the throttle warning with music at 100 % (human check).


---

## Milestone 4 results (2026-12-19)

| Requirement | Implementation | File |
|---|---|---|
| Hierarchy / buses | master, music (→ pause low-pass → duck), sfx (saturation), **ambience** (fan + whine moved off the sfx bus), spatial (at ambience volume), **ui** | `src/audio/sfx.js` |
| Independent volumes | Settings: MASTER, MUSIC, EFFECTS, AMBIENCE, INTERFACE (0–100 % in 10 % steps), saved in `localStorage.overclock_audio_v1`. Defaults music 80 %, ambience 90 %, interface 80 % so feedback sits above the bed | `sfx.js`, `screens.js` |
| Ducking | music −4 dB for 1.6 s under each narrator line (2.4 s for alerts), −3 dB while throttled, −6 dB on pause; sources stack in dB | `sfx.js` `duck()` |
| Pause / resume | music low-passed to 800 Hz and ducked, ambience to 30 %, restored on resume / title (time constant 50 ms) | `sfx.setPaused` |
| Voice priority | per-category caps: verb 6, pickup 4, critical 4, ui 3, footstep 2; a new voice is dropped when its category is full, so spam can't starve alarms | `sfx.js` `voice()` |
| Anti-fatigue | ±2–6 % pitch variation per one-shot (token keeps its own ±6 %); sample variants never repeat back-to-back | `sfx.js`, `samples.js` |
| Surface sounds | footstep + landing character per zone surface: brushed aluminium (intake), solder-mask PCB (board), silicon (finale). Per-collider surface tags don't exist yet | `sfx.js` `SURFACE`, `game.js` |
| New sounds | landing thump scaled by fall speed, gait contact ticks every 1.6 m, UI move/confirm ticks, comms ping on the UI bus | |
| Asset pipeline | optional files per id via `public/assets/audio/manifest.json`; synth fallback per id | `src/audio/samples.js` |
| Manifest | every sound with purpose, length, loop, priority, status | `docs/AUDIO_ASSETS.md` |

### Verified (in WebKit, AudioContext running; heard by nobody)
- 20 `playJump()` calls in one frame → 6 live verb voices; 10 `playHurt()` → 4 live critical voices.
- Pause → ducks `{narrator: -4, pause: -6}`, music duck gain 0.316, low-pass 800 Hz; resume → 20 kHz.
- Throttle at 95 °C → `{throttle: -3}` duck (gain 0.562).
- Settings list shows the five volume rows; MUSIC 80 % → two clicks → 100 %; pause settings opens (14 rows).
- No console errors.

### Needs a human (with headphones)
1. Overall balance: is the throttle alarm audible over music at 100 %?
2. Footstep ticks: helpful speed cue or noise? (`stepDistance` 1.6 m in `game.js`; set very high to disable.)
3. Landing thump weight at small vs large falls.
4. Pause low-pass: pleasant or muffled-annoying?
5. The master compressor (threshold −6 dB, ratio 20:1, 3 ms attack) is effectively a limiter; listen for pumping when many sounds play.

### Bug found and fixed in this milestone
The game-feel commit (610fa4d) moved the settings list into the title-menu closure, so **pause → SETTINGS threw a
ReferenceError**. The shared list is now built at module scope; pause settings verified opening.

---

## Additions for the probe-photo direction (proposal, 2026-12-19)
All synthesized unless a recorded file arrives through `public/assets/audio/manifest.json` (pipeline exists, `AUDIO_ASSETS.md`).

| Sound | Character | Spatial | Bus | Slice? |
|---|---|---|---|---|
| Discharge | Rising capacitor whine (2 → 9 kHz over 0.35 s) + relay clack + soft thump when the mechanism fires | At receptor | SFX | Yes |
| Discharge refused | Two short low buzzes | At receptor | SFX | Yes |
| Receptor idle | Faint 50 Hz-ish hum with slow beating, audible within ~6 m | At receptor | Ambience | Yes |
| FAN SURGE | Fan wash pitch and level rise over 1.2 s, bearing rattle layer at peak, airflow whoosh following gust strength | Fan emitter + listener-relative wind | Ambience | Yes |
| Breaker plate trip | Heavy metallic clunk, fan drops a semitone per plate | At plate | SFX | Yes |
| Record playback | Quiet UART-like data chirps under the typewriter | 2D | UI | Yes |
| Dead drone | Silence. Story lines land better with nothing under them | — | — | Yes |
| Reveal quiet | Music and ambience fade to near silence over 1.5 s before the photograph; one soft tone when it completes | 2D | Music | Milestone 15 |
| Heat-responsive drone | Existing high whine above 80 °C; add a soft tick rate that follows temperature | 2D | SFX | P1 |

Quiet moments: the music already ducks under the narrator; add an intentional 4–6 s near-silent stretch after FAN SURGE
settles, so the zone's second half starts calm. Needs a human listening pass (no audio device here).

## Voice (2026-12-20)
- **Engine:** Kokoro-82M (Apache-2.0) via kokoro-onnx 0.6.1 (MIT), offline, CPU, ~4.5× real time here.
  `tools/voice/generate.py` + `tools/voice/dump-lines.mjs`; regenerate after any script change (only new lines are made).
- **Files:** 287 lines (45 comic lines in milestone 9, 29 in milestone 10, 14 in round 11, 3 in round 12, 6 in round 13, 15 in round 16, 6 in round 19), Ogg Opus 28 kb/s mono 24 kHz, 3.7 MB; `public/assets/voice/manifest.json` maps the
  line id (FNV-1a of speaker|text, `story.js lineId`) to file and duration.
- **Treatments:** AGENT/7B band 110 Hz–7.8 kHz + compression; WATCHDOG pitch −7 %, comb echo, light bit reduction;
  HOLT 280 Hz–3.6 kHz voice-recorder band with slow wow. Every clip loudness-normalised (EBU R128 −19 LUFS target);
  measured range −19.9 … −16.8 LUFS integrated across all 287 (the short milestone 9–10 clips read a little hotter).
- **Mix:** dialogue bus (`VOICES` volume) → master compressor; while a line plays, music ducks −8 dB and ambience dips
  ~4 dB (verified headless: duck `voice: −8`, music duck gain 0.398).
- **What was checked without ears:** loudness and peaks of every clip, speech rate per clip (5.7–19.4 chars/s, no truncated
  clip), spectrograms of each speaker showing speech formants. One bug caught this way: the first Holt treatment (mixed
  hiss layer) produced near-silent files; it was removed and those 9 lines regenerated.
- **Not checked: nobody has listened to any of it.** Pronunciation, pacing, emotion and whether the treatments sound good
  are unknown. If the owner wants human performances, every line in the manifest is the list for voice actors (287 lines,
  ~13 min); 27 non-AGENT lines first.
- **Fallback (placeholder):** a line added to the script without a generated clip falls back to the browser speech API.

## Zone beds and details (milestone 8, 2026-12-20)

Each zone now has its own room tone under the shared fan/whine bed (`sfx.js` `buildZoneBed`, crossfaded on zone start):

| Zone | Bed | Details (random, panned) |
|---|---|---|
| INTAKE | low-passed pink-noise airflow breathing on a 0.07 Hz LFO | dust rattles in the shroud every 4–10 s |
| BOARD CITY | 100 Hz VRM buzz (band-passed sawtooth), faint 7.35 kHz inductor sing, brown-noise air | capacitor ticks every 0.7–3 s, a relay double-click now and then |
| FRAME COMPLETE | 41 / 41.6 / 82.4 Hz drone beating slowly, sub-90 Hz pressure noise | silicon crackle clusters, denser and louder with heat |

All zones: above ~67 °C a metallic thermal-expansion tick plays, faster as heat rises. The bed swells up to +45 % with heat.
After FAN SURGE ends the fan and bed drop to 30 % and climb back over 8 s (`ambienceLull`), so the zone has a quiet beat.
Nothing here has been listened to. The 7.35 kHz sing and the board ticks are the likeliest to be annoying on headphones;
their gains are in `buildZoneBed` / `zoneDetails`.

## Squeak (milestone 9)

`playSqueak` in `sfx.js`: two band-passed sawtooth chirps (820→1650→1240 Hz, then a smaller one 200 ms later) with a 38 Hz pitch wobble,
for the rubber ducks. A sample with id `squeak` replaces it if one is ever added. Not listened to.
