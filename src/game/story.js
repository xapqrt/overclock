/**
 * OVERCLOCK — AGENT/7B story script (docs/NARRATIVE_BIBLE.md).
 *
 * AGENT/7B is an old image-reconstruction model. Its only remaining job, Job 1142, is to rebuild the one photograph a
 * lost interstellar probe (WREN) sent home before it went silent. The job has waited in low-priority queues for decades;
 * tonight it finally gets a full slot on a failing GPU. The player is maintenance drone D-07; D-01..D-06 failed before.
 *
 *   INTAKE   routine job, curt, impatient; first dead drone
 *   BOARD    the job is old; the earlier drones; AGENT/7B asks a question
 *   FINALE   the image on the die; the probe; the planet
 *
 * Rules:
 *   - 3-6 variants per key; unseen variants are preferred across sessions; never the same variant twice in a row
 *   - the narrator enforces >= 6 s between lines; critical events bypass it
 *   - dry, precise, a little funny; never "I feel"; no company or product names, no memes, no emojis
 *
 * Read-only for the narrator: pickLine() / STORY / NARRATOR_COOLDOWN_S / CHATTER_EVENTS.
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
  'reveal:end',
  'token:all',
  'story:anchor',
  'interact:discharge',
  'interact:launch',
  'death:streak',
]);

/**
 * Events that are commentary rather than story. NARRATOR: STORY ONLY hides them; NARRATOR: OFF hides everything
 * except records the player chose to read.
 */
export const CHATTER_EVENTS = new Set([
  'token:first',
  'token:5',
  'token:all',
  'checkpoint',
  'enemy:kill',
  'cooler',
  'player:death',
  'throttle:start',
  'interact:refused',
]);

/**
 * The script itself. A value is either an array of variants (event is global)
 * or an object keyed by zone / cause / set piece name / anchor id.
 * @type {Record<string, string[] | Record<string, string[]>>}
 */
