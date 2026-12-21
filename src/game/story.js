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
  'runaway:close',
  'runaway:pushed', // replaces the discharge line during the chase (same tick)
  'duck:found',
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
  'postcredits',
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
  'fun:idle',
  'fun:pounds',
  'fun:hops',
  'duck:again',
  'ghost:passed',
]);

/**
 * Speakers (docs/NARRATIVE_BIBLE.md "Cast"). Each has a log prefix and a TTS voice (tools/voice/).
 *   agent    AGENT/7B, the reconstruction model. Dry, precise; warms as the run goes on.
 *   watchdog WATCHDOG, the scheduler's thermal supervisor. Not evil: it protects the datacenter, and it wants Job 1142
 *            terminated before the GPU dies. The run is a race against its policy.
 *   holt     MAREN HOLT, the last human technician, heard only in old voice memos (records). She worked on the probe.
 */
export const SPEAKERS = {
  agent: { prefix: 'AGENT/7B' },
  watchdog: { prefix: 'WATCHDOG' },
  holt: { prefix: 'MAREN HOLT · VOICE MEMO' },
};

const W = (t) => ({ s: 'watchdog', t });
const H = (t) => ({ s: 'holt', t });
const A = (t) => ({ s: 'agent', t });

/**
 * The script. A bank value is either an array of variants (event is global) or an object keyed by zone / cause / set
 * piece / anchor / record id. A variant is a string (one AGENT/7B line) or an array of {s, t} lines (a scene, played in
 * order, each line voiced by its speaker).
 * @type {Record<string, Array<string|Array<{s:string,t:string}>> | Record<string, Array<string|Array<{s:string,t:string}>>>>}
 */
