/**
 * User settings persistence (mouse sensitivity, invert Y, FOV, quality, screen shake, reduce flashing).
 */

const SETTINGS_KEY = 'overclock_settings_v1';

/**
 * @typedef {Object} GameSettings
 * @property {number} sensitivity 0.3 .. 2.5
 * @property {boolean} invertY
 * @property {number} fov 70 .. 100
 * @property {'auto'|'low'|'high'} quality
 * @property {boolean} screenShake
 * @property {boolean} reduceFlashing
 * @property {number} shakeIntensity 0.5 (LOW) or 1 (FULL); screenShake false = off
 * @property {boolean} cameraBob head bob + strafe roll
 * @property {'full'|'story'|'off'} narrator AGENT/7B log: everything, story beats only, or off (records still show)
 * @property {'s'|'m'|'l'} subtitleSize subtitle text size
 * @property {boolean} subtitleBacking dark band behind subtitles for readability
 * @property {'long'|'crisp'} dashStyle dash exit speed candidate (MOVEMENT_DESIGN.md)
 */

/** @returns {GameSettings} */
export function defaultSettings() {
  return {
    sensitivity: 1.0,
    invertY: false,
    fov: 75,
    quality: 'auto',
    screenShake: true,
    reduceFlashing: false,
    shakeIntensity: 1,
    cameraBob: true,
    narrator: 'full',
    subtitleSize: 'm',
    subtitleBacking: false,
    dashStyle: 'long',
  };
}

/** @returns {GameSettings} */
export function loadSettings() {
  const def = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw);
    return {
      sensitivity: typeof p?.sensitivity === 'number' ? Math.max(0.3, Math.min(2.5, p.sensitivity)) : def.sensitivity,
      invertY: typeof p?.invertY === 'boolean' ? p.invertY : def.invertY,
      fov: typeof p?.fov === 'number' ? Math.max(70, Math.min(100, Math.round(p.fov))) : def.fov,
      quality: p?.quality === 'low' || p?.quality === 'high' ? p.quality : 'auto',
      screenShake: typeof p?.screenShake === 'boolean' ? p.screenShake : def.screenShake,
      reduceFlashing: typeof p?.reduceFlashing === 'boolean' ? p.reduceFlashing : def.reduceFlashing,
      shakeIntensity: typeof p?.shakeIntensity === 'number' ? Math.max(0, Math.min(1, p.shakeIntensity)) : def.shakeIntensity,
      cameraBob: typeof p?.cameraBob === 'boolean' ? p.cameraBob : def.cameraBob,
      narrator: p?.narrator === 'story' || p?.narrator === 'off' ? p.narrator : 'full',
      subtitleSize: p?.subtitleSize === 's' || p?.subtitleSize === 'l' ? p.subtitleSize : 'm',
      subtitleBacking: p?.subtitleBacking === true,
      dashStyle: p?.dashStyle === 'crisp' ? 'crisp' : 'long',
    };
  } catch {
    return def;
  }
}

/**
 * @param {GameSettings} settings
 */
export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage failures
  }
}

/** Subtitle presentation lives on <html> data attributes so the narrator CSS can follow it without a reload. */
export function applySubtitleSettings(settings) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.dataset.subSize = settings?.subtitleSize || 'm';
  el.dataset.subBacking = settings?.subtitleBacking ? 'on' : 'off';
}
