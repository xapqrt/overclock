/**
 * Datasheet UI stylesheet per DESIGN.md:
 * - Self-hosted IBM Plex Mono + Barlow Condensed from /fonts/
 * - Fixed size scale: 11 / 13 / 16 / 22 / 32 / 64 px
 * - Strict palette: ink, ink-dim, mask, copper, gold, amber, therm
 * - Square corners (0-2px), 1px hairlines, no blur/glow slop
 */

const STYLE_ID = 'overclock-hud-styles';

export function injectUIStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @font-face {
      font-family: 'IBM Plex Mono';
      src: url('/fonts/ibm-plex-mono-400.woff2') format('woff2');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'IBM Plex Mono';
      src: url('/fonts/ibm-plex-mono-500.woff2') format('woff2');
      font-weight: 500;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'IBM Plex Mono';
      src: url('/fonts/ibm-plex-mono-600.woff2') format('woff2');
      font-weight: 600;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Barlow Condensed';
      src: url('/fonts/barlow-condensed-400.woff2') format('woff2');
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Barlow Condensed';
      src: url('/fonts/barlow-condensed-500.woff2') format('woff2');
      font-weight: 500;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'Barlow Condensed';
      src: url('/fonts/barlow-condensed-600.woff2') format('woff2');
      font-weight: 600;
      font-style: normal;
      font-display: swap;
    }

    :root {
      --ink: #E9E6DC;
      --ink-dim: #8D8A80;
      --mask: #0A0F0C;
      --mask-70: rgba(10, 15, 12, 0.70);
      --copper: #C9773A;
      --gold: #D8AE4E;
      --amber: #FFB020;
      --therm: #FF3B2F;
      --delta-good: #38FF9C;
      --delta-bad: #FF3B2F;
    }

    #ui {
      font-family: 'IBM Plex Mono', monospace;
      color: var(--ink);
      user-select: none;
      -webkit-font-smoothing: antialiased;
      font-variant-numeric: tabular-nums;
      font-size: 13px;
    }

    #ui *:focus {
      outline: 1px solid var(--copper);
      outline-offset: 2px;
    }

    .oc-label {
      font-family: 'Barlow Condensed', sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.11em;
    }

    .oc-hud {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      visibility: hidden;
      transition: opacity 150ms ease-out, visibility 150ms ease-out;
    }
    .oc-hud.visible { opacity: 1; visibility: visible; }

    /* Top-centre: Run Timer + Thermal Throttle alert */
    .oc-top-center {
      position: absolute;
      top: 18px;
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9), 0 0 12px rgba(0, 0, 0, 0.45);
    }
    .oc-run-timer {
      font-size: 16px;
      font-weight: 500;
      letter-spacing: 0.04em;
      color: var(--ink);
    }
    .oc-split-row {
      margin-top: 3px;
      font-size: 11px;
      color: var(--ink-dim);
      letter-spacing: 0.04em;
      display: flex;
      justify-content: center;
      gap: 10px;
    }
    .oc-delta-good { color: var(--delta-good); }
    .oc-delta-bad { color: var(--delta-bad); }
    .oc-event-alert {
      margin-top: 6px;
      padding: 2px 10px;
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.14em;
      color: var(--amber);
      background: rgba(10, 15, 12, 0.72);
      border-left: 2px solid var(--amber);
      border-right: 2px solid var(--amber);
      text-transform: uppercase;
      display: none;
    }
    .oc-event-alert.active { display: inline-block; }
    .oc-throttle-alert {
      margin-top: 6px;
      padding: 2px 10px;
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.14em;
      color: var(--therm);
      background: rgba(10, 15, 12, 0.78);
      text-transform: uppercase;
      display: none;
    }
    .oc-throttle-alert.active { display: block; }

    /* Top-right: Tokens */
    .oc-top-right {
      position: absolute;
      top: 18px;
      right: 24px;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 3px 8px;
      background: rgba(10, 15, 12, 0.45);
      font-size: 16px;
      font-weight: 500;
      color: var(--ink);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
      transition: color 40ms ease-out;
    }
    .oc-top-right.flash {
      color: var(--gold);
    }
    .oc-token-hex {
      width: 14px;
      height: 14px;
      display: inline-block;
      flex-shrink: 0;
    }

    /* Bottom-left: Hero Core Temperature + 10s Oscilloscope + Tick Gauge */
    .oc-bottom-left {
      position: absolute;
      bottom: 22px;
      left: 24px;
      width: 248px;
      padding: 10px 12px 8px;
      background: linear-gradient(180deg, rgba(10, 15, 12, 0.36) 0%, rgba(10, 15, 12, 0.68) 100%);
      border-left: 2px solid rgba(233, 230, 220, 0.25);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
    }
    .oc-temp-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 2px;
    }
    .oc-temp-label {
      font-size: 11px;
      color: var(--ink-dim);
    }
    .oc-temp-limit {
      font-size: 11px;
      color: var(--ink-dim);
    }
    .oc-temp-num {
      font-size: 64px;
      font-weight: 400;
      line-height: 0.95;
      letter-spacing: -0.02em;
      color: var(--ink);
      margin-bottom: 8px;
      transition: color 120ms ease-out;
    }
    .oc-temp-num.amber { color: var(--amber); }
    .oc-temp-num.therm { color: var(--therm); }
    .oc-temp-unit {
      font-size: 22px;
      color: var(--ink-dim);
      margin-left: 2px;
    }

    .oc-scope {
      width: 248px;
      height: 36px;
      display: block;
      border-bottom: 1px solid rgba(233, 230, 220, 0.25);
      border-left: 1px solid rgba(233, 230, 220, 0.25);
      margin-bottom: 6px;
    }

    .oc-gauge-bar {
      position: relative;
      height: 4px;
      background: rgba(233, 230, 220, 0.14);
      margin-bottom: 4px;
    }
    .oc-gauge-fill {
      height: 100%;
      width: 100%;
      transform: scaleX(0);
      transform-origin: left center;
      background: var(--ink);
      transition: transform 60ms linear, background-color 120ms ease-out;
    }
    .oc-gauge-fill.amber { background: var(--amber); }
    .oc-gauge-fill.therm { background: var(--therm); }

    .oc-gauge-ticks {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: var(--ink-dim);
    }

    /* Crosshair (4px dot + 1px gap ring) & Dash tick/bar underneath */
    .oc-crosshair {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 14px;
      height: 14px;
      pointer-events: none;
    }
    .oc-ch-ring {
      position: absolute;
      inset: 0;
      border: 1px solid rgba(233, 230, 220, 0.72);
      border-radius: 50%;
    }
    .oc-ch-dot {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 4px;
      height: 4px;
      transform: translate(-50%, -50%);
      background: var(--ink);
      border-radius: 50%;
    }
    .oc-dash-ind {
      position: absolute;
      top: calc(50% + 14px);
      left: 50%;
      transform: translateX(-50%);
      pointer-events: none;
    }
    .oc-dash-tick {
      width: 1px;
      height: 5px;
      background: var(--ink);
      margin: 0 auto;
    }
    .oc-dash-track {
      width: 34px;
      height: 2px;
      background: rgba(233, 230, 220, 0.22);
      display: none;
    }
    .oc-dash-fill {
      height: 100%;
      width: 100%;
      transform: scaleX(0);
      transform-origin: left center;
      background: var(--ink);
    }
    .oc-dash-ind.charging .oc-dash-tick { display: none; }
    .oc-dash-ind.charging .oc-dash-track { display: block; }

    /* Fade-in / Fade-out transient readout (2s) */
    .oc-transient {
      position: absolute;
      bottom: 24px;
      right: 24px;
      text-align: right;
      font-size: 13px;
      color: var(--ink);
      text-shadow: 0 1px 2px #000a;
      opacity: 0;
      transition: opacity 150ms ease-out;
    }
    .oc-transient.show { opacity: 1; }
    .oc-transient.crit { color: var(--therm); }

    /* Spatial brackets for Exit / Coolers (>30m or off-screen) */
    .oc-spatial-layer {
      position: absolute;
      inset: 0;
      overflow: hidden;
      pointer-events: none;
    }
    .oc-marker {
      position: absolute;
      font-size: 11px;
      color: var(--ink);
      text-shadow: 0 1px 2px #000a;
      white-space: nowrap;
      padding: 2px 5px;
      border-left: 1px solid var(--ink);
      border-right: 1px solid var(--ink);
      transform: translate(-50%, -50%);
    }
    .oc-marker.cooler {
      color: var(--ink-dim);
      border-color: var(--ink-dim);
    }
    .oc-marker.under-sub { opacity: 0.12; }
    .oc-lock-hint {
      position: absolute;
      left: 50%;
      top: 58%;
      transform: translateX(-50%);
      font-size: 11px;
      letter-spacing: 0.14em;
      color: var(--ink);
      text-shadow: 0 1px 3px #000c;
      opacity: 0;
      transition: opacity 200ms ease-out;
      pointer-events: none;
    }
    .oc-lock-hint.on { opacity: 0.8; }
    .oc-controls-strip {
      position: absolute;
      left: 50%;
      top: 64px;
      transform: translateX(-50%);
      max-width: calc(100vw - 40px);
      padding: 5px 10px;
      font-size: 11px;
      letter-spacing: 0.1em;
      line-height: 1.5;
      text-align: center;
      color: var(--ink);
      background: rgba(8, 12, 10, 0.62);
      border: 1px solid rgba(255, 255, 255, 0.08);
      opacity: 0;
      transition: opacity 400ms ease-out;
      pointer-events: none;
    }
    .oc-controls-strip.on { opacity: 0.92; }
    .oc-sound-hint { top: auto; bottom: 14px; z-index: 60; }

    /* Level intro card: Barlow Condensed 64px + datasheet line */
    .oc-intro {
      position: absolute;
      top: 24%;
      left: 48px;
      padding: 8px 18px 10px 14px;
      background: linear-gradient(90deg, rgba(10, 15, 12, 0.78) 0%, rgba(10, 15, 12, 0.42) 78%, rgba(10, 15, 12, 0.0) 100%);
      border-left: 2px solid var(--copper);
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
      opacity: 0;
      transform: translateY(-6px);
      transition: opacity 150ms ease-out, transform 150ms ease-out;
    }
    .oc-intro.show {
      opacity: 1;
      transform: translateY(0);
    }
    .oc-intro-title {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 64px;
      font-weight: 600;
      line-height: 0.95;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink);
    }
    .oc-intro-spec {
      margin-top: 6px;
      font-size: 13px;
      color: rgba(233, 230, 220, 0.80);
      letter-spacing: 0.06em;
    }

    /* Meta effects: Scanline tear & Damage vignette & Respawn 150ms cut */
    .oc-tear {
      position: absolute;
      inset: 0;
      pointer-events: none;
      display: none;
      background: repeating-linear-gradient(
        to bottom,
        transparent 0px,
        transparent 3px,
        rgba(10, 15, 12, 0.28) 3px,
        rgba(10, 15, 12, 0.28) 4px
      );
    }
    .oc-tear.active { display: block; }

    .oc-dmg-vignette {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      border: 14px solid rgba(255, 59, 47, 0.55);
      transition: opacity 120ms ease-out;
    }
    .oc-dmg-vignette.show { opacity: 1; }

    .oc-cut {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: var(--mask);
      opacity: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      letter-spacing: 0.14em;
      color: var(--therm);
      transition: opacity 80ms ease-out;
      z-index: 30;
    }
    .oc-cut.show { opacity: 1; }

    /* Left-aligned Datasheet Menu Overlay */
    .oc-menu-layer {
      position: absolute;
      inset: 0;
      display: none;
      background: linear-gradient(90deg, rgba(10, 15, 12, 0.70) 0%, rgba(10, 15, 12, 0.35) 55%, rgba(10, 15, 12, 0.0) 100%);
      pointer-events: auto;
      z-index: 20;
    }
    .oc-menu-layer.open { display: block; }

    .oc-menu-col {
      position: absolute;
      top: 12%;
      left: 48px;
      width: min(540px, calc(100vw - 96px));
      transition: opacity 150ms ease-out;
    }
    .oc-menu-col.wide {
      top: 15%;
      width: min(760px, calc(100vw - 96px));
      background: var(--mask-70);
      border: 1px solid rgba(233, 230, 220, 0.18);
      padding: 24px 28px;
      border-radius: 2px;
    }

    .oc-spec-kicker {
      font-size: 11px;
      color: var(--ink-dim);
      letter-spacing: 0.12em;
      margin-bottom: 6px;
    }
    .oc-menu-title {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 64px;
      font-weight: 600;
      line-height: 0.94;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink);
      margin: 0 0 8px 0;
    }
    .oc-title-lines { display: flex; flex-direction: column; gap: 2px; }
    .oc-title-lines span { white-space: nowrap; }
    .oc-title-lines .oc-keys { color: var(--ink-dim); opacity: 0.85; }
    .oc-credits { border-collapse: collapse; margin: 0 0 18px 0; font-size: 11px; line-height: 1.5; color: var(--ink-dim); }
    .oc-credits td { padding: 3px 14px 3px 0; vertical-align: top; border-top: 1px solid rgba(233, 230, 220, 0.12); }
    .oc-credits td:first-child { font-family: 'Barlow Condensed', sans-serif; letter-spacing: 0.12em; color: var(--ink); white-space: nowrap; }
    .oc-menu-subtitle {
      font-size: 13px;
      color: var(--ink-dim);
      margin: 0 0 28px 0;
      line-height: 1.5;
    }

    .oc-menu-list {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      /* Round 14: the settings list grew past short windows and cut off BACK; it now scrolls, and the selected
         row is kept in view (screens.js applySelection). */
      max-height: calc(88vh - 140px);
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      padding-right: 6px;
    }
    .oc-menu-item {
      appearance: none;
      background: transparent;
      border: none;
      border-left: 3px solid transparent;
      border-radius: 0;
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 22px;
      font-weight: 500;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--ink);
      padding: 6px 16px 6px 12px;
      min-width: 280px;
      text-align: left;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      transition: background-color 140ms ease-out, color 140ms ease-out, border-color 140ms ease-out;
    }
    /* long lists (settings): smaller rows so 16 rows fit a 720 px window; scrolls below that */
    .oc-menu-list.dense { gap: 1px; max-height: calc(100vh - 22vh - 90px); overflow-y: auto; }
    .oc-menu-list.dense .oc-menu-item { font-size: 17px; padding: 3px 14px 3px 10px; min-width: 300px; }
    .oc-menu-item.selected {
      background: var(--ink);
      color: var(--mask);
      border-left-color: var(--copper);
    }
    .oc-menu-item:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
    .oc-item-meta {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 13px;
      color: inherit;
      opacity: 0.78;
    }

    /* Bill of Materials (Upgrades) & Datasheet Tables */
    .oc-bom-table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0 20px 0;
      font-size: 13px;
    }
    .oc-bom-table th {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.12em;
      color: var(--ink-dim);
      text-align: left;
      padding: 6px 8px;
      border-bottom: 1px solid rgba(233, 230, 220, 0.25);
    }
    .oc-bom-table td {
      padding: 10px 8px;
      border-bottom: 1px solid rgba(233, 230, 220, 0.1);
      vertical-align: middle;
    }
    .oc-bom-pn {
      color: var(--copper);
      font-weight: 500;
      white-space: nowrap;
    }
    .oc-bom-cost {
      color: var(--gold);
      white-space: nowrap;
    }

    .oc-inline-btn {
      appearance: none;
      background: transparent;
      border: 1px solid var(--ink-dim);
      border-radius: 1px;
      color: var(--ink);
      font-family: 'IBM Plex Mono', monospace;
      font-size: 11px;
      padding: 5px 10px;
      cursor: pointer;
      text-transform: uppercase;
      transition: background-color 140ms ease-out, color 140ms ease-out, border-color 140ms ease-out;
    }
    .oc-inline-btn:hover:not(:disabled) {
      background: var(--ink);
      color: var(--mask);
      border-color: var(--ink);
    }
    .oc-inline-btn.oc-nav-focus:not(:disabled) {
      outline: 1px solid var(--copper);
      outline-offset: 2px;
      color: var(--ink);
    }
    .oc-inline-btn.installed {
      border-color: var(--copper);
      color: var(--copper);
    }
    .oc-inline-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .oc-report-line {
      padding: 12px 14px;
      border: 1px solid var(--ink-dim);
      border-left: 3px solid var(--copper);
      background: rgba(10, 15, 12, 0.70);
      font-size: 13px;
      color: var(--ink);
      margin: 14px 0 18px 0;
      letter-spacing: 0.03em;
    }

    .oc-grid-kv {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 14px 0;
      padding: 12px 0;
      border-top: 1px solid rgba(233, 230, 220, 0.2);
      border-bottom: 1px solid rgba(233, 230, 220, 0.2);
    }
    .oc-kv-k {
      font-size: 11px;
      color: var(--ink-dim);
      margin-bottom: 3px;
    }
    .oc-kv-v {
      font-size: 22px;
      color: var(--ink);
    }

    .oc-actions-row {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 12px;
    }

    /* Datasheet Loading Overlay (real progress line + asset name, no spinner) */
    .oc-loading {
      position: absolute;
      inset: 0;
      background: var(--mask);
      display: none;
      align-items: flex-end;
      justify-content: flex-start;
      padding: 48px;
      z-index: 40;
      pointer-events: auto;
    }
    .oc-loading.open { display: flex; }
    .oc-loading-box {
      width: min(560px, 100%);
    }
    .oc-loading-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 10px;
    }
    .oc-loading-title {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 22px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: var(--ink);
    }
    .oc-loading-pct {
      font-size: 13px;
      color: var(--copper);
    }
    .oc-loading-track {
      width: 100%;
      height: 2px;
      background: rgba(233, 230, 220, 0.18);
      margin-bottom: 10px;
    }
    .oc-loading-fill {
      width: 0%;
      height: 100%;
      background: var(--copper);
      transition: width 80ms linear;
    }
    .oc-loading-asset {
      font-size: 11px;
      color: var(--ink-dim);
      letter-spacing: 0.05em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .oc-loading-tip {
      margin-top: 18px;
      font-size: 12px;
      line-height: 1.5;
      color: var(--ink-dim);
      opacity: 0.85;
      white-space: normal;
      max-width: 420px;
    }

    /* Full-bleed Photorealistic Frame Complete Reveal Plate */
    .oc-frame-reveal {
      position: absolute;
      inset: 0;
      background: #02040a;
      overflow: hidden;
      cursor: pointer;
    }
    .oc-frame-reveal-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transform: scale(1.0);
      animation: oc-ken-burns 5.6s ease-out forwards;
    }
    @keyframes oc-ken-burns {
      from { transform: scale(1.0); filter: brightness(1.12) contrast(1.04); }
      to { transform: scale(1.075); filter: brightness(1.0) contrast(1.06); }
    }
    .oc-frame-reveal-rain {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: radial-gradient(ellipse at center, transparent 48%, rgba(2, 4, 10, 0.52) 100%);
    }
    .oc-frame-reveal-stamp {
      position: absolute;
      bottom: 26px;
      left: 32px;
      padding: 8px 14px;
      background: rgba(10, 15, 12, 0.80);
      border-left: 2px solid var(--copper);
      font-size: 12px;
      letter-spacing: 0.08em;
      color: var(--ink);
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
    }
  
