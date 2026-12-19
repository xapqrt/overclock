/**
 * Keyboard and pointer-lock mouse input handler for first-person movement.
 */

/**
 * @param {HTMLElement} pointerTarget Element used to request pointer lock (typically canvas)
 */
export function createInput(pointerTarget) {
  const keys = new Set();
  let jumpBuffer = 0;
  let dashQueued = false;
  let poundQueued = false;
  let restartQueued = false;
  let muteQueued = false;
  let pauseQueued = false;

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
    code === 'ArrowRight';

  function handleKeyDown(e) {
    onGesture?.();
    if (isGameKey(e.code)) e.preventDefault();

    if (!e.repeat) {
      if (e.code === 'Space') jumpBuffer = 0.12;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') dashQueued = true;
      if (e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyC') poundQueued = true;
      if (e.code === 'KeyR') restartQueued = true;
      if (e.code === 'KeyM') muteQueued = true;
      if (e.code === 'Escape') pauseQueued = true;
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
    if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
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

  function consumeDash() {
    const v = dashQueued;
    dashQueued = false;
    return v;
  }

  function consumePound() {
    const v = poundQueued;
    poundQueued = false;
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
    return v;
  }

  function clearQueues() {
    keys.clear();
    jumpBuffer = 0;
    dashQueued = false;
    poundQueued = false;
    pauseQueued = false;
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
    consumeMouse,
    getMoveAxes,
    consumeJumpBuffer,
    consumeDash,
    consumePound,
    consumeRestart,
    consumeMute,
    consumePause,
    clearQueues,
    dispose,
    get jumpBuffered() {
      return jumpBuffer > 0;
    },
    get jumpHeld() {
      return keys.has('Space');
    },
    get sprintHeld() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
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
