# ART_DIRECTION (v3) — OVERCLOCK

Builds on the root `ART_DIRECTION.md` ("real hardware, photographed"), which stays authoritative for *what hardware looks like*. This file adds what the baseline screenshots (`docs/audit/baseline/`) showed is missing, and the rules the VISUALS milestone is judged by.

Caveat: every baseline frame is the **WebGL2 low path** in a software renderer. The WebGPU high path (GTAO + TRAA) on the target Mac was not seen. Re-shoot on the Mac before trusting any judgement about AO or aliasing.

## What the baseline shows
| Frame | Works | Damages the image |
|---|---|---|
| `01-main-menu` | Live scene, real-looking polymer caps, ferrite blocks, silkscreen; type hierarchy is clean | Foreground deck is a flat brushed plane with one tiny component on it: the hero of the first frame is empty space |
| `03-initial-gameplay` | Fan shroud reads instantly as a PC fan, scale is clear | Six UI elements on screen in the first second; zone card overlaps the fan hub; the viewmodel rail cuts the bottom edge |
| `04-normal-gameplay` | Datacenter bokeh LEDs, background racks | Lower 40 % of frame is a near-uniform grey deck with gold bars in black cut-outs: no weave, no silkscreen, no wear |
| `05-intense-throttle` | Temperature colour shift and `THERMAL THROTTLE` read well | Throttle effect is mostly a horizontal tear; the world itself (shimmer, warm grade) changes little on the low path |
| `08a` | — | Full white flood before the diorama. In the software renderer it lasted ~20 s, but that is the 3 fps clock: in the code it is ~2.3 s (2.05 → 3.3 s ramp, 1.05 s fade). Still a full-frame white flash: a photosensitivity issue |
| `08b/08c` | The rain-street diorama is a clever "this is the frame you rendered" pay-off | Its neon style is generic; share card is a large stacked panel; the inset photo has no stated licence |
| `c4-capture-finale-die` | Gold bond wires, die steps | Bond wires read as croquet hoops (too thick, too regular); exit is a glowing gold torus portal |

## Five most damaging issues (baseline, ranked)
1. **Flat foreground walkables** (decks, pads) with no surface breakup: they fill 30–45 % of every gameplay frame.
2. **Viewmodel geometry** (two rods + chrome rail) along the bottom edge, overlapping the temperature gauge.
3. **First-second UI pile-up**: zone card, narrator panel, timer, tokens, exit bracket and gauge all at once.
4. **Completion white flood** (long, full-screen, no shape) and a generic diorama/share panel.
5. **Finale shape language**: hoop bond wires + torus portal break "nothing gamey but collectibles".

## Rules (acceptance for VISUALS)
- **Surface breakup at 3 m**: every walkable has at least two of: fiberglass weave normal, silkscreen text/outlines, via fields, mask thickness variation over traces, dust/fingerprint roughness. Check: no gameplay frame has a uniform region > 15 % of the screen.
- **Value structure**: key:fill:ambient ≈ 8:2:1 on route surfaces; off-route ≥ 1 stop darker than route.
- **Emissives are rare**: ≤ 5 % of screen pixels above bloom threshold in normal gameplay (measure from a screenshot histogram).
- **Silhouettes**: every platform edge in a gameplay frame shows a lit bevel or rim.
- **Viewmodel**: ≤ 8 % of screen area, never under a HUD element.
- **Bloom never compensates**: turning bloom off must leave every route readable.
- **Before/after**: every visual change is shown with the same camera (capture-mode shot id or a teleport pose listed in `tools/qa/webkit/`).

## Palette (unchanged from root doc)
INTAKE cold blue-white key, icy cyan accent · BOARD green/black PCB, gold, amber activity LEDs · FINALE warm white key, rainbow die sheen, white-gold.


---

## Milestone 3 results (2026-12-19)

Before/after pairs at identical cameras are in `docs/audit/visuals/` (capture-mode shots frozen with
`__overclockCapture.seek(t)`, gameplay shots via the debug API; `tools/qa/webkit/visual-bench.json` reproduces
every frame). All frames are the WebGL2 low path in a software renderer.

| # | Issue | Change | Result seen |
|---|---|---|---|
| 1 | Flat foreground decks | `src/render/microSurface.js`: world-space (metres) box-projected grain texture → roughness variation (mould grain, dust specks, smudges) + faint derivative bump. Applied to moulded epoxy/nylon, ceramic, ferrite, rubber, solder mask and the shared PCB boards (kit) | Spawn connector top and street floor now read as moulded plastic / glossy mask with dust instead of a uniform sheen (`g1`, `v1`, `g0`) |
| 2 | Viewmodel rail across the bottom | Chassis lip lowered (`LIP_Y` −0.478 → −0.506) and its rail no longer the brightest tint | The bright full-width band is now a thin sliver below the gauge (`g1`–`g3`) |
| 3 | Unlicensed photo JPGs | Removed `die-wafer.jpg`, `pcb-macro.jpg`, `rendered-frame.jpg` (−3.7 MB). Share card and frame reveal now show **the frame the player just watched**: the in-engine diorama is captured to JPEG at the end of the reveal. Finale die uses a new procedural die-shot (`createDieShotTexture`); PCB decks back on the procedural substrate map (with a white tint so the mask colour shows instead of near-black) | `share-card-in-engine-frame.jpg`, `v5`, `v6`, `v4` |
| 3b | Flash / photosensitivity | Finale white flood capped at 0.85 (0.3 with REDUCE FLASHING); REDUCE FLASHING now also removes the throttle tear strobe and the throttle frame-holding | code-verified; flood timing unchanged |
| 4 | Hoop bond wires | Real wire-bond loop (ball bond, vertical neck, kink, long span, wedge bond), radius 0.072 → 0.034, 44 → 80 wires with per-wire loop-height variation, still 2 instanced draw calls | `v5`, `v6`: thinner, more technical; still a strong repeated rhythm — needs a look on the Mac |
| 5 | No perf evidence | F3 overlay adds p50/p95/p99 over 600 frames (incl. hitches), draw calls, triangles; **F4 records 60 s** and copies a JSON summary; `window.__ocPerf()` | numbers below |

