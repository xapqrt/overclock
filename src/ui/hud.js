/**
 * Datasheet HUD overlay per DESIGN.md Section 2:
 * - Bottom-left: Hero CORE TEMP (45-100°C) + 10s oscilloscope trace + tick gauge
 * - Top-centre: T+ m:ss.mmm + THERMAL THROTTLE alert
 * - Top-right: TOKENS 07/12 + gold hex (40ms flash on pickup)
 * - Centre: 4px dot + 1px gap ring + dash tick/bar underneath
 * - Spatial: thin [EXIT 42 m] / [COOL 35 m] brackets when off-screen or > 30 m
 * - Transient readout bottom-right fades in on change and fades out after 2 s
 */
import { formatTimeMs, formatDeltaMs } from './styles.js';

const SCOPE_SAMPLES = 100; // 10 s at 10 Hz
const SCOPE_W = 248;
const SCOPE_H = 36;

/**
 * @param {HTMLElement} uiRoot
 */
export function createHUD(uiRoot) {
  const root = document.createElement('div');
  root.className = 'oc-hud';
  root.innerHTML = `
    <div class="oc-spatial-layer" data-spatial></div>
    <div class="oc-tear" data-tear></div>
    <div class="oc-dmg-vignette" data-dmg></div>

    <div class="oc-top-center">
      <div class="oc-run-timer" data-timer>T+ 0:00.000</div>
      <div class="oc-split-row" data-split-row>
        <span data-seg-timer>SEG 0:00.000</span>
        <span data-seg-delta></span>
      </div>
      <div class="oc-event-alert" data-event-alert></div>
      <div class="oc-throttle-alert" data-throttle>THERMAL THROTTLE</div>
    </div>

    <div class="oc-top-right" data-token-box>
      <svg class="oc-token-hex" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1 14,4.5 14,11.5 8,15 2,11.5 2,4.5" fill="none" stroke="#D8AE4E" stroke-width="1.5"/>
      </svg>
      <span data-tokens>00/00</span>
    </div>

    <div class="oc-bottom-left">
      <div class="oc-temp-head">
        <span class="oc-label oc-temp-label">CORE TEMP</span>
        <span class="oc-temp-limit">TJMAX 100°C</span>
      </div>
      <div class="oc-temp-num" data-temp-num>45.0<span class="oc-temp-unit">°C</span></div>
      <svg class="oc-scope" viewBox="0 0 ${SCOPE_W} ${SCOPE_H}" preserveAspectRatio="none">
        <line x1="0" y1="6.5" x2="${SCOPE_W}" y2="6.5" stroke="rgba(255,59,47,0.35)" stroke-dasharray="3 3" stroke-width="1"/>
        <line x1="0" y1="13" x2="${SCOPE_W}" y2="13" stroke="rgba(255,176,32,0.25)" stroke-dasharray="2 4" stroke-width="1"/>
        <polyline data-scope-line fill="none" stroke="#E9E6DC" stroke-width="1.3" points="0,36 248,36"/>
      </svg>
      <div class="oc-gauge-bar"><div class="oc-gauge-fill" data-gauge-fill></div></div>
      <div class="oc-gauge-ticks"><span>45</span><span>65</span><span>80</span><span>90</span><span>100</span></div>
    </div>

    <div class="oc-crosshair"><span class="oc-ch-ring"></span><span class="oc-ch-dot"></span></div>
    <div class="oc-dash-ind" data-dash-ind>
      <div class="oc-dash-tick"></div>
      <div class="oc-dash-track"><div class="oc-dash-fill" data-dash-fill></div></div>
    </div>

    <div class="oc-transient" data-transient></div>

    <div class="oc-intro" data-intro>
      <div class="oc-intro-title" data-intro-title>TEST</div>
      <div class="oc-intro-spec" data-intro-spec>ZONE 01 · AMBIENT 45 °C</div>
    </div>
  `;
  uiRoot.appendChild(root);

  const cutEl = document.createElement('div');
  cutEl.className = 'oc-cut';
  uiRoot.appendChild(cutEl);

  const elSpatial = root.querySelector('[data-spatial]');
  const elTear = root.querySelector('[data-tear]');
  const elDmg = root.querySelector('[data-dmg]');
  const elTimer = root.querySelector('[data-timer]');
  const elSegTimer = root.querySelector('[data-seg-timer]');
  const elSegDelta = root.querySelector('[data-seg-delta]');
  const elEventAlert = root.querySelector('[data-event-alert]');
  const elThrottle = root.querySelector('[data-throttle]');
  const elTokenBox = root.querySelector('[data-token-box]');
  const elTokens = root.querySelector('[data-tokens]');
  const elTempNum = root.querySelector('[data-temp-num]');
  const elScopeLine = root.querySelector('[data-scope-line]');
  const elGaugeFill = root.querySelector('[data-gauge-fill]');
  const elDashInd = root.querySelector('[data-dash-ind]');
  const elDashFill = root.querySelector('[data-dash-fill]');
  const elTransient = root.querySelector('[data-transient]');
  const elIntro = root.querySelector('[data-intro]');
  const elIntroTitle = root.querySelector('[data-intro-title]');
  const elIntroSpec = root.querySelector('[data-intro-spec]');

  const scopeBuf = new Array(SCOPE_SAMPLES).fill(45);
  let lastSpatialHtml = '';
  let projScratch = null;
  let subEl = null; // narrator root, found lazily (markers fade under subtitles)
  let subBandCache = null;
  let subFrame = 0;
  let scopeTimer = 0;
  let introTimer = 0;
  let transientTimer = 0;
  let tokenFlashTimer = 0;
  let dmgTimer = 0;
  const domCache = new WeakMap();
  function setText(el, v) {
    const c = domCache.get(el) || {};
    if (c.t !== v) { el.textContent = v; c.t = v; domCache.set(el, c); }
  }
  function setClass(el, v) {
    const c = domCache.get(el) || {};
    if (c.k !== v) { el.className = v; c.k = v; domCache.set(el, c); }
  }
  let lastTherm = null;
  let lastAmber = null;
  let lastGaugeWidth = '';
  let lastDashScale = '';
  let lastTokenCount = -1;
  let tempTextNode = elTempNum.firstChild;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let cutTimeoutId = null;

  function setVisible(show) {
    root.classList.toggle('visible', show);
  }

  /**
   * Show Barlow 64px level intro card for 1.8s.
   * @param {number} index
   * @param {string} title
   * @param {number} heatRate
   * @param {string} [id]
   */
  function showIntro(index, title, heatRate, id) {
    const num = String(index + 1).padStart(2, '0');
    const displayTitle = id === 'finale' ? 'SILICON DIE' : title;
    const subTag =
      id === 'intake'
        ? 'FAN SHROUD & HEATSINK'
        : id === 'board'
          ? 'GDDR7 ARRAY & VRM'
          : id === 'finale'
            ? 'FINAL ASCENT — FRAME COMPLETE'
            : title;
    elIntroTitle.textContent = displayTitle;
    elIntroSpec.textContent = `ZONE ${num} — ${subTag} · HEAT +${heatRate.toFixed(1)} °C/S · AMBIENT 45 °C`;
    elIntro.classList.add('show');
    introTimer = 1.8;
  }

  /**
   * Toggle active set-piece event banner under the timer.
   * @param {string | null} label
   */
  function setActiveEvent(label) {
    if (!elEventAlert) return;
    if (label) {
      elEventAlert.textContent = label;
      elEventAlert.classList.add('active');
    } else {
      elEventAlert.textContent = '';
      elEventAlert.classList.remove('active');
    }
  }

  /**
   * Show transient readout bottom-right, fades out after 2s.
   * @param {string} text
   * @param {boolean} [critical]
   */
  function showEvent(text, critical = false) {
    elTransient.textContent = text;
    elTransient.classList.toggle('crit', critical);
    elTransient.classList.add('show');
    transientTimer = 2.0;
  }

  function flashTokenCounter() {
    elTokenBox.classList.add('flash');
    tokenFlashTimer = 0.04; // 40 ms
  }

  function flashDamage(reduceFlashing) {
    if (reduceFlashing) return;
    elDmg.classList.add('show');
    dmgTimer = 0.12;
  }

  /**
   * Brief 150ms cut for death/shutdown respawn (<0.4s total).
   * @param {string} [label]
   */
  function playCut(label = '') {
    if (cutTimeoutId !== null) {
      clearTimeout(cutTimeoutId);
      cutTimeoutId = null;
    }
    cutEl.textContent = label;
    cutEl.classList.add('show');
    cutTimeoutId = setTimeout(() => {
      cutTimeoutId = null;
      cutEl.classList.remove('show');
    }, 150);
  }

  function resetScope() {
    scopeBuf.fill(45);
    scopeTimer = 0;
    updateScopePolyline('#E9E6DC');
  }

  function updateScopePolyline(strokeColor) {
    let pts = '';
    for (let i = 0; i < SCOPE_SAMPLES; i++) {
      const x = ((i / (SCOPE_SAMPLES - 1)) * SCOPE_W).toFixed(1);
      const norm = Math.max(0, Math.min(1, (scopeBuf[i] - 45) / 55));
      const y = (SCOPE_H - 2 - norm * (SCOPE_H - 4)).toFixed(1);
      pts += `${x},${y} `;
    }
    elScopeLine.setAttribute('points', pts.trim());
    elScopeLine.setAttribute('stroke', strokeColor);
  }

  /**
   * Update spatial brackets for exit & coolers when >30m or off-screen.
   * @param {any} THREE
   * @param {any} camera
   * @param {import('three').Vector3} playerPos
   * @param {import('three').Vector3} exitPos
   * @param {import('three').Vector3[]} coolerPositions
   */
  function updateSpatial(THREE, camera, playerPos, exitPos, coolerPositions) {
    const targets = [{ label: 'EXIT', pos: exitPos, cooler: false }];
    // Measured every 12th frame only: reading layout right after the marker innerHTML write forces a reflow.
    if (++subFrame % 12 === 0) {
      subEl = subEl && subEl.isConnected ? subEl : document.querySelector('.oc-narrator');
      subBandCache = null;
      if (subEl && subEl.classList.contains('on') && !subEl.classList.contains('idle')) {
        const r = subEl.getBoundingClientRect();
        if (r.height > 0) subBandCache = { top: r.top - 16, bottom: r.bottom + 16, half: r.width * 0.5 + 40 };
      }
    }
    const subBand = subBandCache;
    let nearestCooler = null;
    let nearestDistSq = Infinity;
    for (let i = 0; i < coolerPositions.length; i++) {
      const dSq = playerPos.distanceToSquared(coolerPositions[i]);
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestCooler = coolerPositions[i];
      }
    }
    if (nearestCooler) {
      targets.push({ label: 'COOL', pos: nearestCooler, cooler: true });
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const pad = 54;
    const placed = [];
    let html = '';

    const proj = (projScratch ||= new THREE.Vector3()); // reused, not allocated per frame (review B, 12)
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const dist = playerPos.distanceTo(t.pos);
      proj.copy(t.pos).project(camera);

      const behind = proj.z > 1;
      const offScreen = behind || proj.x < -0.95 || proj.x > 0.95 || proj.y < -0.95 || proj.y > 0.95;

      if (!offScreen && dist <= 30) continue;

      let nx = proj.x;
      let ny = proj.y;
      if (behind) {
        nx = -nx;
        ny = -ny;
      }
      let sx = (nx * 0.5 + 0.5) * w;
      let sy = (-ny * 0.5 + 0.5) * h;

      if (offScreen) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const dx = sx - cx;
        const dy = sy - cy;
        const maxX = cx - pad;
        const maxY = cy - pad;
        const scale = Math.max(Math.abs(dx) / maxX, Math.abs(dy) / maxY, 1);
        sx = cx + dx / scale;
        sy = cy + dy / scale;
      }

      // Avoid overlapping EXIT marker when both align down a corridor
      if (t.cooler && placed.some((p) => Math.abs(p.x - sx) < 76 && Math.abs(p.y - sy) < 28)) {
        continue;
      }
      placed.push({ x: sx, y: sy });

      // Round 12: a marker that lands on the subtitles fades out of the way while someone is talking
      const underSub = subBand && sy > subBand.top && sy < subBand.bottom && Math.abs(sx - w * 0.5) < subBand.half;
      html += `<div class="oc-marker ${t.cooler ? 'cooler' : ''}${underSub ? ' under-sub' : ''}" style="left:${sx.toFixed(0)}px;top:${sy.toFixed(0)}px">${t.label} ${Math.round(dist)} m</div>`;
    }

    // Only touch the DOM when the markers actually changed (review A, 14): rewriting innerHTML every frame
    // rebuilt the marker divs 60 times a second
    if (html !== lastSpatialHtml) {
      lastSpatialHtml = html;
      elSpatial.innerHTML = html;
    }
  }

  /**
   * Update live HUD telemetry.
   */
  function update(state) {
    if (introTimer > 0) {
      introTimer -= state.dt;
      if (introTimer <= 0) elIntro.classList.remove('show');
    }
    if (transientTimer > 0) {
      transientTimer -= state.dt;
      if (transientTimer <= 0) elTransient.classList.remove('show');
    }
    if (tokenFlashTimer > 0) {
      tokenFlashTimer -= state.dt;
      if (tokenFlashTimer <= 0) elTokenBox.classList.remove('flash');
    }
    if (dmgTimer > 0) {
      dmgTimer -= state.dt;
      if (dmgTimer <= 0) elDmg.classList.remove('show');
    }

    // Review D, 7: write to the DOM only when a value changes
    setText(elTimer, `T+ ${formatTimeMs(state.runTime)}`);
    const segTime = Number.isFinite(state.levelTime) ? state.levelTime : state.runTime;
    setText(elSegTimer, `SEG ${formatTimeMs(segTime)}`);
    if (typeof state.bestTime === 'number' && Number.isFinite(state.bestTime)) {
      const delta = segTime - state.bestTime;
      setText(elSegDelta, formatDeltaMs(delta));
      setClass(elSegDelta, delta <= 0 ? 'oc-delta-good' : 'oc-delta-bad');
    } else {
      setText(elSegDelta, '');
      setClass(elSegDelta, '');
    }

    if (state.tokensCollected !== lastTokenCount) {
      if (lastTokenCount >= 0 && state.tokensCollected > lastTokenCount) {
        flashTokenCounter();
      }
      lastTokenCount = state.tokensCollected;
    }
    setText(elTokens, `${String(state.tokensCollected).padStart(2, '0')}/${String(state.tokensTotal).padStart(2, '0')}`);

    // Temperature + color state
    const temp = state.tempC;
    const tempStr = temp.toFixed(1);
    if (tempTextNode.nodeValue !== tempStr) tempTextNode.nodeValue = tempStr;
    const isTherm = temp >= 90;
    const isAmber = !isTherm && temp >= 80;
    if (isTherm !== lastTherm || isAmber !== lastAmber) {
      lastTherm = isTherm;
      lastAmber = isAmber;
      elTempNum.classList.toggle('therm', isTherm);
      elTempNum.classList.toggle('amber', isAmber);
      elGaugeFill.classList.toggle('therm', isTherm);
      elGaugeFill.classList.toggle('amber', isAmber);
    }

    const pct = Math.max(0, Math.min(100, ((temp - 45) / 55) * 100));
    // round Q: scaleX instead of width, so the bar never forces a page layout
    const widthStr = `scaleX(${(pct / 100).toFixed(3)})`;
    if (widthStr !== lastGaugeWidth) {
      lastGaugeWidth = widthStr;
      elGaugeFill.style.transform = widthStr;
    }

    // 10s oscilloscope sampling at 10 Hz
    scopeTimer += state.dt;
    if (scopeTimer >= 0.1) {
      scopeTimer -= 0.1;
      scopeBuf.push(temp);
      if (scopeBuf.length > SCOPE_SAMPLES) scopeBuf.shift();
      const stroke = isTherm ? '#FF3B2F' : isAmber ? '#FFB020' : '#E9E6DC';
      updateScopePolyline(stroke);
    }

    // Throttle alert & scanline tear
    elThrottle.classList.toggle('active', state.throttled);
    elTear.classList.toggle('active', state.throttled && !state.reduceFlashing && (Math.floor(state.runTime * 24) % 2 === 0));

    // Dash tick / charging bar under crosshair
    const charging = state.dashRatio < 0.999;
    elDashInd.classList.toggle('charging', charging);
    if (charging) {
      const k = `scaleX(${Math.max(0, Math.min(1, state.dashRatio)).toFixed(3)})`;
      if (k !== lastDashScale) {
        lastDashScale = k;
        elDashFill.style.transform = k;
      }
    }
  }

  function dispose() {
    if (cutTimeoutId !== null) {
      clearTimeout(cutTimeoutId);
      cutTimeoutId = null;
    }
    root.remove();
    cutEl.remove();
  }

  return {
    setVisible,
    showIntro,
    setActiveEvent,
    showEvent,
    flashTokenCounter,
    flashDamage,
    playCut,
    resetScope,
    updateSpatial,
    update,
    dispose,
  };
}
