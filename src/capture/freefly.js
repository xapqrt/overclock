/**
 * OVERCLOCK — capture free-fly camera.
 *
 * WASD moves on the view plane, Q/E drops/rises, Shift is fast, Alt is slow,
 * mouse drag looks, wheel changes FOV. Used to find new shots by hand; press P
 * (handled by index.js) to print the current pose as a keyframe you can paste
 * straight into paths.js.
 *
 * Only active while `enabled` is true, so it never steals input from the game.
 */

const LOOK_SENSITIVITY = 0.0026; // radians per pixel of drag
const BASE_SPEED = 7.0; // metres per second
const FAST_MULT = 3.0;
const SLOW_MULT = 0.3;
const MIN_FOV = 20;
const MAX_FOV = 110;
const MAX_PITCH = 1.5; // radians (~86°), keeps lookAt stable

export function createFreeFly(ctx) {
  const { THREE } = ctx;
  const canvas = ctx.renderer.domElement;

  const dir = new THREE.Vector3();
  const keys = new Set();

  let enabled = false;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let yaw = 0;
  let pitch = 0;
  let fov = ctx.camera.fov;

  function syncFromCamera() {
    const cam = ctx.camera;
    cam.getWorldDirection(dir);
    pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    yaw = Math.atan2(-dir.x, -dir.z);
    fov = cam.fov;
  }

  function look() {
    const cam = ctx.camera;
    dir.set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch)
    );
    cam.lookAt(cam.position.x + dir.x, cam.position.y + dir.y, cam.position.z + dir.z);
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  const onKeyDown = (e) => {
    if (!enabled) return;
    keys.add(e.code);
  };
  const onKeyUp = (e) => keys.delete(e.code);
  const onBlur = () => keys.clear();

  const onPointerDown = (e) => {
    if (!enabled) return;
    if (e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = 'crosshair';
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is a nicety, not a requirement */
    }
  };

  const onPointerMove = (e) => {
    if (!enabled || !dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * LOOK_SENSITIVITY;
    pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * LOOK_SENSITIVITY));
  };

  const endDrag = () => {
    dragging = false;
    canvas.style.cursor = '';
  };

  const onPointerUp = () => endDrag();

  const onWheel = (e) => {
    if (!enabled) return;
    e.preventDefault();
    fov = Math.max(MIN_FOV, Math.min(MAX_FOV, fov + e.deltaY * 0.05));
  };

  function enable() {
    if (enabled) return;
    enabled = true;
    syncFromCamera();
    keys.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  function disable() {
    if (!enabled) return;
    enabled = false;
    keys.clear();
    endDrag();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
  }

  function update(dt) {
    if (!enabled) return;
    const cam = ctx.camera;

    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const slow = keys.has('AltLeft') || keys.has('AltRight');
    const speed = BASE_SPEED * (fast ? FAST_MULT : 1) * (slow ? SLOW_MULT : 1);

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    let mx = 0;
    let my = 0;
    let mz = 0;
    if (keys.has('KeyW')) {
      mx -= sy;
      mz -= cy;
    }
    if (keys.has('KeyS')) {
      mx += sy;
      mz += cy;
    }
    if (keys.has('KeyD')) {
      mx += cy;
      mz -= sy;
    }
    if (keys.has('KeyA')) {
      mx -= cy;
      mz += sy;
    }
    if (keys.has('KeyE')) my += 1;
    if (keys.has('KeyQ')) my -= 1;

    const len = Math.hypot(mx, my, mz);
    if (len > 1e-6) {
      const step = (speed * dt) / len;
      cam.position.x += mx * step;
      cam.position.y += my * step;
      cam.position.z += mz * step;
    }

    look();
  }

  /** Current pose, for the keyframe printer. */
  function getPose() {
    const cam = ctx.camera;
    cam.getWorldDirection(dir);
    return {
      position: cam.position.clone(),
      direction: dir.clone(),
      fov: cam.fov,
    };
  }

  return {
    get enabled() {
      return enabled;
    },
    enable,
    disable,
    toggle() {
      if (enabled) disable();
      else enable();
      return enabled;
    },
    update,
    getPose,
  };
}
