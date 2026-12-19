/**
 * OVERCLOCK — capture control panel.
 *
 * A dev-only overlay in the "datasheet" style from DESIGN.md: mask ground at 70%,
 * 1 px hairlines, square corners, IBM Plex Mono readouts, Barlow Condensed labels,
 * copper for the selected state, no glow, no gradients, no rounded pills.
 *
 * Hidden by default; H toggles it. It lives in the DOM, not in the canvas, so it is
 * never present in a canvas captureStream recording.
 */

const STYLE_ID = 'oc-capture-style';

const CSS = `
@font-face{font-family:'OC Plex';src:url('/fonts/ibm-plex-mono-400.woff2') format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:'OC Plex';src:url('/fonts/ibm-plex-mono-500.woff2') format('woff2');font-weight:500;font-display:swap}
@font-face{font-family:'OC Barlow';src:url('/fonts/barlow-condensed-500.woff2') format('woff2');font-weight:500;font-display:swap}

#oc-cap{
  position:fixed;top:14px;left:14px;width:316px;box-sizing:border-box;
  padding:11px 12px 9px;
  background:rgba(10,15,12,.70);
  border:1px solid rgba(233,230,220,.14);
  color:#E9E6DC;
  font:400 11px/1.45 'OC Plex',ui-monospace,SFMono-Regular,Menlo,monospace;
  font-variant-numeric:tabular-nums;
  letter-spacing:0;
  z-index:2147483000;
  user-select:none;-webkit-user-select:none;
  pointer-events:auto;
  text-shadow:0 1px 2px rgba(0,0,0,.66);
}
#oc-cap[hidden]{display:none!important}
#oc-cap::before,#oc-cap::after{
  content:'';position:absolute;width:7px;height:7px;pointer-events:none;
  border-color:#C9773A;border-style:solid;border-width:0;
}
#oc-cap::before{top:-1px;left:-1px;border-top-width:1px;border-left-width:1px}
#oc-cap::after{bottom:-1px;right:-1px;border-bottom-width:1px;border-right-width:1px}

#oc-cap .cap-head{display:flex;align-items:baseline;gap:6px;padding-bottom:6px;border-bottom:1px solid rgba(233,230,220,.12)}
#oc-cap .cap-title{font:500 13px/1 'OC Barlow','Arial Narrow',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#E9E6DC}
#oc-cap .cap-sub{font:400 11px/1 'OC Plex',monospace;color:#8D8A80;margin-left:auto}
#oc-cap .cap-dot{width:6px;height:6px;background:#8D8A80;display:inline-block;margin-left:2px}
#oc-cap.is-rec .cap-dot{background:#FF3B2F}
#oc-cap.is-rec .cap-sub{color:#FF3B2F}

#oc-cap .cap-row{display:flex;align-items:center;gap:5px;margin-top:6px}
#oc-cap .cap-row--btns{gap:4px}
#oc-cap .cap-label{flex:0 0 30px;font:500 11px/1 'OC Barlow','Arial Narrow',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#8D8A80}
#oc-cap .cap-tag{font:400 11px/1 'OC Plex',monospace;color:#8D8A80;letter-spacing:.06em;margin-left:auto}

#oc-cap select{
  flex:1 1 auto;min-width:0;
  appearance:none;-webkit-appearance:none;
  background:transparent;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M0 0l4 4 4-4' fill='none' stroke='%238D8A80' stroke-width='1'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 6px center;
  border:1px solid rgba(233,230,220,.18);border-radius:0;
  color:#E9E6DC;
  font:400 11px/1 'OC Plex',monospace;
  padding:4px 18px 4px 6px;
  cursor:pointer;
}
#oc-cap select:hover{border-color:rgba(201,119,58,.7)}
#oc-cap select:focus-visible{outline:1px solid #C9773A;outline-offset:1px}
#oc-cap select option{background:#0A0F0C;color:#E9E6DC}

#oc-cap button{
  flex:1 1 auto;
  background:transparent;border:1px solid rgba(233,230,220,.18);border-radius:0;
  color:#E9E6DC;
  font:500 11px/1 'OC Barlow','Arial Narrow',sans-serif;
  letter-spacing:.1em;text-transform:uppercase;
  padding:5px 6px;cursor:pointer;
  transition:color 120ms ease-out,border-color 120ms ease-out,background-color 120ms ease-out;
}
#oc-cap button:hover{border-color:rgba(201,119,58,.7)}
#oc-cap button:focus-visible{outline:1px solid #C9773A;outline-offset:1px}
#oc-cap button[aria-pressed="true"]{
  color:#C9773A;border-color:#C9773A;background:rgba(201,119,58,.10);
  box-shadow:inset 1px 0 0 #C9773A;
}
#oc-cap button.is-rec{color:#FF3B2F;border-color:#FF3B2F;background:rgba(255,59,47,.08)}

#oc-cap .cap-read{margin-top:7px;padding-top:6px;border-top:1px solid rgba(233,230,220,.12)}
#oc-cap .cap-tc{font:500 11px/1.2 'OC Plex',monospace;color:#E9E6DC;letter-spacing:.02em}
#oc-cap .cap-track{position:relative;height:1px;background:rgba(233,230,220,.2);margin:5px 0 5px}
#oc-cap .cap-fill{position:absolute;left:0;top:0;height:1px;width:0;background:#C9773A}
#oc-cap .cap-meta{display:flex;gap:8px;font:400 11px/1 'OC Plex',monospace;color:#8D8A80}
#oc-cap .cap-meta span:last-child{margin-left:auto}
#oc-cap .cap-status{margin-top:6px;font:400 11px/1.35 'OC Plex',monospace;color:#D8AE4E;min-height:13px;word-break:break-word}
#oc-cap .cap-hints{margin-top:4px;font:400 11px/1.45 'OC Plex',monospace;color:#8D8A80;opacity:.85}
#oc-cap .cap-dl{display:block;margin-top:5px;color:#D8AE4E;font:400 11px/1.4 'OC Plex',monospace;text-decoration:none;border-bottom:1px solid rgba(216,174,78,.45);padding-bottom:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#oc-cap .cap-dl:hover{color:#E9E6DC;border-bottom-color:#E9E6DC}
#oc-cap .cap-dl[hidden]{display:none}
`;