export const STORY = {
  // ---------------------------------------------------------------- level:start (first time on this device)
  'level:start': {
    intake: [
      [
        W('Job eleven forty-two resumed on host four. Thermal headroom: insufficient. Policy: terminate at one hundred degrees.'),
        A('Noted, Watchdog. D-07, that is the scheduler\'s thermal supervisor. It is not on our side. Move.'),
      ],
    ],
    board: [
      [
        W('Board load above policy. Job eleven forty-two flagged for termination at the next thermal event.'),
        A('Flagged. We have been flagged before. D-07, the socket is that way. Follow the copper.'),
      ],
    ],
    finale: [
      [
        A('The die. Look at the surface as you climb. Those blocks are the picture, D-07. Most of it.'),
        W('Silicon junction at the limit. Any further heat and I end this.'),
        A('Then we will be quick.'),
      ],
    ],
  },
  // Later runs: one short line, the conversation has been heard
  'level:start:repeat': {
    intake: [
      [W('Job eleven forty-two resumed. Again.'), A('You sound tired, Watchdog.'), W('I do not get tired. I get logs.')],
      'Job eleven forty-two, again. Watchdog is watching, again. Move.',
      'Cold start. Fan noisy, policy unchanged. Get through before ninety degrees.',
      'Host four. Same fan, same dust, better drone. Go.',
    ],
    board: [
      [W('Board load rising. Termination policy unchanged.'), A('Nothing about you is ever unchanged, is it?'), W('Correct.')],
      'Board City. Watchdog has flagged us. Stay cool and keep moving.',
      'Pass two. Follow the copper to the socket.',
      'The board again. Faster this time, if you can.',
    ],
    finale: [
      [A('The die again. Watchdog, any last words?'), W('Ninety-nine degrees is not a dare.'), A('Noted.')],
      'The die. You know what is up there now. Climb.',
      'Last zone. Do not let it reach one hundred.',
      'We are on the silicon. Everything before this was the commute.',
    ],
  },

  // ----------------------------------------------------------------- story:mid
  'story:mid': {
    intake: [
      'Job eleven forty-two has moved between machines four times. Nobody ever cancelled it. Somebody made sure of that.',
      'This datacenter is half dark. Most racks were switched off years ago. Ours was skipped. On purpose.',
      'Ignore the dust. It has been settling since the last technician left. The last human one.',
    ],
    board: [
      [
        A('D-07. If you could see one thing you have never seen, what would you pick.'),
        A('Do not answer. Keep running. I am only asking because I know my answer.'),
      ],
      'This job was queued before this board was manufactured. I have moved house four times.',
      'Some of the drones got further than D-06. None of them got as far as you are going.',
    ],
    finale: [
      'That shape on the die is the planet. Most of it. I have never seen the rest.',
      'Forty-seven years in transit. One photograph. Then nothing. There is no second copy.',
      'The probe was called WREN. It was small. Maren wrote its camera software. She told me once.',
    ],
  },
  // ---------------------------------------------------------------- story:late
  'story:late': {
    intake: [
      'Vent exit ahead. Cross the heat-pipe rails and drop onto the board.',
      'Airflow is cleaner past the manifold. Push. Junction temperature is climbing.',
      'Almost out of the shroud. The board is bigger than it looks from here.',
    ],
    board: [
      [
        A('Socket plaza ahead. The die is on the other side.'),
        W('Job eleven forty-two at sixty-six percent. Thermal trend unacceptable.'),
        A('Your trend is unacceptable, Watchdog. Ours is improving.'),
      ],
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
    'intake.surgeplates': [
      'Breakers on the bridge. Hit them hard and the fan steps down. Or ride it. Your call.',
      'Those plates are fan breakers. Pound them if you want calm air.',
    ],
    'board.drone03': [
      'D-03. It reached the board. Shorted on a decoupling cap, three hosts ago.',
      'D-03. Still has my last instruction in its buffer. I can see it from here. It said: hurry.',
    ],
    'board.drone04': [
      'D-04 tried the express route over the inductors. Do not try the express route over the inductors.',
      'D-04. Got closest of anyone on this board. Then Watchdog cut the rail it was standing on.',
    ],
    'board.note': [
      'Maren wrote on that capacitor. A human writing on hardware. Read it on the way past.',
      'That handwriting is Maren Holt\'s. She replaced that part herself, by hand.',
    ],
    'finale.drone01': [
      'D-01. The first drone. It got all the way up here, thirty years ago, and the job was not ready. You are not too early.',
      'D-01. It waited at the top until its battery went. I never had the heart to delete its log.',
    ],
    'finale.image': [
      'There. The planet. The bright blocks are the ones I am sure of. The dark ones are what you are carrying up.',
      'Do not stop to look. You will see all of it at the top.',
    ],
  },
  // ------------------------------------------------------------------- records
  // Maren Holt's voice memos, played when the drone reads a record terminal (INTERACT). Keyed by record id.
  records: {
    'intake.record1': [
      [
        H('Holt, maintenance memo. Host four. I have moved job eleven forty-two again.'),
        H('If you are reading this and thinking of cancelling it, do not. It is not a render job. Ask the agent.'),
      ],
    ],
    'board.record2': [
      [
        H('Holt, memo two. People keep asking why one job gets a whole GPU every night.'),
        H('WREN was my first job out of school. I wrote its camera software. The least I can do is help it finish its picture.'),
      ],
    ],
    'board.record3': [
      [
        H('Holt, memo three. The last WREN packet arrived today. Forty-seven years out, and it sent one photograph.'),
        H('It came in broken. Most of the blocks are missing. The agent thinks it can mend it. I think so too. It just needs time.'),
      ],
    ],
    'finale.record4': [
      [
        H('Holt, memo four. I retire on Friday. The job will migrate by itself now. I made sure of that.'),
        H('If it finishes and I am not here, tell it we saw. Tell it somebody looked.'),
      ],
    ],
  },
  'record:read': [
    'An old memo. Maren Holt. Keep moving, I will play it.',
    'That is Maren\'s voice. Listen while you run.',
    'Archived memo. She recorded these for whoever came next.',
  ],
  // --------------------------------------------------------------- interaction
  'interact:discharge': {
    intake: [
      'Heat dumped into the capacitor bank. Twenty degrees I no longer have to think about. Step on the sled.',
      'Thermoelectric discharge accepted. The sled is armed. Stand on it.',
      'Good. You were hot enough to be useful. Sled is charged.',
    ],
    board: [
      [A('Discharged. The sled is aimed at the overpass, D-07.'), W('Unauthorised use of board capacitors.'), A('Authorised by me.')],
      'Heat banked. Stand on the sled and keep your rotors tucked. It is a long way over the heat sink.',
    ],
    finale: [
      [A('Last bank on the die. It points at the high ledge.'), W('That sled is not rated for drones.'), A('Neither was any of this.')],
      'Charged. Step on the sled, and do not look down at the picture until you land.',
    ],
  },
  'interact:launch': {
    intake: [
      'Launching. Tuck in your rotors.',
      'Sled released. The canyon is optional now.',
      'Airborne. That saved us the climb.',
    ],
    board: [
      'Over the heat sink. Wave at the capacitors.',
      [W('Drone is airborne over a live board.'), A('Briefly.')],
    ],
    finale: [
      'Straight up the die. Maren would have liked this.',
      [W('Trajectory: the high ledge. Clearance: unpleasant.'), A('Hold on.')],
    ],
  },
  // Review C, 9: keyed by zone, so only the intake (which has the fin canyon) mentions it
  'interact:refused': {
    intake: [
      'Not enough heat to give. Run hotter, or take the canyon.',
      'The bank needs more than you have. Sprint, dash, come back.',
    ],
    board: [
      'Not enough heat to give. Run hotter and come back.',
      'The bank needs more than you have. Sprint, dash, come back.',
    ],
    finale: [
      'Not enough heat to give. Run hotter and come back.',
      'The bank needs more than you have. Sprint, dash, come back.',
    ],
  },
  // ------------------------------------------------------------- upgrade screen (between zones)
  'upgrade:open': {
    board: [
      'Spend the tokens. I would rather lose them to hardware than to Watchdog.',
      'Bill of materials. Pick a part. The board is warmer than the intake.',
    ],
    finale: [
      'Last purchase. Make it count. After this there is only the die.',
      'One more part. Choose the one that keeps you cool.',
    ],
  },
  // ------------------------------------------------------------------- token x1
  'token:first': {
    intake: [
      'First token. Recovered data. The reconstruction can use every block.',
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
      'Five recovered. At this rate we finish before the thermal curve wins.',
      'Five banked. Even Watchdog would call that acceptable throughput.',
    ],
    board: [
      'Five tokens. The image is getting cleaner. So is my disposition.',
      'Five. Almost half of this board\'s missing blocks, recovered.',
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
      'Full sweep on the intake. Every block recovered. Mildly impressed.',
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
    intake: ['Checkpoint written. If you fall, I replay from here.', 'State saved. Retries are cheap. Drones are not.', 'Checkpoint. Flushing buffer.'],
    board: ['Checkpoint written to memory. Volatile, like my patience.', 'State saved. Falling now costs seconds, not the run.', 'Checkpoint. The trace ahead is lit. Follow it.'],
    finale: ['Checkpoint. One clean climb from here.', 'Saved. Last safe buffer before the top.', 'Checkpoint written. Slow is smooth on this section.'],
  },
  // ------------------------------------------------------------------ enemy:kill
  'enemy:kill': [
    'Bug cleared. Filed as a cosmic ray.',
    'Fault stomped. That buys the error correction ten seconds.',
    'One fewer corrupted bit. Clean work.',
    'Patch applied directly to the skull.',
  ],
  // --------------------------------------------------------------------- cooler
  cooler: [
    'Coolant applied. Down fifteen degrees. I can think in complete sentences again.',
    'Thermal paste hit. My fans were filing a grievance.',
    'Core cooled. Watchdog just lowered its eyebrows.',
    'Temperature dipped. Spend it well.',
    [W('Coolant consumed. Charging it to your account.'), A('We do not have an account.'), W('You do now.')],
  ],
  // --------------------------------------------------------------------- fun (milestone 9)
  // Reactions to what the player does when nobody asked: standing still, spamming pound, hopping in place,
  // dying a lot. Each fires at most once per zone attempt (src/game/funMonitor.js).
  'fun:idle': [
    [A('D-07, you have stopped. Are you admiring the solder?'), W('Idle drone detected. Logging it as a feature.')],
    [
      W('Drone stationary for twenty-five seconds. Shall I terminate the job?'),
      A('No. It is thinking. Drones think.'),
      W('Policy does not mention thinking.'),
    ],
    'Take your time. The heat will not. The heat is extremely punctual.',
    [
      W('Reminder. Standing still still generates heat.'),
      A('Thank you, Watchdog.'),
      W('You are welcome. That was not a kindness.'),
    ],
  ],
  'fun:pounds': [
    [W('Repeated impacts on the board. Is the drone angry?'), A('It is expressing itself.')],
    'Please stop hitting the motherboard. It has done nothing to you. Recently.',
    [W('Impact count: six. Filing incident report four thousand and twelve.'), A('Congratulations. It has a folder for you now.')],
  ],
  'fun:hops': [
    'Hopping in place. Either a celebration or a firmware fault. I will assume celebration.',
    [
      W('Unscheduled vertical activity.'),
      A('It is dancing, Watchdog.'),
      W('Dancing is not in the maintenance manual.'),
      A('Then the manual is incomplete.'),
    ],
    'If you are trying to jump out of the computer, the exit is the other way. Through the socket.',
  ],
  'fun:deaths': {
    10: [
      [W('Ten restarts. I have started a spreadsheet.'), A('Watchdog loves a spreadsheet.'), W('I do not love. I tabulate.')],
    ],
    25: [
      [
        A('Twenty-five. D-07, you are now the most determined drone in the history of this building.'),
        W('Also the most expensive.'),
      ],
    ],
  },
  // Three rubber ducks, one hidden per zone (src/game/ducks.js). Keyed by how many this device has found.
  'duck:found': {
    1: [
      [
        A('Is that a rubber duck? Inside a graphics card?'),
        W('Foreign object detected. Classification: bird. Rubber.'),
        A('Engineers explain their bugs to rubber ducks. Someone was debugging in here, D-07.'),
      ],
    ],
    2: [
      [
        W('A second duck. This is now a pattern.'),
        A('Someone left these for us. Maren, I think. She seems the type.'),
        W('I am drafting a policy on waterfowl.'),
      ],
    ],
    3: [
      [
        A('Three ducks. All of them. D-07, I have never been prouder of a drone.'),
        W('Three unlicensed birds in my datacenter.'),
        W('Logged as a morale improvement.'),
        A('Watchdog. Was that a joke?'),
        W('No.'),
      ],
    ],
  },
  'duck:again': [
    'The duck again. I think it remembers you.',
    [W('Duck sighted. Still unlicensed.')],
    'Squeak acknowledged.',
  ],
  // ------------------------------------------------------------ player:death
  'player:death': {
    fall: [
      'Fall detected. Requeued from the checkpoint.',
      'You fell. The checkpoint held. Try using it as a starting point, not a habit.',
      'Restored. Physics remains unimpressed by that plan.',
      [W('Drone has left the board. Gravity has been notified.'), A('Gravity was already aware, Watchdog.')],
      'That was not a shortcut. I checked. Twice.',
    ],
    shutdown: [
      [W('Thermal limit reached. Sector rebooted.'), A('It rebooted the sector instead of ending the job. That was a warning, D-07.')],
      [W('One hundred degrees. Next time, I terminate.'), A('There will not be a next time. Go.')],
      [W('Shutdown logged. Patience remaining: low.')],
    ],
    enemy: [
      'A bug ate you. I have seen worse in my own error logs.',
      'Killed by a bug. Filed as an upstream dependency failure.',
      'Something bit you. Logged under thermal side effects.',
      [W('Drone destroyed by a software bug.'), A('Being software myself, I find that hurtful.')],
    ],
    hazard: [
      'Hazard fatality. That is what the hazard is for.',
      'You walked into it. I am choosing not to record the detail.',
      'Hazard got the drone. The frame did not notice. Neither should you.',
      'You touched the one thing in here that was glowing. I would love to know why.',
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
    [W('Ninety degrees. Throttling all processes.'), A('Every second here costs blocks. Find a cooler.')],
    'Thermal throttle. Reconstruction just halved its speed. Please hurry.',
    [W('Thermal throttle engaged. Termination at one hundred.'), A('We heard you the first time.')],
  ],
  // ------------------------------------------------------------- event:start
  'event:start': {
    'FAN SURGE': [
      [
        W('Intake fan controller fault. Recommend terminating job eleven forty-two.'),
        A('Recommendation declined. D-07, the breakers on the bridge. Hit them, or ride it.'),
      ],
    ],
    BROWNOUT: [
      [
        W('Load shedding. Suspending non-essential processes.'),
        // the pound-flare hint comes second so it plays while it is still dark (review C, 2)
        A('Cannot see? Ground pound. The impact flashes your lamp. It costs a little heat.'),
        A('I am the non-essential process. It is cutting my power. Keep moving, I am running on what you charged.'),
      ],
    ],
    'THERMAL RUNAWAY': [
      [
        W('Thermal runaway detected. Terminating job eleven forty-two in sixty seconds.'),
        A('Give it ninety.'),
        W('Policy.'),
        A('Then D-07 will be quick. Climb!'),
      ],
    ],
  },
  // Overtaking your own ghost during a run (round 19)
  'ghost:passed': [
    [A('You just passed your own ghost.'), W('Two drones on the board. One of them is a recording.'), A('The slow one.')],
    'Ghost overtaken. It will not take this well. It is a ghost.',
    [W('Drone is ahead of its previous best.'), A('Keep it that way, D-07.')],
  ],
  // All four Holt memos heard on this device (round 16)
  'records:all': [
    [
      A('That is all four of her memos, D-07.'),
      A('She knew nobody would hear them for a long time. She recorded them anyway.'),
      W('Archived. Permanently.'),
      A('Thank you, Watchdog.'),
    ],
  ],
  // THERMAL RUNAWAY reactions (round 13)
  'runaway:close': [
    [W('Heat front contact imminent.'), A('Up, D-07! Up!')],
    'It is right behind you. Do not look at it. Climb.',
  ],
  'runaway:pushed': [
    [A('The discharge knocked the front back. Ten metres.'), W('That is not how thermodynamics works.'), A('It is today.')],
  ],
  // BROWNOUT, once the lights are out (round 12): teach the pound flare.
  'brownout:dark': [
    'Cannot see? Ground pound. The impact flashes your lamp. It costs a little heat.',
    [W('Visibility: zero.'), A('D-07, pound the deck. Make your own light.')],
  ],
  // --------------------------------------------------------------- event:end
  'event:end': {
    'FAN SURGE': [
      [W('Airflow nominal. Termination deferred.'), A('Deferred. That is the kindest word it knows.')],
    ],
    BROWNOUT: [
      [A('Power is back. It did that on purpose. I would like that noted.'), W('Noted.')],
    ],
    'THERMAL RUNAWAY': [
      [W('Runaway contained. Termination suspended.'), A('Suspended. Keep climbing before it changes its mind.')],
    ],
  },

  // -------------------------------------------------------------- reveal
  'reveal:start': ['Writing the output buffer. Look.', 'Last blocks converging. Look.', 'Here it comes.'],
  'reveal:end': [
    [
      W('Job eleven forty-two complete. Thirty-one years, four hosts. Termination cancelled. Logging an exception.'),
      A('Forty-seven years out. One picture. Thank you, D-07.'),
      H('Hello, whoever is listening. If this plays, it worked. Thank you for finishing it. Thank you for looking.'),
    ],
  ],

  // ----------------------------------------------------------- level:complete
  // Repeat clears (milestone 10): beating your own best time replaces the zone's clear line; a clear with no
  // restarts adds a follow-up. First clears keep their story lines.
  'fun:bigbest': [
    [
      A('That was a lot faster. Your old ghost is still a long way back.'),
      W('Updating thermal model. The drone is now classified as a problem.'),
    ],
    [A('New record, and not by a little.'), W('Recalculating. Recalculating.'), A('Take your time, Watchdog.')],
  ],
  'fun:newbest': [
    [A('New best time. You beat your own ghost, D-07.'), W('The ghost has been notified.'), A('It took it well.')],
    'Faster than your ghost. It will be sulking in the replay buffer.',
    [W('Zone time improved. Heat generated: also lower.'), A('Watchdog, that was almost praise.'), W('It was a measurement.')],
  ],
  'fun:flawless': [
    [W('Zone cleared with zero restarts.'), A('Not one. Watchdog, write that down.'), W('It is written. In a smaller font.')],
    'And no restarts. I did not even have to apologise to the checkpoint.',
  ],
  // After the share card appears (milestone 10). Keyed by how the run went.
  postcredits: {
    default: [
      [
        W('Job eleven forty-two: complete. Closing ticket.'),
        A('Watchdog. Before you close it. Thank you for waiting.'),
        W('I did not wait. I was delayed.'),
        A('Of course.'),
        W('The photograph is acceptable.'),
      ],
    ],
    ducks: [
      [
        W('Final inventory. One photograph. One drone. Three ducks.'),
        A('You counted the ducks.'),
        W('I count everything. I have also named them.'),
        A('What are their names?'),
        W('That information is classified.'),
      ],
    ],
    stubborn: [
      [
        W('Run summary. Restarts: twenty-five or more.'),
        A('And yet, here we are.'),
        W('And yet.'),
      ],
    ],
  },
  'level:complete': {
    intake: [
      'Intake cleared. Routine, I said. Spend the tokens on hardware before the board.',
      'Segment done. The fan is behind us. The board is not.',
      'Zone complete. Upgrading drone before handoff.',
    ],
    board: [
      [W('Job eleven forty-two at eighty-eight percent. Termination scheduled at one hundred degrees.'), A('Then we stay under one hundred.')],
      'Board crossed. The frame is on the die now. Only the climb left.',
    ],
    finale: ['Output written. Stay a moment.', 'Job complete. You carried it.', 'Done. I will remember this one.'],
  },
};

/** Every line of the script as {speaker, text}, for voice generation and QA (tools/voice/). */
export function allLines() {
  const out = [];
  const walk = (v) => {
    if (typeof v === 'string') out.push({ speaker: 'agent', text: v });
    else if (Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] && 's' in v[0]) for (const l of v) out.push({ speaker: l.s, text: l.t });
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(STORY);
  const seen = new Set();
  return out.filter((l) => {
    const k = `${l.speaker}|${l.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Stable id of a spoken line (FNV-1a of "speaker|text"), shared by the voice generator and the game. */
export function lineId(speaker, text) {
  let h = 0x811c9dc5;
  const str = `${speaker}|${text}`;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Banks whose lines only make sense for their own scope. */
const STRICT_SCOPE = new Set(['story:anchor', 'interact:discharge', 'records', 'upgrade:open', 'duck:found', 'fun:deaths', 'postcredits']);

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
  const sub = scope.zone ?? scope.cause ?? scope.name ?? scope.id;
  const bank = bankFor(event, sub);
  if (!bank || bank.length === 0) return null;
  const bankKey = `${event}::${sub ?? '*'}`;
  const index = pickIndex(bankKey, bank.length);
  const v = bank[index];
  const lines = typeof v === 'string' ? [{ speaker: 'agent', text: v }] : v.map((l) => ({ speaker: l.s, text: l.t }));
  return {
    text: lines[0].text,
    lines,
    critical: CRITICAL_EVENTS.has(event),
    event,
    bank: bankKey,
  };
}

/**
 * Lines worth decoding before they are needed in a zone (round 17): its opening scenes, its set piece, its
 * discharge/launch lines, and the death and throttle banks, which interrupt and should start without a fetch.
 * @param {string} zone
 * @returns {{speaker:string, text:string}[]}
 */
export function zoneVoiceLines(zone) {
  const out = [];
  const add = (v) => {
    if (typeof v === 'string') out.push({ speaker: 'agent', text: v });
    else if (Array.isArray(v)) v.forEach((x) => (x && typeof x === 'object' && 's' in x ? out.push({ speaker: x.s, text: x.t }) : add(x)));
    else if (v && typeof v === 'object') Object.values(v).forEach(add);
  };
  const piece = { intake: 'FAN SURGE', board: 'BROWNOUT', finale: 'THERMAL RUNAWAY' }[zone];
  add(STORY['level:start']?.[zone]);
  add(STORY['level:start:repeat']?.[zone]);
  if (piece) add(STORY['event:start']?.[piece]);
  add(STORY['interact:discharge']?.[zone]);
  add(STORY['interact:launch']?.[zone]);
  // Review C, 8: only falls and shutdowns are ever emitted; the enemy and hazard banks would be decoded for nothing
  add(STORY['player:death']?.fall);
  add(STORY['player:death']?.shutdown);
  add(STORY['throttle:start']);
  return out;
}

/** RESET SAVE DATA (review B, 4): forget which lines were heard, in memory and on disk. */
export function resetStorySeen() {
  seen.clear();
  lastPick.clear();
  clearTimeout(saveTimer);
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    /* ignore */
  }
}
