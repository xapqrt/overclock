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
    </div>
  `;
  uiRoot.appendChild(loadingEl);
  const elLoadPct = loadingEl.querySelector('[data-load-pct]');
  const elLoadFill = loadingEl.querySelector('[data-load-fill]');
  const elLoadAsset = loadingEl.querySelector('[data-load-asset]');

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
  function bindListNavigation(items, { onBack, onAdjust, onRestartKey } = {}) {
    clearKeyHandler();
    let idx = 0;

    function applySelection() {
      items.forEach((el, i) => el.classList.toggle('selected', i === idx));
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
        items[idx]?.click();
      } else if (e.code === 'KeyR' && onRestartKey) {
        e.preventDefault();
        onRestartKey();
      } else if (e.code === 'Escape' && onBack) {
        e.preventDefault();
        onBack();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    keyCleanup = () => window.removeEventListener('keydown', onKeyDown);
  }

  /** Set by game.js so the settings list can show the mixer: { getVolumes(), setVolumes(partial), playUi?(kind) }. */
  let audioApi = null;
  function setAudioApi(api) {
    audioApi = api;
  }

  /** One settings list for the title and pause menus (←/→ or click steps a value). */
  function buildSettingsRows({ settings, muted, onToggleMute, onResetSave, includeReset }) {
    const shakeLevels = [0, 0.5, 1];
    const shakeName = () => (!settings.screenShake ? 'OFF' : (settings.shakeIntensity ?? 1) < 0.75 ? 'LOW' : 'FULL');
    const volRow = (key, label) => ({
      key: `vol-${key}`,
      label,
      val: () => `${Math.round((audioApi?.getVolumes?.()[key] ?? 1) * 100)}%`,
      step: (d) => {
        const v = audioApi?.getVolumes?.()[key] ?? 1;
        let n = Math.round((v + (d < 0 ? -0.1 : 0.1)) * 10) / 10;
        if (n > 1.001) n = 0; // clicking past 100 % wraps to 0 (mouse users step one way)
        if (n < 0) n = 1;
        audioApi?.setVolumes?.({ [key]: n });
      },
    });
    const rows = [
      { key: 'sens', label: 'MOUSE SENSITIVITY', val: () => settings.sensitivity.toFixed(1), step: (d) => { settings.sensitivity = Math.round(Math.max(0.3, Math.min(2.5, settings.sensitivity + d * 0.1)) * 10) / 10; } },
      { key: 'invertY', label: 'INVERT Y', val: () => (settings.invertY ? 'ON' : 'OFF'), step: () => { settings.invertY = !settings.invertY; } },
      { key: 'fov', label: 'FOV', val: () => `${settings.fov}°`, step: (d) => { settings.fov = Math.max(70, Math.min(100, settings.fov + d * 5)); } },
      { key: 'quality', label: 'QUALITY', val: () => settings.quality.toUpperCase(), step: () => { settings.quality = settings.quality === 'high' ? 'low' : 'high'; } },
      { key: 'shake', label: 'SCREEN SHAKE', val: shakeName, step: (d) => {
        const cur = !settings.screenShake ? 0 : (settings.shakeIntensity ?? 1) < 0.75 ? 1 : 2;
        const next = (cur + (d < 0 ? 2 : 1)) % 3;
        settings.screenShake = next > 0;
        settings.shakeIntensity = shakeLevels[next] || 0.5;
      } },
      { key: 'bob', label: 'CAMERA BOB', val: () => (settings.cameraBob === false ? 'OFF' : 'ON'), step: () => { settings.cameraBob = settings.cameraBob === false; } },
      { key: 'flash', label: 'REDUCE FLASHING', val: () => (settings.reduceFlashing ? 'ON' : 'OFF'), step: () => { settings.reduceFlashing = !settings.reduceFlashing; } },
      { key: 'audio', label: 'AUDIO', val: () => (muted() ? 'OFF' : 'ON'), step: () => { onToggleMute(); } },
    ];
    if (audioApi) {
      rows.push(volRow('master', 'MASTER VOLUME'), volRow('music', 'MUSIC'), volRow('sfx', 'EFFECTS'), volRow('ambience', 'AMBIENCE'), volRow('ui', 'INTERFACE'));
    }
    if (includeReset) rows.push({ key: 'reset', label: 'RESET SAVE DATA', val: () => 'CLR', step: () => { onResetSave?.(); } });
    return rows;
  }

  function showTitle({ levels, save, settings, muted, onStartRun, onStartLevel, onUpdateSettings, onToggleMute, onResetSave }) {
    function renderMain() {
      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">REV 0.1 // SILICON THERMAL DIAGNOSTIC</div>
          <h1 class="oc-menu-title">OVERCLOCK</h1>
          <p class="oc-menu-subtitle">
            DRONE UNIT-01 · REACH THE SILICON DIE BEFORE 100.0&nbsp;°C THERMAL SHUTDOWN.<br/>
            WASD&nbsp;MOVE · SPACE&nbsp;JUMP&nbsp;/&nbsp;WALL-KICK · SHIFT&nbsp;DASH · C&nbsp;POUND · R&nbsp;RESTART · P&nbsp;PHOTO · V&nbsp;VOICE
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
      const levelRows = levels.map((lvl, i) => {
        const pb = save.bestTimes[lvl.id];
        const pbStr = typeof pb === 'number' ? `PB ${formatTimeMs(pb)}` : '--:--.---';
        return `<button class="oc-menu-item" data-lvl="${i}"><span>${String(i + 1).padStart(2, '0')} // ${lvl.title}</span><span class="oc-item-meta">${pbStr}</span></button>`;
      }).join('');

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">SECTOR DIRECTORY</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">LEVEL SELECT</h1>
          <div class="oc-menu-list">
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
      const rows = buildSettingsRows({ settings, muted, onToggleMute, onResetSave, includeReset: true });

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">BIOS CONFIGURATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">SETTINGS</h1>
          <div class="oc-menu-list">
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
          r.step(1);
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

    function renderCredits(backFn) {
      overlay.innerHTML = `
        <div class="oc-menu-col wide">
          <div class="oc-label oc-spec-kicker">HARDWARE SPECIFICATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:12px">CREDITS &amp; TELEMETRY</h1>
          <p class="oc-menu-subtitle" style="margin-bottom:16px">
            OVERCLOCK · FIRST-PERSON THERMAL PLATFORMER<br/>
            ENGINE: THREE.JS WEBGPU · RAPIER3D PHYSICS · WEBAUDIO SYNTH<br/>
            TYPOGRAPHY: IBM PLEX MONO &amp; BARLOW CONDENSED (SIL OPEN FONT LICENSE)
          </p>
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
            <button class="oc-menu-item"><span>RESUME</span><span class="oc-item-meta">[CLICK]</span></button>
            <button class="oc-menu-item"><span>RESTART SECTOR</span><span class="oc-item-meta">[R]</span></button>
            <button class="oc-menu-item"><span>SETTINGS</span><span class="oc-item-meta">CFG</span></button>
            <button class="oc-menu-item"><span>EXIT TO TITLE</span><span class="oc-item-meta">ESC</span></button>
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
    }

    function renderPauseSettings(backFn) {
      const rows = buildSettingsRows({ settings, muted, onToggleMute, includeReset: false });

      overlay.innerHTML = `
        <div class="oc-menu-col">
          <div class="oc-label oc-spec-kicker">RUNTIME CONFIGURATION</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:18px">SETTINGS</h1>
          <div class="oc-menu-list">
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
          r.step(1);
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
    const reportText = `FRAME RENDERED · GRADE ${grade} · T ${timeStr} · COST $${costStr} · PEAK ${peakStr} · TOKENS ${tokStr} · RETRIES ${deaths}`;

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
        </div>
        <div style="display:flex;gap:16px;align-items:stretch;margin:10px 0 12px 0;flex-wrap:wrap">
          <div style="flex:0 0 260px;position:relative;border:1px solid rgba(233,230,220,0.28);overflow:hidden;background:#05080f">
            ${frameUrl
              ? `<img src="${frameUrl}" alt="The frame you rendered: a rainy street at night" style="display:block;width:100%;height:146px;object-fit:cover" />`
              : '<div style="height:146px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink-dim);letter-spacing:0.1em">OUTPUT BUFFER NOT READABLE</div>'}
            <div style="position:absolute;bottom:0;left:0;right:0;padding:3px 6px;background:rgba(10,15,12,0.78);font-size:10px;color:var(--ink-dim);letter-spacing:0.08em">
              FRAME 0001 · 1920×1080 · 128 SPP
            </div>
          </div>
          <div style="flex:1;min-width:220px;display:flex;flex-direction:column;justify-content:center">
            <div style="font-size:11px;color:var(--ink-dim);margin-bottom:6px;letter-spacing:0.06em">
              RETRIES: ${deaths} &nbsp;·&nbsp; PROMPT: &ldquo;A RAINY STREET AT NIGHT&rdquo; &nbsp;·&nbsp; JOB 1142 DELIVERED
            </div>
            <div class="oc-report-line" style="margin:0">${reportText}</div>
          </div>
        </div>

        ${splitsRows}

        <div class="oc-menu-list">
          <button class="oc-menu-item"><span>SAVE RENDERED FRAME</span><span class="oc-item-meta">[JPG]</span></button>
          <button class="oc-menu-item"><span>COPY TEST REPORT</span><span class="oc-item-meta">[CLIP]</span></button>
          <button class="oc-menu-item"><span>NEW RUN</span><span class="oc-item-meta">[ENTER]</span></button>
          <button class="oc-menu-item"><span>REPLAY FINALE</span><span class="oc-item-meta">[R]</span></button>
          <button class="oc-menu-item"><span>TITLE MENU</span><span class="oc-item-meta">[ESC]</span></button>
        </div>
      </div>
    `;

    const items = [...overlay.querySelectorAll('.oc-menu-item')];
    items[0].addEventListener('click', () => {
      const a = document.createElement('a');
      if (!frameUrl) return;
      a.href = frameUrl;
      a.download = 'overclock-frame-0001.jpg';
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
    bindListNavigation(items, { onBack: () => { hide(); onTitle(); } });
    overlay.classList.add('open');
  }

  /**
   * Full-bleed photorealistic reveal plate for the completed frame (Ken Burns push-in + datasheet stamp).
   * @param {{ costStr: string, timeStr: string, onDone: () => void }} opts
   */
  function showFrameReveal({ costStr, timeStr, frameUrl = '', onDone }) {
    overlay.innerHTML = `
      <div class="oc-frame-reveal" data-reveal-plate>
        ${frameUrl ? `<img class="oc-frame-reveal-img" src="${frameUrl}" alt="The frame you rendered" />` : ''}
        <div class="oc-frame-reveal-rain"></div>
        <div class="oc-frame-reveal-stamp">
          <div>OUTPUT BUFFER // FRAME 0001 · 1920×1080 · 128 SPP · T ${timeStr} · $${costStr}</div>
          <div style="opacity:0.72;margin-top:2px">&ldquo;A RAINY STREET AT NIGHT.&rdquo; — CLICK OR PRESS ENTER FOR TEST REPORT</div>
        </div>
      </div>
    `;
    overlay.classList.add('open');
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      overlay.removeEventListener('click', finish);
      onDone();
    };
    const onKey = (e) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        finish();
      }
    };
    const timer = setTimeout(finish, 5200);
    window.addEventListener('keydown', onKey);
    overlay.addEventListener('click', finish);
  }

  function showLoading(assetName = 'INITIALIZING', progress = 0) {
    const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
    const pct = Math.round(p * 100);
    elLoadPct.textContent = `${pct}%`;
    elLoadFill.style.width = `${pct}%`;
    elLoadAsset.textContent = String(assetName || 'LOADING');
    loadingEl.classList.add('open');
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
  }

  function hide() {
    clearKeyHandler();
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
    showFrameReveal,
    showShareCard,
    showLoading,
    updateLoading,
    hideLoading,
    hide,
    dispose,
  };
}