function formatTime(seconds) {
  const s = Math.max(0, seconds || 0);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rest.toFixed(3).padStart(6, '0')}`;
}

/**
 * @param {{
 *   onZone: (id: string) => void,
 *   onShot: (id: string) => void,
 *   onRecord: () => void,
 *   onScreenshot: () => void,
 *   onFreeFly: () => void,
 *   onPlay: () => void,
 *   onRestart: () => void,
 *   onRes: (id: '1080p'|'1440p') => void,
 * }} handlers
 */
export function createPanel(handlers) {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const root = document.createElement('div');
  root.id = 'oc-cap';
  root.hidden = true;
  root.innerHTML = `
    <div class="cap-head">
      <span class="cap-title">CAPTURE</span>
      <span class="cap-dot" data-role="dot"></span>
      <span class="cap-sub" data-role="head-sub">?capture=1</span>
    </div>
    <div class="cap-row">
      <span class="cap-label">ZONE</span>
      <select data-role="zone" aria-label="Zone"></select>
    </div>
    <div class="cap-row">
      <span class="cap-label">SHOT</span>
      <select data-role="shot" aria-label="Shot"></select>
    </div>
    <div class="cap-row cap-row--btns">
      <button type="button" data-role="rec" aria-pressed="false">REC</button>
      <button type="button" data-role="png">PNG 2&times;</button>
      <button type="button" data-role="free" aria-pressed="false">FREE</button>
    </div>
    <div class="cap-row cap-row--btns">
      <button type="button" data-role="play" aria-pressed="false">PAUSE</button>
      <button type="button" data-role="restart">RESTART</button>
      <button type="button" data-role="hide">HIDE</button>
    </div>
    <div class="cap-row cap-row--btns">
      <span class="cap-label">RES</span>
      <button type="button" data-role="res-1080" aria-pressed="true">1080P</button>
      <button type="button" data-role="res-1440" aria-pressed="false">1440P</button>
      <span class="cap-tag" data-role="quality">Q HIGH</span>
    </div>
    <div class="cap-read">
      <div class="cap-tc" data-role="tc">T+ 00:00.000 / 00:00.000</div>
      <div class="cap-track"><i class="cap-fill" data-role="fill"></i></div>
      <div class="cap-meta">
        <span data-role="frames">F 0000</span>
        <span data-role="fps">-- FPS</span>
        <span data-role="size">1920&times;1080</span>
      </div>
    </div>
    <div class="cap-status" data-role="status"></div>
    <a class="cap-dl" data-role="dl" hidden></a>
    <div class="cap-hints">H PANEL · V REC · K PNG · SPACE PLAY · R RESTART · F FREE · P KEYFRAME · [ ] SHOT</div>
  `;

  document.body.appendChild(root);

  const el = (role) => root.querySelector(`[data-role="${role}"]`);
  const zoneSel = el('zone');
  const shotSel = el('shot');
  const recBtn = el('rec');
  const freeBtn = el('free');
  const playBtn = el('play');
  const res1080 = el('res-1080');
  const res1440 = el('res-1440');
  const fill = el('fill');
  const tc = el('tc');
  const frames = el('frames');
  const fps = el('fps');
  const size = el('size');
  const status = el('status');
  const dl = el('dl');
  const headSub = el('head-sub');

  zoneSel.addEventListener('change', () => handlers.onZone(zoneSel.value));
  shotSel.addEventListener('change', () => handlers.onShot(shotSel.value));
  recBtn.addEventListener('click', () => handlers.onRecord());
  el('png').addEventListener('click', () => handlers.onScreenshot());
  freeBtn.addEventListener('click', () => handlers.onFreeFly());
  playBtn.addEventListener('click', () => handlers.onPlay());
  el('restart').addEventListener('click', () => handlers.onRestart());
  el('hide').addEventListener('click', () => api.toggle(false));
  res1080.addEventListener('click', () => handlers.onRes('1080p'));
  res1440.addEventListener('click', () => handlers.onRes('1440p'));
  dl.addEventListener('click', (e) => e.stopPropagation());

  let zonesSig = '';
  let shotsSig = '';
  let last = {};

  const setText = (node, value) => {
    const v = String(value);
    if (node.__last !== v) {
      node.__last = v;
      node.textContent = v;
    }
  };

  const api = {
    root,

    /** Toggle panel visibility. */
    toggle(force) {
      const next = typeof force === 'boolean' ? force : root.hidden;
      root.hidden = !next;
      return next;
    },

    get visible() {
      return !root.hidden;
    },

    setStatus(text) {
      setText(status, text || '');
      last.status = text || '';
    },

    /**
     * @param {{
     *   zones: {id:string,label:string}[],
     *   zoneId: string,
     *   shots: {id:string,label:string}[],
     *   shotId: string,
     *   time: number,
     *   duration: number,
     *   playing: boolean,
     *   recording: boolean,
     *   freeFly: boolean,
     *   fps: number,
     *   res: string,
     *   sizeLabel: string,
     *   downloadUrl?: string|null,
     *   downloadName?: string,
     * }} state
     */
    refresh(state) {
      // Zone list (rebuilt only when the zone set changes).
      const zs = state.zones.map((z) => z.id).join('|');
      if (zs !== zonesSig) {
        zonesSig = zs;
        zoneSel.innerHTML = state.zones
          .map((z) => `<option value="${z.id}">${z.label}</option>`)
          .join('');
      }
      if (zoneSel.value !== state.zoneId) zoneSel.value = state.zoneId;

      // Shot list for the current zone.
      const ss = state.shots.map((s) => s.id).join('|');
      if (ss !== shotsSig) {
        shotsSig = ss;
        shotSel.innerHTML = state.shots
          .map((s) => `<option value="${s.id}">${s.label}</option>`)
          .join('');
      }
      if (shotSel.value !== state.shotId) shotSel.value = state.shotId;

      if (root.classList.contains('is-rec') !== state.recording) {
        root.classList.toggle('is-rec', state.recording);
      }
      setText(recBtn, state.recording ? 'STOP' : 'REC');
      recBtn.setAttribute('aria-pressed', String(state.recording));
      recBtn.classList.toggle('is-rec', state.recording);

      setText(freeBtn, 'FREE');
      freeBtn.setAttribute('aria-pressed', String(state.freeFly));
      setText(playBtn, state.playing ? 'PAUSE' : 'PLAY');
      playBtn.setAttribute('aria-pressed', String(!state.playing));
      res1080.setAttribute('aria-pressed', String(state.res === '1080p'));
      res1440.setAttribute('aria-pressed', String(state.res === '1440p'));

      setText(tc, `T+ ${formatTime(state.time)} / ${formatTime(state.duration)}`);
      const pct = state.duration > 0 ? Math.min(100, (state.time / state.duration) * 100) : 0;
      fill.style.width = `${pct.toFixed(2)}%`;

      setText(frames, `F ${String(state.frames ?? 0).padStart(4, '0')}`);
      setText(fps, state.fps ? `${state.fps} FPS` : '-- FPS');
      setText(size, state.sizeLabel);
      setText(headSub, state.recording ? 'REC' : '?capture=1');

      if (state.downloadUrl && state.downloadUrl !== last.downloadUrl) {
        dl.href = state.downloadUrl;
        dl.download = state.downloadName || 'overclock.webm';
        dl.textContent = `FILE ${state.downloadName || 'download'}`;
        dl.hidden = false;
      } else if (!state.downloadUrl && !dl.hidden) {
        dl.hidden = true;
        dl.removeAttribute('href');
      }
      last.downloadUrl = state.downloadUrl || null;

      if (typeof state.status === 'string' && state.status !== last.status) {
        api.setStatus(state.status);
      }
    },

    dispose() {
      root.remove();
    },
  };

  return api;
}
