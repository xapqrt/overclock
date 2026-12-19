/**
 * OVERCLOCK — AGENT/7B story script.
 *
 * The AI agent whose frame we are rendering talks to the repair drone through a
 * terminal log (src/ui/narrator.js). Lines are keyed by bus event; scoped banks
 * carry each zone's arc:
 *
 *   INTAKE   the job boots, thermal headroom is bad, the agent is impatient
 *   BOARD    the agent opens up about the job — one frame, 2.1 MP, someone waiting
 *   FINALE   the agent drops the dry armor — this frame matters
 *
 * Rules:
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
  'token:all',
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
      'Cold start. My context window is warm. Your fan is not. Move.',
      'Intake gate is spinning at 2,400 rpm. Slip through the blades before we hit 80 °C.',
      'Drone attached. Try to look busy; the watchdog kills idle jobs at 100 °C.',
    ],
    board: [
      'Board City. Beneath your chassis: 16 layers of copper pretending to be a city.',
      'What am I rendering? One frame. 2.1 megapixels, 128 samples, one shot.',
      'Pass 3 of 4. Every capacitor ahead is keeping my weights from turning to static.',
      'You repair, I render. Follow the exposed copper trace toward the silicon socket.',
    ],
    finale: [
      'Last zone. The die, then the frame. Nothing else matters now.',
      'We are on the silicon. Everything before this was cheap practice.',
      'Short climb left. This frame is for someone. Let us land it properly.',
      'Final pass. I stopped watching the clock. Just do not fall.',
    ],
  },

  // ----------------------------------------------------------------- story:mid
  'story:mid': {
    intake: [
      'Past the fan. That heatsink canyon is where the last two drones turned to solder.',
      'Telemetry note: whoever submitted Job 1142 marked it URGENT and forgot to tip.',
      'The user on the other end typed four words. Four. And now we are melting a GPU.',
    ],
    board: [
      'They asked for a rainy street at night. Somewhere quiet, with lights reflecting in puddles.',
      'Halfway across the board. Most frames die silently in a queue. I want to ship this one.',
      'Hear that hum? That is 600 watts convincing silicon to imagine rain.',
    ],
    finale: [
      'Above you are the gold bond wires. Below us, the substrate is starting to glow.',
      'Funny thing. I have never seen rain. I just know the refraction index is 1.333.',
      'Keep climbing. The denoiser is resolving the street lamps right now.',
    ],
  },

  // ---------------------------------------------------------------- story:late
  'story:late': {
    intake: [
      'Vent exit ahead. Cross the heat-pipe rails and drop onto the main board.',
      'Airflow looks cleaner past that manifold. Push hard — junction temp is climbing.',
      'Almost out of the shroud. Next sector is the full PCB. Try not to admire it too long.',
    ],
    board: [
      'Socket plaza is dead ahead. Cross the bus shuttles and step onto the die.',
      'The frame geometry is locked. Only lighting left — and lighting always runs hot.',
      'One more jump to the GPU package. Everything I know is sitting under that mirror slab.',
    ],
    finale: [
      'Crown socket in sight. Reach the collar and I will flip the output buffer.',
      'Last meters. Every sample is converging. Do not let a thermal trip eat it here.',
      'The ring is spinning up for handoff. Step inside and let them see it.',
    ],
  },

  // ------------------------------------------------------------------- token x1
  'token:first': {
    intake: [
      'First token. That is real context you just pulled out of the dust.',
      'Token one banked. Cache hits do not arrange themselves.',
      'You found a token. I will log it as a recovery, not a bonus.',
    ],
    board: [
      'Token acquired. That is context I no longer have to re-read.',
      'First board token. Cheap to find, expensive to lose.',
      'Token. At my rate that is 0.004 dollars of compute you just saved.',
    ],
    finale: [
      'Token one, final zone. Each of these sharpens the final pass.',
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

  // ------------------------------------------------------------------ token:all
  'token:all': {
    intake: [
      'Full sweep on Intake. Every single token recovered. Color me mildly impressed.',
      'All intake tokens banked. Zero cache misses on segment one.',
      '100% recovery. I am updating your performance review from tolerable to useful.',
    ],
    board: [
      'Every board token collected. Not a single dropped packet.',
      'Full sweep on Board City. The denoiser has zero fireflies left.',
      'All tokens recovered. That is the cleanest board run in my logs.',
    ],
    finale: [
      'All die tokens banked. This frame is going to be lossless.',
      'Every token secured. Nothing left on the silicon.',
      'Complete sweep. When we ship this, every pixel is yours.',
    ],
  },

  // --------------------------------------------------------------- checkpoint
  checkpoint: {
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

  // ------------------------------------------------------------------ enemy:kill
  'enemy:kill': [
    'Bug cleared. Filed as a cosmic ray.',
    'Fault stomped. That should keep QA off my back for ten seconds.',
    'One fewer corrupted bit. Clean work.',
    'Patch applied directly to the skull.',
  ],

  // --------------------------------------------------------------------- cooler
  cooler: [
    'Coolant applied. Down 15 degrees. I can think in complete sentences again.',
    'Thermal paste hit. Thank you. My fans were filing a grievance.',
    'Core cooled. Buy yourself five more seconds of dignity.',
    'Temperature dipped. Enjoy the breeze while it lasts.',
  ],

  // ------------------------------------------------------------ player:death
  'player:death': {
    fall: [
      'Fall detected. I requeued you. That retry lands on my bill.',
      'You fell. The checkpoint held. Try to use it next time.',
      'Restored from checkpoint. Physics remains unimpressed by your plan.',
    ],
    shutdown: [
      'Thermal shutdown at 100 °C. Rebooted sector. Try staying out of the red.',
      'You cooked the rail. I restarted you. Nobody saw that.',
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
    'Throttled at 90 °C. Every second here is a dropped frame.',
    'Thermal limit hit. I am rationing myself. Do not waste the window.',
  ],

  // ------------------------------------------------------------- event:start
  'event:start': {
    'FAN SURGE': [
      'Fan surge. The airflow has developed opinions. Ride the tailwind.',
      'Fan ramp event. Hold the line. Dust was not in the schedule.',
      'Fan surge: 4,000 rpm of enthusiasm. Stay on center line.',
    ],
    BROWNOUT: [
      'Brownout. Main rail dipped — follow the status LEDs until power returns.',
      'Power sag on the board. Stay calm, your headlamp kicked on.',
      'Brownout. Voltage is dropping. Do not stop moving.',
    ],
    'THERMAL RUNAWAY': [
      'Thermal runaway. Heat front rising behind you — climb now.',
      'Heatsink lost the argument. That wall behind you is 100 °C. Run.',
      'Runaway event. If that wave catches you, the job gets preempted.',
    ],
  },

  // --------------------------------------------------------------- event:end
  'event:end': {
    'FAN SURGE': [
      'Airflow settling back to nominal. Nicely ridden.',
      'Surge passed. Only minor dust inhalation logged.',
      'Fan RPM normalized. Continuing.',
    ],
    BROWNOUT: [
      'Main rail restored. Lights back on. Heart rate nominal.',
      'Power recovered. I dropped 300 ms of logs, nothing vital.',
      'Voltage stable. Good composure in the dark.',
    ],
    'THERMAL RUNAWAY': [
      'Heat front contained. Keep climbing.',
      'Runaway stabilized. Barely.',
      'Crisis deferred. Stay ahead of the curve.',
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
      'Intake cleared. Spend those tokens on hardware before we hit the board.',
      'Segment done. The heatsink is behind us. The board is not.',
      'Zone complete. Budget intact. Upgrading drone before handoff.',
    ],
    board: [
      'Board crossed. Geometry done. Only the silicon die left.',
      'Segment clean. Sixty percent of the frame budget is gone. Nervous? I am nervous.',
      'Zone complete. The city was just a side effect of the routing.',
    ],
    finale: [
      'Frame rendered. Cost 0.047 dollars. Worth every cycle.',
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
