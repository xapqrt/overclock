/**
 * Left-aligned datasheet menus:
 * - Title (START RUN, LEVEL SELECT, SETTINGS, CREDITS) with keyboard + mouse navigation
 * - Level Select
 * - Settings (sensitivity, invert Y, FOV 70-100, quality, screen shake, reduce flashing, audio, reset save)
 * - Credits
 * - Pause Menu
 * - Finale Share Card (16:9 datasheet test report)
 */
import { formatTimeMs, formatDeltaMs } from './styles.js';

/**
 * @param {HTMLElement} uiRoot
 */
import { ACTIONS, getBindings, setBinding, resetBindings, keyLabel } from '../game/bindings.js';

// Review D, 8: menus show and accept whatever key restart is bound to, not a hard-coded R
const restartCodes = () => getBindings().restart || ['KeyR'];
const restartLabel = () => `[${keyLabel(restartCodes()[0])}]`;
import { loadDucks } from '../game/ducks.js';

/** Title-screen control line, built from the live key bindings. */
function controlsLine() {
  const b = getBindings();
  const k = (a) => keyLabel(b[a]?.[0]);
  const move = ['forward', 'left', 'back', 'right'].map(k).join('');
  return `${move}&nbsp;MOVE · ${k('jump')}&nbsp;JUMP / WALL-KICK · ${k('dash')}&nbsp;DASH · ${k('pound')}&nbsp;POUND · ${k('interact')}&nbsp;USE · ${k('restart')}&nbsp;RESTART`;
}

