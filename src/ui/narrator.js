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
 * (plus the V key) and owns no game state.
 */

import { pickLine, NARRATOR_COOLDOWN_S, CHATTER_EVENTS, SPEAKERS, hasSeenBank } from '../game/story.js';
import { speakLine, stopVoice, voiceRemainingMs, voiceInfo, loadVoiceManifest } from '../audio/voice.js';
import { loadSettings } from '../game/settings.js';

const STYLE_ID = 'overclock-narrator-styles';
const VOICE_KEY = 'overclock_voice_v2'; // v2: recorded voice files (v1 was the browser speech API, default off)
const SCENE_GAP_MS = 260; // pause between two spoken lines of a scene
const TYPE_CPS = 48; // characters per second
const MAX_LINES = 3; // visible log entries
const MAX_QUEUE = 6; // a scene is up to four lines
const IDLE_HIDE_S = 11;
const VOICE_PITCH = 0.55; // low, dry
const VOICE_RATE = 1.02;
const AGENT_PREFIX = 'AGENT/7B ›';
const LOG_PREFIX = 'LOG ›';
const DEATH_STREAK = 3; // deaths at one checkpoint before the supportive line
const DEATH_QUIET_S = 30; // then no death chatter for this long

/** NARRATOR setting: 'full' | 'story' (no chatter) | 'off' (records only). */
function narratorMode() {
  try {
    const m = loadSettings()?.narrator;
    return m === 'story' || m === 'off' ? m : 'full';
  } catch {
    return 'full';
  }
}
const STATUS_PREFIX = 'DRONE ›';

