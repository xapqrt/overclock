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
  /** Heat gained / removed by source since the last resetSources() (°C). Dev telemetry only. */
  const sources = { passive: 0, sprint: 0, dash: 0, leak: 0, spike: 0, cooler: 0, discharge: 0 };

  function resetSources() {
    for (const k of Object.keys(sources)) sources[k] = 0;
  }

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
   * @param {'spike'|'cooler'|'discharge'} [source] telemetry bucket
   */
  // Review B, 6: the heatsink upgrade lives here too, so set-piece heat (BROWNOUT, THERMAL RUNAWAY) can't forget it
  let heatsinkOwned = false;
  function setHeatsink(on) {
    heatsinkOwned = Boolean(on);
  }
  function addHeat(deltaC, heatsinkUpgrade = false, source = deltaC < 0 ? 'cooler' : 'spike') {
    if (!Number.isFinite(deltaC)) return;
    const scaled = deltaC > 0 && (heatsinkUpgrade || heatsinkOwned) ? deltaC * T.heat.heatsinkScale : deltaC;
    const before = temp;
    temp = Math.max(35, Math.min(SHUTDOWN_TEMP, temp + scaled));
    if (source in sources) sources[source] += temp - before;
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
    const k = opts.heatsink ? T.heat.heatsinkScale : 1;
    const passive = (Number.isFinite(baseRate) ? baseRate : 1.0) * k;
    const sprint = opts.sprinting ? T.heat.sprintRate * k : 0;
    const dash = opts.dashing ? T.heat.dashRate * k : 0;
    const leak = Number.isFinite(opts.leakHeatRate) && opts.leakHeatRate > 0 ? opts.leakHeatRate * k : 0;
    const rate = passive + sprint + dash + leak;

    const room = Math.max(0, SHUTDOWN_TEMP - temp);
    const gain = Math.min(room, rate * dt);
    if (rate > 0 && gain > 0) {
      const f = gain / (rate * dt);
      sources.passive += passive * dt * f;
      sources.sprint += sprint * dt * f;
      sources.dash += dash * dt * f;
      sources.leak += leak * dt * f;
    }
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
  // Review E, 8: one reused result object instead of a new one every frame
  const presentation = { timeScale: 1, shouldRender: true, throttled: false, shutdown: false };
  function getPresentationState() {
    const throttled = temp >= THROTTLE_TEMP;
    presentation.shutdown = temp >= SHUTDOWN_TEMP;
    presentation.throttled = throttled;
    if (!throttled) {
      throttleFrameCounter = 0;
      presentation.timeScale = 1;
      presentation.shouldRender = true;
      return presentation;
    }
    throttleFrameCounter++;
    // At 90..94°C hold every 2nd frame; at >=95°C hold 2 of every 3 frames
    const period = temp >= 95 ? 3 : 2;
    presentation.timeScale = 0.6;
    presentation.shouldRender = throttleFrameCounter % period === 0;
    return presentation;
  }

  return {
    resetLevel,
    resetRun,
    setTemp,
    addHeat,
    setHeatsink,
    update,
    syncContext,
    getPresentationState,
    resetSources,
    /** @returns {Record<string, number>} copy of the per-source heat counters (°C) */
    getSources() {
      return { ...sources };
    },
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