export function createScreens(uiRoot) {
  const overlay = document.createElement('div');
  overlay.className = 'oc-menu-layer';
  uiRoot.appendChild(overlay);

  const loadingEl = document.createElement('div');
  loadingEl.className = 'oc-loading';
  loadingEl.innerHTML = `
    <div class="oc-loading-box">
      <div class="oc-loading-head">
        <span class="oc-loading-title">LOADING HARDWARE</span>
        <span class="oc-loading-pct" data-load-pct>0%</span>
      </div>
      <div class="oc-loading-track"><div class="oc-loading-fill" data-load-fill></div></div>
      <div class="oc-loading-asset" data-load-asset>INITIALIZING PIPELINE</div>
      <div class="oc-loading-tip" data-load-tip></div>
    </div>
  `;
  uiRoot.appendChild(loadingEl);
  const elLoadPct = loadingEl.querySelector('[data-load-pct]');
  const elLoadFill = loadingEl.querySelector('[data-load-fill]');
  const elLoadAsset = loadingEl.querySelector('[data-load-asset]');
  const elLoadTip = loadingEl.querySelector('[data-load-tip]');
  // Loading tips: half controls, half the world. No spoilers past what the first zone tells you.
  const LOAD_TIPS = [
    'Holt left voice memos on the board. Press E near an amber record to play one.',
    'Press E at a charged capacitor bank to dump heat into it. Each bank works once.',
    'Pound onto a launch sled to throw yourself further than any jump.',
    'Pound just before you land and you bounce higher than a normal jump.',
    'Coolers sit off the fastest line on purpose. Decide if the detour is worth it.',
    'Backspace skips a subtitle line. V turns the voices on or off.',
    'WATCHDOG is not your enemy. It protects the building, and it only counts degrees.',
    'Six drones went in before you. Their asset tags are still in there.',
    'Job 1142 is still running. Someone asked for it not to be cancelled.',
    'Finish a zone and your best run comes back as a ghost you can race.',
  ];
  let tipIdx = Math.floor(Math.random() * LOAD_TIPS.length);

  /** @type {(() => void) | null} */
  let keyCleanup = null;

  function clearKeyHandler() {
    if (keyCleanup) {
      keyCleanup();
      keyCleanup = null;
    }
  }

  /**
   * Bind Up/Down/W/S + Enter/Space + optional Left/Right/Esc for left-aligned menu lists.
   */
  let pauseRoot = false; // true only while the pause menu's main list is showing (review round A, finding 4)
  function bindListNavigation(items, { onBack, onAdjust, onRestartKey } = {}) {
    clearKeyHandler();
    pauseRoot = false;
    let idx = 0;

    function applySelection() {
      items.forEach((el, i) => el.classList.toggle('selected', i === idx));
      items[idx]?.scrollIntoView?.({ block: 'nearest' });
    }
    applySelection();

    items.forEach((el, i) => {
      el.addEventListener('mouseenter', () => {
        idx = i;
        applySelection();
      });
    });

    function onKeyDown(e) {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        idx = (idx + 1) % items.length;
        applySelection();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        idx = (idx - 1 + items.length) % items.length;
        applySelection();
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        if (onAdjust) {
          e.preventDefault();
          onAdjust(idx, -1);
        }
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        if (onAdjust) {
          e.preventDefault();
          onAdjust(idx, 1);
        }
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        // Review C, 6: a held Enter must not fire the row again and again (it downloaded the frame repeatedly)
        if (e.repeat) return;
        items[idx]?.click();
      } else if (restartCodes().includes(e.code) && onRestartKey) {
        e.preventDefault();
        if (e.repeat) return;
        onRestartKey();
      } else if (e.code === 'Escape' && onBack) {
        e.preventDefault();
        if (e.repeat) return; // review D, 6
        onBack();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    const stopPad = startMenuGamepad(onKeyDown);
    keyCleanup = () => {
      window.removeEventListener('keydown', onKeyDown);
      stopPad();
    };
  }

  // Gamepad menu navigation: d-pad / left stick move, A confirms, B goes back.
  // Buttons held when the menu opens are ignored until released, so the press
  // that opened a menu can't also pick its first item.
  function startMenuGamepad(onKeyDown) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return () => {};
    const MAP = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight', 0: 'Enter', 1: 'Escape' };
    let prev = null;
    let stickDir = 0;
    let stickNext = 0;
    let stickLocked = true;
    let raf = 0;
    const fire = (code) => onKeyDown({ code, preventDefault() {} });
    function pad() {
      for (const p of navigator.getGamepads() || []) if (p && p.connected && p.mapping === 'standard') return p;
      return null;
    }
    function tick(now) {
      raf = requestAnimationFrame(tick);
      const gp = pad();
      if (!gp) {
        prev = null;
        return;
      }
      const pressed = gp.buttons.map((b) => b.pressed);
      if (prev) {
        for (const k of Object.keys(MAP)) if (pressed[k] && !prev[k]) fire(MAP[k]);
      }
      prev = pressed;
      const y = gp.axes[1] || 0;
      const x = gp.axes[0] || 0;
      const dir = Math.abs(y) > 0.55 ? (y > 0 ? 2 : 1) : Math.abs(x) > 0.55 ? (x > 0 ? 4 : 3) : 0;
      // A stick already held when the menu opened (running into the exit, pausing mid-run) must return to
      // neutral before it can move the selection (review B, 2)
      if (stickLocked) {
        if (dir === 0) stickLocked = false;
        return;
      }
      if (dir !== stickDir) {
        stickDir = dir;
        stickNext = now;
      }
      if (dir && now >= stickNext) {
        fire(['', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][dir]);
        stickNext = now + (stickNext === now ? 380 : 140);
      }
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }

  /** Set by game.js so the settings list can show the mixer: { getVolumes(), setVolumes(partial), playUi?(kind) }. */
  let audioApi = null;
  function setAudioApi(api) {
    audioApi = api;
  }

  /** One settings list for the title and pause menus (←/→ or click steps a value). */
  function buildSettingsRows({ settings, muted, onToggleMute, onResetSave, includeReset, openControls = null }) {
    const shakeLevels = [0, 0.5, 1];
    const shakeName = () => (!settings.screenShake ? 'OFF' : (settings.shakeIntensity ?? 1) < 0.75 ? 'LOW' : 'FULL');
    const volRow = (key, label) => ({
      key: `vol-${key}`,
      label,
      val: () => `${Math.round((audioApi?.getVolumes?.()[key] ?? 1) * 100)}%`,
      step: (d, how) => {
        const v = audioApi?.getVolumes?.()[key] ?? 1;
        let n = Math.round((v + (d < 0 ? -0.1 : 0.1)) * 10) / 10;
        if (how === 'press') {
          if (n > 1.001) n = 0; // clicking past 100 % wraps to 0 (mouse users step one way)
        } else {
          n = Math.max(0, Math.min(1, n)); // ←/→ stop at the ends (review F, 5: → at 100 % jumped to 0 %)
        }
        audioApi?.setVolumes?.({ [key]: n });
      },
    });
    const rows = [
      { key: 'sens', label: 'MOUSE SENSITIVITY', val: () => settings.sensitivity.toFixed(1), step: (d) => { settings.sensitivity = Math.round(Math.max(0.3, Math.min(2.5, settings.sensitivity + d * 0.1)) * 10) / 10; } },
      { key: 'invertY', label: 'INVERT Y', val: () => (settings.invertY ? 'ON' : 'OFF'), step: () => { settings.invertY = !settings.invertY; } },
      { key: 'fov', label: 'FOV', val: () => `${settings.fov}°`, step: (d) => { settings.fov = Math.max(70, Math.min(100, settings.fov + d * 5)); } },
      { key: 'quality', label: 'QUALITY', val: () => settings.quality.toUpperCase(), step: (d) => {
        // auto → low → high → auto (review F, 10: AUTO could never be chosen again)
        const order = ['auto', 'low', 'high'];
        const i = Math.max(0, order.indexOf(settings.quality));
        settings.quality = order[(i + (d < 0 ? 2 : 1)) % 3];
      } },
      { key: 'shake', label: 'SCREEN SHAKE', val: shakeName, step: (d) => {
        const cur = !settings.screenShake ? 0 : (settings.shakeIntensity ?? 1) < 0.75 ? 1 : 2;
        const next = (cur + (d < 0 ? 2 : 1)) % 3;
        settings.screenShake = next > 0;
        settings.shakeIntensity = shakeLevels[next] || 0.5;
      } },
      { key: 'dash', label: 'DASH', val: () => (settings.dashStyle === 'crisp' ? 'CRISP' : 'LONG SKID'), step: () => { settings.dashStyle = settings.dashStyle === 'crisp' ? 'long' : 'crisp'; } },
      { key: 'bob', label: 'CAMERA BOB', val: () => (settings.cameraBob === false ? 'OFF' : 'ON'), step: () => { settings.cameraBob = settings.cameraBob === false; } },
      { key: 'narrator', label: 'NARRATOR', val: () => ({ full: 'FULL', story: 'STORY', off: 'OFF' })[settings.narrator || 'full'], step: () => {
        const order = ['full', 'story', 'off'];
        settings.narrator = order[(order.indexOf(settings.narrator || 'full') + 1) % order.length];
      } },
      { key: 'subSize', label: 'SUBTITLE SIZE', val: () => ({ s: 'SMALL', m: 'MEDIUM', l: 'LARGE' })[settings.subtitleSize || 'm'], step: (d) => {
        const order = ['s', 'm', 'l'];
        const i = order.indexOf(settings.subtitleSize || 'm');
        settings.subtitleSize = order[(i + (d < 0 ? 2 : 1)) % 3];
      } },
      { key: 'subBg', label: 'SUBTITLE BACKING', val: () => (settings.subtitleBacking ? 'ON' : 'OFF'), step: () => { settings.subtitleBacking = !settings.subtitleBacking; } },
      { key: 'flash', label: 'REDUCE FLASHING', val: () => (settings.reduceFlashing ? 'ON' : 'OFF'), step: () => { settings.reduceFlashing = !settings.reduceFlashing; } },
      { key: 'audio', label: 'AUDIO', val: () => (muted() ? 'OFF' : 'ON'), step: () => { onToggleMute(); } },
    ];
    if (openControls) rows.splice(2, 0, { key: 'controls', label: 'CONTROLS', val: () => 'KEYS', step: () => openControls() });
    if (audioApi) {
      rows.push(volRow('master', 'MASTER VOLUME'), volRow('music', 'MUSIC'), volRow('sfx', 'EFFECTS'), volRow('ambience', 'AMBIENCE'), volRow('ui', 'INTERFACE'), volRow('voice', 'VOICES'));
    }
    if (includeReset) {
      // Review B, 4: two presses within 3 s, and only a press (click / Enter / A), never ←/→
      let armedUntil = 0;
      let done = false;
      rows.push({
        key: 'reset',
        label: 'RESET SAVE DATA',
        val: () => (done ? 'CLEARED' : performance.now() < armedUntil ? 'PRESS AGAIN' : 'CLR'),
        step: (_d, how) => {
          if (how !== 'press') return;
          if (performance.now() < armedUntil) {
            armedUntil = 0;
            done = true;
            onResetSave?.();
          } else {
            done = false;
            armedUntil = performance.now() + 3000;
          }
        },
      });
    }
    return rows;
  }

  /** CONTROLS: rebind keyboard actions. Click an action, press a key (Esc cancels). Saved immediately. */
  function renderControls(backFn) {
    let waiting = -1;
    const draw = () => {
      const b = getBindings();
      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">INPUT MAP // KEYBOARD · GAMEPAD: STANDARD LAYOUT</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">CONTROLS</h1>
          <div class="oc-menu-list">
            ${ACTIONS.map((a, i) => `<button class="oc-menu-item" data-idx="${i}"><span>${a.label}</span><span class="oc-item-meta">${waiting === i ? 'PRESS A KEY' : [...new Set(b[a.id].map(keyLabel))].join(' / ')}</span></button>`).join('')}
            <button class="oc-menu-item" data-reset><span>RESET TO DEFAULTS</span><span class="oc-item-meta">DEF</span></button>
            <button class="oc-menu-item" data-back><span>BACK</span><span class="oc-item-meta">[ESC]</span></button>
          </div>
          <p class="oc-menu-subtitle" style="margin-top:16px">GAMEPAD: A JUMP · X / RB DASH · B POUND · LT SPRINT · START PAUSE · BACK RESTART</p>
        </div>`;
      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      ACTIONS.forEach((a, i) => items[i].addEventListener('click', () => { waiting = i; draw(); }));
      items[ACTIONS.length].addEventListener('click', () => { resetBindings(); waiting = -1; draw(); });
      items[ACTIONS.length + 1].addEventListener('click', backFn);
      bindListNavigation(items, { onBack: () => { if (waiting < 0) backFn(); } });
      const sel = waiting >= 0 ? waiting : 0;
      items[sel]?.focus?.();
    };
    const onKey = (e) => {
      if (waiting < 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== 'Escape') setBinding(ACTIONS[waiting].id, e.code);
      waiting = -1;
      draw();
    };
    window.addEventListener('keydown', onKey, true);
    const prevBack = backFn;
    backFn = () => { window.removeEventListener('keydown', onKey, true); prevBack(); };
    draw();
  }

  function showTitle({ levels, save, settings, muted, onStartRun, onStartLevel, onUpdateSettings, onToggleMute, onResetSave }) {
    function renderMain() {
      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">REV 0.1 // SILICON THERMAL DIAGNOSTIC</div>
          <h1 class="oc-menu-title">OVERCLOCK</h1>
          <p class="oc-menu-subtitle oc-title-lines">
            <span>REPAIR DRONE D-07 · REACH THE SILICON DIE BEFORE 100.0&nbsp;°C</span>
            ${loadDucks().size ? `<span class="oc-keys" style="color:#F6C836">RUBBER DUCKS ${loadDucks().size}/3${loadDucks().size === 3 ? ' · ALL FOUND' : ''}</span>` : ''}
            <span class="oc-keys">${controlsLine()}</span>
            <span class="oc-keys">P&nbsp;PHOTO · V&nbsp;VOICE · ESC&nbsp;PAUSE · GAMEPAD&nbsp;SUPPORTED</span>
          </p>
          <div class="oc-menu-list">
            <button class="oc-menu-item" data-act="start"><span>START RUN</span><span class="oc-item-meta">01</span></button>
            <button class="oc-menu-item" data-act="levels"><span>LEVEL SELECT</span><span class="oc-item-meta">${String(levels.length).padStart(2, '0')}</span></button>
            <button class="oc-menu-item" data-act="settings"><span>SETTINGS</span><span class="oc-item-meta">CFG</span></button>
            <button class="oc-menu-item" data-act="credits"><span>CREDITS</span><span class="oc-item-meta">DOC</span></button>
          </div>
        </div>
      `;

      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      items[0].addEventListener('click', () => {
        hide();
        onStartRun();
      });
      items[1].addEventListener('click', () => renderLevelSelect(renderMain));
      items[2].addEventListener('click', () => renderSettings(renderMain));
      items[3].addEventListener('click', () => renderCredits(renderMain));

      bindListNavigation(items);
    }

    function renderLevelSelect(backFn) {
      const ducks = loadDucks();
      let memos = [];
      try {
        memos = JSON.parse(localStorage.getItem('overclock_memos_v1') || '[]');
      } catch {
        memos = [];
      }
      const MEMOS_PER_ZONE = { intake: 1, board: 2, finale: 1 };
      const levelRows = levels.map((lvl, i) => {
        const pb = save.bestTimes[lvl.id];
        // Round 18: what you've found per zone (only once you've found something, so the secrets stay secret)
        const heard = Array.isArray(memos) ? memos.filter((m) => typeof m === 'string' && m.startsWith(`${lvl.id}.`)).length : 0;
        const extras = [
          heard ? `MEMO ${heard}/${MEMOS_PER_ZONE[lvl.id] ?? heard}` : '',
          ducks.has(lvl.id) ? 'DUCK' : '',
        ].filter(Boolean).join(' · ');
        const pbStr = (typeof pb === 'number' ? `PB ${formatTimeMs(pb)}` : '--:--.---') + (extras ? ` · ${extras}` : '');
        return `<button class="oc-menu-item" data-lvl="${i}"><span>${String(i + 1).padStart(2, '0')} // ${lvl.title}</span><span class="oc-item-meta">${pbStr}</span></button>`;
      }).join('');

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">SECTOR DIRECTORY</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">LEVEL SELECT</h1>
          <div class="oc-menu-list" style="align-items:stretch;width:min(560px,calc(100vw - 96px))">
            ${levelRows}
            <button class="oc-menu-item" data-back><span>BACK</span><span class="oc-item-meta">[ESC]</span></button>
          </div>
        </div>
      `;

      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      levels.forEach((_, i) => {
        items[i].addEventListener('click', () => {
          hide();
          onStartLevel(i);
        });
      });
      items[items.length - 1].addEventListener('click', backFn);
      bindListNavigation(items, { onBack: backFn });
    }

    function renderSettings(backFn) {
      const rows = buildSettingsRows({ settings, muted, onToggleMute, onResetSave, includeReset: true, openControls: () => renderControls(() => renderSettings(backFn)) });

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">BIOS CONFIGURATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:14px">SETTINGS</h1>
          <div class="oc-menu-list dense">
            ${rows.map((r, i) => `<button class="oc-menu-item" data-idx="${i}"><span>${r.label}</span><span class="oc-item-meta">${r.val()}</span></button>`).join('')}
            <button class="oc-menu-item" data-back><span>BACK</span><span class="oc-item-meta">[ESC]</span></button>
          </div>
        </div>
      `;

      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      const refreshMeta = (i) => {
        const meta = items[i]?.querySelector('.oc-item-meta');
        if (meta && rows[i]) meta.textContent = rows[i].val();
      };

      rows.forEach((r, i) => {
        items[i].addEventListener('click', () => {
          r.step(1, 'press');
          onUpdateSettings(settings);
          refreshMeta(i);
          // Review C, 12: the PRESS AGAIN label runs out after 3 s, so redraw it then
          if (r.key === 'reset') setTimeout(() => items[i].isConnected && refreshMeta(i), 3100);
        });
      });
      items[items.length - 1].addEventListener('click', backFn);

      bindListNavigation(items, {
        onBack: backFn,
        onAdjust: (idx, dir) => {
          if (rows[idx]) {
            rows[idx].step(dir);
            onUpdateSettings(settings);
            refreshMeta(idx);
          }
        },
      });
    }

    function renderCredits(backFn) {
      overlay.innerHTML = `
        <div class="oc-menu-col wide">
          <div class="oc-label oc-spec-kicker">HARDWARE SPECIFICATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:12px">CREDITS &amp; TELEMETRY</h1>
          <table class="oc-credits">
            <tr><td>GAME</td><td>OVERCLOCK · FIRST-PERSON THERMAL PLATFORMER · DESIGN, CODE, ART, SOUND: XAPQRT</td></tr>
            <tr><td>RENDERER</td><td>THREE.JS r187 (WEBGPU / TSL, MIT) · TRAA, GTAO, BLOOM, DOF NODES (MIT)</td></tr>
            <tr><td>PHYSICS</td><td>RAPIER 0.21 (APACHE-2.0)</td></tr>
            <tr><td>TEXTURES</td><td>POLY HAVEN METAL PLATE, METAL PLATE 02, BRUSHED CONCRETE, RUSTY METAL 04 (CC0) · ALL OTHER MAPS PROCEDURAL</td></tr>
            <tr><td>AUDIO</td><td>WEB AUDIO SYNTHESIS · GENERATIVE SCORE (ORIGINAL)</td></tr>
            <tr><td>TYPE</td><td>IBM PLEX MONO © IBM CORP. · BARLOW CONDENSED © THE BARLOW PROJECT AUTHORS (SIL OFL 1.1)</td></tr>
            <tr><td>REFERENCE</td><td>EDGE CHROMATIC ABERRATION AFTER EKTOGAMAT/THREEJS-CONFERENCE (MIT)</td></tr>
          </table>
          <div class="oc-menu-list">
            <button class="oc-menu-item" data-back><span>BACK</span><span class="oc-item-meta">[ESC]</span></button>
          </div>
        </div>
      `;
      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      items[0].addEventListener('click', backFn);
      bindListNavigation(items, { onBack: backFn });
    }

    renderMain();
    overlay.classList.add('open');
  }

  function showPause({ levelTitle, settings, muted, onResume, onRestartLevel, onUpdateSettings, onToggleMute, onTitle }) {
    function renderPauseMain() {
      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">EXECUTION HALTED // ${levelTitle}</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">PAUSED</h1>
          <div class="oc-menu-list">
            <button class="oc-menu-item"><span>RESUME</span><span class="oc-item-meta">[ESC]</span></button>
            <button class="oc-menu-item"><span>RESTART SECTOR</span><span class="oc-item-meta">${restartLabel()}</span></button>
            <button class="oc-menu-item"><span>SETTINGS</span><span class="oc-item-meta">CFG</span></button>
            <button class="oc-menu-item"><span>EXIT TO TITLE</span><span class="oc-item-meta">MENU</span></button>
          </div>
        </div>
      `;

      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      items[0].addEventListener('click', () => {
        hide();
        onResume();
      });
      items[1].addEventListener('click', () => {
        hide();
        onRestartLevel();
      });
      items[2].addEventListener('click', () => renderPauseSettings(renderPauseMain));
      items[3].addEventListener('click', () => {
        hide();
        onTitle();
      });
      bindListNavigation(items, {
        onBack: () => {
          hide();
          onResume();
        },
        onRestartKey: () => {
          hide();
          onRestartLevel();
        },
      });
      pauseRoot = true;
    }

    function renderPauseSettings(backFn) {
      const rows = buildSettingsRows({ settings, muted, onToggleMute, includeReset: false, openControls: () => renderControls(() => renderPauseSettings(backFn)) });

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">RUNTIME CONFIGURATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:14px">SETTINGS</h1>
          <div class="oc-menu-list dense">
            ${rows.map((r, i) => `<button class="oc-menu-item" data-idx="${i}"><span>${r.label}</span><span class="oc-item-meta">${r.val()}</span></button>`).join('')}
            <button class="oc-menu-item" data-back><span>BACK</span><span class="oc-item-meta">[ESC]</span></button>
          </div>
        </div>
      `;

      const items = [...overlay.querySelectorAll('.oc-menu-item')];
      const refreshMeta = (i) => {
        const meta = items[i]?.querySelector('.oc-item-meta');
        if (meta && rows[i]) meta.textContent = rows[i].val();
      };
      rows.forEach((r, i) => {
        items[i].addEventListener('click', () => {
          r.step(1, 'press');
          onUpdateSettings(settings);
          refreshMeta(i);
        });
      });
      items[items.length - 1].addEventListener('click', backFn);
      bindListNavigation(items, {
        onBack: backFn,
        onAdjust: (idx, dir) => {
          if (rows[idx]) {
            rows[idx].step(dir);
            onUpdateSettings(settings);
            refreshMeta(idx);
          }
        },
      });
    }

    renderPauseMain();
    overlay.classList.add('open');
  }

  function showShareCard({ totalSeconds, peakTemp, tokensCollected, tokensTotal, deaths = 0, splits = [], frameUrl = '', costStr: costIn, onRestartRun, onRetryLevel, onTitle }) {
    const timeStr = formatTimeMs(totalSeconds);
    // same figure as the reveal stamp (game.js passes it); fallback keeps old callers working
    const costStr = costIn ?? (0.047 + totalSeconds * 0.00042).toFixed(3);
    const peakStr = `${peakTemp.toFixed(1)} °C`;
    const tokStr = `${String(tokensCollected).padStart(2, '0')}/${String(tokensTotal).padStart(2, '0')}`;
    const tokRatio = tokensTotal > 0 ? tokensCollected / tokensTotal : 0;
    let grade = 'B';
    if (deaths === 0 && tokRatio >= 0.85 && totalSeconds <= 150) grade = 'S+';
    else if (deaths <= 1 && tokRatio >= 0.65 && totalSeconds <= 210) grade = 'S';
    else if (deaths <= 3 && tokRatio >= 0.4) grade = 'A';
    const ducks = loadDucks().size;
    const reportText = `FRAME RENDERED · GRADE ${grade} · T ${timeStr} · COST $${costStr} · PEAK ${peakStr} · TOKENS ${tokStr} · RETRIES ${deaths}${ducks ? ` · DUCKS ${ducks}/3` : ''}`;

    const splitsRows = splits.length > 0
      ? `
        <table class="oc-bom-table" style="margin:10px 0 12px 0">
          <thead>
            <tr>
              <th>SECTOR</th>
              <th>SPLIT</th>
              <th>BEST</th>
              <th style="text-align:right">DELTA</th>
            </tr>
          </thead>
          <tbody>
            ${splits.map((sp) => {
              const hasPrev = typeof sp.prevBest === 'number' && Number.isFinite(sp.prevBest);
              const delta = hasPrev ? sp.time - sp.prevBest : 0;
              const cls = delta <= 0 ? 'oc-delta-good' : 'oc-delta-bad';
              const deltaStr = hasPrev ? formatDeltaMs(delta) : 'NEW PB';
              const bestStr = formatTimeMs(sp.best);
              return `
                <tr>
                  <td>${sp.title}</td>
                  <td>${formatTimeMs(sp.time)}</td>
                  <td style="color:var(--ink-dim)">${bestStr}</td>
                  <td style="text-align:right" class="${cls}">${deltaStr}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `
      : '';

    overlay.innerHTML = `
      <div class="oc-menu-col wide">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:16px">
          <div>
            <div class="oc-label oc-spec-kicker">BENCHMARK TEST REPORT // FRAME COMPLETE</div>
            <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:6px">FRAME RENDERED</h1>
          </div>
          <div style="text-align:right">
            <div class="oc-label oc-kv-k">GRADE</div>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:44px;font-weight:600;line-height:0.9;color:${grade.startsWith('S') ? 'var(--gold)' : 'var(--ink)'}">${grade}</div>
          </div>
        </div>

        <div class="oc-grid-kv">
          <div><div class="oc-label oc-kv-k">ELAPSED</div><div class="oc-kv-v">${timeStr}</div></div>
          <div><div class="oc-label oc-kv-k">GPU COST</div><div class="oc-kv-v">$${costStr}</div></div>
          <div><div class="oc-label oc-kv-k">PEAK TEMP</div><div class="oc-kv-v">${peakStr}</div></div>
          <div><div class="oc-label oc-kv-k">TOKENS</div><div class="oc-kv-v" style="color:var(--gold)">${tokStr}</div></div>
          ${ducks ? `<div><div class="oc-label oc-kv-k">DUCKS</div><div class="oc-kv-v" style="color:#F6C836">${ducks}/3${ducks === 3 ? ' · ALL' : ''}</div></div>` : ''}
        </div>
        <div style="display:flex;gap:16px;align-items:stretch;margin:10px 0 12px 0;flex-wrap:wrap">
          <div style="flex:0 0 260px;position:relative;border:1px solid rgba(233,230,220,0.28);overflow:hidden;background:#05080f">
            ${frameUrl
              ? `<img src="${frameUrl}" alt="WREN&rsquo;s photograph of an Earth-like planet, reconstructed" style="display:block;width:100%;height:146px;object-fit:cover" />`
              : '<div style="height:146px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink-dim);letter-spacing:0.1em">OUTPUT BUFFER NOT READABLE</div>'}
            <div style="position:absolute;bottom:0;left:0;right:0;padding:3px 6px;background:rgba(10,15,12,0.78);font-size:10px;color:var(--ink-dim);letter-spacing:0.08em">
              WREN · FRAME 1/1 · RECONSTRUCTED
            </div>
          </div>
          <div style="flex:1;min-width:220px;display:flex;flex-direction:column;justify-content:center">
            <div style="font-size:11px;color:var(--ink-dim);margin-bottom:6px;letter-spacing:0.06em">
              RETRIES: ${deaths} &nbsp;·&nbsp; SOURCE: WREN, FRAME 1/1 &nbsp;·&nbsp; JOB 1142 COMPLETE
            </div>
            <div class="oc-report-line" style="margin:0">${reportText}</div>
          </div>
        </div>

        ${splitsRows}

        <div class="oc-menu-list">
          <button class="oc-menu-item"><span>SAVE RENDERED FRAME</span><span class="oc-item-meta">[JPG]</span></button>
          <button class="oc-menu-item"><span>COPY TEST REPORT</span><span class="oc-item-meta">[CLIP]</span></button>
          <button class="oc-menu-item"><span>NEW RUN</span><span class="oc-item-meta">FROM 01</span></button>
          <button class="oc-menu-item"><span>REPLAY FINALE</span><span class="oc-item-meta">${restartLabel()}</span></button>
          <button class="oc-menu-item"><span>TITLE MENU</span><span class="oc-item-meta">[ESC]</span></button>
        </div>
      </div>
    `;

    const items = [...overlay.querySelectorAll('.oc-menu-item')];
    items[0].addEventListener('click', () => {
      const a = document.createElement('a');
      if (!frameUrl) return;
      a.href = frameUrl;
      a.download = 'overclock-wren-frame-1.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      const meta = items[0].querySelector('.oc-item-meta');
      if (meta) meta.textContent = 'SAVED';
    });
    items[1].addEventListener('click', async () => {
      const meta = items[1].querySelector('.oc-item-meta');
      try {
        await navigator.clipboard?.writeText(reportText);
        if (meta) meta.textContent = 'COPIED';
      } catch {
        if (meta) meta.textContent = 'ERR';
      }
    });
    items[2].addEventListener('click', () => {
      hide();
      onRestartRun();
    });
    items[3].addEventListener('click', () => {
      hide();
      onRetryLevel();
    });
    items[4].addEventListener('click', () => {
      hide();
      onTitle();
    });
    bindListNavigation(items, {
      onBack: () => { hide(); onTitle(); },
      onRestartKey: () => { hide(); onRetryLevel(); },
    });
    overlay.classList.add('open');
  }

  /**
   * Full-bleed photorealistic reveal plate for the completed frame (Ken Burns push-in + datasheet stamp).
   * @param {{ costStr: string, timeStr: string, onDone: () => void }} opts
   */
  function showFrameReveal({ costStr, timeStr, frameUrl = '', onDone }) {
    overlay.innerHTML = `
      <div class="oc-frame-reveal" data-reveal-plate>
        ${frameUrl ? `<img class="oc-frame-reveal-img" src="${frameUrl}" alt="WREN&rsquo;s photograph, reconstructed" />` : ''}
        <div class="oc-frame-reveal-stamp">
          <div>OUTPUT BUFFER // WREN · FRAME 1/1 · RECONSTRUCTED · RUN T ${timeStr} · $${costStr} OF COMPUTE</div>
          <div style="opacity:0.72;margin-top:2px">THE ONLY PHOTOGRAPH IT SENT HOME. — CLICK OR PRESS ENTER FOR TEST REPORT</div>
        </div>
      </div>
    `;
    overlay.classList.add('open');
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cancelAnimationFrame(padRaf);
      window.removeEventListener('keydown', onKey);
      overlay.removeEventListener('click', finish);
      onDone();
    };
    const onKey = (e) => {
      if (!e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape')) {
        e.preventDefault();
        finish();
      }
    };
    // Long enough for the closing conversation (Watchdog, AGENT/7B, Holt's memo) over the photograph; click skips.
    const timer = setTimeout(finish, 22000);
    // Review C, 6: a gamepad player can skip the plate too (A, B or START, on a fresh press)
    let padRaf = 0;
    let padPrev = null;
    const padTick = () => {
      padRaf = requestAnimationFrame(padTick);
      const gp = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected);
      if (!gp) { padPrev = null; return; }
      const now = [0, 1, 9].map((i) => !!gp.buttons[i]?.pressed);
      if (padPrev && now.some((v, i) => v && !padPrev[i])) finish();
      padPrev = now;
    };
    padRaf = requestAnimationFrame(padTick);
    window.addEventListener('keydown', onKey);
    overlay.addEventListener('click', finish);
  }

  function showLoading(assetName = 'INITIALIZING', progress = 0) {
    const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
    const pct = Math.round(p * 100);
    elLoadPct.textContent = `${pct}%`;
    elLoadFill.style.width = `${pct}%`;
    elLoadAsset.textContent = String(assetName || 'LOADING');
    if (elLoadTip && !loadingEl.classList.contains('open')) {
      tipIdx = (tipIdx + 1 + Math.floor(Math.random() * (LOAD_TIPS.length - 1))) % LOAD_TIPS.length;
      elLoadTip.textContent = LOAD_TIPS[tipIdx].replace(/\bPress E\b/g, `Press ${keyLabel(getBindings().interact?.[0] || 'KeyE')}`);
    }
    loadingEl.classList.add('open');
    document.documentElement.dataset.loading = '1';
  }

  function updateLoading(assetName, progress) {
    const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
    const pct = Math.round(p * 100);
    elLoadPct.textContent = `${pct}%`;
    elLoadFill.style.width = `${pct}%`;
    if (assetName) elLoadAsset.textContent = String(assetName);
  }

  function hideLoading() {
    loadingEl.classList.remove('open');
    delete document.documentElement.dataset.loading;
  }

  function hide() {
    clearKeyHandler();
    pauseRoot = false;
    overlay.classList.remove('open');
  }

  function dispose() {
    clearKeyHandler();
    overlay.remove();
    loadingEl.remove();
  }

  return {
    setAudioApi,
    showTitle,
    showPause,
    isPauseRoot: () => pauseRoot,
    showFrameReveal,
    showShareCard,
    showLoading,
    updateLoading,
    hideLoading,
    hide,
    dispose,
  };
}