### Measurements (software renderer, 1280×800, so only draw calls / triangles are meaningful)
| Shot | Draw calls before → after | Triangles before → after |
|---|---|---|
| board trace dolly | 105 → 105 | 850 k → 850 k |
| board avenue | 103 → 103 | 849 k → 848 k |
| intake fan | 184 → 184 | 143 k → 143 k |
| finale die climb | 98 → 98 | 133 k → 158 k (thinner bond wires have more segments) |
| finale crown | 74 → 74 | 133 k → 157 k |

The micro-surface adds one texture sample and a few ALU ops per pixel on affected materials. Its GPU cost on the
M4 is **not measured**; press F4 in BOARD CITY on the Mac before and after toggling the commit if in doubt.

### Not changed (and why)
- Finale exit torus and halo rings: they are the goal marker; reshaping them needs gameplay readability tests in motion.
- UI pile-up in the first second (issue 3 of the baseline list): UI work, moved to the quality milestone.
- Lighting ratios per zone: cannot be judged on the low path; needs WebGPU screenshots from the Mac.

## Visual review checklist (for you, on the Mac, WebGPU high)
1. Title screen: is the foreground connector readable as black moulded nylon with fine texture, not grey metal?
2. Walk BOARD CITY spawn → courtyard: do floors and chip tops show variation at 1–3 m without looking like sandpaper?
3. Bottom edge: is the drone lip a thin sliver that never covers the temperature gauge? Do the arms feel too small?
4. Overheat to 90 °C with REDUCE FLASHING on and off: tear/strobe only when off.
5. FRAME COMPLETE climb: do bond wires read as thin gold wires, or still as arches?
6. Finish the run: the share-card thumbnail and SAVE RENDERED FRAME should show the rainy street you just saw.
7. F3 + F4 in each zone: paste the three JSON results into `docs/PERFORMANCE_BUDGET.md`.
8. Any material that shimmers or crawls while moving (TRAA + bump interaction).

---

## v4 — additions for the probe-photo direction (proposal, 2026-12-19)
Everything above still holds. New work this direction needs, with WebGL2 compatibility checked for each:

| Item | Look | Technique | WebGL2 | Cost | Slice? |
|---|---|---|---|---|---|
| **The photograph** (ending, share card) | Crescent of an Earth-like planet, thin blue atmospheric limb, cloud bands, black space with sparse stars; faint 8×8 block seams and sensor noise, like a recovered transmission; no lens flare, no neon | Rendered once at reveal into a 2048×1152 render target: lit sphere, procedural continents/clouds (fbm), Rayleigh-style rim term, star points; block mask animates as reconstruction completes; copied to the share image | Yes: plain node material, no compute | One render-target pass at the end only | No (milestone 15) |
| Partial image on the die | Same photograph as a die-surface pattern, missing blocks show raw silicon | Same texture sampled in the die material with a block mask uniform | Yes | One extra texture sample | No (P1) |
| Fan shadows across the deck | Slow moving blade shadows from the backlight behind the fan | Existing shadow-casting backlight; verify blades cast on the first deck at high and low quality | High: yes; low: check shadow map size | Already paid | Yes (verify) |
| Airflow dust | Fine motes streaming along airflow volumes, thicker in light shafts | GPU-cheap `Points` (surge already uses 140); share one buffer per volume | Yes | ≤ 300 points total | Yes |
| Dead drone prop D-06 | Viewmodel parts crumpled, scorched aluminium, one bent rotor | Reuse viewmodel geometry + darkened `alu` material | Yes | 1 merged mesh | Yes |
| CAP BANK receptor | Wound copper coil on a ceramic base, electrolytic cans, ENIG pads, single status LED | Kit parts (`levels/kit`) + emissive LED; amber ramp on discharge | Yes | ~3 draw calls | Yes |
| Aged thermal paste, dust bunnies | Cracked grey paste at heatsink base, two lint clumps | Roughness/albedo variation, instanced clumps | Yes | ≤ 2 draw calls | Yes |

Rules carry over: emissives stay rare (≤ 5 % of pixels), bloom never compensates, every visual change gets a same-camera
before/after, and nothing is claimed until seen rendered. The WebGPU high path still has not been observed by any agent;
the Mac check in the checklist above comes first.
