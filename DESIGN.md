# OVERCLOCK — design bible

The rules every screen, sound and level follows. If a choice is not covered here, pick the option that a
hardware engineer would find *accurate* and a speedrunner would find *fast*.

## 1. Art direction for UI: "the datasheet"

The drone's interface is engineering equipment, not a sci-fi movie prop. References: chip datasheets,
oscilloscope screens, PCB silkscreen, BIOS setup, thermal-camera overlays, Teenage Engineering manuals.
The **world** is where neon and spectacle live. The **UI** is restrained, precise and quiet, so the world looks
louder.

### Type
- Numbers and readouts: **IBM Plex Mono** (OFL), tabular figures, so timers never jitter.
- Labels and titles: **Barlow Condensed** (OFL), uppercase, letter-spacing 0.08–0.14em. This is how PCB silkscreen reads.
- Self-host the woff2 files in `public/fonts/`. Two families only. Sizes from a fixed scale: 11 / 13 / 16 / 22 / 32 / 64 px.
- Write labels the way an engineer would: `CORE TEMP`, `T+ 01:42.318`, `THROTTLE`, `TOKENS 07/12`, `VRM-3`.

### Colour (UI only)
| Token | Hex | Use |
|---|---|---|
| ink | `#E9E6DC` | primary text (silkscreen white, slightly warm) |
| ink-dim | `#8D8A80` | secondary text, ticks |
| mask | `#0A0F0C` | panel ground when one is needed (solder-mask black-green), at most 70% opacity |
| copper | `#C9773A` | accents, selected state |
| gold | `#D8AE4E` | tokens |
| amber | `#FFB020` | warning (≥ 80 °C) |
| therm | `#FF3B2F` | critical / throttle (≥ 90 °C) |

Colour carries meaning, never decoration. Temperature is the only thing that changes colour on the HUD.

### Shape
- 1 px hairlines, square corners (0–2 px radius), tick marks, registration crosses, corner brackets.
- Panels are optional. Prefer text straight on the image with a soft text-shadow (`0 1px 2px #000a`).

## 2. HUD (what is on screen while playing)

Rule from Dead Space and Andrews: function first, then feel. Show only what the player decides with.

| Info | Type | Placement / form |
|---|---|---|
| Core temperature | non-diegetic, the hero element | bottom-left: big Plex Mono number + a horizontal tick gauge 45–100 °C with an oscilloscope-style trace of the last 10 s |
| Run timer | non-diegetic | top-centre, small, `T+ m:ss.mmm` |
| Tokens | non-diegetic | top-right, `07/12` with a tiny gold hex |
| Dash ready | non-diegetic | a short bar under the crosshair that fills; nothing when ready but a single tick |
| Heat / throttle | **meta** (screen effects) | shimmer, warm tint, chromatic aberration ramp; at throttle: dropped frames + scanline tear, `THERMAL THROTTLE` in therm red top-centre |
| Exit, coolers | **spatial**, sparingly | a thin bracket + distance (`EXIT 42 m`) only when off-screen or > 30 m away |
| Crosshair | non-diegetic | 4 px dot with a 1 px gap ring; no big reticle |

Everything else fades in only when it changes, then fades out after 2 s (never fade the temperature).

## 3. Menus and flow

