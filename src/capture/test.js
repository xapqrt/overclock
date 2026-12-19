/**
 * Dev-only harness for the capture module, so CAPTURE work can be verified before the lead
 * wires startCapture into src/main.js. Mirrors what main.js does, then calls startCapture.
 *
 * Open: http://localhost:5187/src/capture/test.html?capture=1
 */
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
import { createRenderer } from '../render/renderer.js';
import { createBus } from '../core/bus.js';
import { LEVELS } from '../levels/index.js';
import { startCapture } from './index.js';

await RAPIER.init();

const canvas = document.getElementById('c');
const ui = document.getElementById('ui');
const gfx = await createRenderer(canvas);
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });

/** @type {import('../core/contracts.js').GameContext} */
const ctx = { THREE, RAPIER, world, ui, bus: createBus(), ...gfx };

startCapture(ctx, { LEVELS }).catch((err) => {
  console.error('[capture test] startCapture failed:', err);
});
