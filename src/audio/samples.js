/**
 * Optional recorded/licensed sound files. Drop files into public/assets/audio/ and list them in
 * public/assets/audio/manifest.json:
 *   { "jump": { "files": ["jump-1.ogg", "jump-2.ogg"], "gain": 0.8 }, "footstep": { "files": [...] } }
 * Ids match the sfx.js one-shot names (jump, double-jump, wall-jump, dash, pound, stomp, land, footstep, token,
 * cooler, checkpoint, hurt, bitflip). Each play picks a random variant (never the same one twice in a row).
 * Every id without a file keeps its synthesized version, so the game never depends on these assets.
 * Full list with specs and status: docs/AUDIO_ASSETS.md.
 */

/**
 * @param {AudioContext} ctx
 * @returns {Promise<{ has: (id: string) => boolean, play: (id: string, dest: AudioNode, opts?: { detune?: number, gain?: number }) => boolean, ids: string[] }>}
 */
export async function loadSamples(ctx) {
  /** @type {Map<string, { buffers: AudioBuffer[], gain: number, last: number }>} */
  const lib = new Map();
  let manifest = {};
  try {
    const res = await fetch('/assets/audio/manifest.json', { cache: 'no-cache' });
    if (res.ok) manifest = await res.json();
  } catch {
    manifest = {};
  }
  await Promise.all(
    Object.entries(manifest).map(async ([id, spec]) => {
      const files = Array.isArray(spec?.files) ? spec.files.slice(0, 8) : [];
      const buffers = [];
      for (const f of files) {
        if (typeof f !== 'string' || f.includes('..') || f.includes('/')) continue;
        try {
          const r = await fetch(`/assets/audio/${f}`);
          if (!r.ok) continue;
          buffers.push(await ctx.decodeAudioData(await r.arrayBuffer()));
        } catch {
          /* skip bad file */
        }
      }
      if (buffers.length) lib.set(id, { buffers, gain: typeof spec.gain === 'number' ? spec.gain : 1, last: -1 });
    }),
  );
  if (lib.size) console.info('[audio] samples loaded:', [...lib.keys()].join(', '));
  return {
    ids: [...lib.keys()],
    has: (id) => lib.has(id),
    play(id, dest, opts = {}) {
      const e = lib.get(id);
      if (!e) return false;
      let i = Math.floor(Math.random() * e.buffers.length);
      if (e.buffers.length > 1 && i === e.last) i = (i + 1) % e.buffers.length;
      e.last = i;
      const src = ctx.createBufferSource();
      src.buffer = e.buffers[i];
      src.detune.value = opts.detune || 0;
      const g = ctx.createGain();
      g.gain.value = e.gain * (opts.gain ?? 1);
      src.connect(g);
      g.connect(dest);
      src.start();
      return true;
    },
  };
}
