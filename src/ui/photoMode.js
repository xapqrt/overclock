/**
 * OVERCLOCK — In-game Macro Photo Mode (P / F2).
 * Freezes simulation, hides HUD/narrator, exposes real camera lens controls
 * (focus distance, aperture/bokeh, exposure, rule-of-thirds grid), snaps full-res
 * PNG photos straight from the live WebGPU/WebGL canvas, and keeps a session filmstrip.
 */

const STYLE_ID = 'overclock-photomode-styles';

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .oc-photo-root {
      position: absolute;
      inset: 0;
      display: none;
      pointer-events: none;
      z-index: 45;
      font-family: 'IBM Plex Mono', monospace;
      color: #E9E6DC;
      font-variant-numeric: tabular-nums;
      font-size: 12px;
    }
    .oc-photo-root.open { display: block; pointer-events: auto; }
    .oc-photo-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
      display: none;
      background-image:
        linear-gradient(to right, rgba(233,230,220,0.22) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(233,230,220,0.22) 1px, transparent 1px);
      background-size: 33.333% 33.333%;
    }
    .oc-photo-grid.on { display: block; }
    .oc-photo-frame {
      position: absolute;
      inset: 18px;
      pointer-events: none;
      border: 1px solid rgba(233,230,220,0.18);
    }
    .oc-photo-corner {
      position: absolute;
      top: 18px;
      left: 24px;
      padding: 4px 10px;
      background: rgba(10, 15, 12, 0.80);
      border-left: 2px solid #C9773A;
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 13px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      pointer-events: none;
    }
    .oc-photo-bar {
      position: absolute;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 18px;
      padding: 10px 18px;
      background: rgba(10, 15, 12, 0.86);
      border: 1px solid rgba(233,230,220,0.24);
      border-left: 2px solid #C9773A;
      max-width: calc(100vw - 48px);
      flex-wrap: wrap;
    }
    .oc-photo-ctrl {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 112px;
    }
    .oc-photo-ctrl label {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 11px;
      letter-spacing: 0.12em;
      color: #8D8A80;
      display: flex;
      justify-content: space-between;
    }
    .oc-photo-ctrl input[type="range"] {
      width: 118px;
      accent-color: #C9773A;
      cursor: pointer;
    }
    .oc-photo-btn {
      appearance: none;
      background: transparent;
      border: 1px solid #8D8A80;
      color: #E9E6DC;
      padding: 7px 14px;
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 14px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      cursor: pointer;
      transition: background-color 120ms ease-out, color 120ms ease-out;
    }
    .oc-photo-btn:hover {
      background: #E9E6DC;
      color: #0A0F0C;
      border-color: #E9E6DC;
    }
    .oc-photo-btn.primary {
      background: #E9E6DC;
      color: #0A0F0C;
      border-color: #E9E6DC;
      font-weight: 600;
    }
    .oc-photo-btn.primary:hover {
      background: #C9773A;
      border-color: #C9773A;
      color: #0A0F0C;
    }
    .oc-photo-shutter {
      position: absolute;
      inset: 0;
      background: #fff;
      opacity: 0;
      pointer-events: none;
      transition: opacity 90ms ease-out;
    }
    .oc-photo-shutter.flash { opacity: 0.85; }
    .oc-photo-strip {
      position: absolute;
      top: 18px;
      right: 24px;
      display: flex;
      gap: 8px;
      max-width: 44vw;
      overflow-x: auto;
      padding: 4px;
      pointer-events: auto;
    }
    .oc-photo-thumb {
      width: 96px;
      height: 54px;
      object-fit: cover;
      border: 1px solid rgba(233,230,220,0.4);
      cursor: pointer;
      background: #0A0F0C;
    }
    .oc-photo-thumb:hover { border-color: #C9773A; }
  `;
  document.head.appendChild(style);
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {{ onCaptureFrame?: () => void, onClose?: () => void }} [opts]
 */
export function createPhotoMode(ctx, opts = {}) {
  ensureStyles();
  const root = document.createElement('div');
  root.className = 'oc-photo-root';
  root.innerHTML = `
    <div class="oc-photo-grid" data-grid></div>
    <div class="oc-photo-frame"></div>
    <div class="oc-photo-corner">MACRO PHOTO MODE · [P/F2] EXIT · [G] GRID · [ENTER] SNAP</div>
    <div class="oc-photo-strip" data-strip></div>
    <div class="oc-photo-bar">
      <div class="oc-photo-ctrl">
        <label><span>FOCUS</span><span data-focus-val>12.0 m</span></label>
        <input type="range" min="0.6" max="60" step="0.2" value="12" data-focus />
      </div>
      <div class="oc-photo-ctrl">
        <label><span>BOKEH</span><span data-bokeh-val>0.8</span></label>
        <input type="range" min="0" max="3" step="0.1" value="0.8" data-bokeh />
      </div>
      <div class="oc-photo-ctrl">
        <label><span>EXPOSURE</span><span data-exp-val>1.00</span></label>
        <input type="range" min="0.55" max="1.6" step="0.05" value="1.0" data-exp />
      </div>
      <button class="oc-photo-btn" data-toggle-grid>GRID</button>
      <button class="oc-photo-btn primary" data-snap>SNAP PNG</button>
      <button class="oc-photo-btn" data-exit>CLOSE</button>
    </div>
    <div class="oc-photo-shutter" data-shutter></div>
  `;
  (ctx.ui || document.body).appendChild(root);

  const gridEl = root.querySelector('[data-grid]');
  const stripEl = root.querySelector('[data-strip]');
  const shutterEl = root.querySelector('[data-shutter]');
  const focusIn = root.querySelector('[data-focus]');
  const focusVal = root.querySelector('[data-focus-val]');
  const bokehIn = root.querySelector('[data-bokeh]');
  const bokehVal = root.querySelector('[data-bokeh-val]');
  const expIn = root.querySelector('[data-exp]');
  const expVal = root.querySelector('[data-exp-val]');

  let open = false;
  let shotCount = 0;

  function applyLens() {
    const ctrl = ctx.scene?.userData?.renderCtrl;
    const f = parseFloat(focusIn.value);
    const b = parseFloat(bokehIn.value);
    const e = parseFloat(expIn.value);
    focusVal.textContent = `${f.toFixed(1)} m`;
    bokehVal.textContent = b.toFixed(1);
    expVal.textContent = e.toFixed(2);
    ctrl?.setDoF(f, Math.max(4, f * 0.9), b);
    ctrl?.setExposure(e);
    ctx.render();
  }

  function downloadDataUrl(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function snap() {
    if (!open) return;
    opts.onCaptureFrame?.();
    applyLens();
    let url = '';
    try {
      url = ctx.renderer.domElement.toDataURL('image/png');
    } catch {
      return;
    }
    shotCount++;
    const name = `overclock-photo-${String(shotCount).padStart(3, '0')}.png`;
    downloadDataUrl(url, name);

    const img = document.createElement('img');
    img.className = 'oc-photo-thumb';
    img.src = url;
    img.title = `Click to save ${name}`;
    img.addEventListener('click', () => downloadDataUrl(url, name));
    stripEl.prepend(img);

    shutterEl.classList.add('flash');
    setTimeout(() => shutterEl.classList.remove('flash'), 95);
  }

  function show() {
    if (open) return;
    open = true;
    root.classList.add('open');
    applyLens();
  }

  function hide() {
    if (!open) return;
    open = false;
    root.classList.remove('open');
    const ctrl = ctx.scene?.userData?.renderCtrl;
    ctrl?.resetCinematics?.();
  }

  function onKey(e) {
    if (!open) return;
    if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'F2') {
      e.preventDefault();
      hide();
      opts.onClose?.();
    } else if (e.code === 'KeyG') {
      e.preventDefault();
      gridEl.classList.toggle('on');
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      snap();
    }
  }

  focusIn.addEventListener('input', applyLens);
  bokehIn.addEventListener('input', applyLens);
  expIn.addEventListener('input', applyLens);
  root.querySelector('[data-toggle-grid]').addEventListener('click', () => gridEl.classList.toggle('on'));
  root.querySelector('[data-snap]').addEventListener('click', snap);
  root.querySelector('[data-exit]').addEventListener('click', () => {
    hide();
    opts.onClose?.();
  });
  window.addEventListener('keydown', onKey);

  return {
    show,
    hide,
    snap,
    get isOpen() {
      return open;
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
