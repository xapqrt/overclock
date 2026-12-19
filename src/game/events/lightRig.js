/**
 * Snapshots and restores scene lighting, fog, background, and environment intensity
 * so set-piece events (BROWNOUT, FAN SURGE, THERMAL RUNAWAY) never leak state.
 */

/**
 * @param {import('../../core/contracts.js').GameContext} ctx
 * @param {import('three').Object3D} [excludeRoot]  Event-owned group to ignore when snapshotting
 */
export function createLightRigSnapshot(ctx, excludeRoot) {
  const { THREE, scene } = ctx;
  /** @type {Array<{ light: any, intensity: number, color: any, groundColor: any | null }>} */
  let lights = [];
  let captured = false;
  let origEnvIntensity = 1;
  /** @type {any} */
  let origBgColor = null;
  /** @type {any} */
  let origFogColor = null;
  let origFogDensity = null;
  let origFogNear = null;
  let origFogFar = null;
  let origFogRef = null;

  function isInsideExcluded(obj) {
    if (!excludeRoot) return false;
    let cur = obj;
    while (cur) {
      if (cur === excludeRoot) return true;
      cur = cur.parent;
    }
    return false;
  }

  function capture() {
    lights = [];
    scene.traverse((obj) => {
      if (!obj.isLight || isInsideExcluded(obj)) return;
      lights.push({
        light: obj,
        intensity: Number.isFinite(obj.intensity) ? obj.intensity : 1,
        color: obj.color?.clone ? obj.color.clone() : null,
        groundColor: obj.groundColor?.clone ? obj.groundColor.clone() : null,
      });
    });

    origEnvIntensity = Number.isFinite(scene.environmentIntensity) ? scene.environmentIntensity : 1;
    origBgColor = scene.background && scene.background.isColor ? scene.background.clone() : null;
    origFogRef = scene.fog || null;
    origFogColor = scene.fog?.color?.clone ? scene.fog.color.clone() : null;
    origFogDensity = Number.isFinite(scene.fog?.density) ? scene.fog.density : null;
    origFogNear = Number.isFinite(scene.fog?.near) ? scene.fog.near : null;
    origFogFar = Number.isFinite(scene.fog?.far) ? scene.fog.far : null;
    captured = true;
  }

  function ensureCaptured() {
    if (!captured) capture();
  }

  const tmpColor = new THREE.Color();

  /**
   * Scale all captured lights by a multiplier and optionally tint toward a target color.
   * @param {number} mult
   * @param {{ tintHex?: number, tintAmount?: number, pointFloor?: number }} [opts]
   */
  function applyLights(mult, opts = {}) {
    ensureCaptured();
    const tintAmount = Number.isFinite(opts.tintAmount) ? Math.max(0, Math.min(1, opts.tintAmount)) : 0;
    const hasTint = tintAmount > 0 && typeof opts.tintHex === 'number';
    if (hasTint) tmpColor.setHex(opts.tintHex);
    const pointFloor = Number.isFinite(opts.pointFloor) ? opts.pointFloor : 0;

    for (let i = 0; i < lights.length; i++) {
      const entry = lights[i];
      const l = entry.light;
      if (!l) continue;
      let scale = mult;
      if (l.isPointLight && pointFloor > 0) {
        scale = Math.max(scale, pointFloor);
      }
      l.intensity = entry.intensity * scale;
      if (entry.color && l.color) {
        l.color.copy(entry.color);
        if (hasTint) l.color.lerp(tmpColor, tintAmount);
      }
      if (entry.groundColor && l.groundColor) {
        l.groundColor.copy(entry.groundColor);
        if (hasTint) l.groundColor.lerp(tmpColor, tintAmount * 0.6);
      }
    }
  }

  /**
   * Scale environmentIntensity relative to captured baseline.
   * @param {number} mult
   */
  function applyEnv(mult) {
    ensureCaptured();
    scene.environmentIntensity = origEnvIntensity * mult;
  }

  /**
   * Adjust fog color/density relative to captured baseline (only if scene.fog hasn't been replaced).
   * @param {{ tintHex?: number, tintAmount?: number, densityMult?: number }} opts
   */
  function applyFog(opts = {}) {
    ensureCaptured();
    if (!scene.fog || scene.fog !== origFogRef) return;
    if (origFogColor && scene.fog.color) {
      scene.fog.color.copy(origFogColor);
      if (typeof opts.tintHex === 'number' && Number.isFinite(opts.tintAmount) && opts.tintAmount > 0) {
        tmpColor.setHex(opts.tintHex);
        scene.fog.color.lerp(tmpColor, Math.max(0, Math.min(1, opts.tintAmount)));
      }
    }
    if (origFogDensity !== null && Number.isFinite(scene.fog.density) && Number.isFinite(opts.densityMult)) {
      scene.fog.density = origFogDensity * opts.densityMult;
    }
    if (origFogNear !== null && origFogFar !== null && Number.isFinite(opts.densityMult) && opts.densityMult > 0) {
      scene.fog.near = origFogNear / opts.densityMult;
      scene.fog.far = origFogFar / opts.densityMult;
    }
  }

  /**
   * Darken or tint scene background color relative to captured baseline.
   * @param {{ mult?: number, tintHex?: number, tintAmount?: number }} opts
   */
  function applyBackground(opts = {}) {
    ensureCaptured();
    if (!origBgColor || !scene.background || !scene.background.isColor) return;
    scene.background.copy(origBgColor);
    if (Number.isFinite(opts.mult)) {
      scene.background.multiplyScalar(opts.mult);
    }
    if (typeof opts.tintHex === 'number' && Number.isFinite(opts.tintAmount) && opts.tintAmount > 0) {
      tmpColor.setHex(opts.tintHex);
      scene.background.lerp(tmpColor, Math.max(0, Math.min(1, opts.tintAmount)));
    }
  }

  /**
   * Restore every captured property back to its exact baseline.
   */
  function restore() {
    if (!captured) return;
    for (let i = 0; i < lights.length; i++) {
      const entry = lights[i];
      const l = entry.light;
      if (!l) continue;
      l.intensity = entry.intensity;
      if (entry.color && l.color) l.color.copy(entry.color);
      if (entry.groundColor && l.groundColor) l.groundColor.copy(entry.groundColor);
    }
    scene.environmentIntensity = origEnvIntensity;
    if (origBgColor && scene.background && scene.background.isColor) {
      scene.background.copy(origBgColor);
    }
    if (origFogRef && scene.fog === origFogRef) {
      if (origFogColor && scene.fog.color) scene.fog.color.copy(origFogColor);
      if (origFogDensity !== null) scene.fog.density = origFogDensity;
      if (origFogNear !== null) scene.fog.near = origFogNear;
      if (origFogFar !== null) scene.fog.far = origFogFar;
    }
  }

  function clear() {
    restore();
    captured = false;
    lights = [];
  }

  return {
    capture,
    ensureCaptured,
    applyLights,
    applyEnv,
    applyFog,
    applyBackground,
    restore,
    clear,
  };
}
