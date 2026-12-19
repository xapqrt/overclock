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
import { createTokens } from './tokens.js';
import { createPickups } from './pickups.js';
import { createEnemyManager } from './enemies/index.js';
import { createVFX } from './vfx.js';
import { createGhost } from './ghost.js';
import { loadSave, writeSave, recordBestTime, loadGhost, saveGhost } from './upgrades.js';
import { loadSettings, saveSettings } from './settings.js';
import { injectUIStyles } from '../ui/styles.js';
import { createHUD } from '../ui/hud.js';
import { createUpgradeScreen } from '../ui/upgrades.js';
import { createScreens } from '../ui/screens.js';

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
  const vfx = createVFX(ctx);
  const hud = createHUD(ctx.ui);
  const upgradeScreen = createUpgradeScreen(ctx.ui);
  const screens = createScreens(ctx.ui);

  let save = loadSave();
  let settings = loadSettings();
  if (settings.quality !== 'auto') ctx.setQuality(settings.quality);
  player.applySettings(settings);

  /** @type {'loading'|'title'|'playing'|'paused'|'upgrade'|'transitioning'|'share'} */
  let state = 'loading';
  let suppressPauseOnUnlock = false;

  let levelIndex = 0;
  /** @type {import('../core/contracts.js').LevelHandle | null} */
  let currentLevel = null;
  /** @type {ReturnType<typeof createTokens> | null} */
  let tokens = null;
  /** @type {ReturnType<typeof createPickups> | null} */
  let pickups = null;
  /** @type {ReturnType<typeof createEnemyManager> | null} */
  let enemies = null;
  /** @type {ReturnType<typeof createGhost> | null} */
  let ghost = null;
  /** @type {ReturnType<typeof createSpatialSource> | null} */
  let fanAudio = null;
  /** @type {ReturnType<typeof createViewmodel> | null} */
  let viewmodel = null;

  let levelTime = 0;
  let runTime = 0;
  let simTime = 0;
  let accumulator = 0;
  let hitstopTimer = 0;
  let spendableTokens = 0;
  let ghostSampleTimer = 0;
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

  function handleUserGesture() {
    const first = !hasUserGesture;
    hasUserGesture = true;
    sfx.unlock();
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
    if (settings.quality !== 'auto') ctx.setQuality(settings.quality);
    player.applySettings(settings);
  }

  function disposeLevelEntities() {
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
    currentLevel = await def.build(ctx);
    screens.updateLoading(`BUILDING ${def.title}`, 0.72);

    await waitForLoadingManager(1500);
    screens.updateLoading(`${def.title} READY`, 1);

    tokens = createTokens(ctx, currentLevel.tokens);
    pickups = createPickups(ctx, currentLevel);
    enemies = createEnemyManager(ctx, currentLevel.enemySpawns, getSpatialBus);
    ghost = createGhost(ctx, loadGhost(currentLevel.id));
    ensureFanSpatialAudio();

    runTokenStats.set(levelIndex, { collected: 0, total: tokens.total });

    heat.resetLevel();
    hud.resetScope();
    ctx.setDashBlur?.(0);
    player.setUpgrades(save.upgrades);
    player.applySettings(settings);
    player.teleport(currentLevel.spawn, currentLevel.spawnYaw);
    viewmodel = createViewmodel(ctx);

    levelTime = 0;
    simTime = 0;
    accumulator = 0;
    hitstopTimer = 0;
    ghostSampleTimer = 0;
    currentGhostSamples = [];
    ctx.world.timestep = FIXED_DT;

    screens.hideLoading();
    if (state === 'loading') state = prevState;
  }

  function startPlayingCurrentLevel() {
    state = 'playing';
    suppressPauseOnUnlock = false;
    ctx.scene.userData.renderCtrl?.resetCinematics?.();
    input.clearQueues();
    input.requestLock();
    hud.setVisible(true);
    if (currentLevel) {
      hud.showIntro(levelIndex, currentLevel.title, currentLevel.heatRate);
      ensureMusicStarted(currentLevel.id);
      ensureFanSpatialAudio();
    }
  }

  function retryCurrentLevel() {
    if (!currentLevel) return;
    const prevStat = runTokenStats.get(levelIndex);
    if (prevStat) {
      spendableTokens = Math.max(0, spendableTokens - prevStat.collected);
    }
    runTokenStats.set(levelIndex, { collected: 0, total: tokens?.total ?? 0 });
    tokens?.reset();
    pickups?.reset();
    enemies?.reset();
    ghost?.dispose();
    ghost = createGhost(ctx, loadGhost(currentLevel.id));
    heat.resetLevel();
    hud.resetScope();
    ctx.setDashBlur?.(0);
    player.setUpgrades(save.upgrades);
    player.teleport(currentLevel.spawn, currentLevel.spawnYaw);
    levelTime = 0;
    accumulator = 0;
    hitstopTimer = 0;
    ghostSampleTimer = 0;
    currentGhostSamples = [];
    startPlayingCurrentLevel();
  }

  async function startFromLevel(idx) {
    screens.hide();
    upgradeScreen.hide();
    runTime = 0;
    spendableTokens = 0;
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
    input.clearQueues();
    hud.setVisible(false);
    ctx.setDashBlur?.(0);
    sfx.updateAmbience(heat.temp, 0.016, false);
    music?.stop();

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
    suppressPauseOnUnlock = false;
    input.clearQueues();
    input.requestLock();
    hud.setVisible(true);
    if (currentLevel) {
      ensureMusicStarted(currentLevel.id);
    }
  }

  async function openTitleScreen() {
    upgradeScreen.hide();
    screens.hide();
    suppressPauseOnUnlock = input.isLocked;
    input.exitLock();
    hud.setVisible(false);
    ctx.setHeat(0);
    ctx.setThrottle(0);
    ctx.setDashBlur?.(0);
    sfx.updateAmbience(45, 0.016, false);

    // Load Board City for live background drift
    const boardIdx = LEVELS.findIndex((l) => l.id === 'board');
    const previewIdx = boardIdx >= 0 ? boardIdx : 0;
    if (!currentLevel || levelIndex !== previewIdx) {
      await loadLevel(previewIdx);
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
        save = {
          bestTimes: {},
          upgrades: { heatsink: false, dash: false, tripleJump: false },
        };
        writeSave(save);
        player.setUpgrades(save.upgrades);
      },
    });
  }

  async function handleExitReached() {
    if (!currentLevel || !tokens) return;
    const clearTime = levelTime;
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
    sfx.updateAmbience(heat.temp, 0.016, false);
    ctx.setThrottle(0);
    ctx.setDashBlur?.(0);

    if (currentLevel.id === 'finale') {
      state = 'transitioning';
      music?.stinger('reveal');
      try {
        await currentLevel.reveal?.();
      } catch {
        // Proceed even if reveal throws
      }
      state = 'share';
      music?.setIntensity(0.2);
      music?.setThrottle(0);
      const totals = getRunTokenTotals();
      screens.showShareCard({
        totalSeconds: runTime,
        peakTemp: heat.peakTemp,
        tokensCollected: totals.collected,
        tokensTotal: totals.total,
        splits: runSplits,
        onRestartRun: () => startFromLevel(0),
        onRetryLevel: () => retryCurrentLevel(),
        onTitle: () => openTitleScreen(),
      });
      return;
    }

    state = 'upgrade';
    music?.setIntensity(0.15);
    music?.setThrottle(0);
    const hasNextLevel = levelIndex + 1 < LEVELS.length;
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
        sfx.playCheckpoint();
        music?.stinger('checkpoint');
        return true;
      },
      onContinue: async () => {
        if (hasNextLevel) {
          await loadLevel(levelIndex + 1);
          startPlayingCurrentLevel();
        } else {
          await startFromLevel(0);
        }
      },
      onReplay: () => {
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
    const rawDt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (!currentLevel || state === 'loading') return;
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

    if (state !== 'playing') {
      ctx.render();
      return;
    }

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
    viewmodel?.update(rawDt, player);

    const bestForLevel = save.bestTimes[currentLevel.id];

    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      player.updateCamera(rawDt, simTime, true);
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
      if (pres.shouldRender) ctx.render();
      return;
    }

    simTime += simDt;
    currentLevel.update(simDt, simTime);

    // Fixed-timestep physics (1/60 with accumulator)
    accumulator = Math.min(accumulator + simDt, FIXED_DT * 4);
    let enemySlow = 1;
    while (accumulator >= FIXED_DT) {
      player.prePhysicsStep();
      ctx.world.step();
      lastPlayerStats = player.fixedUpdate(FIXED_DT, { slowFactor: enemySlow });
      if (lastPlayerStats.hitstop > 0) {
        hitstopTimer = Math.max(hitstopTimer, lastPlayerStats.hitstop);
      }
      if (lastPlayerStats.dashStarted) vfx.emitDash(player.position);
      if (lastPlayerStats.landedDust) vfx.emitLandingDust(player.position);
      if (lastPlayerStats.poundLanded) vfx.emitPound(player.position);
      accumulator -= FIXED_DT;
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
      }
    }

    // Coolers, checkpoints, exit
    if (pickups) {
      const pRes = pickups.update(simDt, simTime, player.position);
      if (pRes.cooled) {
        heat.addHeat(-15);
        sfx.playCooler();
        hud.showEvent('COOLANT -15.0 °C');
      }
      if (pRes.newCheckpoint) {
        sfx.playCheckpoint();
        music?.stinger('checkpoint');
        hud.showEvent('CHECKPOINT SYNCED');
      }
      if (pRes.reachedExit) {
        handleExitReached();
        return;
      }
    }

    // Enemies
    let leakHeatRate = 0;
    if (enemies) {
      const eRes = enemies.update(simDt, simTime, player.position, player.velocity, player.collider);
      enemySlow = eRes.slowFactor;
      leakHeatRate = eRes.leakHeatRate;
      if (eRes.stomped) {
        hitstopTimer = Math.max(hitstopTimer, 0.05);
        vfx.emitStomp(player.position);
        sfx.playStomp();
        if (eRes.bounceFromStomp) player.bounceFromStomp();
        hud.showEvent('FAULT CLEARED');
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
      hud.playCut('');
      player.teleport(pickups.checkpoint, currentLevel.spawnYaw);
      sfx.playHurt();
      music?.stinger('fail');
      hud.showEvent('RELOCATED TO CHECKPOINT');
    }

    // Heat & Thermal Shutdown (<0.4s reboot with 150ms cut)
    heat.update(simDt, currentLevel.heatRate, {
      sprinting: lastPlayerStats.sprinting,
      dashing: lastPlayerStats.dashing,
      leakHeatRate,
      heatsink: save.upgrades.heatsink,
    });

    if (heat.isShutdown) {
      hud.playCut('THERMAL SHUTDOWN // REBOOT');
      sfx.playHurt();
      music?.stinger('fail');
      retryCurrentLevel();
      hud.showEvent('THERMAL SHUTDOWN · REBOOTED', true);
      return;
    }

    // Camera, dash blur, adaptive music, spatial listener, ambience, HUD & spatial brackets
    player.updateCamera(rawDt, simTime, true);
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
    if (pres.shouldRender) {
      ctx.render();
    }
  });
}
