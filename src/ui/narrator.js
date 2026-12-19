/**
 * AGENT/7B terminal log — the AI agent watching the run talks back through a
 * small typed log panel, top-left (DESIGN.md: IBM Plex Mono 13px, datasheet
 * restraint, square corners, 1px hairlines, no glow, no blur).
 *
 * - lines type on at ~45 chars/s with a block caret, then the caret goes
 * - max 3 entries visible; the oldest fades to the background as it is pushed up
 * - >= 6 s between lines (NARRATOR_COOLDOWN_S); critical events bypass it
 * - panel goes quiet (fade out) after 10 s of silence
 * - optional voice via Web Speech API: low pitch, off by default, key V toggles
 *
 * Contract: startNarrator(ctx) -> { dispose() }. It listens only to ctx.bus
 * (plus the V key) and owns no game state. The lead wires it into the game.
 */

import { pickLine, NARRATOR_COOLDOWN_S } from '../game/story.js';
import { loadSettings } from '../game/settings.js';

const STYLE_ID = 'overclock-narrator-styles';
const VOICE_KEY = 'overclock_narrator_voice';
const TYPE_CPS = 45; // characters per second
const MAX_LINES = 3; // visible log entries
const MAX_QUEUE = 2;
const IDLE_HIDE_S = 10;
const VOICE_PITCH = 0.5; // low, dry
const VOICE_RATE = 1.0;
const AGENT_PREFIX = 'AGENT/7B ›';
const STATUS_PREFIX = 'DRONE ›';

const STYLE_TEXT = `
  .oc-narrator {
    position: absolute;
    top: 18px;
    left: 24px;
    width: min(472px, calc(100vw - 48px));
    padding: 7px 10px 8px;
    background: rgba(10, 15, 12, 0.70);
    border: 1px solid rgba(233, 230, 220, 0.16);
    border-left: 2px solid #C9773A;
    border-radius: 0;
    box-sizing: border-box;
    font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    color: #E9E6DC;
    text-shadow: 0 1px 2px #000a;
    pointer-events: none;
    user-select: none;
    opacity: 0;
    transition: opacity 180ms ease-out;
    z-index: 12;
  }
  .oc-narrator.on { opacity: 1; }
  .oc-narrator.on.idle { opacity: 0; }
  .oc-narrator-line {
    display: block;
    overflow-wrap: anywhere;
  }
  .oc-narrator-line + .oc-narrator-line { margin-top: 3px; }
  .oc-narrator-line.r1 { opacity: 0.55; }
  .oc-narrator-line.r2 { opacity: 0.30; }
  .oc-narrator-prefix { color: #C9773A; }
  .oc-narrator-caret {
    display: inline-block;
    width: 7px;
    height: 12px;
    margin-left: 1px;
    vertical-align: -1px;
    background: #E9E6DC;
    animation: oc-narrator-blink 700ms steps(1, end) infinite;
  }
  @keyframes oc-narrator-blink { 50% { opacity: 0; } }
`;

/**
 * Inject the narrator stylesheet once.
 */
function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE_TEXT;
  document.head.appendChild(style);
}

/**
 * Voice flag: settings.js has no voice field today, so a settings flag wins if
 * the lead ever adds one, otherwise the module's own persisted toggle.
 * @returns {boolean}
 */
