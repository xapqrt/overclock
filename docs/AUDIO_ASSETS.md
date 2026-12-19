# AUDIO_ASSETS — OVERCLOCK audio asset manifest

Status key: **SYNTH** = synthesized in code today (works, ships) · **FILE-READY** = the code will play a recorded
file with this id if one is listed in `public/assets/audio/manifest.json` (see `src/audio/samples.js`), synth is the
fallback · **MISSING** = no implementation at all.

No recorded or licensed audio files exist in the repo. Everything you hear is synthesis. That is a deliberate fit
for UI and alarms (the datasheet direction), and a stopgap for anything physical (impacts, steps, the fan).

## One-shots (sfx bus unless noted)
| Id | Purpose | Length | Loop | Priority / voice cap | Status | What a final asset needs |
|---|---|---|---|---|---|---|
| `jump` | jump take-off | 0.10–0.15 s | no | verb / 6 | SYNTH, FILE-READY | servo kick + light metal flex, 4 variants |
| `double-jump` | air jump (thruster) | 0.15–0.2 s | no | verb | SYNTH, FILE-READY | micro-thruster puff, brighter than jump, 3 variants |
| `wall-jump` | wall kick | 0.12 s | no | verb | SYNTH, FILE-READY | metal contact tick + push, 3 variants |
| `dash` | capacitor dash | 0.2–0.3 s | no | verb | SYNTH, FILE-READY | electric discharge whoosh, 3 variants |
| `pound` | ground-pound impact | 0.3–0.4 s | no | verb | SYNTH, FILE-READY | heavy metal thud + sub, 3 variants |
| `stomp` | enemy stomp | 0.2 s | no | verb | SYNTH, FILE-READY | crunch + bounce |
| `land` | landing (scaled by fall speed) | 0.1–0.25 s | no | verb | SYNTH (new), FILE-READY | soft/medium/heavy × 3 surfaces |
| `footstep` | gait contact ticks (every 1.6 m), by zone surface: alu / pcb / silicon | 0.03–0.1 s | no | step / 2 | SYNTH (new), FILE-READY | 4 variants × 3 surfaces (contact mic on aluminium, PCB, a mirror) |
| `token` | token pickup (±6 % pitch) | 0.3–0.4 s | no | pickup / 4 | SYNTH, FILE-READY | glassy chime, 3 variants |
| `cooler` | cooler pickup (−15 °C) | 0.4–0.6 s | no | pickup | SYNTH, FILE-READY | cold hiss + chime |
| `checkpoint` | checkpoint lock | 0.4 s | no | pickup | SYNTH, FILE-READY | relay latch + chime |
| `hurt` | damage | 0.2–0.3 s | no | critical / 4 | SYNTH, FILE-READY | electric arc crack |
| `bitflip` | controls inverted | 0.25 s | no | critical | SYNTH, FILE-READY | digital glitch |
| alarm beep | heat ≥ 85 °C (faster ≥ 92 °C) | 0.1 s | repeating | critical | SYNTH | keep synth (diegetic alarm) |
| UI move / confirm / back | menu feedback (ui bus) | 0.02–0.06 s | no | ui / 3 | SYNTH (new) | keep synth (datasheet UI) |
| comms ping | AGENT/7B line (ui bus, ducks music −4 dB) | 0.1 s | no | ui | SYNTH (moved into sfx.js) | keep synth |
| shutter | photo mode snap | 0.1 s | no | ui | uses comms ping | real camera shutter, 1 |
| shutdown | thermal shutdown (100 °C) | ~1 s | no | critical | uses `hurt` + music `fail` stinger | power-down drop: fans spin down + relay click |

## Loops / beds (ambience bus)
| Sound | Purpose | Loop | Status | Final asset |
|---|---|---|---|---|
| fan bed + rumble + motor hum | airflow, rises with heat | yes | SYNTH (`sfx.js` startFanAmbience) | 10 s seamless loop of a real 120 mm fan at 3 speeds (crossfaded) |
| coil whine | heat cue above ~70 °C, pitch rises with temperature | yes | SYNTH | 4 s loop of real VRM coil whine |
| spatial `fan`, `coil`, `bug`, `packet` | HRTF emitters in the level (spatial bus at ambience volume) | yes | SYNTH (`spatial.js`) | short loops per kind |
| datacenter room tone | distance / scale, all zones | yes | **MISSING** | 20–30 s loop: HVAC + distant server fans |

## Music (music bus)
| Item | Status |
|---|---|
| Adaptive score per zone (intake / board / finale), heat layers, throttle tape-stop | SYNTH (`music.js`) — generative, original |
| Stingers: token, checkpoint, fail, reveal | SYNTH |
| Composed tracks | **MISSING** (optional; the generative score is coherent with the direction) |

## Adding files
1. Put `.ogg` (Opus or Vorbis, 48 kHz, mono for one-shots) in `public/assets/audio/`.
2. List them: `{ "jump": { "files": ["jump-1.ogg", "jump-2.ogg"], "gain": 0.8 } }` in `manifest.json`.
3. Reload. The console prints `[audio] samples loaded: …`; `__overclock.audio.debugState().samples` lists them.

Licence: own recordings, freesound.org **CC0 only**, or Sonniss GDC bundles (check terms). Credit every file in `CREDITS.md`.
Budget: ≤ 2 MB total for all files.