- The title screen **is** the game: the live Board City scene with a slow camera drift behind it. No static splash.
- Left-aligned list, keyboard and mouse: `START RUN`, `LEVEL SELECT`, `SETTINGS`, `CREDITS`. Selected item = inverted bar (mask text on ink), with a copper left tick.
- Transitions 120–180 ms, ease-out. Nothing bounces. No springy scale on hover.
- Click to play in under 3 s. No tutorial screens: teach with the first 20 s of Intake (one jump, one gap needing double jump, one wall needing wall jump; each shown before it's required, like World 1-1).
- `R` restarts the level instantly (speedrun standard). Death → respawn in under 0.4 s with a 150 ms cut, no "You died" screen.
- Level intro card: level name in Barlow 64 px + a datasheet line, e.g. `ZONE 02 — BOARD CITY · GDDR7 ARRAY · AMBIENT 61 °C`. 1.6 s, then gone.
- Upgrade screen = a parts list / bill of materials: part number, description, cost in tokens, `[INSTALL]`.
- Share card = a datasheet test report: `FRAME RENDERED · T 02:41.093 · COST $0.047 · PEAK 91.4 °C · TOKENS 31/36`. It should screenshot well at 16:9.
- Settings must include: mouse sensitivity, invert Y, FOV (70–100), quality (low/high), screen shake on/off, reduce flashing.

## 4. Anti-slop list (do not ship any of these)

- Emojis anywhere, or ✨ / 🚀 style decoration.
- Glassmorphism cards (`backdrop-filter: blur`), purple-to-blue gradients, glowing gradient borders.
- Pill buttons with big radius and drop shadows; centred modal cards stacked in the middle of the screen.
- Orbitron, Audiowide, Exo, Inter, Poppins, or "cyber" display fonts with chopped corners.
- Neon glow (`text-shadow` bloom) on UI text. Glow belongs to the world, not the HUD.
- Marketing copy: "Embark on an epic journey", "Unleash", "Get ready to…". Write like a spec sheet.
- Generic icon packs. If an icon is needed, draw it from lines in CSS/SVG in the house style.
- Placeholder text, lorem ipsum, "Level 1", default browser buttons or focus rings left unstyled.
- Loading spinners. Show a real progress line with the asset name being loaded.

## 5. Game feel numbers (start here, tune by playing)

| Mechanic | Value |
|---|---|
| Ground accel to max speed | 0.12 s; decel 0.08 s |
| Air control | 65% of ground accel |
| Coyote time | 0.10 s |
| Jump buffer | 0.12 s |
| Variable jump | release cuts upward velocity to 40% |
| Apex hang | gravity × 0.5 near apex while jump is held (Celeste) |
| Fall gravity | × 1.6, terminal velocity capped |
| Double jump | 85% of first jump height |
| Wall jump | push off at 60° from wall, 0.15 s of locked-out steering towards the wall |
| Dash | 0.16 s, ~5 m, cooldown 0.9 s, 3-frame hitstop on start, FOV +8° kick then ease back over 0.25 s |
| Ground pound | 0.08 s freeze in air, then fast fall; impact: 0.06 s hitstop + shake |
| Screen shake | 2–4 frames for impacts, decay over 0.2–0.35 s; camera only, never the HUD; toggle in settings |
| Landing | camera dip proportional to fall speed (max 6 cm), dust burst |
| Token pickup | chime with ±6% random pitch, gold flash on the counter, 40 ms |
| Stomp enemy | 0.05 s hitstop, small bounce upward |
| Damage | 0.6 s invulnerability, red vignette pulse 0.12 s |

Every player action gets three responses: a sound, a camera reaction, and a visual in the world.

## 6. World-class checklist (what reviewers and judges notice)

1. **First frame looks expensive.** The first thing on screen is a lit, depth-of-field macro shot of real-looking hardware.
2. **Light leads the player.** Brightest emissive on the board marks the path; dark areas are off-route.
3. **Readable silhouettes.** Platforms have a lit edge (bevel catching light) so jumps are judged without UI.
4. **Sound design is half the polish.** Fan hum and electrical whine change by zone; heat raises a high whine; throttle detunes everything.
5. **Instant load.** Under ~25 MB, first interaction under 3 s on a MacBook Air.
6. **Never break 60 fps on the target machine.** Dynamic resolution before dropped frames (except the deliberate throttle effect).
7. **Ends on a shareable moment.** The Frame Complete reveal + share card is the clip for the demo video.

## Sources
- Marcus Andrews, "Game UI Discoveries: What Players Want" — https://www.gamedeveloper.com/design/game-ui-discoveries-what-players-want
- Dead Space UI deep dive — https://www.giantbomb.com/profile/gamer_152/blog/markers-i-a-deep-dive-into-dead-spaces-ui/249377/
- Game feel principles with values — https://www.manuelsanchezdev.com/blog/game-feel-principles-animated-godot
- Celeste forgiveness / feel (via) — https://gamedesign.tube/concepts/game-feel/
- Game UI Database — https://www.gameuidatabase.com/ ; Interface In Game — https://interfaceingame.com/
