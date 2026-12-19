/**
 * OVERCLOCK — AGENT/7B story script.
 *
 * The AI agent whose frame we are rendering talks to the repair drone through a
 * terminal log (src/ui/narrator.js). Lines are keyed by bus event; scoped banks
 * carry each zone's mini arc:
 *
 *   INTAKE   the job boots, the agent is impatient
 *   BOARD    the agent explains what it is rendering
 *   FINALE   the agent gets sincere — the frame is for someone
 *
 * Rules (task brief):
 *   - 3-6 variants per key, never the same variant twice in a row
 *   - the narrator enforces >= 6 s between lines; critical events bypass it
 *   - dry, precise, a little funny; no company or product names, no memes,
 *     no emojis, no marketing tone
 *
 * Read-only for the narrator: pickLine() / STORY / NARRATOR_COOLDOWN_S.
 */

/** Seconds between two displayed lines unless the event is critical. */
export const NARRATOR_COOLDOWN_S = 6;

/** Zone ids in play order (LevelHandle.id). */
export const ZONES = ['intake', 'board', 'finale'];

/** player:death causes (contracts.js). */
export const DEATH_CAUSES = ['fall', 'shutdown', 'enemy', 'hazard'];

/** Set-piece event names (event:start payload.name). */
export const SET_PIECES = ['FAN SURGE', 'BROWNOUT', 'THERMAL RUNAWAY'];

/** Events that bypass the cooldown — losing these would lose the beat. */
const CRITICAL_EVENTS = new Set([
  'level:start',
  'level:complete',
  'player:death',
  'throttle:start',
  'event:start',
  'reveal:start',
]);

/**
 * The script itself. A value is either an array of variants (event is global)
 * or an object keyed by zone / cause / set piece name.
 * @type {Record<string, string[] | Record<string, string[]>>}
 */
export const STORY = {
  // ---------------------------------------------------------------- level:start
  'level:start': {
    intake: [
      'Job 1142 queued. You are the repair drone. Please be faster than the scheduler.',
      'Cold start. My context window is warm. Your fan is not.',
      'I set aside 400 ms for this repair. The timer started when you spawned.',
      'Drone attached. Try to look busy; the job is being watched.',
    ],
    board: [
      'Board City. I am rendering a datacenter at night. The resemblance is intentional.',
      'What am I rendering? One frame. 2.1 megapixels, 128 samples, one shot.',
      'Pass 3 of 4. Everything you see still has to be shaded before the job times out.',
      'You repair, I render. Neither of us gets a deadline extension.',
    ],
    finale: [
      'Last zone. The die, then the frame. Nothing else matters now.',
      'We are at the silicon. Everything before this was cheap practice.',
      'Short climb left. This frame is for someone. Let us land it properly.',
      'Final pass. I have stopped counting cost. Just do not fall.',
    ],
  },

  // ------------------------------------------------------------------- token x1
  'token:first': {
    intake: [
      'First token. That is 1/12 of the frame budget in your hands.',
      'Token one banked. Cache hits do not arrange themselves.',
      'You found a token. I will log it as a recovery, not a bonus.',
    ],
    board: [
      'Token acquired. That is context I no longer have to re-read.',
      'First board token. Cheap to find, expensive to lose.',
      'Token. At my rate that is 0.004 dollars of compute you just saved.',
    ],
    finale: [
      'Token one, final zone. Each of these shortens the render.',
      'First die token. The bond wires are close now.',
      'Take it gently. This is the delicate part of the job.',
    ],
  },

  // --------------------------------------------------------- every 5th token
  'token:5': {
    intake: [
      'Five tokens. My cache hit rate just improved. Do not drop them.',
      'Five. At this rate the job finishes before the thermal curve bites.',
      'Five banked. The scheduler would call that acceptable throughput.',
    ],
    board: [
      'Five tokens. The denoiser is getting cleaner. So is my disposition.',
      'Five. That is a third of the frame context, banked.',
      'Five collected. The bill of materials is still honest.',
    ],
    finale: [
      'Five. The frame is nearly fully described. Keep going.',
      'Five banked. My denoiser can see the finish line.',
      'Five. I would say we are on schedule, but schedules make me nervous.',
    ],
  },

  // --------------------------------------------------------------- checkpoint
  'checkpoint': {
    intake: [
      'Checkpoint written. If you fall, I replay from here. That costs me 200 ms.',
      'State saved. Retries are cheap when someone else pays for them.',
      'Checkpoint. Hold position while I flush the buffer.',
    ],
    board: [
      'Checkpoint written to VRAM. Volatile, like my patience.',
      'State saved. Falling now costs 300 ms, not the run.',
      'Checkpoint. The route trace ahead is lit. Follow it.',
    ],
    finale: [
      'Checkpoint. One clean climb from here and it is done.',
      'Saved. Last safe buffer before the die.',
      'Checkpoint written. Slow is smooth on this section.',
    ],
  },

  // ------------------------------------------------------------ player:death
  'player:death': {
    fall: [
      'Fall detected. I requeued you. That retry lands on my bill.',
      'You fell. The checkpoint held. Try to use it next time.',
      'Restored from checkpoint. Physics remains unimpressed by your plan.',
    ],
    shutdown: [
      'Shutdown mid-job. I would complain, but the watchdog only reads logs.',
      'You went dark. I restarted you. Nobody saw that.',
      'Power event logged. Everything today is a power event.',
    ],
    enemy: [
      'A bug ate you. I have seen worse in my own stack traces.',
      'Killed by a bug. Filed as an upstream dependency failure.',
      'Something bit you. I am logging it under thermal side effects.',
    ],
    hazard: [
      'Hazard fatality. That is what the hazard is for.',
      'You walked into it. I am choosing not to record the detail.',
      'Hazard killed the drone. The frame did not notice. Neither should you.',
    ],
  },

  // ---------------------------------------------------------- throttle:start
  'throttle:start': [
    'Thermal throttle. My tokens per second just halved. Please hurry.',
    'We are throttled. Clocks down, patience down.',
    'Throttled at 91 °C. Every second here is a dropped frame.',
    'Thermal limit hit. I am rationing myself. Do not waste the window.',
  ],

  // ------------------------------------------------------------- event:start
  'event:start': {
    'FAN SURGE': [
      'Fan surge. The airflow has developed opinions.',
      'Fan ramp event. Hold the line. Dust was not in the schedule.',
      'Fan surge: 4,000 rpm of enthusiasm. Stay low.',
    ],
    BROWNOUT: [
      'Brownout. Voltage dipped and I lost 300 ms of progress.',
      'Power sag on the rail. If I seem distracted, I rebooted.',
      'Brownout. The frame can wait. You cannot.',
    ],
    'THERMAL RUNAWAY': [
      'Thermal runaway. The heatsink is losing the argument.',
      'Heat is compounding. Two more seconds like this and I shed load.',
      'Runaway. If we throttle again the job gets preempted.',
    ],
  },

  // -------------------------------------------------------------- reveal:start
  'reveal:start': [
    'Here it is. The frame I have been burning compute for all run.',
    'Rendering complete. Hold still. This part matters.',
    'One frame, 3.1 trillion operations, and you carried it here.',
    'Quiet moment. I do not get many of those.',
  ],

  // ----------------------------------------------------------- level:complete
  'level:complete': {
    intake: [
      'Intake cleared. You are 40 seconds ahead of my estimate. Suspicious.',
      'Segment done. The heatsink is behind us. The board is not.',
      'Zone complete. Budget intact. Keep moving.',
    ],
    board: [
      'Board crossed. Geometry done. Lighting is next, and lighting is expensive.',
      'Segment clean. Sixty percent of the frame budget is gone. Nervous? I am nervous.',
      'Zone complete. The city was a side effect of the routing.',
    ],
    finale: [
      'Frame rendered. Cost 0.047 dollars. Worth it.',
      'Job complete. The output shipped. So did you.',
      'Run finished. I will remember this one.',
    ],
  },
};

