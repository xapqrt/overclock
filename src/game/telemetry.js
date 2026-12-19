/**
 * OVERCLOCK — dev-only run telemetry (docs/PERFORMANCE_BUDGET.md "Diagnostics").
 *
 * Collects per-zone gameplay facts (times, deaths, coolers, receptors, heat by source, restart latency) and frame /
 * physics timing, in memory only. Nothing is sent anywhere. Read it with `__overclock.runReport()` or in the F4 JSON.
 * Cheap enough to run always: fixed-size rings, no per-frame allocation.
 */

const RING = 3600; // ~60 s of frames at 60 Hz

function ring(n) {
  return { buf: new Float32Array(n), i: 0, len: 0 };
}
function push(r, v) {
  r.buf[r.i] = v;
  r.i = (r.i + 1) % r.buf.length;
  r.len = Math.min(r.len + 1, r.buf.length);
}
function sorted(r) {
  return Array.from(r.buf.subarray(0, r.len)).sort((a, b) => a - b);
}
function pct(a, p) {
  return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
}
const r2 = (v) => Math.round(v * 100) / 100;

export function createTelemetry() {
  /** @type {Record<string, any>} */
  const zones = {};
  let current = null;
  let attempt = null;
  let deathAt = 0;
  const frames = ring(RING);
  const physics = ring(RING);

  function zone(id) {
    if (!zones[id]) {
      zones[id] = { attempts: 0, completions: 0, bestTime: null, attemptsLog: [], restartMs: [] };
    }
    return zones[id];
  }

  function newAttempt(id) {
    current = id;
    const z = zone(id);
    z.attempts++;
    attempt = { t0: performance.now(), deaths: [], coolers: [], interactions: [], time: null, peak: 45, heat: null };
    z.attemptsLog.push(attempt);
    if (z.attemptsLog.length > 30) z.attemptsLog.shift();
  }

  return {
    /** A zone (re)starts from its spawn. */
    zoneStart(id) {
      newAttempt(id);
    },
    death(cause, checkpointIndex, levelTime) {
      if (!attempt) return;
      attempt.deaths.push({ cause, checkpoint: checkpointIndex, t: r2(levelTime) });
      deathAt = performance.now();
    },
    /** Called once per rendered frame while the player has control. Closes an open restart measurement. */
    controllableFrame() {
      if (deathAt > 0 && current) {
        zone(current).restartMs.push(Math.round(performance.now() - deathAt));
        deathAt = 0;
      }
    },
    cooler(levelTime, tempAfter) {
      attempt?.coolers.push({ t: r2(levelTime), tempAfter: r2(tempAfter) });
    },
    interaction(id, levelTime, tempBefore, tempAfter) {
      attempt?.interactions.push({ id, t: r2(levelTime), tempBefore: r2(tempBefore), tempAfter: r2(tempAfter) });
    },
    zoneComplete(id, time, heatSources, peakTemp) {
      const z = zone(id);
      z.completions++;
      if (z.bestTime === null || time < z.bestTime) z.bestTime = r2(time);
      if (attempt) {
        attempt.time = r2(time);
        attempt.peak = r2(peakTemp);
        attempt.heat = Object.fromEntries(Object.entries(heatSources).map(([k, v]) => [k, r2(v)]));
      }
    },
    /** Snapshot heat sources for an attempt that ended without completion (death restart, quit). */
    closeAttempt(heatSources, peakTemp) {
      if (attempt && !attempt.heat) {
        attempt.peak = r2(peakTemp);
        attempt.heat = Object.fromEntries(Object.entries(heatSources).map(([k, v]) => [k, r2(v)]));
      }
    },
    frame(ms) {
      if (Number.isFinite(ms) && ms > 0 && ms < 1000) push(frames, ms);
    },
    physics(ms, steps) {
      if (steps > 0 && Number.isFinite(ms)) push(physics, ms / steps);
    },
    report(extra = {}) {
      const f = sorted(frames);
      const p = sorted(physics);
      const worst1 = f.slice(Math.floor(f.length * 0.99));
      const low1Ms = worst1.length ? worst1.reduce((a, b) => a + b, 0) / worst1.length : 0;
      const out = {
        generated: new Date().toISOString(),
        frames: {
          samples: f.length,
          p50Ms: r2(pct(f, 0.5)),
          p95Ms: r2(pct(f, 0.95)),
          p99Ms: r2(pct(f, 0.99)),
          onePercentLowFps: low1Ms ? r2(1000 / low1Ms) : null,
          longFramesOver33ms: f.filter((x) => x > 33.4).length,
        },
        physicsStepMs: { p50: r2(pct(p, 0.5)), p95: r2(pct(p, 0.95)), max: r2(p.length ? p[p.length - 1] : 0) },
        zones: {},
        ...extra,
      };
      for (const [id, z] of Object.entries(zones)) {
        const rs = z.restartMs.slice().sort((a, b) => a - b);
        out.zones[id] = {
          attempts: z.attempts,
          completions: z.completions,
          bestTime: z.bestTime,
          restartMs: { count: rs.length, p50: pct(rs, 0.5), max: rs.length ? rs[rs.length - 1] : null },
          attempts_log: z.attemptsLog,
        };
      }
      return out;
    },
  };
}
