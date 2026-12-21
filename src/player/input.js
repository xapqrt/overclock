/**
 * Keyboard, pointer-lock mouse and gamepad (Standard Gamepad mapping) input for first-person movement.
 *
 * Action presses (jump, dash, pound) are buffered for TUNING.jump.bufferTime seconds and are only consumed by
 * the controller when they actually fire, so a dash pressed a frame before its cooldown ends still happens.
 * Keyboard bindings come from src/game/bindings.js (rebindable, saved to localStorage).
 */
import { TUNING as T } from '../game/tuning.js';
import { getBindings } from '../game/bindings.js';

// Standard Gamepad mapping button indices
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11 };

/**
 * @param {HTMLElement} pointerTarget Element used to request pointer lock (typically canvas)
 */
export function createInput(pointerTarget) {
  const keys = new Set();
  let jumpBuffer = 0;
  let dashBuffer = 0;
  let interactBuffer = 0;
  let poundBuffer = 0;
  // gamepad state (polled once per frame by poll())
  let padMoveX = 0;
  let padMoveY = 0;
  let padJumpHeld = false;
  let padSprintHeld = false;
  let padActive = false;
  /** @type {boolean[]} */
  let padPrev = [];
  const has = (action) => getBindings()[action].some((c) => keys.has(c));
  const isBound = (action, code) => getBindings()[action].includes(code);
  let restartQueued = false;
  let muteQueued = false;
  let pauseQueued = false;
  let padPauseQueued = false; // gamepad START only (review B, 1)

  let mouseDX = 0;
  let mouseDY = 0;
  let locked = false;
  let dragLookActive = false;
  let lastDragX = 0;
  let lastDragY = 0;

  /** @type {((locked: boolean) => void) | null} */
  let onLockChange = null;
  /** @type {(() => void) | null} */
  let onGesture = null;

  const isGameKey = (code) =>
    code === 'Space' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    isBound('jump', code);

  function handleKeyDown(e) {
    onGesture?.();
    if (isGameKey(e.code)) e.preventDefault();

    if (!e.repeat) {
      if (isBound('jump', e.code)) jumpBuffer = T.jump.bufferTime;
      if (isBound('dash', e.code)) dashBuffer = T.jump.bufferTime;
      if (isBound('interact', e.code)) interactBuffer = T.jump.bufferTime;
      if (isBound('pound', e.code)) poundBuffer = T.jump.bufferTime;
      if (isBound('restart', e.code)) restartQueued = true;
      if (e.code === 'KeyM') muteQueued = true;
      if (e.code === 'Escape') pauseQueued = true;
      padActive = false;
    }
    keys.add(e.code);
  }

  function handleKeyUp(e) {
    keys.delete(e.code);
  }

  function handleMouseMove(e) {
    if (locked) {
      const rawX = Number.isFinite(e.movementX) ? e.movementX : 0;
      const rawY = Number.isFinite(e.movementY) ? e.movementY : 0;
      // Clamp sudden pointer-lock spikes
      const dx = Math.max(-120, Math.min(120, rawX));
      const dy = Math.max(-120, Math.min(120, rawY));
      mouseDX += dx;
      mouseDY += dy;
      return;
    }
    // Safari / unlocked fallback: drag on canvas to look if pointer lock was denied
    if (dragLookActive && (e.buttons & 1) !== 0) {
      const rawX = Number.isFinite(e.clientX) ? e.clientX - lastDragX : 0;
      const rawY = Number.isFinite(e.clientY) ? e.clientY - lastDragY : 0;
      lastDragX = Number.isFinite(e.clientX) ? e.clientX : lastDragX;
      lastDragY = Number.isFinite(e.clientY) ? e.clientY : lastDragY;
      mouseDX += Math.max(-120, Math.min(120, rawX));
      mouseDY += Math.max(-120, Math.min(120, rawY));
    }
  }

  function handleMouseDown(e) {
    if (e.target === pointerTarget && e.button === 0) {
      dragLookActive = true;
      lastDragX = Number.isFinite(e.clientX) ? e.clientX : 0;
      lastDragY = Number.isFinite(e.clientY) ? e.clientY : 0;
    }
  }

  function handleMouseUp() {
    dragLookActive = false;
  }

  function handlePointerLockChange() {
    locked = document.pointerLockElement === pointerTarget;
    if (!locked) {
      keys.clear();
      mouseDX = 0;
      mouseDY = 0;
      dragLookActive = false;
    }
    onLockChange?.(locked);
  }

  function handlePointerLockError() {
    locked = document.pointerLockElement === pointerTarget;
    dragLookActive = false;
  }

  function handleBlur() {
    keys.clear();
    dragLookActive = false;
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mousedown', handleMouseDown);
  window.addEventListener('mouseup', handleMouseUp);
  window.addEventListener('blur', handleBlur);
  document.addEventListener('pointerlockchange', handlePointerLockChange);
  document.addEventListener('pointerlockerror', handlePointerLockError);

  function requestLock() {
    onGesture?.();
    if (document.pointerLockElement !== pointerTarget) {
      try {
        const res = pointerTarget.requestPointerLock?.();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore pointer lock rejection (e.g. Safari cooldown)
      }
    }
  }

  function exitLock() {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore exitPointerLock errors
    }
  }

  /**
   * @param {number} dt
   */
  function tickBuffers(dt) {
    if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
    if (dashBuffer > 0) dashBuffer = Math.max(0, dashBuffer - dt);
    if (poundBuffer > 0) poundBuffer = Math.max(0, poundBuffer - dt);
    if (interactBuffer > 0) interactBuffer = Math.max(0, interactBuffer - dt);
  }

  function stick(x, y) {
    const m = Math.hypot(x, y);
    const dz = T.gamepad.deadzone;
    if (m <= dz) return [0, 0];
    const k = Math.min(1, (m - dz) / (1 - dz)) / m;
    return [x * k, y * k];
  }

  /**
   * Poll the first connected gamepad. Call once per rendered frame, before the fixed physics steps.
   * @param {number} dt frame time in seconds (for right-stick look)
   */
  function poll(dt) {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads || []) if (p && p.connected && p.mapping === 'standard') { gp = p; break; }
    if (!gp) {
      padMoveX = padMoveY = 0;
      padJumpHeld = padSprintHeld = false;
      padPrev = [];
      return;
    }
    const btn = (i) => Boolean(gp.buttons[i]?.pressed);
    const edge = (i) => btn(i) && !padPrev[i];
    const [mx, my] = stick(gp.axes[0] || 0, gp.axes[1] || 0);
    const [lx, ly] = stick(gp.axes[2] || 0, gp.axes[3] || 0);
    padMoveX = mx;
    padMoveY = -my;
    padJumpHeld = btn(PAD.A);
    padSprintHeld = btn(PAD.LT) || btn(PAD.L3);
    const any = mx || my || lx || ly || gp.buttons.some((b) => b.pressed);
    if (any) {
      padActive = true;
      onGesture?.();
    }
    if (edge(PAD.A)) jumpBuffer = T.jump.bufferTime;
    if (edge(PAD.X) || edge(PAD.RB) || edge(PAD.RT)) dashBuffer = T.jump.bufferTime;
    if (edge(PAD.B) || edge(PAD.R3)) poundBuffer = T.jump.bufferTime;
    if (edge(PAD.Y)) interactBuffer = T.jump.bufferTime;
    if (edge(PAD.BACK)) restartQueued = true;
    if (edge(PAD.START)) {
      pauseQueued = true;
      padPauseQueued = true;
    }
    // right stick → mouse-equivalent pixels so sensitivity / invert-Y / bitflip apply unchanged
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const lm = Math.hypot(lx, ly);
    if (lm > 0 && safeDt > 0) {
      const curve = Math.pow(lm, T.gamepad.lookExponent) / lm;
      const px = (T.gamepad.lookSpeed * safeDt) / T.camera.mouseScale;
      mouseDX += lx * curve * px;
      mouseDY += ly * curve * px;
    }
    padPrev = gp.buttons.map((b) => b.pressed);
  }

  function consumeMouse() {
    const dx = mouseDX;
    const dy = mouseDY;
    mouseDX = 0;
    mouseDY = 0;
    return { dx, dy };
  }

  function getMoveAxes(inverted = false) {
    let forward = 0;
    let right = 0;
    if (has('forward') || keys.has('ArrowUp')) forward += 1;
    if (has('back') || keys.has('ArrowDown')) forward -= 1;
    if (has('right') || keys.has('ArrowRight')) right += 1;
    if (has('left') || keys.has('ArrowLeft')) right -= 1;
    if (forward === 0 && right === 0) {
      forward = padMoveY;
      right = padMoveX;
    }
    if (inverted) {
      forward = -forward;
      right = -right;
    }
    return { forward, right };
  }

  function consumeJumpBuffer() {
    if (jumpBuffer > 0) {
      jumpBuffer = 0;
      return true;
    }
    return false;
  }

  function consumeInteract() {
    const v = interactBuffer > 0;
    interactBuffer = 0;
    return v;
  }

  function consumeDash() {
    const v = dashBuffer > 0;
    dashBuffer = 0;
    return v;
  }

  function consumePound() {
    const v = poundBuffer > 0;
    poundBuffer = 0;
    return v;
  }

  function consumeRestart() {
    const v = restartQueued;
    restartQueued = false;
    return v;
  }

  function consumeMute() {
    const v = muteQueued;
    muteQueued = false;
    return v;
  }

  function consumePause() {
    const v = pauseQueued;
    pauseQueued = false;
    padPauseQueued = false;
    return v;
  }

  /** START on a gamepad (keyboard Esc in menus is handled by the menu itself). */
  function consumePadPause() {
    const v = padPauseQueued;
    padPauseQueued = false;
    pauseQueued = false;
    return v;
  }

  function clearQueues() {
    keys.clear();
    jumpBuffer = 0;
    dashBuffer = 0;
    poundBuffer = 0;
    interactBuffer = 0;
    pauseQueued = false;
    padPauseQueued = false;
    restartQueued = false; // review A, finding 10: R in a menu must not restart a second time on the first frame
    muteQueued = false;
    mouseDX = 0;
    mouseDY = 0;
    dragLookActive = false;
  }

  function dispose() {
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mousedown', handleMouseDown);
    window.removeEventListener('mouseup', handleMouseUp);
    window.removeEventListener('blur', handleBlur);
    document.removeEventListener('pointerlockchange', handlePointerLockChange);
    document.removeEventListener('pointerlockerror', handlePointerLockError);
  }

  return {
    requestLock,
    exitLock,
    tickBuffers,
    poll,
    consumeMouse,
    getMoveAxes,
    consumeJumpBuffer,
    consumeDash,
    consumeInteract,
    consumePound,
    consumeRestart,
    consumeMute,
    consumePause,
    consumePadPause,
    clearQueues,
    dispose,
    get jumpBuffered() {
      return jumpBuffer > 0;
    },
    get dashBuffered() {
      return dashBuffer > 0;
    },
    get poundBuffered() {
      return poundBuffer > 0;
    },
    get jumpHeld() {
      return has('jump') || padJumpHeld;
    },
    get sprintHeld() {
      return has('sprint') || padSprintHeld;
    },
    /** true while the last input came from a gamepad (for button-prompt labels) */
    get gamepadActive() {
      return padActive;
    },
    get isLocked() {
      return locked;
    },
    set onLockChange(fn) {
      onLockChange = fn;
    },
    set onGesture(fn) {
      onGesture = fn;
    },
  };
}