/** Last variant index shown, per bank key — enforces no back-to-back repeats. */
const lastPick = new Map();

/**
 * Pick a variant index that differs from the previous pick for this key.
 * @param {string} key
 * @param {number} len
 */
function pickIndex(key, len) {
  if (len <= 1) {
    lastPick.set(key, 0);
    return 0;
  }
  const last = lastPick.get(key);
  if (last === undefined || last >= len) {
    const i = Math.floor(Math.random() * len);
    lastPick.set(key, i);
    return i;
  }
  // offset in [1, len-1] so the result is never `last`
  const offset = 1 + Math.floor(Math.random() * (len - 1));
  const i = (last + offset) % len;
  lastPick.set(key, i);
  return i;
}

/**
 * Resolve the variant bank for an event + scope (zone / cause / set piece).
 * @param {string} event
 * @param {string} [sub]
 * @returns {string[] | null}
 */
function bankFor(event, sub) {
  const bank = STORY[event];
  if (!bank) return null;
  if (Array.isArray(bank)) return bank;
  if (sub != null && Array.isArray(bank[sub])) return bank[sub];
  // Unknown scope: fall back to the first bank so the log never goes silent.
  for (const k of Object.keys(bank)) {
    if (Array.isArray(bank[k])) return bank[k];
  }
  return null;
}

/**
 * Pick the next line for a bus event.
 * @param {string} event  bus event name, e.g. 'level:start', 'player:death'
 * @param {{zone?:string, cause?:string, name?:string}} [scope]
 * @returns {{text:string, critical:boolean, event:string, bank:string} | null}
 */
export function pickLine(event, scope = {}) {
  const sub = scope.zone ?? scope.cause ?? scope.name;
  const bank = bankFor(event, sub);
  if (!bank || bank.length === 0) return null;
  const bankKey = `${event}::${sub ?? '*'}`;
  const index = pickIndex(bankKey, bank.length);
  return {
    text: bank[index],
    critical: CRITICAL_EVENTS.has(event),
    event,
    bank: bankKey,
  };
}