export const STORY = {
  // ---------------------------------------------------------------- level:start
  'level:start': {
    intake: [
      'Job 1142, priority low. It has been priority low for a long time. Move.',
      'Maintenance drone D-07 attached. The intake fan is the first problem. You are the second.',
      'Full compute slot granted. First one in years. The hardware is not thrilled. Neither am I.',
      'Cold start. Fan at 2,400 rpm, bearing noisy. Get through before we pass 80 °C.',
    ],
    board: [
      'Board City. Sixteen layers of copper. This job was queued before any of them were etched.',
      'Pass two of three. The reconstruction is holding. Keep the power rails alive.',
      'You are the first drone to reach the board in a while. Do not make it a habit to be first.',
      'Follow the exposed trace toward the socket. That is where the frame is being assembled.',
    ],
    finale: [
      'The die. The frame is up there, mostly. Climb.',
      'Last pass. I stopped watching the clock. Just do not fall.',
      'We are on the silicon. Everything before this was the commute.',
      'Final zone. Look at the die surface as you climb. You will see why.',
    ],
  },

  // ----------------------------------------------------------------- story:mid
  'story:mid': {
    intake: [
      'Telemetry note: Job 1142 has been migrated between machines eleven times. Nobody ever cancelled it.',
      'This datacenter is half dark. Most racks were decommissioned. Ours was skipped. On purpose, I assume.',
      'Ignore the dust. It has been accumulating since the last technician. The last human one.',
    ],
    board: [
      'This job was first queued before this board was manufactured. I have moved house four times.',
      'D-03 and D-04 got further than D-06. They still did not get here. You did.',
      'If you could see one thing you have never seen, what would you pick. Do not answer. Keep running.',
    ],
    finale: [
      'That shape on the die is the planet. Most of it. I have never seen the rest.',
      'Forty-seven years in transit. One photograph. Then nothing. There is no second copy.',
      'The probe was called WREN. It was small. Somebody still kept its last picture in a queue for thirty years.',
    ],
  },
  // ---------------------------------------------------------------- story:late
  'story:late': {
    intake: [
      'Vent exit ahead. Cross the heat-pipe rails and drop onto the board.',
      'Airflow is cleaner past the manifold. Push. Junction temperature is climbing.',
      'Almost out of the shroud. Next sector is the board. It is bigger than it looks from here.',
    ],
    board: [
      'Socket plaza ahead. The die is on the other side. So is the rest of the frame.',
      'The blocks I could not rebuild before are converging. Lighting first. Lighting always runs hot.',
      'One more jump to the package. Everything I have been holding is under that mirror slab.',
    ],
    finale: [
      'Crown socket in sight. Reach the collar and I will write the output buffer.',
      'Last metres. Every block is converging. Do not let a thermal trip take it now.',
      'Step into the ring. I would like you to see it with me.',
    ],
  },
  // ------------------------------------------------------------- story:anchor
  // Proximity beats placed in the levels (level.storyAnchors). Keyed by anchor id.
  'story:anchor': {
    'intake.drone06': [
      'That was D-06. The fan caught it. You are D-07. Be a better number.',
      'D-06. Bearing seized, drone did not. Logged, not recovered.',
    ],
    'intake.sticker': [
      'Somebody wrote that sticker a long time ago. They meant it.',
      'Do not power off. Nobody did. That is the only reason we are here.',
    ],
    'intake.surgeplates': [
      'Breakers on the bridge. Hit them hard and the fan steps down. Or ride it. Your call.',
      'Those plates are fan breakers. Pound them if you want calm air.',
    ],
  },
  // ------------------------------------------------------------------- records
  // Shown when the drone reads a maintenance record (INTERACT); the record's own text follows.
  'record:read': [
    'Old maintenance log. Read it while you move.',
    'Archived record. Keep running, I will scroll.',
    'That log is older than the board. Here.',
  ],
  // --------------------------------------------------------------- interaction
  'interact:discharge': {
    intake: [
      'Heat dumped into the capacitor bank. Twenty degrees I no longer have to think about. Step on the sled.',
      'Thermoelectric discharge accepted. The sled is armed. Stand on it.',
      'Good. You were hot enough to be useful. Sled is charged.',
    ],
  },
  'interact:launch': [
    'Launching. Tuck in your rotors.',
    'Sled released. The canyon is optional now.',
    'Airborne. That saved us the climb.',
  ],
  'interact:refused': [
    'Not enough heat to give. Run hotter, or take the canyon.',
    'The bank needs more than you have. Sprint, dash, come back.',
  ],
  // ------------------------------------------------------------------- token x1
  'token:first': {
    intake: [
      'First token. Recovered context. The reconstruction can use every block.',
      'Token one. That is a piece of the image I no longer have to guess.',
      'You found a token. I will log it as recovered data, not a bonus.',
    ],
    board: [
      'Token. Lost data recovered from the board. Keep them coming.',
      'First board token. Cheap to find, expensive to lose.',
      'Token. Another block I do not have to invent.',
    ],
    finale: [
      'Token one, final zone. Each of these sharpens the last pass.',
      'First die token. Close to the image now.',
      'Take it gently. This is the delicate part.',
    ],
  },
  // --------------------------------------------------------- every 5th token
  'token:5': {
    intake: [
      'Five tokens. The reconstruction error just dropped. Do not lose them.',
      'Five recovered. At this rate the job finishes before the thermal curve wins.',
      'Five banked. The scheduler would call that acceptable throughput.',
    ],
    board: [
      'Five tokens. The image is getting cleaner. So is my disposition.',
      'Five. A third of the missing blocks, recovered.',
      'Five collected. Keep going.',
    ],
    finale: [
      'Five. The frame is nearly fully described.',
      'Five banked. I can almost see the whole thing.',
      'Five. I would say we are on schedule, but schedules make me nervous.',
    ],
  },
  // ------------------------------------------------------------------ token:all
  'token:all': {
    intake: [
      'Full sweep on Intake. Every block recovered. Mildly impressed.',
      'All intake tokens banked. Zero missing data on segment one.',
      'Complete. Updating your performance review from tolerable to useful.',
    ],
    board: [
      'Every board token collected. Not a single dropped packet.',
      'Full sweep on Board City. There is detail in this frame I have never resolved before.',
      'All tokens recovered. Cleanest board run in my logs.',
    ],
    finale: [
      'All die tokens banked. If every zone was swept, the night side will resolve. Watch for it.',
      'Every token secured. Nothing left on the silicon.',
      'Complete sweep. Every pixel you recovered, I will keep.',
    ],
  },
  // --------------------------------------------------------------- checkpoint
  checkpoint: {
    intake: [
      'Checkpoint written. If you fall, I replay from here.',
      'State saved. Retries are cheap. Drones are not.',
      'Checkpoint. Flushing buffer.',
    ],
    board: [
      'Checkpoint written to VRAM. Volatile, like my patience.',
      'State saved. Falling now costs seconds, not the run.',
      'Checkpoint. The trace ahead is lit. Follow it.',
    ],
    finale: [
      'Checkpoint. One clean climb from here.',
      'Saved. Last safe buffer before the top.',
      'Checkpoint written. Slow is smooth on this section.',
    ],
  },
  // ------------------------------------------------------------------ enemy:kill
  'enemy:kill': [
    'Bug cleared. Filed as a cosmic ray.',
    'Fault stomped. That buys the error-correction ten seconds.',
    'One fewer corrupted bit. Clean work.',
    'Patch applied directly to the skull.',
  ],
  // --------------------------------------------------------------------- cooler
  cooler: [
    'Coolant applied. Down fifteen degrees. I can think in complete sentences again.',
    'Thermal paste hit. My fans were filing a grievance.',
    'Core cooled. Enjoy it, it will not last.',
    'Temperature dipped. Spend it well.',
  ],
  // ------------------------------------------------------------ player:death
  'player:death': {
    fall: [
      'Fall detected. Requeued from the checkpoint.',
      'You fell. The checkpoint held. Try using it as a starting point, not a habit.',
      'Restored. Physics remains unimpressed by that plan.',
    ],
    shutdown: [
      'Thermal shutdown at 100 °C. Sector rebooted. Stay out of the red.',
      'You cooked the rail. I restarted you. Nobody saw that.',
      'Power event logged. Tonight is mostly power events.',
    ],
    enemy: [
      'A bug ate you. I have seen worse in my own error logs.',
      'Killed by a bug. Filed as an upstream dependency failure.',
      'Something bit you. Logged under thermal side effects.',
    ],
    hazard: [
      'Hazard fatality. That is what the hazard is for.',
      'You walked into it. I am choosing not to record the detail.',
      'Hazard got the drone. The frame did not notice. Neither should you.',
    ],
  },
  // Three deaths at the same checkpoint: one dry, supportive line, then quiet for a while.
  'death:streak': [
    'Same spot three times. Take the line slower once. I can wait. I am good at waiting.',
    'Three tries here. That is fine. D-06 never got a third.',
    'Again. Breathe, if you have that function. Then go.',
  ],
  // ---------------------------------------------------------- throttle:start
  'throttle:start': [
    'Thermal throttle. Reconstruction just halved its speed. Please hurry.',
    'Throttled. Clocks down, patience down.',
    'Throttled at 90 °C. Every second here costs blocks.',
    'Thermal limit. I am rationing myself. Do not waste the window.',
  ],
  // ------------------------------------------------------------- event:start
  'event:start': {
    'FAN SURGE': [
      'Fan surge. The controller lost its mind. Ride the wind or hit the breakers.',
      'Fan overspeed. Hold the line. Breakers on the bridge will step it down.',
      'Fan surge: 4,000 rpm of bad decisions. Stay centred.',
    ],
    BROWNOUT: [
      'Brownout. Main rail sagging. Follow the status LEDs.',
      'Power dip. Lights are going. The board is not.',
      'Brownout in progress. I can still see you. Barely.',
    ],
    'THERMAL RUNAWAY': [
      'Thermal runaway. The die is cooking from below. Climb.',
      'Runaway event. Do not stop to look at it.',
      'Heat front rising. Stay above it.',
    ],
  },
  // --------------------------------------------------------------- event:end
  'event:end': {
    'FAN SURGE': [
      'Airflow back to nominal. Nicely handled.',
      'Surge passed. Minor dust inhalation logged.',
      'Fan steady. It will not stay that way forever. Neither will we. Move.',
    ],
    BROWNOUT: [
      'Main rail restored. Lights back on.',
      'Power recovered. I lost a few logs, nothing that mattered.',
      'Voltage stable. Good composure in the dark.',
    ],
    'THERMAL RUNAWAY': [
      'Heat front contained. Keep climbing.',
      'Runaway stabilized. Barely.',
      'Crisis deferred. Stay ahead of it.',
    ],
  },

  // -------------------------------------------------------------- reveal:start
  // Kept short: the photograph is the payoff. The final line arrives after it resolves (reveal:end in narrator).
  'reveal:start': [
    'Writing the output buffer. Hold still.',
    'Last blocks converging. Look.',
    'Here it comes.',
  ],
  'reveal:end': [
    'Forty-seven years out. One picture. Thank you, D-07.',
    'There it is. I have been waiting a long time to see the whole thing.',
    'Job 1142, complete. I do not have a word for this. I will keep the file.',
  ],

  // ----------------------------------------------------------- level:complete
  'level:complete': {
    intake: [
      'Intake cleared. Routine, I said. Spend the tokens on hardware before the board.',
      'Segment done. The fan is behind us. The board is not.',
      'Zone complete. Upgrading drone before handoff.',
    ],
    board: [
      'Board crossed. The frame is on the die now. Only the climb left.',
      'Segment clean. Two thirds done. I am nervous. I did not know I could be.',
      'Zone complete. The city was just the route. The point is up there.',
    ],
    finale: [
      'Output written. Stay a moment.',
      'Job complete. You carried it.',
      'Done. I will remember this one.',
    ],
  },
};

