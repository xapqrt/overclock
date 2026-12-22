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

import { pickLine, NARRATOR_COOLDOWN_S, CHATTER_EVENTS, SPEAKERS, hasSeenBank, zoneVoiceLines } from '../game/story.js';
import { speakLine, stopVoice, voiceRemainingMs, voiceInfo, loadVoiceManifest, preloadVoice } from '../audio/voice.js';
import { loadSettings } from '../game/settings.js';

const STYLE_ID = 'overclock-narrator-styles';
const VOICE_KEY = 'overclock_voice_v2'; // v2: recorded voice files (v1 was the browser speech API, default off)
const SCENE_GAP_MS = 260; // pause between two spoken lines of a scene
const TYPE_CPS = 48; // characters per second
const MAX_LINES = 3; // visible log entries
const MAX_QUEUE = 12; // a scene is up to five lines, and one story scene can wait behind another (review C, 1)
// Lines that must cut in at once. Every other critical line is a story beat: it waits for a story scene that is
// already playing instead of cutting it off (review C, 1).
// interact:discharge and interact:launch are how-to lines for the thing the player is standing on (review D, 9)
const TTS_FALLBACK = typeof location !== 'undefined' && /[?&]tts=1\b/.test(location.search);
const DANGER_EVENTS = new Set(['interact:discharge', 'interact:launch', 'player:death', 'throttle:start', 'runaway:close', 'reveal:start', 'reveal:end', 'duck:found', 'event:start', 'runaway:pushed']);
const IDLE_HIDE_S = 11;
const VOICE_PITCH = 0.55; // low, dry
const VOICE_RATE = 1.02;
const AGENT_PREFIX = 'AGENT/7B';
const LOG_PREFIX = 'LOG';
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
const STATUS_PREFIX = 'DRONE';

