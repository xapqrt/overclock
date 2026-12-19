# OVERCLOCK — who owns what (wave 3)

Interface: `src/core/contracts.js` (lead only). Read `AGENTS_BRIEF.md`, `ART_DIRECTION.md` (most important), `DESIGN.md`.

| Area | Owner | Files you may edit |
|---|---|---|
| Entry, bus, contracts, package.json | Lead | `src/main.js`, `src/core/**`, `index.html`, `package.json` |
| Render pipeline + materials | RENDER | `src/render/**`, `public/assets/**` |
| Board City | BOARD | `src/levels/board.js`, `src/levels/kit/**` |
| Intake | INTAKE | `src/levels/intake.js`, `src/levels/zones/intakeProps.js`, new `src/levels/zones/intake*.js` |
| Finale | FINALE | `src/levels/finale.js`, `src/levels/zones/finaleProps.js`, new `src/levels/zones/finale*.js` |
| Server/datacenter backdrop | BACKDROP | `src/levels/env/**` |
| Enemies, pickups, tokens, VFX | VFX | `src/game/enemies/**`, `src/game/vfx.js`, `src/game/tokens.js`, `src/game/pickups.js`, `src/game/ghost.js` |
| First-person drone viewmodel | VIEWMODEL | new `src/player/viewmodel.js`; may add ≤10 lines of wiring in `src/game/game.js` |
| Movement physics | PHYSICS | `src/player/controller.js` |
| Music + audio v2 | AUDIO | `src/audio/**` |
| Set-piece events + bus emits | EVENTS | `src/game/events/**`, small inserts in `src/game/game.js` |
| Narrator | NARRATOR | `src/ui/narrator.js`, `src/game/story.js` |
| Read-only for everyone | — | `src/levels/levelUtils.js`, `src/levels/index.js`, `src/levels/zones/zoneTextures.js` (copy into your own file if you need changes), `src/audio/**`, `src/ui/**`, `src/capture/**`, rest of `src/game/**` and `src/player/**` |

Need a new npm dependency? Don't edit package.json — list it in your report.