const STYLE_TEXT = `
  .oc-narrator {
    position: absolute;
    top: 18px;
    left: 24px;
    width: min(468px, calc(100vw - 48px));
    padding: 0;
    background: rgba(10, 15, 12, 0.84);
    border: 1px solid rgba(233, 230, 220, 0.22);
    border-left: 2px solid #C9773A;
    border-radius: 0;
    box-sizing: border-box;
    font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    color: #E9E6DC;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
    pointer-events: none;
    user-select: none;
    opacity: 0;
    transition: opacity 180ms ease-out, border-left-color 150ms ease-out;
    z-index: 45; /* above the frame-reveal plate so the closing conversation is readable over the photograph */
  }
  .oc-narrator.on { opacity: 1; }
  .oc-narrator.on.idle { opacity: 0; }
  .oc-narrator.alert { border-left-color: #FF3B2F; }
  .oc-narrator-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 3px 10px;
    border-bottom: 1px solid rgba(233, 230, 220, 0.12);
    font-family: 'Barlow Condensed', sans-serif;
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #8D8A80;
  }
  .oc-narrator-head .oc-narrator-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: 6px;
    background: #C9773A;
    vertical-align: 1px;
    opacity: 0.6;
  }
  .oc-narrator.typing .oc-narrator-dot { opacity: 1; }
  .oc-narrator.alert .oc-narrator-dot { background: #FF3B2F; }
  .oc-narrator-voice { color: #8D8A80; }
  .oc-narrator-skip { color: #6E6B63; margin-left: 10px; }
  .oc-narrator-line[data-speaker="watchdog"] .oc-narrator-prefix { color: #E2664E; }
  .oc-narrator-line[data-speaker="holt"] .oc-narrator-prefix { color: #D7B46A; }
  .oc-narrator-line[data-speaker="holt"] .oc-narrator-text { font-style: italic; }
  .oc-narrator-voice.on { color: #C9773A; }
  .oc-narrator-body {
    padding: 7px 10px 8px;
  }
  .oc-narrator-line {
    display: block;
    overflow-wrap: anywhere;
  }
  .oc-narrator-line + .oc-narrator-line { margin-top: 4px; }
  .oc-narrator-line.r1 { opacity: 0.56; }
  .oc-narrator-line.r2 { opacity: 0.30; }
  .oc-narrator-prefix { color: #C9773A; }
  .oc-narrator-line.alert-line .oc-narrator-prefix { color: #FF3B2F; }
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

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE_TEXT;
  document.head.appendChild(style);
}

function readVoiceFlag() {
  try {
    const raw = localStorage.getItem(VOICE_KEY);
    if (raw !== null) return raw === '1';
  } catch {
    // storage unavailable
  }
  return true; // voices on by default
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @returns {{ dispose: () => void }}
 */
export function startNarrator(ctx) {
  ensureStyles();

  const bus = ctx.bus;
  loadVoiceManifest();
  /** @type {Array<() => void>} */
  const unsubs = [];

  const root = document.createElement('div');
  root.className = 'oc-narrator';
  root.setAttribute('role', 'log');
  root.innerHTML = `
    <div class="oc-narrator-head">
      <span><span class="oc-narrator-dot"></span>AGENT/7B // JOB 1142</span>
      <span class="oc-narrator-voice" data-voice>[V] VOICE OFF</span><span class="oc-narrator-skip">[⌫] SKIP</span>
    </div>
    <div class="oc-narrator-body" data-body></div>
  `;
  (ctx.ui || document.body).appendChild(root);

  const bodyEl = root.querySelector('[data-body]');
  const voiceEl = root.querySelector('[data-voice]');

  /** @type {{el: HTMLElement, textEl: HTMLElement, alert: boolean}[]} newest last */
  const lines = [];
  /** @type {{text:string, prefix:string, critical:boolean, speak:boolean, alert:boolean}[]} */
  const queue = [];
  /** @type {{textEl:HTMLElement, caret:HTMLElement, text:string, chars:number, acc:number} | null} */
  let typing = null;

  let disposed = false;
  let rafId = 0;
  let lastNow = 0;
  let lastFinishAt = -Infinity;
  let voiceEndedAt = -Infinity;
  let idleTimer = 0;
  let alertTimer = 0;
  let voiceOn = readVoiceFlag();
  let currentZone = 'intake';

  function syncVoiceLabel() {
    if (!voiceEl) return;
    voiceEl.textContent = voiceOn ? '[V] VOICE ON' : '[V] VOICE OFF';
    voiceEl.classList.toggle('on', voiceOn);
  }
  syncVoiceLabel();

  function addLine(prefix, alert = false, speaker = 'agent') {
    const el = document.createElement('div');
    el.dataset.speaker = speaker;
    el.className = alert ? 'oc-narrator-line alert-line' : 'oc-narrator-line';
    const p = document.createElement('span');
    p.className = 'oc-narrator-prefix';
    p.textContent = `${prefix} `;
    const textEl = document.createElement('span');
    textEl.className = 'oc-narrator-text';
    el.append(p, textEl);
    bodyEl.appendChild(el);

    const entry = { el, textEl, alert };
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
      const rank = Math.min(2, n - 1 - i);
      const alertCls = lines[i].alert ? ' alert-line' : '';
      lines[i].el.className = `oc-narrator-line r${rank}${alertCls}`;
    }
  }

  function clearLines() {
    for (const l of lines) l.el.remove();
    lines.length = 0;
  }

  function hideNow() {
    clearIdle();
    if (typing) finishTyping();
    queue.length = 0;
    clearLines();
    root.classList.remove('on', 'idle', 'alert', 'typing');
  }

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
      // optional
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

  function setVoice(on) {
    voiceOn = on;
    syncVoiceLabel();
    try {
      localStorage.setItem(VOICE_KEY, on ? '1' : '0');
    } catch {
      // storage unavailable
    }
    if (!on) {
      stopSpeaking();
      stopVoice();
    }
    push({
      text: on ? 'VOICE OUTPUT ON' : 'VOICE OUTPUT OFF',
      prefix: STATUS_PREFIX,
      critical: true,
      speak: false,
      alert: false,
    });
  }

  function onKeydown(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code !== 'KeyV' && e.code !== 'Backspace') return;
    const t = /** @type {HTMLElement | null} */ (e.target);
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.code === 'Backspace') {
      skipLine();
      return;
    }
    setVoice(!voiceOn);
  }

  /** Skip the line being spoken/typed; the next queued line (e.g. the rest of a scene) follows at once. */
  function skipLine() {
    if (!typing && voiceRemainingMs() <= 0) return;
    stopVoice();
    stopSpeaking();
    if (typing) finishTyping();
    lastFinishAt = -Infinity;
    skipGate = true;
  }
  let skipGate = false;
  bus.on('narrator:skip', () => skipLine());

  function setAlertPulse(on) {
    if (alertTimer) {
      clearTimeout(alertTimer);
      alertTimer = 0;
    }
    root.classList.toggle('alert', on);
    if (on) {
      alertTimer = setTimeout(() => {
        alertTimer = 0;
        root.classList.remove('alert');
      }, 4500);
    }
  }

  function push(entry) {
    if (disposed) return;
    const wasIdle = root.classList.contains('idle');
    clearIdle();
    root.classList.add('on');
    const full = {
      text: entry.text,
      prefix: entry.prefix ?? AGENT_PREFIX,
      critical: entry.critical === true,
      fast: entry.fast === true,
      speaker: entry.speaker || 'agent',
      speak: entry.speak !== false,
      alert: entry.alert === true,
    };

    if (full.critical) {
      if (wasIdle) clearLines();
      if (typing) finishTyping();
      stopVoice();
      for (let i = queue.length - 1; i >= 0; i--) {
        if (!queue[i].critical && !queue[i].fast) queue.splice(i, 1);
      }
      if (full.alert) setAlertPulse(true);
      beginLine(full);
      ensureLoop();
      return;
    }

    if (wasIdle) clearLines();
    if (queue.length >= MAX_QUEUE) queue.shift();
    queue.push(full);
    ensureLoop();
  }

  function beginLine(entry) {
    const line = addLine(entry.prefix, entry.alert, entry.speaker);
    const caret = document.createElement('span');
    caret.className = 'oc-narrator-caret';
    line.el.appendChild(caret);
    // Voiced line: the subtitle types out over ~85 % of the clip so text and voice finish together
    let cps = TYPE_CPS;
    let voiced = 0;
    if (entry.speak && voiceOn) {
      voiced = speakLine(entry.speaker || 'agent', entry.text);
      if (voiced > 0) cps = Math.max(TYPE_CPS * 0.45, entry.text.length / (voiced * 0.85));
    }
    typing = { textEl: line.textEl, caret, text: entry.text, chars: 0, acc: 0, cps };
    root.classList.add('typing');
    lastNow = performance.now();
    if (entry.prefix === AGENT_PREFIX) {
      bus.emit('narrator:blip', { alert: entry.alert });
    }
    // Placeholder fallback: a line with no voice file uses the browser's speech engine (docs/AUDIO_DIRECTION.md)
    if (entry.speak && voiceOn && voiced <= 0 && !voiceInfo(entry.speaker || 'agent', entry.text)) speak(entry.text);
  }

  function finishTyping() {
    if (!typing) return;
    typing.textEl.textContent = typing.text;
    typing.caret.remove();
    typing = null;
    root.classList.remove('typing');
    lastFinishAt = performance.now();
  }

  function ensureLoop() {
    if (disposed || rafId) return;
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;

    if (typing) {
      typing.acc += dt * (typing.cps || TYPE_CPS);
      const n = Math.min(typing.text.length, Math.floor(typing.acc));
      if (n !== typing.chars) {
        typing.chars = n;
        typing.textEl.textContent = typing.text.slice(0, n);
      }
      if (n >= typing.text.length) finishTyping();
    }

    if (!typing && queue.length > 0) {
      const next = queue[0];
      // A spoken line always finishes (or is skipped) before the next one starts; scene lines then follow quickly
      const voiceFree = voiceRemainingMs() <= 0 && (skipGate || now - voiceEndedAt >= SCENE_GAP_MS);
      const ready = voiceFree && (next.critical || next.fast || now - lastFinishAt >= NARRATOR_COOLDOWN_S * 1000);
      if (ready) skipGate = false;
      if (ready) {
        queue.shift();
        if (next.alert) setAlertPulse(true);
        beginLine(next);
      }
    }

    if (voiceRemainingMs() > 0) voiceEndedAt = now;
    if (typing || queue.length > 0 || voiceRemainingMs() > 0) {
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

  let startLineTimer = 0;

  function emitLine(event, scope, alert = false) {
    const mode = narratorMode();
    if (mode === 'off') return;
    if (mode === 'story' && CHATTER_EVENTS.has(event)) return;
    const line = pickLine(event, scope);
    if (line) pushScene(line.lines, line.critical, alert);
  }

  /** Queue a scene: the first line with the event's priority, the rest as fast follow-ups, each with its speaker. */
  function pushScene(lines, critical, alert = false) {
    lines.forEach((l, i) => {
      push({
        text: l.text,
        speaker: l.speaker,
        prefix: SPEAKERS[l.speaker]?.prefix ?? AGENT_PREFIX,
        critical: i === 0 ? critical : false,
        fast: i > 0,
        speak: true,
        alert: alert && i === 0,
      });
    });
  }

  function listen(event, scopeOf, alert = false) {
    unsubs.push(
      bus.on(event, (data) => {
        if (disposed) return;
        emitLine(event, scopeOf ? scopeOf(data) || {} : undefined, alert);
      }),
    );
  }

  unsubs.push(
    bus.on('level:start', (d) => {
      if (disposed) return;
      if (typeof d?.id === 'string' && d.id) currentZone = d.id;
      if (d?.silent) return;
      setAlertPulse(false);
      // Let the 1.8 s zone intro card own the first moments; the opening line follows it instead of
      // stacking six UI elements in the first second (docs/audit/quality).
      const zoneAtStart = currentZone;
      clearTimeout(startLineTimer);
      startLineTimer = setTimeout(() => {
        if (disposed || currentZone !== zoneAtStart) return;
        // First time on this device: the zone's opening conversation; later runs: one short line
        emitLine(hasSeenBank('level:start', zoneAtStart) ? 'level:start:repeat' : 'level:start', { zone: zoneAtStart });
      }, 1500);
    }),
  );

  listen('level:complete', (d) => ({ zone: d?.id || currentZone }));
  listen('story:mid', (d) => ({ zone: d?.zone || currentZone }));
  listen('story:late', (d) => ({ zone: d?.zone || currentZone }));
  listen('checkpoint', () => ({ zone: currentZone }));
  // Deaths: normal line, but after DEATH_STREAK deaths at the same checkpoint one supportive line and then quiet.
  let streakKey = '';
  let streak = 0;
  let deathQuietUntil = 0;
  unsubs.push(
    bus.on('player:death', (d) => {
      if (disposed) return;
      const key = `${currentZone}:${d?.checkpoint ?? 0}`;
      streak = key === streakKey ? streak + 1 : 1;
      streakKey = key;
      const now = performance.now();
      if (now < deathQuietUntil) return;
      if (streak === DEATH_STREAK) {
        deathQuietUntil = now + DEATH_QUIET_S * 1000;
        if (narratorMode() !== 'off') emitLine('death:streak', undefined, false);
        return;
      }
      emitLine('player:death', { cause: d?.cause }, true);
    }),
  );
  unsubs.push(
    bus.on('checkpoint', () => {
      streak = 0;
    }),
  );
  listen('story:anchor', (d) => ({ name: typeof d?.id === 'string' ? d.id : '' }));
  listen('interact:discharge', () => ({ zone: currentZone }));
  listen('interact:launch');
  listen('interact:refused');
  listen('reveal:end');
  listen('upgrade:open', (d) => ({ zone: typeof d?.next === 'string' ? d.next : '' }));
  // Records: the player chose to read one, so it shows even with NARRATOR: OFF, line by line without the cooldown.
  unsubs.push(
    bus.on('record:read', (d) => {
      if (disposed) return;
      const memo = typeof d?.id === 'string' ? pickLine('records', { id: d.id }) : null;
      if (narratorMode() !== 'off') {
        const intro = pickLine('record:read', {});
        if (intro) pushScene(intro.lines, true);
      }
      if (memo) {
        for (const l of memo.lines) {
          push({ text: l.text, speaker: l.speaker, prefix: SPEAKERS[l.speaker]?.prefix ?? LOG_PREFIX, fast: true, speak: true });
        }
      } else {
        const lines = Array.isArray(d?.lines) ? d.lines.filter((x) => typeof x === 'string').slice(0, 4) : [];
        for (const text of lines) push({ text, prefix: LOG_PREFIX, fast: true, speak: false });
      }
    }),
  );
  listen('throttle:start', undefined, true);
  listen('event:start', (d) => ({ name: typeof d?.name === 'string' ? d.name.trim().toUpperCase() : '' }), true);
  listen('event:end', (d) => ({ name: typeof d?.name === 'string' ? d.name.trim().toUpperCase() : '' }));
  listen('enemy:kill');
  listen('cooler');
  listen('reveal:start');

  // Hide narrator cleanly when returning to title screen or pause menus request it
  unsubs.push(
    bus.on('narrator:hide', () => {
      clearTimeout(startLineTimer);
      stopVoice();
      if (!disposed) hideNow();
    }),
  );

  // 'token' picks first, every 5th, or full zone sweep
  unsubs.push(
    bus.on('token', (d) => {
      if (disposed) return;
      const count = typeof d?.count === 'number' ? d.count : 0;
      const total = typeof d?.total === 'number' ? d.total : 0;
      const bank =
        total > 0 && count === total
          ? 'token:all'
          : count === 1
            ? 'token:first'
            : count > 0 && count % 5 === 0
              ? 'token:5'
              : null;
      if (bank) emitLine(bank, { zone: currentZone });
    }),
  );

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
    if (alertTimer) {
      clearTimeout(alertTimer);
      alertTimer = 0;
    }
    window.removeEventListener('keydown', onKeydown);
    stopSpeaking();
    stopVoice();
    root.remove();
  }

  return { dispose };
}