/** Banks whose lines only make sense for their own scope. */
const STRICT_SCOPE = new Set(['story:anchor', 'interact:discharge']);

/** Last variant index shown, per bank key — enforces no back-to-back repeats. */
const lastPick = new Map();

/** Variants already shown on this device (`bankKey#index`), so later runs prefer lines the player has not read. */
const SEEN_KEY = 'overclock_story_v1';
const seen = loadSeen();

function loadSeen() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SEEN_KEY) : null;
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string').slice(0, 2000) : []);
  } catch {
    return new Set();
  }
}

let saveTimer = 0;
function markSeen(id) {
  if (seen.has(id)) return;
  seen.add(id);
  if (typeof localStorage === 'undefined') return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch {
      /* storage full or blocked: preference only */
    }
  }, 500);
}

/** True when this device has seen at least one variant of the bank (first-run vs repeat-run checks). */
export function hasSeenBank(event, sub) {
  const prefix = `${event}::${sub ?? '*'}#`;
  for (const id of seen) if (id.startsWith(prefix)) return true;
  return false;
}

/**
 * Pick a variant index: unseen variants first, never the same as the previous pick for this key.
 * @param {string} key
 * @param {number} len
 */
function pickIndex(key, len) {
  if (len <= 1) {
    lastPick.set(key, 0);
    markSeen(`${key}#0`);
    return 0;
  }
  const last = lastPick.get(key);
  const unseen = [];
  for (let i = 0; i < len; i++) if (i !== last && !seen.has(`${key}#${i}`)) unseen.push(i);
  let i;
  if (unseen.length) {
    i = unseen[Math.floor(Math.random() * unseen.length)];
  } else if (last === undefined || last >= len) {
    i = Math.floor(Math.random() * len);
  } else {
    // offset in [1, len-1] so the result is never `last`
    i = (last + 1 + Math.floor(Math.random() * (len - 1))) % len;
  }
  lastPick.set(key, i);
  markSeen(`${key}#${i}`);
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
  // Scoped-only banks: an unknown anchor or zone must stay silent rather than borrow another place's line.
  if (STRICT_SCOPE.has(event)) return null;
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
