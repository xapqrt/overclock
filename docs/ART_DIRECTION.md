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
| `08a` | — | ~20 s full white flood before the diorama: reads as a crash |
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
