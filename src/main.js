// Integration entry. Owned by the lead (Claude). Keep thin.
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from './render/renderer.js';
import { startGame } from './game/game.js';
import { createBus } from './core/bus.js';
import { startNarrator } from './ui/narrator.js';

const canvas = document.getElementById('c');
const ui = document.getElementById('ui');
// Optimisation pass (2026-12-21): compile the physics WASM and bring up the renderer in parallel instead of one after the other
// Review F, 12: if the renderer or physics can't start, say so instead of leaving the boot line up forever
function bootFailed(err) {
  console.error('[boot] failed:', err);
  const el = document.getElementById('boot') || document.body.appendChild(document.createElement('div'));
  el.id = 'boot';
  el.textContent = `OVERCLOCK couldn't start in this browser (needs WebGPU or WebGL2). ${String(err?.message || err).slice(0, 160)}`;
}
let gfx;
try {
  [, gfx] = await Promise.all([RAPIER.init(), createRenderer(canvas)]);
} catch (err) {
  bootFailed(err);
  throw err;
}
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });

/** @type {import('./core/contracts.js').GameContext} */
const ctx = { THREE, RAPIER, world, ui, bus: createBus(), ...gfx };
document.getElementById('boot')?.remove(); // plain-HTML boot line shown while the 4.6 MB bundle downloads and parses
if (new URLSearchParams(location.search).has('capture')) {
  const [{ startCapture }, { LEVELS }] = await Promise.all([import('./capture/index.js'), import('./levels/index.js')]);
  startCapture(ctx, { LEVELS });
} else {
  startNarrator(ctx);
  Promise.resolve(startGame(ctx)).catch(bootFailed);
  // dev-only runtime tuning (docs/GAME_FEEL.md); a separate chunk, never loaded without ?tune=1
  if (new URLSearchParams(location.search).has('tune')) import('./ui/tuningPanel.js').then((m) => m.startTuningPanel());
}
