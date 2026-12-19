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