function readVoiceFlag() {
  try {
    const s = loadSettings();
    const flag = s ? (s.narratorVoice ?? s.voice) : undefined;
    if (typeof flag === 'boolean') return flag;
  } catch {
    // settings unavailable — fall through
  }
  try {
    const raw = localStorage.getItem(VOICE_KEY);
    if (raw !== null) return raw === '1';
  } catch {
    // storage unavailable
  }
  return false;
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @returns {{ dispose: () => void }}
 */
export function startNarrator(ctx) {
  ensureStyles();

  const bus = ctx.bus;
  /** @type {Array<() => void>} */
  const unsubs = [];

  const root = document.createElement('div');
  root.className = 'oc-narrator';
  root.setAttribute('role', 'log');
  (ctx.ui || document.body).appendChild(root);

  /** @type {{el: HTMLElement, textEl: HTMLElement}[]} newest last */
  const lines = [];
  /** @type {{text:string, prefix:string, critical:boolean, speak:boolean}[]} */
  const queue = [];
  /** @type {{textEl:HTMLElement, caret:HTMLElement, text:string, chars:number, acc:number} | null} */
  let typing = null;

  let disposed = false;
  let rafId = 0;
  let lastNow = 0;
  let lastFinishAt = -Infinity;
  let idleTimer = 0;
  let voiceOn = readVoiceFlag();

  // ------------------------------------------------------------------ DOM bits

  /**
   * @param {string} prefix
   */
  function addLine(prefix) {
    const el = document.createElement('div');
    el.className = 'oc-narrator-line';
    const p = document.createElement('span');
    p.className = 'oc-narrator-prefix';
    p.textContent = `${prefix} `;
    const textEl = document.createElement('span');
    textEl.className = 'oc-narrator-text';
    el.append(p, textEl);
    root.appendChild(el);

    const entry = { el, textEl };
    lines.push(entry);
    while (lines.length > MAX_LINES) {
      const old = lines.shift();
      old.el.remove();
    }
    reRank();
    return entry;
  }

  function reRank() {
    const n = lines.length;
    for (let i = 0; i < n; i++) {
      const rank = Math.min(2, n - 1 - i); // 0 = newest
      lines[i].el.className = `oc-narrator-line r${rank}`;
    }
  }

  function clearLines() {
    for (const l of lines) l.el.remove();
    lines.length = 0;
  }

  // ------------------------------------------------------------------- voice

  /**
   * @param {string} text
   */
  function speak(text) {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.pitch = VOICE_PITCH;
      u.rate = VOICE_RATE;
      u.volume = 0.9;
      speechSynthesis.speak(u);
    } catch {
      // voice output is optional
    }
  }

  function stopSpeaking() {
    if (typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  /**
   * @param {boolean} on
   */
  function setVoice(on) {
    voiceOn = on;
    try {
      localStorage.setItem(VOICE_KEY, on ? '1' : '0');
    } catch {
      // storage unavailable
    }
    if (!on) stopSpeaking();
    push({
      text: on ? 'VOICE OUTPUT ON' : 'VOICE OUTPUT OFF',
      prefix: STATUS_PREFIX,
      critical: true,
      speak: false,
    });
  }

  function onKeydown(e) {
    if (e.code !== 'KeyV' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = /** @type {HTMLElement | null} */ (e.target);
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    setVoice(!voiceOn);
  }

  // ------------------------------------------------------------ line pipeline

  /**
   * @param {{text:string, prefix?:string, critical?:boolean, speak?:boolean}} entry
   */
  function push(entry) {
    if (disposed) return;
    const wasIdle = root.classList.contains('idle');
    clearIdle();
    root.classList.add('on');
    const full = {
      text: entry.text,
      prefix: entry.prefix ?? AGENT_PREFIX,
      critical: entry.critical === true,
      speak: entry.speak !== false,
    };

    if (full.critical) {
      // Critical lines jump the queue and clear stale non-critical chatter.
      if (wasIdle) clearLines();
      if (typing) finishTyping();
      for (let i = queue.length - 1; i >= 0; i--) {
        if (!queue[i].critical) queue.splice(i, 1);
      }
      beginLine(full);
      ensureLoop();
      return;
    }

    if (wasIdle) clearLines();
    if (queue.length >= MAX_QUEUE) queue.shift();
    queue.push(full);
    ensureLoop();
  }

  /**
   * @param {{text:string, prefix:string, speak:boolean}} entry
   */
  function beginLine(entry) {
    const line = addLine(entry.prefix);
    const caret = document.createElement('span');
    caret.className = 'oc-narrator-caret';
    line.el.appendChild(caret);
    typing = { textEl: line.textEl, caret, text: entry.text, chars: 0, acc: 0 };
    lastNow = performance.now();
    if (entry.speak && voiceOn) speak(entry.text);
  }

  function finishTyping() {
    if (!typing) return;
    typing.textEl.textContent = typing.text;
    typing.caret.remove();
    typing = null;
    lastFinishAt = performance.now();
  }

  function ensureLoop() {
    if (disposed || rafId) return;
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  /**
   * @param {number} now rAF timestamp (performance.now() origin)
   */
  function tick(now) {
    rafId = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;

    if (typing) {
      typing.acc += dt * TYPE_CPS;
      const n = Math.min(typing.text.length, Math.floor(typing.acc));
      if (n !== typing.chars) {
        typing.chars = n;
        typing.textEl.textContent = typing.text.slice(0, n);
      }
      if (n >= typing.text.length) finishTyping();
    }

    if (!typing && queue.length > 0) {
      const next = queue[0];
      const ready = next.critical || now - lastFinishAt >= NARRATOR_COOLDOWN_S * 1000;
      if (ready) {
        queue.shift();
        beginLine(next);
      }
    }

    if (typing || queue.length > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      scheduleIdle();
    }
  }

  function scheduleIdle() {
    clearIdle();
    idleTimer = setTimeout(() => {
      idleTimer = 0;
      if (!typing && queue.length === 0) root.classList.add('idle');
    }, IDLE_HIDE_S * 1000);
  }

  function clearIdle() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
    root.classList.remove('idle');
  }

  // ------------------------------------------------------------- bus handlers

  /**
   * @param {string} event
   * @param {{zone?:string, cause?:string, name?:string}} [scope]
   */
  function emitLine(event, scope) {
    const line = pickLine(event, scope);
    if (line) push({ text: line.text, critical: line.critical, speak: true });
  }

  /**
   * @param {string} event
   * @param {(data:any) => {zone?:string, cause?:string, name?:string} | void} [scopeOf]
   */
  function listen(event, scopeOf) {
    unsubs.push(
      bus.on(event, (data) => {
        if (disposed) return;
        emitLine(event, scopeOf ? scopeOf(data) || {} : undefined);
      }),
    );
  }

  listen('level:start', (d) => ({ zone: d?.id }));
  listen('level:complete', (d) => ({ zone: d?.id }));
  listen('checkpoint');
  listen('player:death', (d) => ({ cause: d?.cause }));
  listen('throttle:start');
  listen('event:start', (d) => ({ name: typeof d?.name === 'string' ? d.name.trim().toUpperCase() : '' }));
  listen('reveal:start');

  // 'token' picks between two banks: first pickup, then every 5th.
  unsubs.push(
    bus.on('token', (d) => {
      if (disposed) return;
      const count = typeof d?.count === 'number' ? d.count : 0;
      const bank = count === 1 ? 'token:first' : count > 0 && count % 5 === 0 ? 'token:5' : null;
      if (bank) emitLine(bank);
    }),
  );

  // -------------------------------------------------------------------- wiring

  window.addEventListener('keydown', onKeydown);

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const off of unsubs) off();
    unsubs.length = 0;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
    window.removeEventListener('keydown', onKeydown);
    stopSpeaking();
    root.remove();
  }

  return { dispose };
}
