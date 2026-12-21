/**
 * Upgrade definitions and safe localStorage persistence for best times & upgrades.
 */

const SAVE_KEY = 'overclock_save_v1';

/**
 * @typedef {Object} UpgradeState
 * @property {boolean} heatsink Bigger Heatsink (-25% heat buildup)
 * @property {boolean} dash Capacitor Dash (-35% dash cooldown)
 * @property {boolean} tripleJump Triple Jump (+1 mid-air jump)
 */

/**
 * @typedef {Object} SaveData
 * @property {Record<string, number>} bestTimes
 * @property {UpgradeState} upgrades
 */

export const UPGRADE_DEFS = [
  {
    id: 'heatsink',
    name: 'Bigger Heatsink',
    cost: 6,
    desc: 'Copper vapor-chamber fin array. Reduces all heat buildup by 25%.',
    badge: 'HEATSINK -25%',
  },
  {
    id: 'dash',
    name: 'Capacitor Dash',
    cost: 8,
    desc: 'High-discharge graphene bank. Cuts dash cooldown by 35%.',
    badge: 'CAP DASH -35%',
  },
  {
    id: 'tripleJump',
    name: 'Triple Jump',
    cost: 10,
    desc: 'Auxiliary micro-thruster. Grants a third mid-air jump.',
    badge: '3X JUMP',
  },
];

const GHOST_KEY_PREFIX = 'overclock_ghost_v1_';

/**
 * Load persisted best times and unlocked upgrades.
 * @returns {SaveData}
 */
export function loadSave() {
  /** @type {SaveData} */
  const fallback = {
    bestTimes: {},
    upgrades: { heatsink: false, dash: false, tripleJump: false },
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      bestTimes: parsed && typeof parsed.bestTimes === 'object' ? { ...parsed.bestTimes } : {},
      upgrades: {
        heatsink: Boolean(parsed?.upgrades?.heatsink),
        dash: Boolean(parsed?.upgrades?.dash),
        tripleJump: Boolean(parsed?.upgrades?.tripleJump),
      },
    };
  } catch {
    return fallback;
  }
}

/**
 * Persist save data safely.
 * @param {SaveData} data
 */
export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

/**
 * Record best time for a level if faster.
 * @param {SaveData} save
 * @param {string} levelId
 * @param {number} seconds
 * @returns {boolean} True if new personal best
 */
export function recordBestTime(save, levelId, seconds) {
  const prev = save.bestTimes[levelId];
  if (typeof prev !== 'number' || seconds < prev) {
    save.bestTimes[levelId] = seconds;
    writeSave(save);
    return true;
  }
  return false;
}

/**
 * Load best-run ghost samples ([t, x, y, z, yaw][]) for a level safely.
 * @param {string} levelId
 * @returns {number[][] | null}
 */
export function loadGhost(levelId) {
  try {
    const raw = localStorage.getItem(`${GHOST_KEY_PREFIX}${levelId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    // Review B, 13: one bad row used to throw inside the animation loop every frame. Keep only rows of five finite
    // numbers with rising time.
    const rows = [];
    let lastT = -Infinity;
    for (const r of parsed) {
      if (!Array.isArray(r) || r.length < 5 || !r.slice(0, 5).every(Number.isFinite) || r[0] < lastT) continue;
      // Review C nit: a huge yaw would spin the ghost's angle-unwrap loop for a very long time
      if (Math.abs(r[4]) > 1000) continue;
      rows.push(r);
      lastT = r[0];
    }
    return rows.length >= 2 ? rows : null;
  } catch {
    return null;
  }
}

/**
 * Save best-run ghost samples safely to localStorage.
 * @param {string} levelId
 * @param {number[][]} samples
 */
export function saveGhost(levelId, samples) {
  try {
    if (!Array.isArray(samples) || samples.length < 2) return;
    localStorage.setItem(`${GHOST_KEY_PREFIX}${levelId}`, JSON.stringify(samples));
  } catch {
    // Ignore storage quota or private mode failures
  }
}