.oc-prompt {
  position: fixed; left: 0; top: 0; z-index: 30; pointer-events: none;
  margin: -34px 0 0 14px; padding: 3px 7px 3px 9px;
  font: 500 11px/1.35 'IBM Plex Mono', ui-monospace, monospace; letter-spacing: 0.04em;
  color: rgba(236, 242, 246, 0.96); background: rgba(8, 11, 14, 0.8);
  border-left: 2px solid rgba(120, 196, 255, 0.85); white-space: nowrap;
}
.oc-prompt::before {
  content: ''; position: absolute; left: -14px; top: 100%; width: 14px; height: 1px;
  background: rgba(120, 196, 255, 0.6); transform-origin: right; transform: rotate(-38deg);
}

/* ---- 2026-12-20 UI pass: fewer, quieter elements (docs/QUALITY_REPORT.md "UI pass 2") ----
   Temperature stays the one colour-changing element; everything else is small, dim and panel-free. */
.oc-bottom-left {
  background: none; border-left: none; padding: 0; width: 210px; bottom: 26px; left: 30px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.85);
}
.oc-temp-head, .oc-scope, .oc-gauge-ticks { display: none; }
.oc-temp-num { font-size: 52px; margin-bottom: 6px; }
.oc-temp-unit { font-size: 18px; }
.oc-gauge-bar { height: 3px; background: rgba(233, 230, 220, 0.12); }
.oc-top-center { top: 16px; }
.oc-run-timer { font-size: 14px; font-weight: 400; color: rgba(233, 230, 220, 0.78); }
.oc-split-row { display: none; }
.oc-split-row:has(> [data-seg-delta]:not(:empty)) { display: flex; } /* only when racing a best time */
.oc-top-right { opacity: 0.82; }
.oc-transient { opacity: 0.85; font-size: 11px; }

`;
  document.head.appendChild(style);
}

/**
 * Format seconds as m:ss.mmm (per DESIGN.md).
 * @param {number} sec
 */
export function formatTimeMs(sec) {
  const s = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000);
  return `${mins}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Format signed speedrun delta as +m:ss.mmm or -m:ss.mmm.
 * @param {number} deltaSec
 */
export function formatDeltaMs(deltaSec) {
  const sign = deltaSec <= 0 ? '-' : '+';
  return `${sign}${formatTimeMs(Math.abs(deltaSec))}`;
}
