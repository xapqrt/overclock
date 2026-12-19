# src/render — pipeline, look, materials

## createRenderer(canvas) → GameContext pieces
`{ renderer, scene, camera, render, setQuality, setHeat, setThrottle, setDashBlur, resize, renderCtrl }`

- `setDashBlur(0..1)`: radial streak toward the screen centre (crosshair stays sharp). Gameplay drives the
  ramp, e.g. 1 at dash start → 0 over 0.25 s. 0 costs nothing.
- `setQuality('high'|'low')`: high = GTAO + TRAA + DoF + bloom; low = DoF + bloom + FXAA (WebGL2 default).
- **F3** toggles a frame-time overlay (frame ms, fps, resolution scale, backend, zone, focus).
- `window.__ocRender.debug()` returns the same numbers for QA.

## applyZoneLook(ctx, zoneId, opts?)
```js
import { applyZoneLook } from '../render/zoneLook.js';
// in build(ctx), after creating your scene content:
const look = applyZoneLook(ctx, 'intake');                   // 'intake' | 'board' | 'finale'
// optional: also add a non-shadowed key + rim directional pair and very low ambient
const look = applyZoneLook(ctx, 'board', { lights: true });
// optional per-level tweaks: applyZoneLook(ctx, 'finale', { overrides: { exposure: 1.1, aperture: 1.3 } })
// in dispose(): look.dispose();   // removes the rig lights only; the env stays until the next call
```
Sets: procedural studio IBL (`scene.environment`, cached per zone), `scene.environmentIntensity`,
exposure, split-tone grade, bloom strength/radius/threshold, vignette and lens aperture.
It does not touch `scene.background` / `scene.fog` or your own lights. For the product-photo look keep
your own hemisphere/ambient fill low (≤ 0.2); the IBL already gives soft fill and the reflections.
Until a level calls it, the 'board' look is active.

## renderCtrl (`ctx.renderCtrl` or `ctx.scene.userData.renderCtrl`)
- `setDoF(focus, range = 7, aperture = 1)`: manual focus (capture / cinematics). `range` = metres from the
  focus plane to full blur; `aperture` 1 ≈ 7 px bokeh radius at 1080p. Disables auto-focus.
- `setAutoFocus(true, aperture?)`: back to gameplay auto-focus (centre depth probe, smoothed ~0.2 s, 1–3 m
  sweet spot, far subjects compressed so focus never exceeds 8 m).
- `setBloom(strength, radius)`, `setExposure(v)`, `setWhiteFlood(0..1)`, `resetCinematics()` (auto-focus on,
  zone exposure + bloom restored).

## Materials (`getSharedMaterials().materials`)
Existing keys are unchanged. New v2 keys: `epoxy`, `solderMask`, `solderMaskBlack`, `enig`, `tin`,
`aluminiumBrushed` (anisotropic), `heatPipe` (anisotropic along a CylinderGeometry), `fanPlastic`
(dust sheen), `silicon` (mirror + iridescence), `powderSteel`.
`solderMask*` project the fiberglass weave in world XZ (constant ~0.25 m period whatever the box UVs), so
use them on horizontal boards; the clear coat keeps the smooth geometric normal.

## Robustness
- All MRT outputs are bit-tested for NaN/Inf and clamped to a finite HDR range before they are written, so a
  bad pixel cannot be smeared over the frame by bloom / DoF or stick in the TRAA history.
- Software WebGPU adapters (SwiftShader: headless Chromium without a GPU) cannot present to a canvas, so they
  get the WebGL2 backend. `?webgl` forces WebGL2; `?noguard` disables the NaN guards (repro only).
- GPU validation errors from our own post passes step down high → low → direct render. Errors from a scene
  material are only logged.
- Non-finite camera poses are replaced with the last valid one.

## Test bench
`/src/render/test.html` — a hardware still life built only from these materials.
Params: `zone=intake|board|finale`, `q=low`, `cam=0..3`, `rig=0`, `heat=0..1`, `dash=0..1`, fault injection
`nan=1`, `inf=1`, `hot=<point light intensity>`, plus `noguard` / `webgl`.
