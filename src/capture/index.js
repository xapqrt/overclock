/**
 * OVERCLOCK — capture mode (trailer + screenshot tool).
 *
 * Enter with `?capture=1`, optionally `?level=intake|board|finale` and `?shot=<id>`.
 * `src/main.js` calls this instead of startGame:
 *
 *   if (new URLSearchParams(location.search).has('capture')) startCapture(ctx, { LEVELS });
 *
 * What it does:
 *   - builds one level and keeps calling level.update(dt, t) every frame
 *   - drives ctx.camera along a scripted Catmull-Rom path (src/capture/paths.js)
 *   - advances time by exactly 1/60 per rendered frame, so every take is reproducible
 *   - records the canvas with MediaRecorder at a fixed resolution and high bitrate
 *   - K saves a PNG at 2x, F is free fly, P prints the current pose as a keyframe
 *
 * The control panel lives in the DOM, so it never appears in a canvas recording.
 *
 * @see ./README.md for the record → ffmpeg workflow.
 */
import { FIXED_DT, SHOTS, ZONES, findShot, sampleShot, shotsForZone, zoneLabel } from './paths.js';
import { createPanel } from './panel.js';
import { applyZoneLook } from '../render/zoneLook.js';
import { createFreeFly } from './freefly.js';

/** Fixed output presets. Backing store is pinned to 1:1 (pixel ratio 1) so the file is exactly this size. */
const RESOLUTIONS = {
  '1080p': { w: 1920, h: 1080, bitrate: 40_000_000 },
  '1440p': { w: 2560, h: 1440, bitrate: 70_000_000 },
};

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

const DEFAULT_LOOK_DIST = 8; // metres, used when the raycast misses

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {{ LEVELS?: Array<{ id: string, title: string, build: Function }> }} [opts]
 * @returns {Promise<{ dispose: () => void }>}
 */
