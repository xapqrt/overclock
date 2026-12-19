import { TUNING as T } from './tuning.js';

/**
 * Thermal system: GPU temperature, cooling, thermal throttling (>=90°C), and shutdown (>=100°C).
 */

export const START_TEMP = 45;
export const THROTTLE_TEMP = 90;
export const SHUTDOWN_TEMP = 100;
export const COOLER_DROP = 15;

function clamp01(v) {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

/**
 * Create a thermal state tracker for the active run/level.
 * @param {import('../core/contracts.js').GameContext} ctx
 */
export function createHeatSystem(ctx) {
  let temp = START_TEMP;
  let peakTemp = START_TEMP;
  let throttleFrameCounter = 0;

  /**
   * Reset temperature for a level start or retry.
   */
  function resetLevel() {
    temp = START_TEMP;
    throttleFrameCounter = 0;
    syncContext();
  }

  /**
   * Reset peak temperature for a brand new run.
   */
  function resetRun() {
    peakTemp = START_TEMP;
    resetLevel();
  }

  /**
   * Directly set core temperature (clamped 35..100 °C) for QA/debug.
   * @param {number} targetC
   */
  function setTemp(targetC) {
    if (!Number.isFinite(targetC)) return;
    temp = Math.max(35, Math.min(SHUTDOWN_TEMP, targetC));
    if (temp > peakTemp) peakTemp = temp;
    syncContext();
  }

  /**
   * Add instantaneous heat delta (positive for spike, negative for cooling).
   * @param {number} deltaC
   * @param {boolean} [heatsinkUpgrade]
   */
  function addHeat(deltaC, heatsinkUpgrade = false) {
    if (!Number.isFinite(deltaC)) return;
    const scaled = deltaC > 0 && heatsinkUpgrade ? deltaC * T.heat.heatsinkScale : deltaC;
    temp = Math.max(35, Math.min(SHUTDOWN_TEMP, temp + scaled));
    if (temp > peakTemp) peakTemp = temp;
    syncContext();
  }

  /**
   * Advance heat per frame.
   * @param {number} dt
   * @param {number} baseRate
   * @param {{ sprinting?: boolean, dashing?: boolean, leakHeatRate?: number, heatsink?: boolean }} opts
   */
  function update(dt, baseRate, opts = {}) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    let rate = Number.isFinite(baseRate) ? baseRate : 1.0;
    if (opts.sprinting) rate += T.heat.sprintRate;
    if (opts.dashing) rate += T.heat.dashRate;
    if (Number.isFinite(opts.leakHeatRate) && opts.leakHeatRate > 0) rate += opts.leakHeatRate;
    if (opts.heatsink) rate *= T.heat.heatsinkScale;

    temp = Math.min(SHUTDOWN_TEMP, Math.max(35, temp + rate * dt));
    if (temp > peakTemp) peakTemp = temp;
    syncContext();
  }

  function syncContext() {
    if (!Number.isFinite(temp)) temp = START_TEMP;
    if (!Number.isFinite(peakTemp)) peakTemp = temp;
    const norm = clamp01((temp - START_TEMP) / (SHUTDOWN_TEMP - START_TEMP));
    ctx.setHeat(norm);

    if (temp >= THROTTLE_TEMP) {
      const tNorm = clamp01(Math.max(0.35, (temp - THROTTLE_TEMP) / (SHUTDOWN_TEMP - THROTTLE_TEMP)));
      ctx.setThrottle(tNorm);
    } else {
      ctx.setThrottle(0);
    }
  }

  /**
   * Returns simulation time scale and whether this frame should render (stutter joke + mechanic at >=90°C).
   * @returns {{ timeScale: number, shouldRender: boolean, throttled: boolean, shutdown: boolean }}
   */
  function getPresentationState() {
    const throttled = temp >= THROTTLE_TEMP;
    const shutdown = temp >= SHUTDOWN_TEMP;
    if (!throttled) {
      throttleFrameCounter = 0;
      return { timeScale: 1, shouldRender: true, throttled: false, shutdown };
    }
    throttleFrameCounter++;
    // At 90..94°C hold every 2nd frame; at >=95°C hold 2 of every 3 frames
    const period = temp >= 95 ? 3 : 2;
    const shouldRender = throttleFrameCounter % period === 0;
    return { timeScale: 0.6, shouldRender, throttled: true, shutdown };
  }

  return {
    resetLevel,
    resetRun,
    setTemp,
    addHeat,
    update,
    syncContext,
    getPresentationState,
    get temp() {
      return temp;
    },
    get peakTemp() {
      return peakTemp;
    },
    get isThrottled() {
      return temp >= THROTTLE_TEMP;
    },
    get isShutdown() {
      return temp >= SHUTDOWN_TEMP;
    },
  };
}
