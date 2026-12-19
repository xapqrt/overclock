// Shared interface between the gameplay side (game/, player/, ui/) and the visuals side (render/, levels/).
// Change only by agreement with the lead.

/**
 * @typedef {Object} GameContext
 * @property {typeof import('three/webgpu')} THREE
 * @property {any} RAPIER                       rapier3d-compat module (already init'd)
 * @property {any} world                        RAPIER.World, gravity -24
 * @property {HTMLElement} ui                   overlay div for DOM HUD
 * @property {{on:Function, emit:Function}} bus event bus
 * @property {any} renderer                     THREE.WebGPURenderer
 * @property {any} scene                        THREE.Scene
 * @property {any} camera                       THREE.PerspectiveCamera — the player's first-person camera
 * @property {() => void} render                render one frame with the post pipeline
 * @property {(level:'low'|'high') => void} setQuality
 * @property {(amount:number) => void} setHeat  0..1 — drives heat-shimmer / red tint / chromatic aberration
 * @property {(amount:number) => void} setThrottle 0..1 — drives the "thermal throttle" stutter look
 * @property {() => void} resize
 */

/**
 * @typedef {Object} EnemySpawn
 * @property {'bug'|'leak'|'bitflip'} type
 * @property {import('three').Vector3} position
 * @property {import('three').Vector3[]=} patrol   optional waypoints for bugs
 */

/**
 * Returned by every level's build(ctx). Levels own geometry, materials, lights and static colliders.
 * Gameplay owns player, enemies, tokens, heat, UI.
 * @typedef {Object} LevelHandle
 * @property {string} id                         'intake' | 'board' | 'finale'
 * @property {string} title
 * @property {import('three').Vector3} spawn
 * @property {number} spawnYaw                   radians
 * @property {number} killY                      fall below → respawn at last checkpoint
 * @property {import('three').Vector3[]} tokens  token pickup positions
 * @property {import('three').Vector3[]} coolers cooling pickup positions
 * @property {import('three').Vector3[]} checkpoints
 * @property {EnemySpawn[]} enemySpawns
 * @property {{position: import('three').Vector3, radius:number}} exit
 * @property {number} heatRate                   base °C per second for this level
 * @property {(dt:number, t:number) => void} update   animate fans, data packets, kinematic bodies
 * @property {(() => Promise<void>)=} reveal     finale only: plays the "Frame Complete" cinematic
 * @property {() => void} dispose               remove meshes, lights, colliders
 */

/**
 * Each level module default-exports: { id, title, build(ctx): Promise<LevelHandle> }
 * src/levels/index.js exports LEVELS = [intake, board, finale] in play order.
 */
export {};

/**
 * Bus events (ctx.bus). Gameplay (game.js) emits these; narrator, music, events and VFX may listen.
 *   'level:start'     { id, title }
 *   'level:complete'  { id, time }            time in seconds
 *   'player:death'    { cause }               'fall' | 'shutdown' | 'enemy' | 'hazard'
 *   'player:respawn'  {}
 *   'token'           { count, total }
 *   'cooler'          {}
 *   'checkpoint'      { index }
 *   'heat'            { temp, norm }          emitted at most 4×/s
 *   'throttle:start' {} / 'throttle:end' {}
 *   'enemy:kill'      { type }                'bug' | 'leak' | 'bitflip'
 *   'reveal:start' {} / 'reveal:end' {}
 *   'event:start'     { name } / 'event:end' { name }   set-piece events (src/game/events)
 *   'pound'           Vector3
 */
