/**
 * Keyboard bindings (rebindable). Arrow keys always move as well; Escape always pauses and M always mutes.
 * Values are KeyboardEvent.code strings. Saved to localStorage under `overclock_bindings_v1`.
 *
 * Note: by default Shift both dashes (press) and sprints (hold), as in the original design.
 */

const KEY = 'overclock_bindings_v1';

export const ACTIONS = [
  { id: 'forward', label: 'FORWARD' },
  { id: 'back', label: 'BACK' },
  { id: 'left', label: 'STRAFE LEFT' },
  { id: 'right', label: 'STRAFE RIGHT' },
  { id: 'jump', label: 'JUMP / WALL-KICK' },
  { id: 'dash', label: 'DASH' },
  { id: 'sprint', label: 'SPRINT (HOLD)' },
  { id: 'pound', label: 'GROUND POUND' },
  { id: 'interact', label: 'INTERACT / DISCHARGE' },
  { id: 'restart', label: 'RESTART SECTOR' },
];

/** @returns {Record<string, string[]>} */
export function defaultBindings() {
  return {
    forward: ['KeyW'],
    back: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    jump: ['Space'],
    dash: ['ShiftLeft', 'ShiftRight'],
    sprint: ['ShiftLeft', 'ShiftRight'],
    pound: ['KeyC', 'ControlLeft', 'ControlRight'],
    interact: ['KeyE'],
    restart: ['KeyR'],
  };
}

/** @type {Record<string, string[]>} */
let current = load();

function load() {
  const def = defaultBindings();
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return def;
    const p = JSON.parse(raw);
    for (const a of ACTIONS) {
      if (Array.isArray(p?.[a.id]) && p[a.id].every((c) => typeof c === 'string') && p[a.id].length) def[a.id] = p[a.id].slice(0, 3);
    }
  } catch {
    /* defaults */
  }
  return def;
}

export function getBindings() {
  return current;
}

/** Bind `code` as the primary key of `action` (keeps defaults' secondary keys out). */
export function setBinding(action, code) {
  if (!(action in current) || typeof code !== 'string' || code === 'Escape') return;
  current = { ...current, [action]: [code] };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* ignore */
  }
}

export function resetBindings() {
  current = defaultBindings();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Human label for a KeyboardEvent.code ("KeyW" → "W", "ShiftLeft" → "SHIFT"). */
export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Shift')) return 'SHIFT';
  if (code.startsWith('Control')) return 'CTRL';
  if (code.startsWith('Alt')) return 'ALT';
  if (code === 'Space') return 'SPACE';
  return code.replace(/^Arrow/, '').toUpperCase();
}
