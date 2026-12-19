# OVERCLOCK — art direction v2: "real hardware, photographed"

This replaces any earlier art notes ("chips as skyscrapers with windows", "neon city") — those made it look
like a generic toy city. **Nothing in the world may look like a building.** The player must think
"I'm 4 mm tall inside a real server GPU" in the first frame. Scale and realism come from *accurate hardware detail*,
lit like a macro product photo.

## The setting: a GPU node in a datacenter rack
- We are inside a **server chassis** (1U/4U GPU node) in a **datacenter**. The GPU sits in the chassis with other
  hardware around it. Through gaps/vents you see the datacenter beyond: other racks, rows of tiny status LEDs
  (green/amber, blinking), cold-aisle blue light, cable bundles. That background is far away → heavily
  defocused bokeh discs. This is what makes it scream "servers / compute".
- No black void sky anywhere. Every view ends in hardware: chassis sheet metal, the underside of the next card,
  a fan wall, cable looms, a rack door with perforations.

## What real hardware looks like (copy this, not sci-fi)
| Thing | Real look | Never |
|---|---|---|
| Memory / BGA chips | matte black epoxy (roughness ~0.55), crisp laser-etched grey text + a dot for pin 1, a thin bevel, sitting on visible solder balls / fillets | windows, glowing stripes, neon |
| PCB | dark green or black solder mask, slightly glossy (clearcoat), fiberglass weave just visible in normal map, white silkscreen designators (C107, R42, U3, outlines, polarity marks), copper pads in **gold ENIG**, thousands of vias | glowing roads |
| Traces | mostly *under* the solder mask: you see them as slight raised lines in the mask, same colour, catching specular. Exposed copper only on pads/test points | bright emissive lines |
| SMD parts (0402/0603) | tiny beige/brown ceramic caps with silver tinned ends, black resistors with white "103" text, in dense neat arrays | — |
| Capacitors | polymer caps: aluminium can, dark sleeve with printed text, a vent cross on top | — |
| Inductors / chokes | grey ferrite cubes, "R22" printed | — |
| Heatsink | anodized or raw brushed aluminium (anisotropic streaks), copper heat pipes with nickel plating, sharp fin edges | — |
| Fans | matte black PBT plastic blades with molded curvature, a sticker on the hub, slight dust | — |
| Die | mirror-like silicon, rainbow diffraction sheen at grazing angles, surrounded by tiny decoupling caps on the substrate | — |
| Dust | grey lint fibres and particles, sparse, catching light | — |

## Light: product-photo lighting, not a nightclub
- One strong **key light** (cool white LED from a chassis gap / status light bar), soft and large → shiny highlights
  on solder, metal and epoxy edges. One **rim light** from behind for silhouettes. Low ambient: deep shadows, high contrast.
- Colour accents are **diegetic and small**: status LEDs on the board (green PWR, amber activity, a red fault LED),
  the RGB edge strip of the card (one subtle colour per zone), datacenter LEDs in the bokeh. Emissive surfaces are
  rare, so they pop.
- Data activity = small activity LEDs blinking + faint shimmer on the die, *not* glowing pulses everywhere.
  One optional exception: a very subtle electric glow travelling along the route trace to guide the player (gameplay readability).

## Camera = a macro lens
- Shallow depth of field always on (focus ~1–3 m ahead of the player in gameplay; stronger in title/capture).
- Slight vignette, fine film grain, chromatic aberration at the edges only, bloom only on true light sources.
- Bokeh from background LEDs is the single biggest "photoreal" cue. Make sure distant small emissives become round soft discs.

## Scale cues (players read size from these)
- Silkscreen text the size of a person, solder balls like boulders, 0402 caps like shipping containers,
  dust fibres like fallen trees, the fan like a wind turbine.

## Player route readability without breaking realism
- Route surfaces get a slightly brighter key light / a gold pad / an exposed copper test-strip; off-route is darker.
- Collectibles and pickups are the only clearly "gamey" emissive objects.

## Palette per zone
- INTAKE: cold blue-white key, black fan plastic, raw aluminium, gentle dust in light shafts. Accent: icy cyan LED.
- BOARD: green/black PCB, gold pads, black epoxy, warm amber activity LEDs; background datacenter bokeh (green/amber).
- FINALE: warm white key on the mirror die, rainbow sheen, gold bond wires, heat haze rising; accent: white-gold.
