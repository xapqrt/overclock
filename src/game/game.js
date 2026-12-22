/**
 * Main OVERCLOCK game state machine tuned to DESIGN.md:
 * Loading (DefaultLoadingManager) -> Title (live Board City drift via titleCameraPose) ->
 * Play (1/60 fixed-step, hitstop, heat/throttle, dash blur, adaptive music & spatial audio,
 * 20Hz ghost & speedrun splits) -> Bill of Materials Upgrade Screen / Finale Reveal + Share Card.
 */
import { LEVELS, titleCameraPose } from '../levels/index.js';
import { createAudio } from '../audio/sfx.js';
import { createMusic } from '../audio/music.js';
import { createSpatialSource, updateListener } from '../audio/spatial.js';
import { createInput } from '../player/input.js';
import { createPlayerController } from '../player/controller.js';
import { createViewmodel } from '../player/viewmodel.js';
import { createHeatSystem } from './heat.js';
import { createTelemetry } from './telemetry.js';
import { createInteractables } from './interactables.js';
import { createProbePhoto } from '../render/probePhoto.js';
import { setVoiceOutput, voiceDebug } from '../audio/voice.js';
import { createTokens } from './tokens.js';
import { createDuck, loadDucks } from './ducks.js';
import { createFunMonitor } from './funMonitor.js';
import { resetStorySeen } from './story.js';
import { createPickups } from './pickups.js';
import { createEnemyManager } from './enemies/index.js';
import { createVFX } from './vfx.js';
import { createGhost } from './ghost.js';
import { createEventDirector } from './events/index.js';
import { loadSave, writeSave, recordBestTime, loadGhost, saveGhost } from './upgrades.js';
import { loadSettings, saveSettings, applySubtitleSettings } from './settings.js';
import { injectUIStyles } from '../ui/styles.js';
import { createHUD } from '../ui/hud.js';
import { createUpgradeScreen } from '../ui/upgrades.js';
import { createScreens } from '../ui/screens.js';
import { createPhotoMode } from '../ui/photoMode.js';
import { applyZoneLook } from '../render/zoneLook.js';
import { getBindings, keyLabel } from './bindings.js';

const FIXED_DT = 1 / 60;
const GHOST_HZ = 20;
const GHOST_INTERVAL = 1 / GHOST_HZ;
const MAX_GHOST_SAMPLES = 3600; // 3 minutes at 20 Hz