export async function startCapture(ctx, { LEVELS } = {}) {
  const THREE = ctx.THREE;
  const params = new URLSearchParams(location.search);
  const renderer = ctx.renderer;
  const canvas = renderer.domElement;
  const camera = ctx.camera;

  if (!Array.isArray(LEVELS) || LEVELS.length === 0) {
    LEVELS = (await import('../levels/index.js')).LEVELS;
  }

  ctx.setQuality('high');
  ctx.setHeat(0);
  ctx.setThrottle(0);

  // ── state ────────────────────────────────────────────────────────────────────────────
  const state = {
    zoneId: 'intake',
    shotId: '',
    shotTime: 0,
    simTime: 0,
    frames: 0,
    playing: true,
    recording: false,
    freeFly: false,
    res: '1080p',
    fps: 0,
    status: '',
    downloadUrl: null,
    downloadName: '',
  };

  /** @type {any} */
  let handle = null;
  let loadToken = 0;
  let revealed = false;
  let raf = 0;
  let disposed = false;
  let panelTick = 0;

  // ── fixed output resolution ──────────────────────────────────────────────────────────
  // The renderer's own dynamic-resolution controller and window resize handler call
  // setPixelRatio/setSize with window dimensions. In capture mode we pin the pixel ratio to 1
  // and force the backing store to the preset (or 2x for a screenshot) so output size is exact.
  const size = { w: RESOLUTIONS[state.res].w, h: RESOLUTIONS[state.res].h, scale: 1 };
  const forced = { w: size.w, h: size.h };

  const origSetSize = renderer.setSize.bind(renderer);
  const origSetPixelRatio = renderer.setPixelRatio.bind(renderer);

  // Pin the ratio once, before swapping setSize (three's setPixelRatio calls this.setSize,
  // so the two overrides must never call each other).
  origSetPixelRatio(1);
  renderer.setPixelRatio = () => {};
  renderer.setSize = () => origSetSize(forced.w, forced.h, false);

  function layoutCanvas() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const aspect = forced.w / forced.h;
    let w = vw;
    let h = vw / aspect;
    if (h > vh) {
      h = vh;
      w = vh * aspect;
    }
    canvas.style.position = 'fixed';
    canvas.style.left = `${Math.round((vw - w) / 2)}px`;
    canvas.style.top = `${Math.round((vh - h) / 2)}px`;
    canvas.style.width = `${Math.round(w)}px`;
    canvas.style.height = `${Math.round(h)}px`;
  }

  function applySize() {
    forced.w = Math.round(size.w * size.scale);
    forced.h = Math.round(size.h * size.scale);
    renderer.setSize();
    camera.aspect = forced.w / forced.h;
    camera.updateProjectionMatrix();
    layoutCanvas();
  }

  // Registered after the renderer's own resize handler, so it wins the aspect-ratio race.
  const onWindowResize = () => {
    applySize();
  };
  window.addEventListener('resize', onWindowResize);
  applySize();

  // ── level lifecycle ─────────────────────────────────────────────────────────────────
  function currentShot() {
    return findShot(state.shotId) ?? null;
  }

  function setStatus(text) {
    state.status = text;
    panel.setStatus(text);
  }

  async function loadZone(zoneId, { keepShot = false } = {}) {
    const token = ++loadToken;
    const mod = LEVELS.find((l) => l.id === zoneId) ?? LEVELS[0];

    if (handle) {
      try {
        handle.dispose?.();
      } catch (err) {
        console.warn('[capture] level dispose failed:', err);
      }
      handle = null;
    }
    revealed = false;

    state.zoneId = mod.id;
    setStatus(`BUILDING ${zoneLabel(mod.id)}…`);

    if (mod.id !== 'intake') applyZoneLook(ctx, mod.id); // review G, 3: same per-zone look as the game
    const next = await mod.build(ctx);
    if (token !== loadToken || disposed) {
      try {
        next.dispose?.();
      } catch {
        /* superseded build */
      }
      return;
    }

    handle = next;
    state.simTime = 0;
    state.frames = 0;
    state.shotTime = 0;
    state.playing = true;

    const shots = shotsForZone(mod.id);
    const keep = keepShot && shots.some((s) => s.id === state.shotId);
    state.shotId = keep ? state.shotId : shots[0]?.id ?? SHOTS[0].id;

    const shot = currentShot();
    if (shot && shot.driveCamera !== false) driveCamera(shot, 0);

    setStatus(`${zoneLabel(mod.id)} · ${shots.length} SHOTS`);
    refreshPanel();
  }

  // ── camera driving ──────────────────────────────────────────────────────────────────
  function driveCamera(shot, time) {
    if (!shot || shot.driveCamera === false) return;
    const dur = shot.duration > 0 ? shot.duration : 1;
    const p = sampleShot(THREE, shot, time / dur);

    camera.position.copy(p.position);
    camera.lookAt(p.target);
    if (p.roll) camera.rotateZ(p.roll);
    if (Math.abs(camera.fov - p.fov) > 1e-4) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
    ctx.scene.userData.renderCtrl?.setDoF(
      p.focus,
      shot.dof?.focalLength ?? 6,
      shot.dof?.bokeh ?? 1.35
    );
  }

  // ── recording ───────────────────────────────────────────────────────────────────────
  /** @type {MediaRecorder|null} */
  let recorder = null;
  /** @type {any} */
  let recTrack = null;
  /** @type {Blob[]} */
  let chunks = [];
  let recMime = '';

  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    for (const m of MIME_CANDIDATES) {
      try {
        if (MediaRecorder.isTypeSupported(m)) return m;
      } catch {
        /* ignore */
      }
    }
    return '';
  }

  function fileName(ext) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return `overclock_${state.zoneId}_${state.shotId}_${state.res}_${stamp}.${ext}`;
  }

  function triggerDownload(url, name) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function startRecording() {
    if (state.recording) return;
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setStatus('MEDIARECORDER UNAVAILABLE — USE CHROME');
      return;
    }

    await restartShot();
    if (disposed) return;

    // Every take starts from t = 0, so two recordings of the same shot are identical.
    state.simTime = 0;
    state.frames = 0;
    state.shotTime = 0;
    state.playing = true;
    if (!state.freeFly) driveCamera(currentShot(), 0);
    ctx.render();

    const stream = canvas.captureStream(0);
    recTrack = stream.getVideoTracks()[0];
    recMime = pickMime();
    const opts = { videoBitsPerSecond: RESOLUTIONS[state.res].bitrate };
    if (recMime) opts.mimeType = recMime;

    chunks = [];
    recorder = new MediaRecorder(stream, opts);
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => finishRecording();
    recorder.onerror = (e) => {
      console.error('[capture] recorder error', e);
      state.recording = false;
      setStatus('RECORDER ERROR — SEE CONSOLE');
    };

    recorder.start(500);
    state.recording = true;
    recTrack.requestFrame();
    setStatus(`RECORDING ${forced.w}×${forced.h} · V TO STOP`);
    refreshPanel();
  }

  function stopRecording() {
    if (!state.recording) return;
    state.recording = false;
    try {
      recorder?.stop();
    } catch (err) {
      console.warn('[capture] stop failed:', err);
    }
  }

  function toggleRecord() {
    if (state.recording) stopRecording();
    else startRecording();
  }

  function finishRecording() {
    const type = recMime || 'video/webm';
    const blob = new Blob(chunks, { type });
    chunks = [];
    recorder = null;
    recTrack = null;

    if (blob.size === 0) {
      setStatus('NO FRAMES CAPTURED — HOLD LONGER');
      state.recording = false;
      refreshPanel();
      return;
    }

    const name = fileName('webm');
    const url = URL.createObjectURL(blob);
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = url;
    state.downloadName = name;
    triggerDownload(url, name);
    setStatus(`SAVED ${(blob.size / 1e6).toFixed(1)} MB · ${name}`);
    state.recording = false;
    refreshPanel();
  }

  // ── screenshots ─────────────────────────────────────────────────────────────────────
  async function screenshot() {
    if (state.recording) {
      setStatus('STOP RECORDING BEFORE A STILL');
      return;
    }
    const shot = currentShot();
    if (shot && !state.freeFly) driveCamera(shot, state.shotTime);

    size.scale = 2;
    applySize();
    ctx.render();

    /** @type {Blob|null} */
    const blob = await new Promise((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch (err) {
        console.warn('[capture] toBlob failed:', err);
        resolve(null);
      }
    });

    const shotW = forced.w;
    const shotH = forced.h;
    size.scale = 1;
    applySize();
    ctx.render();

    if (!blob) {
      setStatus('PNG FAILED — CANVAS NOT READABLE');
      return;
    }
    const name = fileName('png');
    triggerDownload(URL.createObjectURL(blob), name);
    setStatus(`PNG ${shotW}×${shotH} · ${(blob.size / 1e6).toFixed(1)} MB`);
  }

  // ── free fly + keyframe authoring ───────────────────────────────────────────────────
  const freeFly = createFreeFly(ctx);
  const dirTmp = new THREE.Vector3();

  function toggleFreeFly() {
    const on = freeFly.toggle();
    state.freeFly = on;
    if (on) {
      state.playing = false;
      setStatus('FREE FLY · WASD QE · DRAG LOOK · WHEEL FOV · P PRINTS KEYFRAME');
    } else {
      state.playing = true;
      setStatus('PATH PLAYBACK');
    }
    refreshPanel();
  }

  function printKeyframe() {
    const shot = currentShot();
    const pose = freeFly.enabled
      ? freeFly.getPose()
      : { position: camera.position.clone(), direction: camera.getWorldDirection(dirTmp.clone()), fov: camera.fov };

    // Aim at whatever is actually in front of the lens, so the printed focus distance is useful.
    let dist = DEFAULT_LOOK_DIST;
    try {
      const ray = new THREE.Raycaster(pose.position.clone(), pose.direction.clone(), 0.05, 400);
      const hits = ray.intersectObjects(ctx.scene.children, true);
      for (const hit of hits) {
        const mat = hit.object.material;
        const isHelper =
          mat && (mat.depthWrite === false || (mat.transparent && (mat.opacity ?? 1) < 0.6));
        if (isHelper) continue;
        dist = Math.max(0.4, Math.min(hit.distance, 200));
        break;
      }
    } catch (err) {
      console.warn('[capture] raycast failed:', err);
    }

    const pos = pose.position;
    const look = pos.clone().addScaledVector(pose.direction, dist);
    const dur = shot?.duration ?? 0;
    const tNorm = shot && dur > 0 ? Math.min(1, Math.max(0, state.shotTime / dur)) : 0;
    const f2 = (v) => v.toFixed(2);

    const key =
      `  { t: ${tNorm.toFixed(3)}, ` +
      `pos: [${f2(pos.x)}, ${f2(pos.y)}, ${f2(pos.z)}], ` +
      `look: [${f2(look.x)}, ${f2(look.y)}, ${f2(look.z)}], ` +
      `fov: ${Math.round(pose.fov)}, focus: ${f2(dist)} },`;

    console.log(
      `%cOVERCLOCK capture · keyframe%c ${shot?.id ?? 'free'} @ t=${tNorm.toFixed(3)} (T+${(tNorm * dur).toFixed(2)}s)\n%c${key}`,
      'color:#C9773A;font-weight:600',
      'color:#8D8A80',
      'color:#E9E6DC'
    );
    console.log(`[capture] focus = raycast distance ${dist.toFixed(2)} m (look point sits there)`);

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(key).then(
        () => setStatus('KEYFRAME PRINTED + COPIED'),
        () => setStatus('KEYFRAME PRINTED TO CONSOLE')
      );
    } else {
      setStatus('KEYFRAME PRINTED TO CONSOLE');
    }
  }

  // ── playback controls ───────────────────────────────────────────────────────────────
  async function restartShot() {
    const shot = currentShot();
    if (!shot) return;
    state.shotTime = 0;
    state.playing = true;

    if (shot.reveal) {
      // The finale reveal mutates the arena, so a clean take needs a fresh build.
      state.playing = false;
      await loadZone(state.zoneId, { keepShot: true });
      if (disposed) return;
      handle?.reveal?.();
      revealed = true;
      state.playing = true;
    } else if (shot.driveCamera !== false) {
      driveCamera(shot, 0);
    }
    refreshPanel();
  }

  function selectShot(id) {
    const shot = findShot(id);
    if (!shot) return;
    // A reveal shot hides the arena; rebuild before going back to a normal shot.
    if (revealed && !shot.reveal) {
      state.shotId = shot.id;
      loadZone(state.zoneId, { keepShot: true });
      return;
    }
    state.shotId = shot.id;
    state.shotTime = 0;
    state.playing = true;
    if (shot.reveal) {
      restartShot();
    } else if (shot.driveCamera !== false) {
      driveCamera(shot, 0);
    }
    refreshPanel();
  }

  function stepShot(dir) {
    const shot = currentShot();
    if (!shot) return;
    const list = shotsForZone(state.zoneId);
    const i = list.findIndex((s) => s.id === shot.id);
    const next = list[(i + dir + list.length) % list.length];
    selectShot(next.id);
  }

  function seek(time) {
    const shot = currentShot();
    if (!shot) return;
    state.playing = false;
    state.shotTime = Math.max(0, Math.min(shot.duration, time));
    if (shot.driveCamera !== false) driveCamera(shot, state.shotTime);
    refreshPanel();
  }

  function stepFrame(delta) {
    seek(state.shotTime + delta * FIXED_DT);
  }

  function togglePlay() {
    if (state.freeFly) return;
    state.playing = !state.playing;
    refreshPanel();
  }

  function setRes(res) {
    if (!RESOLUTIONS[res] || state.res === res) return;
    if (state.recording) {
      setStatus('STOP RECORDING TO CHANGE RESOLUTION');
      return;
    }
    state.res = res;
    size.w = RESOLUTIONS[res].w;
    size.h = RESOLUTIONS[res].h;
    applySize();
    ctx.render();
    setStatus(`${res.toUpperCase()} · ${forced.w}×${forced.h}`);
    refreshPanel();
  }

  function toggleZone(zoneId) {
    if (!LEVELS.some((l) => l.id === zoneId)) return;
    loadZone(zoneId);
  }

  // ── panel ───────────────────────────────────────────────────────────────────────────
  const panel = createPanel({
    onZone: toggleZone,
    onShot: selectShot,
    onRecord: toggleRecord,
    onScreenshot: screenshot,
    onFreeFly: toggleFreeFly,
    onPlay: togglePlay,
    onRestart: restartShot,
    onRes: setRes,
  });

  function refreshPanel() {
    const shot = currentShot();
    panel.refresh({
      zones: ZONES.filter((z) => LEVELS.some((l) => l.id === z.id)),
      zoneId: state.zoneId,
      shots: shotsForZone(state.zoneId),
      shotId: state.shotId,
      time: state.shotTime,
      duration: shot?.duration ?? 0,
      frames: state.frames,
      playing: state.playing,
      recording: state.recording,
      freeFly: state.freeFly,
      fps: state.fps,
      res: state.res,
      sizeLabel: `${forced.w}×${forced.h}`,
      downloadUrl: state.downloadUrl,
      downloadName: state.downloadName,
      status: state.status,
    });
  }

  // ── keyboard ────────────────────────────────────────────────────────────────────────
  function onKeyDown(e) {
    const target = e.target;
    const inPanel = target instanceof HTMLElement && target.closest('#oc-cap');
    if (inPanel && e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey) return;

    switch (e.code) {
      case 'KeyH':
        e.preventDefault();
        panel.toggle();
        break;
      case 'KeyV':
        e.preventDefault();
        toggleRecord();
        break;
      case 'KeyK':
        e.preventDefault();
        screenshot();
        break;
      case 'Space':
        e.preventDefault();
        togglePlay();
        break;
      case 'KeyR':
        e.preventDefault();
        restartShot();
        break;
      case 'KeyF':
        e.preventDefault();
        toggleFreeFly();
        break;
      case 'KeyP':
        e.preventDefault();
        printKeyframe();
        break;
      case 'BracketLeft':
        e.preventDefault();
        stepShot(-1);
        break;
      case 'BracketRight':
        e.preventDefault();
        stepShot(1);
        break;
      case 'Comma':
        e.preventDefault();
        stepFrame(-1);
        break;
      case 'Period':
        e.preventDefault();
        stepFrame(1);
        break;
      case 'Digit1':
        setRes('1080p');
        break;
      case 'Digit2':
        setRes('1440p');
        break;
      case 'Escape':
        if (state.recording) {
          e.preventDefault();
          stopRecording();
        }
        break;
      default:
        break;
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // ── frame loop ──────────────────────────────────────────────────────────────────────
  let lastStamp = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;

  function tick() {
    if (disposed) return;
    raf = requestAnimationFrame(tick);

    const now = performance.now();
    const realDt = Math.min(0.25, Math.max(0, (now - lastStamp) / 1000));
    lastStamp = now;

    fpsAccum += realDt;
    fpsFrames++;
    if (fpsAccum >= 0.5) {
      state.fps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }

    // Exactly one simulation step per rendered frame, regardless of real elapsed time.
    const advanceWorld = state.playing || state.freeFly || state.recording;
    if (advanceWorld) {
      state.simTime += FIXED_DT;
      state.frames++;
      handle?.update?.(FIXED_DT, state.simTime);
    }

    const shot = currentShot();
    if (state.freeFly) {
      freeFly.update(FIXED_DT);
    } else if (shot) {
      if (state.playing) {
        state.shotTime = Math.min(shot.duration, state.shotTime + FIXED_DT);
        driveCamera(shot, state.shotTime);
        if (state.shotTime >= shot.duration) {
          state.playing = false;
          setStatus(`SHOT END · ${shot.label}`);
        }
      } else if (state.frames === 0 && shot.driveCamera !== false) {
        driveCamera(shot, state.shotTime);
      }
    }

    ctx.render();
    if (state.recording && recTrack) recTrack.requestFrame();

    panelTick++;
    if (panelTick % 4 === 0) refreshPanel();
  }

  // ── boot ────────────────────────────────────────────────────────────────────────────
  const requestedZone = params.get('level');
  await loadZone(LEVELS.some((l) => l.id === requestedZone) ? requestedZone : LEVELS[0].id);
  if (disposed) return { dispose() {} };

  const requestedShot = params.get('shot');
  if (requestedShot && shotsForZone(state.zoneId).some((s) => s.id === requestedShot)) {
    selectShot(requestedShot);
  }

  panel.refresh({
    zones: ZONES.filter((z) => LEVELS.some((l) => l.id === z.id)),
    zoneId: state.zoneId,
    shots: shotsForZone(state.zoneId),
    shotId: state.shotId,
    time: 0,
    duration: currentShot()?.duration ?? 0,
    frames: 0,
    playing: true,
    recording: false,
    freeFly: false,
    fps: 0,
    res: state.res,
    sizeLabel: `${forced.w}×${forced.h}`,
    downloadUrl: null,
    downloadName: '',
    status: state.status,
  });

  setStatus(`${zoneLabel(state.zoneId)} · H FOR PANEL`);

  raf = requestAnimationFrame(tick);

  // Handy for poking at the tool from the console during authoring.
  window.__overclockCapture = {
    state,
    panel,
    freeFly,
    ctx,
    camera,
    get level() {
      return handle;
    },
    restartShot,
    selectShot,
    seek,
    setRes,
    screenshot,
    printKeyframe,
    loadZone,
    shots: (zone) =>
      shotsForZone(zone).map((s) => ({ id: s.id, duration: s.duration, reveal: !!s.reveal })),
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onWindowResize);
    freeFly.disable();
    if (state.recording) stopRecording();
    panel.dispose();
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    try {
      handle?.dispose?.();
    } catch (err) {
      console.warn('[capture] level dispose failed:', err);
    }
    handle = null;
    renderer.setSize = origSetSize;
    renderer.setPixelRatio = origSetPixelRatio;
    delete window.__overclockCapture;
  }

  return { dispose };
}
