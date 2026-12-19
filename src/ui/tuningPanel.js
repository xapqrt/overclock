/**
 * Dev-only runtime tuning panel. Loaded only with `?tune=1` (see src/main.js); never part of normal play.
 * Every number in src/game/tuning.js gets a field; edits apply immediately because systems read TUNING live.
 * `` ` `` (Backquote) shows/hides the panel. Pause (Esc) to free the mouse while editing.
 * COPY puts the changed values on the clipboard as JSON to paste back into tuning.js.
 */
import { TUNING, TUNING_DEFAULTS, applyTuning, resetTuning } from '../game/tuning.js';

const STORE = 'overclock_tuning_dev';

export function startTuningPanel() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) applyTuning(saved);
  } catch {
    /* ignore */
  }

  const css = document.createElement('style');
  css.textContent = `
  #oc-tune{position:fixed;right:12px;top:12px;bottom:12px;width:300px;z-index:90;overflow:auto;pointer-events:auto;
    background:rgba(10,15,12,.86);border:1px solid #8D8A80;color:#E9E6DC;padding:10px 12px;
    font:11px/1.5 'IBM Plex Mono',ui-monospace,monospace;font-variant-numeric:tabular-nums}
  #oc-tune h2{font:600 13px 'Barlow Condensed',sans-serif;letter-spacing:.12em;margin:10px 0 4px;color:#C9773A}
  #oc-tune label{display:grid;grid-template-columns:1fr 78px;gap:6px;align-items:center;margin:2px 0}
  #oc-tune label.changed span{color:#FFB020}
  #oc-tune input{background:#0A0F0C;color:#E9E6DC;border:1px solid #8D8A80;font:inherit;padding:1px 4px;width:100%;box-sizing:border-box}
  #oc-tune input:focus{outline:1px solid #C9773A}
  #oc-tune button{background:#E9E6DC;color:#0A0F0C;border:0;font:600 11px 'Barlow Condensed',sans-serif;letter-spacing:.1em;padding:3px 8px;margin:0 6px 6px 0;cursor:pointer}
  #oc-tune .hint{color:#8D8A80}`;
  document.head.appendChild(css);

  const el = document.createElement('div');
  el.id = 'oc-tune';
  document.body.appendChild(el);

  const fields = [];
  function render() {
    const parts = ['<div><button data-a="copy">COPY CHANGES</button><button data-a="reset">RESET</button></div>',
      '<div class="hint">TUNING // ` TOGGLE · ESC FREES MOUSE</div>'];
    const walk = (obj, def, path) => {
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        const p = path ? `${path}.${k}` : k;
        if (v && typeof v === 'object') {
          if (!path) parts.push(`<h2>${k.toUpperCase()}</h2>`);
          walk(v, def[k], p);
        } else if (typeof v === 'number') {
          const step = Math.abs(def[k]) >= 10 ? 0.5 : Math.abs(def[k]) >= 1 ? 0.05 : 0.005;
          parts.push(`<label data-p="${p}"><span>${p.split('.').slice(1).join('.')}</span><input type="number" step="${step}" value="${v}"></label>`);
        }
      }
    };
    walk(TUNING, TUNING_DEFAULTS, '');
    el.innerHTML = parts.join('');
    fields.length = 0;
    el.querySelectorAll('label[data-p]').forEach((lab) => fields.push(lab));
    markChanged();
  }

  const get = (obj, p) => p.split('.').reduce((o, k) => o?.[k], obj);
  function patchFor(p, value) {
    const keys = p.split('.');
    const out = {};
    let o = out;
    keys.forEach((k, i) => { o[k] = i === keys.length - 1 ? value : {}; o = o[k]; });
    return out;
  }
  function changed() {
    const out = {};
    for (const lab of fields) {
      const p = lab.dataset.p;
      if (get(TUNING, p) !== get(TUNING_DEFAULTS, p)) applyDeep(out, patchFor(p, get(TUNING, p)));
    }
    return out;
  }
  function applyDeep(t, s) {
    for (const k of Object.keys(s)) {
      if (s[k] && typeof s[k] === 'object') { t[k] = t[k] || {}; applyDeep(t[k], s[k]); } else t[k] = s[k];
    }
  }
  function markChanged() {
    for (const lab of fields) lab.classList.toggle('changed', get(TUNING, lab.dataset.p) !== get(TUNING_DEFAULTS, lab.dataset.p));
  }
  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(changed())); } catch { /* ignore */ }
  }

  el.addEventListener('input', (e) => {
    const lab = e.target.closest('label[data-p]');
    if (!lab) return;
    const n = parseFloat(e.target.value);
    if (!Number.isFinite(n)) return;
    applyTuning(patchFor(lab.dataset.p, n));
    markChanged();
    persist();
  });
  el.addEventListener('keydown', (e) => e.stopPropagation()); // typing numbers must not move the drone
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'reset') { resetTuning(); persist(); render(); }
    if (a === 'copy') {
      const txt = JSON.stringify(changed(), null, 2);
      try { await navigator.clipboard.writeText(txt); } catch { console.info('[tune]', txt); }
      e.target.textContent = 'COPIED';
      setTimeout(() => { e.target.textContent = 'COPY CHANGES'; }, 900);
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') el.style.display = el.style.display === 'none' ? '' : 'none';
  });
  render();
  window.__ocTuning = TUNING; // console access: __ocTuning.dash.distance = 6
}
