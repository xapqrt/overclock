/**
 * Set-piece event director for OVERCLOCK.
 * Picks the signature event for the loaded zone and cleanly manages its lifecycle,
 * restoring every modified scene light/fog/material property on reset() or dispose().
 */
import { createIntakeFanSurge } from './intakeFanSurge.js';
import { createBoardBrownout } from './boardBrownout.js';
import { createFinaleThermalRunaway } from './finaleThermalRunaway.js';

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {{ player: any, heat: any, level: import('../../core/contracts.js').LevelHandle }} deps
 * @returns {{ update: (dt: number) => void, reset: () => void, dispose: () => void }}
 */
export function createEventDirector(ctx, { player, heat, level, getSettings }) {
  /** @type {{ update: (dt: number) => void, reset: () => void, dispose: () => void } | null} */
  let active = null;

  if (level?.id === 'intake') {
    active = createIntakeFanSurge(ctx, { player, heat, level, getSettings });
  } else if (level?.id === 'board') {
    active = createBoardBrownout(ctx, { player, heat, level, getSettings });
  } else if (level?.id === 'finale') {
    active = createFinaleThermalRunaway(ctx, { player, heat, level });
  }

  return {
    update(dt) {
      if (!active || !Number.isFinite(dt) || dt <= 0) return;
      active.update(dt);
    },
    reset() {
      active?.reset();
    },
    dispose() {
      active?.dispose();
      active = null;
    },
    /** QA: the active set piece's state, if it reports one. */
    debugState() {
      return active?.debugState?.() ?? null;
    },
  };
}