const STYLE_TEXT = `
  /* Subtitles (2026-12-20 UI pass): bottom centre, no panel, speaker name above the line like a film subtitle.
     The old top-left terminal box competed with the HUD and read as a log, not as people talking. */
  .oc-narrator {
    position: absolute;
    left: 50%;
    bottom: 21vh;
    transform: translateX(-50%);
    width: min(820px, calc(100vw - 64px));
    font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: clamp(14px, 1.15vw, 17px);
    line-height: 1.42;
    color: #F2EFE6;
    text-align: center;
    text-shadow: 0 0 2px rgba(0, 0, 0, 0.9), 0 1px 8px rgba(0, 0, 0, 0.85);
    pointer-events: none;
    user-select: none;
    opacity: 0;
    transition: opacity 220ms ease-out;
    z-index: 45; /* above the frame-reveal plate so the closing conversation is readable over the photograph */
  }
  html[data-sub-size="s"] .oc-narrator { font-size: clamp(12px, 0.95vw, 14px); }
  html[data-sub-size="l"] .oc-narrator { font-size: clamp(18px, 1.55vw, 24px); width: min(980px, calc(100vw - 48px)); }
  html[data-sub-backing="on"] .oc-narrator-line:not(.r2) {
    display: table;
    margin-left: auto;
    margin-right: auto;
    padding: 6px 14px 7px;
    background: rgba(6, 7, 8, 0.72);
    border-radius: 3px;
  }
  html[data-loading="1"] .oc-narrator { bottom: 38vh; } /* clear of the loading box (round 12) */
  .oc-narrator.on { opacity: 1; }
  .oc-narrator.on.idle { opacity: 0; }
  .oc-narrator-head { display: none; }
  .oc-narrator-body { padding: 0; }
  .oc-narrator-line {
    display: block;
    overflow-wrap: anywhere;
    transition: opacity 260ms ease-out;
  }
  .oc-narrator-line + .oc-narrator-line { margin-top: 10px; }
  .oc-narrator-line.r1 { opacity: 0.38; font-size: 0.9em; }
  .oc-narrator-line.r2 { display: none; }
  .oc-narrator-prefix {
    display: block;
    font-family: 'Barlow Condensed', sans-serif;
    font-weight: 600;
    font-size: 0.78em;
    letter-spacing: 0.16em;
    color: #D08A4E;
    margin-bottom: 1px;
  }
  .oc-narrator-line[data-speaker="watchdog"] .oc-narrator-prefix { color: #E8705A; }
  .oc-narrator-line[data-speaker="holt"] .oc-narrator-prefix { color: #DDBE7C; }
  .oc-narrator-line[data-speaker="holt"] .oc-narrator-text { font-style: italic; }
  .oc-narrator-line.alert-line .oc-narrator-prefix { color: #FF5A47; }
  .oc-narrator-caret { display: none; }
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
  let currentStory = false; // the line on screen belongs to a story scene (review C, 1)
  let currentEntry = null;
  let held = false; // paused / photo mode: queued lines wait for narrator:resume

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
      keepHeld: true, // review D, 3: V while paused must not start the kept scene under the menu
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
    if (!entry.keepHeld) held = false; // anything new (a death, a level start) means play is running again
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
      keep: entry.keep === true, // memo lines the player chose to hear survive interruptions (round 16)
      story: entry.story === true,
    };

    if (full.critical) {
      if (wasIdle) clearLines();
      // A story scene cut off by an urgent line comes back afterwards: the interrupted line restarts and its
      // remaining follow-ups play after the urgent scene (review C, 1)
      // Review D, 1 and 5: every queued story line (also ones already resumed once) comes back in order, ahead of
      // the rest of the queue, and an interrupted memo line the player chose comes back too.
      const resume = [];
      if ((currentEntry?.story || currentEntry?.keep) && (typing || voiceRemainingMs() > 0)) {
        resume.push({ ...currentEntry, critical: false, fast: true, front: false, keep: true });
      }
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].story) {
          resume.push({ ...queue[i], critical: false, fast: true, front: false, keep: true });
          queue.splice(i--, 1);
        }
      }
      if (typing) finishTyping();
      stopVoice();
      // A critical line interrupts the current conversation: drop queued chatter and the rest of the
      // interrupted scene (its fast follow-ups), so two conversations never interleave. The new scene's own
      // follow-ups are queued after this call by pushScene.
      for (let i = queue.length - 1; i >= 0; i--) {
        if (!queue[i].critical && !queue[i].keep) queue.splice(i, 1);
      }
      // Review G, 2: also when the interrupting line is a story line (then resume holds at most a cut memo line)
      queue.unshift(...resume);
      if (full.alert) setAlertPulse(true);
      beginLine(full);
      ensureLoop();
      return;
    }

    if (wasIdle) clearLines();
    if (queue.length >= MAX_QUEUE) {
      // drop the oldest chatter, never a memo line the player asked for
      const drop = queue.findIndex((q) => !q.keep);
      if (drop >= 0) queue.splice(drop, 1);
    }
    if (entry.front) {
      // follow-ups of a critical scene go ahead of kept memo lines, so the scene stays in one piece
      let at = 0;
      while (at < queue.length && queue[at].front) at++;
      full.front = true;
      queue.splice(at, 0, full);
    } else {
      queue.push(full);
    }
    ensureLoop();
  }

  function beginLine(entry) {
    currentStory = entry.story === true;
    currentEntry = entry;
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
    // Review F, 2: the browser speech fallback ignored mute, volume and pause. Every line has a recorded clip now, so
    // a line whose clip can't play (manifest still loading, a 404) is shown as a subtitle only. ?tts=1 keeps the
    // old fallback for writing new lines before they are voiced.
    if (TTS_FALLBACK && entry.speak && voiceOn && voiced <= 0 && !voiceInfo(entry.speaker || 'agent', entry.text)) speak(entry.text);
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

    if (!typing && queue.length > 0 && !held) {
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
  let pendingOpeningZone = null; // a zone opening that a pause or photo mode held back (review D, 3)
  function armOpening(zoneAtStart, ms) {
    clearTimeout(startLineTimer);
    pendingOpeningZone = zoneAtStart;
    startLineTimer = setTimeout(() => {
      startLineTimer = 0;
      pendingOpeningZone = null;
      if (disposed || currentZone !== zoneAtStart) return;
      // First time on this device: the zone's opening conversation; later runs: one short line
      emitLine(hasSeenBank('level:start', zoneAtStart) ? 'level:start:repeat' : 'level:start', { zone: zoneAtStart });
    }, ms);
  }

  function emitLine(event, scope, alert = false) {
    const mode = narratorMode();
    if (mode === 'off') return;
    if (mode === 'story' && CHATTER_EVENTS.has(event)) return;
    const line = pickLine(event, scope);
    if (line) pushScene(line.lines, line.critical, alert, event);
  }

  /** A story scene is on screen or still has follow-ups waiting. */
  function storyBusy() {
    return (currentStory && (typing || voiceRemainingMs() > 0)) || queue.some((q) => q.story);
  }

  /** Queue a scene: the first line with the event's priority, the rest as fast follow-ups, each with its speaker. */
  function pushScene(lines, critical, alert = false, event = '') {
    const story = critical && !DANGER_EVENTS.has(event);
    if (story && storyBusy()) {
      // wait behind the scene that is playing, as one block, instead of cutting it off
      lines.forEach((l, i) => {
        push({ text: l.text, speaker: l.speaker, prefix: SPEAKERS[l.speaker]?.prefix ?? AGENT_PREFIX, fast: true, speak: true, alert: alert && i === 0, front: true, story: true });
      });
      return;
    }
    lines.forEach((l, i) => {
      push({
        text: l.text,
        speaker: l.speaker,
        prefix: SPEAKERS[l.speaker]?.prefix ?? AGENT_PREFIX,
        critical: i === 0 ? critical : false,
        fast: i > 0,
        speak: true,
        alert: alert && i === 0,
        front: critical && i > 0,
        story,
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
      // Round 17: decode this zone's likely lines in the background (opening, set piece, deaths), so they start at once
      if (voiceOn) setTimeout(() => preloadVoice(zoneVoiceLines(currentZone)), 0);
      if (d?.silent) return;
      setAlertPulse(false);
      // Let the 1.8 s zone intro card own the first moments; the opening line follows it instead of
      // stacking six UI elements in the first second (docs/audit/quality).
      armOpening(currentZone, 1500);
    }),
  );

  // Zone clears: a repeat clear that beats your best gets its own scene instead of the story line, and a clear
  // with no restarts in this attempt adds a follow-up (milestone 10).
  let zoneDeaths = 0;
  unsubs.push(bus.on('level:start', () => { zoneDeaths = 0; }));
  unsubs.push(bus.on('player:death', () => { zoneDeaths++; }));
  unsubs.push(
    bus.on('level:complete', (d) => {
      if (disposed) return;
      const zone = d?.id || currentZone;
      // The finale's reveal scene starts in the same tick and would cut this line off at once (review A, 9)
      if (zone === 'finale') return;
      const repeat = typeof d?.prevBest === 'number';
      const better = repeat && typeof d?.time === 'number' && d.time < d.prevBest;
      const big = better && d.time <= d.prevBest * 0.85;
      const flawless = zoneDeaths === 0 && zone !== 'finale';
      let scene = null;
      if (better && zone !== 'finale') scene = pickLine(big ? 'fun:bigbest' : 'fun:newbest');
      if (!scene) scene = pickLine('level:complete', { zone });
      if (!scene) return;
      let lines = scene.lines;
      if (flawless && !better) {
        const extra = pickLine('fun:flawless');
        if (extra) lines = lines.concat(extra.lines);
      }
      const mode = narratorMode();
      if (mode === 'off') return;
      pushScene(lines, true);
    }),
  );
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
  listen('interact:launch', () => ({ zone: currentZone }));
  listen('interact:refused', () => ({ zone: currentZone }));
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
          push({ text: l.text, speaker: l.speaker, prefix: SPEAKERS[l.speaker]?.prefix ?? LOG_PREFIX, fast: true, speak: true, keep: true });
        }
      } else {
        const lines = Array.isArray(d?.lines) ? d.lines.filter((x) => typeof x === 'string').slice(0, 4) : [];
        for (const text of lines) push({ text, prefix: LOG_PREFIX, fast: true, speak: false });
      }
      // Round 16: the first time all four of Holt's memos have been heard on this device, the cast reacts
      if (memo && typeof d?.id === 'string') {
        let heard = [];
        try {
          heard = JSON.parse(localStorage.getItem('overclock_memos_v1') || '[]');
        } catch {
          heard = [];
        }
        if (!Array.isArray(heard)) heard = [];
        if (!heard.includes(d.id)) {
          heard.push(d.id);
          try {
            localStorage.setItem('overclock_memos_v1', JSON.stringify(heard));
          } catch {
            // storage unavailable
          }
          if (heard.length === 4 && narratorMode() !== 'off') {
            const all = pickLine('records:all');
            if (all) for (const l of all.lines) push({ text: l.text, speaker: l.speaker, prefix: SPEAKERS[l.speaker]?.prefix ?? AGENT_PREFIX, fast: true, speak: true, keep: true });
          }
        }
      }
    }),
  );
  listen('throttle:start', undefined, true);
  listen('event:start', (d) => ({ name: typeof d?.name === 'string' ? d.name.trim().toUpperCase() : '' }), true);
  // An abandoned set piece (death, retry, quit) says nothing; only a finished one gets its closing line (review A, 5)
  unsubs.push(
    bus.on('event:end', (d) => {
      if (disposed || d?.aborted) return;
      emitLine('event:end', { name: typeof d?.name === 'string' ? d.name.trim().toUpperCase() : '' });
    }),
  );
  listen('enemy:kill');
  listen('cooler');
  listen('fun:idle');
  listen('fun:pounds');
  listen('fun:hops');
  listen('fun:deaths', (d) => ({ id: d?.id }));
  listen('duck:found', (d) => ({ id: d?.id }));
  listen('duck:again');
  // 'brownout:dark' no longer speaks: its hint is part of the BROWNOUT scene, which arrives while it's still dark
  listen('ghost:passed');
  listen('runaway:close', undefined, true);
  listen('runaway:pushed');
  listen('postcredits', (d) => ({ id: d?.id || 'default' }));
  listen('reveal:start');

  // Hide narrator cleanly when returning to title screen or pause menus request it
  unsubs.push(
    bus.on('narrator:hide', (d) => {
      // Pause and photo mode hide softly (review C, 4): memo lines and story scenes survive and carry on at resume,
      // the interrupted line restarting. Level changes and the title still clear everything.
      let keep = [];
      let heldOpening = false;
      if (d?.soft) {
        if (startLineTimer && pendingOpeningZone) {
          clearTimeout(startLineTimer);
          startLineTimer = 0;
          heldOpening = true;
        }
        if (currentEntry && (currentEntry.keep || currentEntry.story) && (typing || voiceRemainingMs() > 0)) keep.push({ ...currentEntry, critical: false, fast: true, front: false });
        keep = keep.concat(queue.filter((q) => q.keep || q.story));
      } else {
        clearTimeout(startLineTimer);
        startLineTimer = 0;
        pendingOpeningZone = null;
      }
      stopVoice();
      stopSpeaking();
      if (!disposed) hideNow();
      held = Boolean(d?.soft) && (keep.length > 0 || heldOpening);
      queue.push(...keep);
    }),
  );
  unsubs.push(
    bus.on('narrator:resume', () => {
      held = false;
      if (!disposed && pendingOpeningZone && !startLineTimer) armOpening(pendingOpeningZone, 700);
      if (disposed || queue.length === 0) return;
      root.classList.add('on');
      ensureLoop();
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