function clamp01(v) {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function round2(v) {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function round3(v) {
  return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0;
}

function assetLabelFromUrl(url) {
  if (!url || typeof url !== 'string') return 'HARDWARE ASSET';
  const clean = url.split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || clean;
}

function setVecFromPose(targetVec, poseVal) {
  if (Array.isArray(poseVal)) {
    const x = Number.isFinite(poseVal[0]) ? poseVal[0] : 0;
    const y = Number.isFinite(poseVal[1]) ? poseVal[1] : 0;
    const z = Number.isFinite(poseVal[2]) ? poseVal[2] : 0;
    targetVec.set(x, y, z);
  } else if (poseVal && typeof poseVal === 'object') {
    const x = Number.isFinite(poseVal.x) ? poseVal.x : 0;
    const y = Number.isFinite(poseVal.y) ? poseVal.y : 0;
    const z = Number.isFinite(poseVal.z) ? poseVal.z : 0;
    targetVec.set(x, y, z);
  }
}

/**
 * Entry point invoked by src/main.js.
 * @param {import('../core/contracts.js').GameContext} ctx
 */
export async function startGame(ctx) {
  injectUIStyles();

  const canvas = ctx.renderer.domElement;
  const sfx = createAudio();
  /** @type {ReturnType<typeof createMusic> | null} */
  let music = null;
  let hasUserGesture = false;

  const input = createInput(canvas);
  const player = createPlayerController(ctx, input, sfx);
  const heat = createHeatSystem(ctx);
  const telemetry = createTelemetry();
  let zonePeak = 45;
  const vfx = createVFX(ctx);
  const hud = createHUD(ctx.ui);
  const upgradeScreen = createUpgradeScreen(ctx.ui);
  const screens = createScreens(ctx.ui);
  screens.setAudioApi({ getVolumes: () => sfx.getVolumes(), setVolumes: (v) => sfx.setVolumes(v) });
  // UI sounds by delegation: focus moving onto a menu item = move tick, click = confirm
  ctx.ui.addEventListener('focusin', (e) => {
    if (hasUserGesture && e.target?.closest?.('.oc-menu-item')) sfx.playUi('move');
  });
  ctx.ui.addEventListener('click', (e) => {
    if (hasUserGesture && e.target?.closest?.('.oc-menu-item')) sfx.playUi('confirm');
  });
  /** zone → footstep/landing surface character (sfx.js SURFACE) */
  const SURFACE_BY_ZONE = { intake: 'alu', board: 'pcb', finale: 'silicon' };
  // round U: a level can name the surface under the drone (substrate, lift, bridges); otherwise one per zone
  const surfaceUnder = () => currentLevel?.surfaceAt?.(player.position) ?? SURFACE_BY_ZONE[currentLevel?.id] ?? 'pcb';
  let stepDistance = 0;

  let stateBeforePhoto = 'playing';
  const photoMode = createPhotoMode(ctx, {
    onCaptureFrame: () => {
      if (hasUserGesture && !sfx.isMuted()) {
        playCommsBlip(false);
      }
    },
    onClose: () => {
      if (state === 'photo') {
        input.clearQueues(); // the Esc that closed photo mode must not also open the pause menu (review A, 11)
        sfx.setWorldAudible?.(true);
        ctx.bus.emit('narrator:resume');
        state = stateBeforePhoto;
        if (state === 'playing') {
          hud.setVisible(true);
          viewmodel?.setVisible(true);
        }
      }
    },
  });

  const onPhotoKey = (e) => {
    if (e.defaultPrevented) return;
    if (e.code === 'KeyP' || e.code === 'F2') {
      if (photoMode.isOpen) return;
      if (state === 'playing') {
        e.preventDefault();
        stateBeforePhoto = state;
        state = 'photo';
        sfx.setWorldAudible?.(false);
        suppressPauseOnUnlock = input.isLocked;
        input.exitLock();
        hud.setVisible(false);
        viewmodel?.setVisible(false);
        ctx.bus.emit('narrator:hide', { soft: true });
        photoMode.show();
      }
    }
  };
  window.addEventListener('keydown', onPhotoKey);

  let save = loadSave();
  let settings = loadSettings();
  ctx.setQuality(settings.quality);
  player.applySettings(settings);
  ctx.setReduceFlashing?.(settings.reduceFlashing);
  applySubtitleSettings(settings);

  /** @type {'loading'|'title'|'playing'|'paused'|'photo'|'upgrade'|'transitioning'|'share'} */
  let state = 'loading';
  let suppressPauseOnUnlock = false;

  let levelIndex = 0;
  /** @type {import('../core/contracts.js').LevelHandle | null} */
  let currentLevel = null;
  /** @type {ReturnType<typeof createTokens> | null} */
  let tokens = null;
  /** @type {ReturnType<typeof createDuck> | null} */
  let duck = null;
  const fun = createFunMonitor(ctx.bus);
  function spawnDuck() {
    duck?.dispose();
    duck = currentLevel ? createDuck(ctx, currentLevel.id, currentLevel.duck, sfx) : null;
  }
  /** @type {ReturnType<typeof createPickups> | null} */
  let pickups = null;
  /** @type {ReturnType<typeof createInteractables> | null} */
  let interactables = null;
  /** @type {ReturnType<typeof createEnemyManager> | null} */
  let enemies = null;
  /** @type {ReturnType<typeof createGhost> | null} */
  let ghost = null;
  /** @type {ReturnType<typeof createEventDirector> | null} */
  let eventDirector = null;
  /** @type {ReturnType<typeof createSpatialSource> | null} */
  let fanAudio = null;
  let lastFanParam = -1;
  /** @type {ReturnType<typeof createViewmodel> | null} */
  let viewmodel = null;

  let levelTime = 0;
  let runTime = 0;
  let simTime = 0;
  let accumulator = 0;
  let enemySlow = 1;
  let hitstopTimer = 0;
  let spendableTokens = 0;
  let ghostSampleTimer = 0;
  let ghostBehind = false; // the ghost was ahead of you this attempt
  let ghostPassed = false;
  let heatEmitTimer = 0;
  let wasThrottled = false;
  let checkpointIndex = 0;
  let deathCount = 0;
  let storyMidFired = false;
  /** Story anchor ids already fired in this zone attempt. */
  const firedAnchors = new Set();
  let storyLateFired = false;
  let routeSpawn = new ctx.THREE.Vector3();
  let routeDir = new ctx.THREE.Vector3(0, 0, -1);
  let routeLen = 1;

  // Crisp, quiet hardware comms ping when AGENT/7B sends a new line (UI bus; ducks the music under the line)
  function playCommsBlip(alert = false) {
    if (!hasUserGesture || sfx.isMuted()) return;
    sfx.playComms(alert);
  }

  ctx.bus.on('narrator:blip', (d) => playCommsBlip(Boolean(d?.alert)));
  // FAN SURGE breaker plates (src/game/events/intakeFanSurge.js)
  ctx.bus.on('surge:breaker', (d) => {
    sfx.playBreaker?.();
    const tripped = 3 - (d?.left ?? 0);
    hud.showEvent(d?.left ? `FAN BREAKER ${tripped}/3 · FAN STEPPED DOWN` : 'FAN BREAKER 3/3 · FAN STABLE');
    telemetry.interaction(`intake.breaker${d?.index ?? 0}`, levelTime, heat.temp, heat.temp);
  });
  // Pound → jump rebound (docs/MOVEMENT_DESIGN.md): a second ring and a stomp click make the bonus height readable.
  ctx.bus.on('pound:rebound', (p) => {
    if (p) vfx.emitPound(p);
    sfx.playStomp();
  });

  // Keep HUD active set-piece banner synchronized with event director
  ctx.bus.on('event:start', (d) => {
    const label = typeof d?.name === 'string' ? d.name.trim().toUpperCase() : null;
    if (label && state === 'playing') hud.setActiveEvent(label);
  });
  ctx.bus.on('duck:found', (d) => {
    hud.showEvent(`RUBBER DUCK ${d?.id ?? 1}/3${d?.id === 3 ? ' · ALL FOUND' : ''}`);
  });
  ctx.bus.on('event:end', (d) => {
    hud.setActiveEvent(null);
    // After the surge the intake fan spins down: a few seconds of quiet before the bed climbs back.
    if (d?.zone === 'intake' && !d?.aborted) sfx.ambienceLull(8);
  });
  /** @type {number[][]} */
  let currentGhostSamples = [];
  /** @type {{ id: string, title: string, time: number, best: number, prevBest: number | null }[]} */
  let runSplits = [];

  /** @type {Map<number, { collected: number, total: number }>} */
  const runTokenStats = new Map();
  let lastPlayerStats = {
    sprinting: false,
    dashing: false,
    groundPounding: false,
    hitstop: 0,
    dashStarted: false,
    landedDust: false,
    poundLanded: false,
  };

  // Loading manager integration (real progress line + asset name, no spinner)
  const loadingManager = ctx.THREE.DefaultLoadingManager;
  let loadingActiveCount = 0;
  /** @type {(() => void) | null} */
  let onManagerIdle = null;
  let loadingProgress = 0;
  let loadingLabel = 'INITIALIZING HARDWARE';

  const prevOnStart = loadingManager.onStart;
  const prevOnProgress = loadingManager.onProgress;
  const prevOnLoad = loadingManager.onLoad;
  const prevOnError = loadingManager.onError;

  loadingManager.onStart = (url, itemsLoaded, itemsTotal) => {
    prevOnStart?.(url, itemsLoaded, itemsTotal);
    loadingActiveCount = Math.max(1, itemsTotal - itemsLoaded);
    loadingLabel = assetLabelFromUrl(url);
    loadingProgress = itemsTotal > 0 ? clamp01(itemsLoaded / itemsTotal) : 0.1;
    if (state === 'loading') screens.updateLoading(loadingLabel, loadingProgress);
  };
  loadingManager.onProgress = (url, itemsLoaded, itemsTotal) => {
    prevOnProgress?.(url, itemsLoaded, itemsTotal);
    loadingActiveCount = Math.max(0, itemsTotal - itemsLoaded);
    loadingLabel = assetLabelFromUrl(url);
    loadingProgress = itemsTotal > 0 ? clamp01(itemsLoaded / itemsTotal) : 1;
    if (state === 'loading') screens.updateLoading(loadingLabel, loadingProgress);
  };
  loadingManager.onLoad = () => {
    prevOnLoad?.();
    loadingActiveCount = 0;
    loadingProgress = 1;
    if (state === 'loading') screens.updateLoading('READY', 1);
    const cb = onManagerIdle;
    onManagerIdle = null;
    cb?.();
  };
  loadingManager.onError = (url) => {
    prevOnError?.(url);
    loadingLabel = `FALLBACK // ${assetLabelFromUrl(url)}`;
    if (state === 'loading') screens.updateLoading(loadingLabel, loadingProgress);
  };

  function getSpatialBus() {
    if (!hasUserGesture) return null;
    const audioCtx = sfx.getContext();
    const destination = sfx.getSpatialDestination();
    if (!audioCtx || !destination) return null;
    return { audioCtx, destination };
  }

  function ensureMusicStarted(zoneId, intensityOverride = null) {
    if (!hasUserGesture) return;
    sfx.unlock();
    const audioCtx = sfx.getContext();
    if (!audioCtx) return;
    if (!music) {
      music = createMusic(audioCtx, sfx.getMusicDestination());
    }
    music.start(zoneId);
    if (typeof intensityOverride === 'number') {
      music.setIntensity(clamp01(intensityOverride));
      music.setThrottle(0);
    }
  }

  function ensureFanSpatialAudio() {
    if (fanAudio || !currentLevel || !hasUserGesture) return;
    const fanPos = currentLevel.fanPosition || currentLevel.fanCenter || currentLevel.fan?.position;
    if (!fanPos) return;
    const bus = getSpatialBus();
    if (!bus) return;
    fanAudio = createSpatialSource(bus.audioCtx, 'fan', bus.destination);
    fanAudio.setPosition(fanPos);
    fanAudio.setParam(0.7);
  }

  function wireVoice() {
    const actx = sfx.getContext();
    const bus = sfx.getDialogueBus?.();
    if (actx && bus) {
      setVoiceOutput(actx, bus, {
        onStart: () => sfx.setVoiceActive?.(true),
        onEnd: () => sfx.setVoiceActive?.(false),
      });
    }
  }

  function handleUserGesture() {
    const first = !hasUserGesture;
    hasUserGesture = true;
    sfx.unlock();
    wireVoice();
    if (first && state === 'title') {
      ensureMusicStarted('board', 0.15);
    } else if (state === 'playing' && currentLevel) {
      if (!music || !music.isPlaying) {
        ensureMusicStarted(currentLevel.id);
      }
      ensureFanSpatialAudio();
    }
  }

  input.onGesture = handleUserGesture;
  window.addEventListener('pointerdown', handleUserGesture, { passive: true });

  canvas.addEventListener('click', () => {
    handleUserGesture();
    if (state === 'playing' && !input.isLocked) {
      input.requestLock();
    }
  });

  // Review C, 3: resuming with Esc or a gamepad can't re-capture the mouse (browsers need a click), so say so,
  // and pause if the window loses focus while the mouse isn't captured (heat would keep climbing).
  const lockHint = document.createElement('div');
  lockHint.className = 'oc-lock-hint';
  lockHint.textContent = 'CLICK TO CAPTURE THE MOUSE';
  ctx.ui.appendChild(lockHint);
  let lockHintOn = false;
  function updateLockHint() {
    const on = state === 'playing' && !input.isLocked && !input.gamepadActive;
    if (on !== lockHintOn) {
      lockHintOn = on;
      lockHint.classList.toggle('on', on);
    }
  }
  // Review F, 4: the first two INTAKE runs show the controls, from the player's own bindings (or pad buttons), for
  // the first 22 s of the zone. Until now the only list was a dim line on the title.
  const CONTROLS_SEEN_KEY = 'overclock_controls_hint_v1';
  const controlsStrip = document.createElement('div');
  controlsStrip.className = 'oc-controls-strip';
  ctx.ui.appendChild(controlsStrip);
  let controlsUntil = 0;
  let controlsShown = false;
  let controlsPad = null;
  function controlsText(pad) {
    if (pad) return 'MOVE L-STICK · JUMP A (AGAIN IN THE AIR, OR OFF A WALL) · DASH X · POUND B · INTERACT Y · PAUSE START';
    const b = getBindings();
    const k = (a) => keyLabel(b[a]?.[0]);
    const move = [k('forward'), k('left'), k('back'), k('right')].join(' ');
    const dashSprint = k('dash') === k('sprint') ? `DASH TAP ${k('dash')} · SPRINT HOLD ${k('sprint')}` : `DASH ${k('dash')} · SPRINT HOLD ${k('sprint')}`;
    return `MOVE ${move} · JUMP ${k('jump')} (AGAIN IN THE AIR, OR OFF A WALL) · ${dashSprint} · POUND ${k('pound')} · INTERACT ${k('interact')}`;
  }
  let controlsCountPending = false;
  function maybeShowControls() {
    if (currentLevel?.id !== 'intake' || !controlsCountPending) return;
    controlsCountPending = false;
    let n = 0;
    try {
      n = Number(localStorage.getItem(CONTROLS_SEEN_KEY)) || 0;
      if (n >= 2) return;
      localStorage.setItem(CONTROLS_SEEN_KEY, String(n + 1));
    } catch {
      /* storage blocked: show it anyway */
    }
    controlsUntil = performance.now() + 22000;
    controlsPad = null;
  }
  // Review F, 9: gamepad buttons don't count as a user gesture for audio, so a pad-only player can sit in silence.
  // Ask for one key press or click while the audio context is still suspended.
  const soundHint = document.createElement('div');
  soundHint.className = 'oc-lock-hint oc-sound-hint';
  soundHint.textContent = 'PRESS ANY KEY OR CLICK FOR SOUND';
  ctx.ui.appendChild(soundHint);
  let soundHintOn = false;
  let soundCheck = 0;
  function updateSoundHint() {
    if (++soundCheck % 30 !== 0) return;
    const audioState = sfx.debugState?.().context;
    const on = input.gamepadActive && (state === 'title' || state === 'playing') && audioState !== 'running' && !sfx.isMuted?.();
    if (on !== soundHintOn) {
      soundHintOn = on;
      soundHint.classList.toggle('on', on);
    }
  }
  function updateControlsStrip() {
    updateSoundHint();
    const on = state === 'playing' && currentLevel?.id === 'intake' && performance.now() < controlsUntil;
    if (on && controlsPad !== input.gamepadActive) {
      controlsPad = input.gamepadActive;
      controlsStrip.textContent = controlsText(controlsPad);
    }
    if (on !== controlsShown) {
      controlsShown = on;
      controlsStrip.classList.toggle('on', on);
    }
  }

  window.addEventListener('blur', () => {
    if (state === 'playing' && !input.isLocked) enterPause();
  });

  input.onLockChange = (locked) => {
    if (!locked) {
      if (suppressPauseOnUnlock) {
        suppressPauseOnUnlock = false;
        return;
      }
      if (state === 'playing') {
        enterPause();
      }
    }
  };

  function getRunTokenTotals() {
    let collected = 0;
    let total = 0;
    for (const entry of runTokenStats.values()) {
      collected += entry.collected;
      total += entry.total;
    }
    return { collected, total };
  }

  function applySettingsUpdate(next) {
    settings = next;
    saveSettings(settings);
    ctx.setQuality(settings.quality);
    player.applySettings(settings);
    ctx.setReduceFlashing?.(settings.reduceFlashing);
    applySubtitleSettings(settings);
  }

  function disposeLevelEntities() {
    interactables?.dispose();
    interactables = null;
    if (eventDirector) {
      eventDirector.dispose();
      eventDirector = null;
    }
    hud.setActiveEvent(null);
    if (fanAudio) {
      fanAudio.dispose();
      fanAudio = null;
    }
    viewmodel?.dispose();
    viewmodel = null;
    ghost?.dispose();
    ghost = null;
    tokens?.dispose();
    tokens = null;
    duck?.dispose();
    duck = null;
    pickups?.dispose();
    pickups = null;
    enemies?.dispose();
    enemies = null;
    currentLevel?.dispose();
    currentLevel = null;
  }

  async function waitForLoadingManager(maxMs = 1500) {
    if (loadingActiveCount <= 0) return;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (onManagerIdle === finish) onManagerIdle = null;
        resolve();
      };
      onManagerIdle = finish;
      const timer = setTimeout(finish, maxMs);
    });
  }

  async function loadLevel(idx) {
    const prevState = state;
    state = 'loading';
    const def = LEVELS[idx];
    screens.showLoading(`SECTOR ${String(idx + 1).padStart(2, '0')} // ${def.title}`, 0.15);

    disposeLevelEntities();
    levelIndex = idx;
    // Review F, 1: only INTAKE set its own look, so BOARD and FINALE (and the title) kept INTAKE's blue grade, IBL
    // and bloom after the first zone. Every zone now gets its own look; INTAKE's build still applies it itself.
    if (def.id !== 'intake') applyZoneLook(ctx, def.id);
    currentLevel = await def.build(ctx);
    screens.updateLoading(`BUILDING ${def.title}`, 0.72);

    await waitForLoadingManager(1500);
    screens.updateLoading(`${def.title} READY`, 1);

    tokens = createTokens(ctx, currentLevel.tokens);
    spawnDuck();
    pickups = createPickups(ctx, currentLevel);
    interactables = createInteractables(ctx, {
      level: currentLevel,
      player,
      heat,
      input,
      sfx,
      hud,
      telemetry,
      getLevelTime: () => levelTime,
    });
    enemies = createEnemyManager(ctx, currentLevel.enemySpawns, getSpatialBus);
    ghost = createGhost(ctx, loadGhost(currentLevel.id));
    eventDirector = createEventDirector(ctx, { player, heat, level: currentLevel, getSettings: () => settings });
    ensureFanSpatialAudio();

    routeSpawn.copy(currentLevel.spawn);
    routeDir.subVectors(currentLevel.exit.position, currentLevel.spawn);
    routeDir.y = 0;
    routeLen = Math.max(1, routeDir.length());
    routeDir.divideScalar(routeLen);

    runTokenStats.set(levelIndex, { collected: 0, total: tokens.total });

    heat.resetLevel();
    hud.resetScope();
    hud.setActiveEvent(null);
    ctx.setDashBlur?.(0);
    player.setUpgrades(save.upgrades);
    heat.setHeatsink?.(save.upgrades.heatsink);
    player.applySettings(settings);
    player.teleport(currentLevel.spawn, currentLevel.spawnYaw);
    viewmodel = createViewmodel(ctx);

    levelTime = 0;
    simTime = 0;
    accumulator = 0;
    hitstopTimer = 0;
    ghostSampleTimer = 0;
    heatEmitTimer = 0;
    wasThrottled = false;
    checkpointIndex = 0;
    storyMidFired = false;
    storyLateFired = false;
    firedAnchors.clear();
    currentGhostSamples = [];
    ctx.world.timestep = FIXED_DT;

    // Compile every material/pipeline of the new zone before the first gameplay frame, so entering a zone (and the
    // very first title frame) doesn't stall on shader compilation. Capped so a slow driver never blocks the load.
    screens.updateLoading(`COMPILING ${def.title} SHADERS`, 1);
    try {
      if (typeof ctx.renderer.compileAsync === 'function') {
        // Review E, 7: compileAsync skips hidden and off-screen objects (event walls, beams, VFX, the active checkpoint
        // LED, things behind the spawn view). Show everything and turn culling off just for the warm-up.
        const shown = [];
        const unculled = [];
        ctx.scene.traverse((o) => {
          if (o.visible === false) { o.visible = true; shown.push(o); }
          if (o.frustumCulled) { o.frustumCulled = false; unculled.push(o); }
        });
        try {
          await Promise.race([ctx.renderer.compileAsync(ctx.scene, ctx.camera), new Promise((r) => setTimeout(r, 4000))]);
          // Review F, 6: gameplay draws through the post chain's own target, so warm that pipeline too while the
          // hidden objects are still shown (the loading screen covers this frame)
          ctx.render();
        } finally {
          for (const o of shown) o.visible = false;
          for (const o of unculled) o.frustumCulled = true;
        }
      }
    } catch {
      /* compile on first draw instead */
    }
    ctx.render(); // warm the post-processing chain once while the loading line is still up

    screens.hideLoading();
    if (state === 'loading') state = prevState;
  }

  function startPlayingCurrentLevel({ silentNarration = false } = {}) {
    state = 'playing';
    sfx.setWorldAudible?.(true);
    sfx.setPaused(false); // RESTART SECTOR from pause left the pause low-pass on (review A, finding 3)
    ghostBehind = false;
    ghostPassed = false;
    if (currentLevel) {
      telemetry.zoneStart(currentLevel.id);
      sfx.setAmbienceZone(currentLevel.id);
      heat.resetSources();
      zonePeak = 45;
    }
    suppressPauseOnUnlock = false;
    if (!silentNarration) maybeShowControls();
    ctx.scene.userData.renderCtrl?.resetCinematics?.();
    input.clearQueues();
    input.requestLock();
    hud.setVisible(true);
    if (currentLevel) {
      hud.showIntro(levelIndex, currentLevel.title, currentLevel.heatRate, currentLevel.id);
      ensureMusicStarted(currentLevel.id);
      ensureFanSpatialAudio();
      ctx.bus.emit('level:start', {
        id: currentLevel.id,
        title: currentLevel.title,
        silent: silentNarration,
      });
    }
  }

  function retryCurrentLevel({ silentNarration = false } = {}) {
    if (!currentLevel) return;
    telemetry.closeAttempt(heat.getSources(), zonePeak);
    const prevStat = runTokenStats.get(levelIndex);
    if (prevStat) {
      spendableTokens = Math.max(0, spendableTokens - prevStat.collected);
    }
    runTokenStats.set(levelIndex, { collected: 0, total: tokens?.total ?? 0 });
    tokens?.reset();
    spawnDuck();
    pickups?.reset();
    interactables?.reset();
    enemies?.reset();
    eventDirector?.reset();
    hud.setActiveEvent(null);
    ghost?.dispose();
    ghost = createGhost(ctx, loadGhost(currentLevel.id));
    heat.resetLevel();
    hud.resetScope();
    ctx.setDashBlur?.(0);
    player.setUpgrades(save.upgrades);
    heat.setHeatsink?.(save.upgrades.heatsink);
    player.teleport(currentLevel.spawn, currentLevel.spawnYaw);
    levelTime = 0;
    accumulator = 0;
    hitstopTimer = 0;
    ghostSampleTimer = 0;
    heatEmitTimer = 0;
    wasThrottled = false;
    checkpointIndex = 0;
    storyMidFired = false;
    storyLateFired = false;
    firedAnchors.clear();
    currentGhostSamples = [];
    // Review D, 2: lines from the attempt being thrown away must not play after the new opening
    if (!silentNarration) ctx.bus.emit('narrator:hide');
    startPlayingCurrentLevel({ silentNarration });
  }

  async function startFromLevel(idx) {
    fun.resetRun?.();
    controlsCountPending = true; // review G, 5: a fresh run (not a restart) counts toward the controls strip
    // Review F, 3: ask for the mouse inside the click that started the run; after the level load (up to a few
    // seconds) the browser no longer counts it as a user action and refuses pointer lock without a word
    if (!input.gamepadActive) input.requestLock();
    screens.hide();
    upgradeScreen.hide();
    runTime = 0;
    spendableTokens = 0;
    deathCount = 0;
    runSplits = [];
    runTokenStats.clear();
    heat.resetRun();
    if (!currentLevel || levelIndex !== idx) {
      await loadLevel(idx);
    } else {
      retryCurrentLevel();
      return;
    }
    startPlayingCurrentLevel();
  }

  function enterPause() {
    if (state !== 'playing') return;
    state = 'paused';
    sfx.setPaused(true);
    ctx.bus.emit('narrator:hide', { soft: true }); // the comms panel sat over the pause menu column; soft keeps memos
    input.clearQueues();
    hud.setVisible(false);
    ctx.setDashBlur?.(0);
    sfx.updateAmbience(heat.temp, 0.016, false);
    // music keeps playing under the pause low-pass and duck (review B, 10); stopping it restarted the track on resume

    screens.showPause({
      levelTitle: currentLevel?.title || 'SECTOR',
      settings,
      muted: () => sfx.isMuted(),
      onResume: () => resumeFromPause(),
      onRestartLevel: () => retryCurrentLevel(),
      onUpdateSettings: applySettingsUpdate,
      onToggleMute: () => {
        sfx.setMuted(!sfx.isMuted());
        return sfx.isMuted();
      },
      onTitle: () => openTitleScreen(),
    });
  }

  function resumeFromPause() {
    if (state !== 'paused') return;
    screens.hide();
    state = 'playing';
    sfx.setPaused(false);
    suppressPauseOnUnlock = false;
    input.clearQueues();
    input.requestLock();
    ctx.bus.emit('narrator:resume');
    hud.setVisible(true);
    if (currentLevel) {
      ensureMusicStarted(currentLevel.id);
    }
  }

  async function openTitleScreen() {
    controlsUntil = 0;
    sfx.setPaused(false);
    upgradeScreen.hide();
    screens.hide();
    suppressPauseOnUnlock = input.isLocked;
    input.exitLock();
    hud.setVisible(false);
    hud.setActiveEvent(null);
    ctx.bus.emit('narrator:hide');
    ctx.setHeat(0);
    ctx.setThrottle(0);
    ctx.setDashBlur?.(0);
    sfx.updateAmbience(45, 0.016, false);
    sfx.setAmbienceZone?.('board'); // review F, 11: the title sits on the board; don't keep the last zone's bed

    // Load Board City for live background drift
    const boardIdx = LEVELS.findIndex((l) => l.id === 'board');
    const previewIdx = boardIdx >= 0 ? boardIdx : 0;
    if (!currentLevel || levelIndex !== previewIdx) {
      await loadLevel(previewIdx);
    } else {
      // Already on the board (quit mid-run): undo the run's state so the title backdrop isn't frozen mid-BROWNOUT
      // with collected tokens and a ghost hanging in the air (review A, finding 6)
      eventDirector?.reset();
      enemies?.reset();
      tokens?.reset();
      pickups?.reset();
      interactables?.reset();
      spawnDuck();
      ghost?.dispose();
      ghost = null;
    }
    state = 'title';
    simTime = 0;

    if (hasUserGesture) {
      ensureMusicStarted('board', 0.15);
    }

    screens.showTitle({
      levels: LEVELS,
      save,
      settings,
      muted: () => sfx.isMuted(),
      onStartRun: () => startFromLevel(0),
      onStartLevel: (idx) => startFromLevel(idx),
      onUpdateSettings: applySettingsUpdate,
      onToggleMute: () => {
        sfx.setMuted(!sfx.isMuted());
        return sfx.isMuted();
      },
      onResetSave: () => {
        // Review B, 4: mutate the save the menus already hold (LEVEL SELECT showed old PBs), and clear every
        // progress key, not just the main save: ghosts, ducks, memos and which lines were heard. Settings stay.
        save.bestTimes = {};
        save.upgrades = { heatsink: false, dash: false, tripleJump: false };
        writeSave(save);
        player.setUpgrades(save.upgrades);
        heat.setHeatsink?.(save.upgrades.heatsink);
        try {
          for (const l of LEVELS) localStorage.removeItem(`overclock_ghost_v1_${l.id}`);
          localStorage.removeItem('overclock_ducks_v1');
          localStorage.removeItem('overclock_memos_v1');
        } catch {
          /* storage blocked */
        }
        resetStorySeen();
        ghost?.dispose();
        ghost = null;
      },
    });
  }

  async function handleExitReached() {
    if (!currentLevel || !tokens) return;
    sfx.setWorldAudible?.(false);
    const clearTime = levelTime;
    telemetry.zoneComplete(currentLevel.id, clearTime, heat.getSources(), zonePeak);
    const prevBest = typeof save.bestTimes[currentLevel.id] === 'number' ? save.bestTimes[currentLevel.id] : null;
    const isNewBest = recordBestTime(save, currentLevel.id, clearTime);
    const bestTime = save.bestTimes[currentLevel.id] ?? clearTime;

    if (isNewBest && currentGhostSamples.length >= 2) {
      saveGhost(currentLevel.id, currentGhostSamples);
    }

    runSplits.push({
      id: currentLevel.id,
      title: currentLevel.title,
      time: clearTime,
      best: bestTime,
      prevBest,
    });

    suppressPauseOnUnlock = input.isLocked;
    input.exitLock();
    hud.setVisible(false);
    hud.setActiveEvent(null);
    eventDirector?.reset();
    sfx.updateAmbience(heat.temp, 0.016, false);
    ctx.setThrottle(0);
    ctx.setDashBlur?.(0);
    ctx.bus.emit('level:complete', { id: currentLevel.id, time: clearTime, prevBest });

    if (currentLevel.id === 'finale') {
      state = 'transitioning';
      music?.stinger('reveal');
      ctx.bus.emit('reveal:start', {});
      // Full token sweep of every zone this run restores the photograph's night-side lights (NARRATIVE_BIBLE.md).
      const sweepStats = [...runTokenStats.values()];
      const fullSweep =
        sweepStats.length >= LEVELS.length && sweepStats.every((st) => st.total > 0 && st.collected >= st.total);
      try {
        await currentLevel.reveal?.({
          fullSweep,
          caption: 'WREN · FRAME 1/1 · RECONSTRUCTED BY AGENT/7B · JOB 1142',
        });
      } catch {
        // Proceed even if reveal throws
      }
      // The share image is the frame the player just watched being rendered: grab the in-engine diorama
      // (replaces the unlicensed rendered-frame.jpg). Rendering and reading back in the same task keeps the
      // WebGPU/WebGL drawing buffer valid.
      // The share image is WREN's photograph itself (built on a 2D canvas, so it always reads back); the in-engine
      // frame capture stays as the fallback.
      let frameUrl = currentLevel.getRevealImage?.() || '';
      if (frameUrl.length < 2000) {
        try {
          ctx.render();
          frameUrl = ctx.renderer.domElement.toDataURL('image/jpeg', 0.92);
          if (frameUrl.length < 2000) frameUrl = '';
        } catch {
          frameUrl = '';
        }
      }
      ctx.bus.emit('reveal:end', {});
      state = 'share';
      music?.setIntensity(0.2);
      music?.setThrottle(0);
      const totals = getRunTokenTotals();
      const mins = Math.floor(runTime / 60);
      const secs = (runTime - mins * 60).toFixed(2).padStart(5, '0');
      const timeStr = `${mins}:${secs}`;
      const costStr = (0.047 + runTime * 0.00042).toFixed(3);
      screens.showFrameReveal({
        costStr,
        timeStr,
        frameUrl,
        onDone: () => {
          ctx.bus.emit('narrator:hide');
          screens.showShareCard({
            totalSeconds: runTime,
            peakTemp: heat.peakTemp,
            tokensCollected: totals.collected,
            tokensTotal: totals.total,
            deaths: deathCount,
            splits: runSplits,
            frameUrl,
            costStr,
            onRestartRun: () => startFromLevel(0),
            // The reveal hides the arena and blacks out the lights; a retry has to rebuild the finale (review A, finding 1)
            onRetryLevel: async () => {
              if (!input.gamepadActive) input.requestLock(); // review G, 4: inside the click, before the rebuild
              fun.resetRun?.();
              // a finale replay is its own tally: time, retries, peak and splits start fresh (review B, 9)
              runTime = 0;
              deathCount = 0;
              runSplits = [];
              runTokenStats.clear();
              heat.resetRun();
              await loadLevel(levelIndex);
              startPlayingCurrentLevel();
            },
            onTitle: () => openTitleScreen(),
          });
          // Post-credits exchange over the share card (milestone 10)
          const pcId = loadDucks().size >= 3 ? 'ducks' : deathCount >= 25 ? 'stubborn' : 'default';
          setTimeout(() => {
            if (state === 'share') ctx.bus.emit('postcredits', { id: pcId });
          }, 2600);
        },
      });
      return;
    }

    state = 'upgrade';
    // Frame the cleared exit from a few metres back for the bill-of-materials screen. Before this the camera
    // stayed inside the exit vent and the screen sat on a flat blown-out cyan disc (docs/audit/quality).
    {
      const ex = currentLevel.exit.position;
      ctx.camera.position.set(ex.x - routeDir.x * 9 + 2.2, ex.y + 2.6, ex.z - routeDir.z * 9);
      ctx.camera.lookAt(ex.x, ex.y + 0.8, ex.z);
    }
    music?.setIntensity(0.15);
    music?.setThrottle(0);
    const hasNextLevel = levelIndex + 1 < LEVELS.length;
    if (hasNextLevel) ctx.bus.emit('upgrade:open', { next: LEVELS[levelIndex + 1].id });
    upgradeScreen.show({
      levelTitle: currentLevel.title,
      clearTime,
      bestTime,
      prevBestTime: prevBest,
      isNewBest,
      tokensAvailable: spendableTokens,
      upgrades: save.upgrades,
      hasNextLevel,
      onBuy: (upgradeId, cost) => {
        if (save.upgrades[upgradeId] || spendableTokens < cost) return false;
        spendableTokens -= cost;
        save.upgrades[upgradeId] = true;
        writeSave(save);
        player.setUpgrades(save.upgrades);
        heat.setHeatsink?.(save.upgrades.heatsink);
        sfx.playCheckpoint();
        music?.stinger('checkpoint');
        return true;
      },
      onContinue: async () => {
        if (!input.gamepadActive) input.requestLock(); // review F, 3
        if (hasNextLevel) {
          await loadLevel(levelIndex + 1);
          startPlayingCurrentLevel();
        } else {
          await startFromLevel(0);
        }
      },
      onReplay: () => {
        // Review C, 10: the clear being replayed must not stay in the run's splits next to the new one
        if (runSplits.at(-1)?.id === currentLevel?.id) runSplits.pop();
        retryCurrentLevel();
      },
    });
  }

  // Expose QA debug API only when ?debug=1 or on localhost
  const isDebugHost =
    location.search.includes('debug=1') ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.hostname === '[::1]';

  if (isDebugHost) {
    window.__overclock = {
      /** Dev telemetry: per-zone attempts, deaths, coolers, heat by source, restart latency, frame/physics timing. */
      /** Use an interactable by id regardless of range (QA). */
      interact(id) {
        return interactables?.debugUse(id) ?? false;
      },
      /** QA: dialogue playback state. */
      voiceState() {
        return voiceDebug();
      },
      /** QA: WREN's photograph as a JPEG data URL (cityLights = the full-sweep variant). */
      async probePhoto(cityLights = false) {
        const ph = createProbePhoto({ width: 1280, height: 720 });
        await ph.ready;
        return ph.compose({ cityLights, caption: 'WREN · FRAME 1/1 · QA' }).toDataURL('image/jpeg', 0.9);
      },
      /** Active set piece state (FAN SURGE: phase, level, tripped plates). */
      eventState() {
        return eventDirector?.debugState?.() ?? null;
      },
      /** Fire a bus event (QA: fun reactions, ducks). */
      emit(event, data) {
        ctx.bus.emit(String(event), data);
      },
      funState() {
        return { fun: fun.debug(), ghost: { pos: ghost?.position ? ghost.position.toArray() : null, behind: ghostBehind, passed: ghostPassed }, duck: duck ? { state: duck.state, position: duck.position.toArray() } : null, found: [...loadDucks()] };
      },
      runReport() {
        return telemetry.report({ upgrades: { ...save.upgrades }, settings: { quality: settings.quality } });
      },
      getState() {
        const curStat = runTokenStats.get(levelIndex);
        return {
          state,
          levelId: currentLevel?.id ?? null,
          levelIndex,
          levelTitle: currentLevel?.title ?? null,
          levelTime,
          runTime,
          temp: heat.temp,
          peakTemp: heat.peakTemp,
          throttled: heat.isThrottled,
          position: { x: player.position.x, y: player.position.y, z: player.position.z },
          velocity: { x: player.velocity.x, y: player.velocity.y, z: player.velocity.z },
          cameraPosition: {
            x: ctx.camera.position.x,
            y: ctx.camera.position.y,
            z: ctx.camera.position.z,
          },
          yaw: player.yaw,
          pitch: player.pitch,
          fov: ctx.camera.fov,
          grounded: player.grounded,
          dashCooldownRatio: player.dashCooldownRatio,
          isDashing: player.isDashing,
          pointerLocked: input.isLocked,
          tokensCollected: curStat ? curStat.collected : 0,
          tokensTotal: curStat ? curStat.total : 0,
          spendableTokens,
          exit: currentLevel
            ? {
                x: currentLevel.exit.position.x,
                y: currentLevel.exit.position.y,
                z: currentLevel.exit.position.z,
              }
            : null,
          upgrades: { ...save.upgrades },
          bestTimes: { ...save.bestTimes },
        };
      },
      teleport(x, y, z) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
        player.teleport(new ctx.THREE.Vector3(x, y, z));
        return true;
      },
      setYaw(rad) {
        if (!Number.isFinite(rad)) return false;
        player.setYaw(rad);
        return true;
      },
      setPitch(rad) {
        if (!Number.isFinite(rad)) return false;
        player.setPitch(rad);
        return true;
      },
      async startLevel(id) {
        let idx = typeof id === 'number' ? id : LEVELS.findIndex((l) => l.id === id);
        if (idx < 0 || idx >= LEVELS.length) return false;
        await startFromLevel(idx);
        return true;
      },
      pause() {
        enterPause();
        return state === 'paused';
      },
      resume() {
        resumeFromPause();
        return state === 'playing';
      },
      audio: sfx,
      setHeat(c) {
        if (!Number.isFinite(c)) return false;
        heat.setTemp(c);
        return true;
      },
    };
  }

  // Boot directly onto Title Screen with live Board City drift
  await openTitleScreen();

  const titleTargetVec = new ctx.THREE.Vector3();
  let lastNow = performance.now();

  ctx.renderer.setAnimationLoop((now) => {
    // Frames longer than 0.1 s run in slow motion (a hitch must never teleport the player through geometry).
    const rawDt = Math.min((now - lastNow) / 1000, 0.1);
    if (state === 'playing') telemetry.frame(now - lastNow);
    lastNow = now;

    updateLockHint(); // every state, so it clears on pause, title and menus (review D, 4)
    updateControlsStrip();
    if (!currentLevel || state === 'loading') return;
    if (state !== 'playing') interactables?.hidePrompt();
    viewmodel?.setVisible(state === 'playing');

    if (state === 'title') {
      simTime += rawDt;
      currentLevel.update(rawDt, simTime);
      const poseFn = currentLevel.titleCameraPose || currentLevel.titleCamera || titleCameraPose;
      const pose = poseFn(simTime);
      if (pose) {
        setVecFromPose(ctx.camera.position, pose.position);
        setVecFromPose(titleTargetVec, pose.target);
        ctx.camera.lookAt(titleTargetVec);
      }
      if (hasUserGesture) {
        updateListener(ctx.camera, sfx.getContext() ?? undefined);
      }
      ctx.render();
      return;
    }

    if (state === 'transitioning') {
      simTime += rawDt;
      currentLevel.update(rawDt, simTime);
      if (hasUserGesture) {
        updateListener(ctx.camera, sfx.getContext() ?? undefined);
      }
      ctx.render();
      return;
    }

    if (state === 'paused') {
      input.poll(rawDt);
      // Esc/START resumes only from the pause menu's main list; inside SETTINGS or CONTROLS the menu's own Esc goes back
      // Keyboard Esc is handled by the pause menu itself (resume at the main list, back in SETTINGS); here only
      // gamepad START resumes, and only from the main list (review B, 1: Esc in SETTINGS used to go back AND resume)
      if (input.consumePadPause() && screens.isPauseRoot?.()) {
        resumeFromPause();
        return;
      }
    }

    if (state !== 'playing') {
      ctx.render();
      return;
    }

    input.poll(rawDt); // gamepad: once per frame, before the fixed physics steps

    // Active play controls (works with or without pointer lock)
    if (input.consumePause()) {
      enterPause();
      return;
    }
    if (input.consumeMute()) {
      sfx.setMuted(!sfx.isMuted());
      hud.showEvent(sfx.isMuted() ? 'AUDIO OFF' : 'AUDIO ON');
    }
    if (input.consumeRestart()) {
      hud.playCut('');
      retryCurrentLevel();
      return;
    }

    const pres = heat.getPresentationState();
    const simDt = rawDt * pres.timeScale;
    levelTime += rawDt;
    runTime += rawDt;

    vfx.update(rawDt);
    viewmodel?.update(rawDt, player, { temp: heat.temp, throttled: pres.throttled });

    const bestForLevel = save.bestTimes[currentLevel.id];

    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      player.updateCamera(rawDt, simTime, true, accumulator / FIXED_DT);
      ctx.setDashBlur?.(clamp01(player.dashBlurRatio));
      const heatNorm = clamp01((heat.temp - 45) / 55);
      const throttleNorm = heat.temp >= 90 ? clamp01((heat.temp - 90) / 10) : 0;
      if (music) {
        music.setIntensity(heatNorm);
        music.setThrottle(throttleNorm);
      }
      sfx.updateAmbience(heat.temp, rawDt, true);
      if (hasUserGesture) {
        updateListener(ctx.camera, sfx.getContext() ?? undefined);
      }
      hud.update({
        dt: rawDt,
        runTime,
        levelTime,
        bestTime: bestForLevel,
        tempC: heat.temp,
        throttled: pres.throttled,
        reduceFlashing: settings.reduceFlashing,
        tokensCollected: runTokenStats.get(levelIndex)?.collected ?? 0,
        tokensTotal: runTokenStats.get(levelIndex)?.total ?? 0,
        dashRatio: player.dashCooldownRatio,
      });
      if (pres.shouldRender || settings.reduceFlashing) ctx.render();
      return;
    }

    simTime += simDt;
    currentLevel.update(simDt, simTime);
    // Round K, 1: the fan's roar follows its cold-boot spin-up in INTAKE
    if (fanAudio && currentLevel.fanSpeed) {
      // cruise (0.14 rad/s) keeps the old 0.7; the boot peak reaches 1.0
      const p = Math.round(Math.max(0.45, Math.min(1, 0.7 + 0.3 * (currentLevel.fanSpeed() * 0.42 - 0.14) / 0.28)) * 50) / 50;
      if (p !== lastFanParam) {
        lastFanParam = p;
        fanAudio.setParam(p);
      }
    }

    // Fixed-timestep physics (1/60 with accumulator)
    accumulator = Math.min(accumulator + simDt, FIXED_DT * 6);
    // Review E, 5: the leak's slow is read from the previous frame's enemy update (it was reset to 1 every frame,
    // so leaks never slowed the drone)
    const physT0 = performance.now();
    let physSteps = 0;
    while (accumulator >= FIXED_DT) {
      physSteps++;
      player.prePhysicsStep();
      ctx.world.step();
      lastPlayerStats = player.fixedUpdate(FIXED_DT, { slowFactor: enemySlow });
      if (lastPlayerStats.hitstop > 0) {
        hitstopTimer = Math.max(hitstopTimer, lastPlayerStats.hitstop);
      }
      if (lastPlayerStats.dashStarted) vfx.emitDash(player.position);
      if (lastPlayerStats.landedDust) {
        const landSurf = surfaceUnder();
        vfx.emitLandingDust(player.position, landSurf);
        sfx.playLand(lastPlayerStats.landSpeed || 8, landSurf);
        stepDistance = 0;
      }
      if (lastPlayerStats.poundLanded) vfx.emitPound(player.position);
      accumulator -= FIXED_DT;
    }
    telemetry.physics(performance.now() - physT0, physSteps);
    interactables?.update(simDt, true);
    duck?.update(simDt, player.position);
    fun.update(simDt, player.position, true);
    telemetry.controllableFrame();

    // Contact ticks: the drone's gait (the camera bob implies legs) — one tick per 1.6 m on the ground
    if (player.grounded && !player.isDashing) {
      const v = player.velocity;
      const sp = Math.hypot(v.x, v.z);
      if (sp > 1.2) {
        stepDistance += sp * simDt;
        if (stepDistance >= 1.6) {
          stepDistance -= 1.6;
          sfx.playFootstep(surfaceUnder(), sp / 10.6);
        }
      }
    } else {
      stepDistance = Math.min(stepDistance, 0.8);
    }

    // Record 20 Hz ghost samples & update best-run ghost drone
    ghostSampleTimer += rawDt;
    if (ghostSampleTimer >= GHOST_INTERVAL) {
      ghostSampleTimer -= GHOST_INTERVAL;
      if (currentGhostSamples.length < MAX_GHOST_SAMPLES) {
        currentGhostSamples.push([
          round3(levelTime),
          round2(player.position.x),
          round2(player.position.y),
          round2(player.position.z),
          round2(player.yaw),
        ]);
      }
    }
    ghost?.update(levelTime);
    // Round 19: overtaking your own ghost mid-run gets a reaction (once per attempt)
    const gp = ghost?.position;
    if (gp && !ghostPassed && levelTime > 3) {
      const lead = (player.position.x - gp.x) * routeDir.x + (player.position.z - gp.z) * routeDir.z;
      if (lead < -3) ghostBehind = true;
      else if (ghostBehind && lead > 1.5) {
        ghostPassed = true;
        ctx.bus.emit('ghost:passed', { zone: currentLevel.id });
      }
    }

    // Tokens
    if (tokens) {
      const gainedPositions = tokens.update(simDt, simTime, player.position);
      if (gainedPositions.length > 0) {
        const gained = gainedPositions.length;
        spendableTokens += gained;
        const stat = runTokenStats.get(levelIndex);
        if (stat) stat.collected += gained;
        for (let i = 0; i < gainedPositions.length; i++) {
          vfx.emitToken(gainedPositions[i]);
        }
        sfx.playToken();
        music?.stinger('token');
        hud.showEvent(`TOKEN +${gained}`);
        ctx.bus.emit('token', {
          count: stat ? stat.collected : gained,
          total: stat ? stat.total : tokens.total,
        });
      }
    }

    // Coolers, checkpoints, exit
    if (pickups) {
      const pRes = pickups.update(simDt, simTime, player.position);
      if (pRes.cooled) {
        heat.addHeat(-15);
        telemetry.cooler(levelTime, heat.temp);
        vfx.emitCooler(player.position);
        sfx.playCooler();
        hud.showEvent('COOLANT -15.0 °C');
        ctx.bus.emit('cooler', {});
      }
      if (pRes.newCheckpoint) {
        checkpointIndex++;
        vfx.emitCheckpoint(pickups.checkpoint);
        sfx.playCheckpoint();
        music?.stinger('checkpoint');
        hud.showEvent('CHECKPOINT SYNCED');
        ctx.bus.emit('checkpoint', { index: checkpointIndex });
      }
      if (pRes.reachedExit) {
        interactables?.hidePrompt();
        handleExitReached();
        return;
      }
    }

    // Enemies
    let leakHeatRate = 0;
    if (enemies) {
      const eRes = enemies.update(simDt, simTime, player.position, player.velocity, player.collider);
      enemySlow = Number.isFinite(eRes.slowFactor) ? eRes.slowFactor : 1;
      leakHeatRate = eRes.leakHeatRate;
      if (eRes.stomped) {
        hitstopTimer = Math.max(hitstopTimer, 0.05);
        vfx.emitStomp(player.position);
        sfx.playStomp();
        if (eRes.bounceFromStomp) player.bounceFromStomp();
        hud.showEvent('FAULT CLEARED');
        ctx.bus.emit('enemy:kill', { type: 'bug' });
      }
      if (eRes.hit) {
        if (eRes.knockback) player.applyKnockback(eRes.knockback);
        heat.addHeat(8, save.upgrades.heatsink);
        hud.flashDamage(settings.reduceFlashing);
        sfx.playHurt();
        hud.showEvent('+8.0 °C BUG CONTACT', true);
      }
      if (eRes.bitflipped) {
        player.triggerBitflip(2.0);
        sfx.playBitflip();
        hud.showEvent('BITFLIP // CONTROLS INVERTED', true);
      }
    }

    // Kill plane -> <0.4s respawn with 150ms cut (no "You died" screen)
    if (player.position.y < currentLevel.killY && pickups) {
      deathCount++;
      telemetry.death('fall', checkpointIndex, levelTime);
      hud.playCut('');
      player.teleport(pickups.checkpoint, currentLevel.spawnYaw);
      interactables?.respawn?.();
      sfx.playHurt();
      music?.stinger('fail');
      hud.showEvent('RELOCATED TO CHECKPOINT');
      ctx.bus.emit('player:death', { cause: 'fall', checkpoint: checkpointIndex });
      ctx.bus.emit('player:respawn', {});
    }

    // Signature set-piece event director (FAN SURGE / BROWNOUT / THERMAL RUNAWAY)
    eventDirector?.update(simDt);

    // Proximity story beats placed by the level (docs/ENVIRONMENTAL_STORYTELLING.md); once per zone attempt
    const anchors = currentLevel.storyAnchors;
    if (anchors && anchors.length) {
      for (const an of anchors) {
        if (firedAnchors.has(an.id)) continue;
        const dx = player.position.x - an.position.x;
        const dy = player.position.y - an.position.y;
        const dz = player.position.z - an.position.z;
        if (dx * dx + dy * dy + dz * dz <= an.radius * an.radius) {
          firedAnchors.add(an.id);
          ctx.bus.emit('story:anchor', { id: an.id, zone: currentLevel.id });
        }
      }
    }

    // Mid- & late-zone story beats (ensures narrative advances even on a clean run)
    const progProj =
      (player.position.x - routeSpawn.x) * routeDir.x +
      (player.position.z - routeSpawn.z) * routeDir.z;
    const prog = progProj / routeLen;
    if (!storyMidFired && (prog >= 0.38 || levelTime >= 22)) {
      storyMidFired = true;
      ctx.bus.emit('story:mid', { zone: currentLevel.id });
    } else if (!storyLateFired && (prog >= 0.72 || levelTime >= 42)) {
      storyLateFired = true;
      ctx.bus.emit('story:late', { zone: currentLevel.id });
    }

    // Heat & Thermal Shutdown (<0.4s reboot with 150ms cut)
    heat.update(simDt, currentLevel.heatRate, {
      sprinting: lastPlayerStats.sprinting,
      dashing: lastPlayerStats.dashing,
      leakHeatRate,
      heatsink: save.upgrades.heatsink,
    });

    if (heat.temp > zonePeak) zonePeak = heat.temp;
    const isThrottledNow = heat.isThrottled;
    if (isThrottledNow && !wasThrottled) {
      wasThrottled = true;
      ctx.bus.emit('throttle:start', {});
    } else if (!isThrottledNow && wasThrottled) {
      wasThrottled = false;
      ctx.bus.emit('throttle:end', {});
    }

    heatEmitTimer += rawDt;
    if (heatEmitTimer >= 0.25) {
      heatEmitTimer = 0;
      ctx.bus.emit('heat', { temp: heat.temp, norm: clamp01((heat.temp - 45) / 55) });
    }

    if (heat.isShutdown) {
      deathCount++;
      telemetry.death('shutdown', checkpointIndex, levelTime);
      hud.playCut('THERMAL SHUTDOWN // REBOOT');
      sfx.playHurt();
      music?.stinger('fail');
      ctx.bus.emit('player:death', { cause: 'shutdown', checkpoint: checkpointIndex });
      retryCurrentLevel({ silentNarration: true });
      hud.showEvent('THERMAL SHUTDOWN · REBOOTED', true);
      ctx.bus.emit('player:respawn', {});
      return;
    }

    // Camera, dash blur, adaptive music, spatial listener, ambience, HUD & spatial brackets
    player.updateCamera(rawDt, simTime, true, accumulator / FIXED_DT);
    ctx.setDashBlur?.(clamp01(player.dashBlurRatio));

    const heatNorm = clamp01((heat.temp - 45) / 55);
    const throttleNorm = heat.temp >= 90 ? clamp01((heat.temp - 90) / 10) : 0;
    if (music) {
      music.setIntensity(heatNorm);
      music.setThrottle(throttleNorm);
    }
    sfx.updateAmbience(heat.temp, rawDt, true);
    if (hasUserGesture) {
      updateListener(ctx.camera, sfx.getContext() ?? undefined);
    }

    const curTokenStat = runTokenStats.get(levelIndex);
    hud.update({
      dt: rawDt,
      runTime,
      levelTime,
      bestTime: bestForLevel,
      tempC: heat.temp,
      throttled: pres.throttled,
      reduceFlashing: settings.reduceFlashing,
      tokensCollected: curTokenStat ? curTokenStat.collected : 0,
      tokensTotal: curTokenStat ? curTokenStat.total : 0,
      dashRatio: player.dashCooldownRatio,
    });

    if (pickups) {
      hud.updateSpatial(
        ctx.THREE,
        ctx.camera,
        player.position,
        currentLevel.exit.position,
        pickups.getActiveCoolerPositions(),
      );
    }

    // Presentation stutter when throttled (>= 90°C)
    if (pres.shouldRender || settings.reduceFlashing) {
      ctx.render();
    } else {
      ctx.noteHeldFrame?.();
    }
  });
}
