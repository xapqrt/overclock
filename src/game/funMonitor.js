/**
 * Fun monitor (milestone 9): notices what the player does when nobody asked, and lets the cast react.
 *   fun:idle    no real movement for 25 s while playing
 *   fun:pounds  6 ground pounds inside 5 s
 *   fun:hops    10 jumps inside 6 s without leaving a 3 m circle
 *   fun:deaths  the 10th and 25th death of a session ({ id: 10 | 25 })
 * Each zone attempt gets each reaction once at most, so jokes stay jokes.
 */
export function createFunMonitor(bus) {
  let fired = new Set();
  let idleT = 0;
  let lastPos = null;
  let pounds = [];
  let hops = [];
  let deaths = 0;
  let now = 0;
  const offs = [];

  const once = (key, payload) => {
    if (fired.has(key)) return;
    fired.add(key);
    bus.emit(key, payload);
  };

  offs.push(
    bus.on('pound', () => {
      pounds.push(now);
      pounds = pounds.filter((t) => now - t <= 5);
      if (pounds.length >= 6) {
        pounds = [];
        once('fun:pounds');
      }
    }),
  );
  offs.push(
    bus.on('player:jump', () => {
      hops.push({ t: now, p: lastPos ? lastPos.clone() : null });
      hops = hops.filter((h) => now - h.t <= 6);
      if (hops.length >= 10 && lastPos) {
        const anchor = hops[0].p;
        if (anchor && Math.hypot(anchor.x - lastPos.x, anchor.z - lastPos.z) < 3) {
          hops = [];
          once('fun:hops');
        }
      }
    }),
  );
  offs.push(
    bus.on('player:death', () => {
      deaths++;
      if (deaths === 10 || deaths === 25) {
        const n = deaths;
        setTimeout(() => bus.emit('fun:deaths', { id: n }), 60); // after the death line, so it queues behind it
      }
    }),
  );
  offs.push(
    bus.on('level:start', () => {
      fired = new Set();
      idleT = 0;
      pounds = [];
      hops = [];
    }),
  );

  /** @param {number} dt @param {{x:number,y:number,z:number, clone():any}} pos @param {boolean} playing */
  function update(dt, pos, playing) {
    now += dt;
    if (!playing || !pos) return;
    if (lastPos && Math.hypot(pos.x - lastPos.x, pos.y - lastPos.y, pos.z - lastPos.z) > 0.25) {
      idleT = 0;
      lastPos.copy(pos);
    } else if (!lastPos) {
      lastPos = pos.clone();
    } else {
      idleT += dt;
      if (idleT >= 25) {
        idleT = -1e9; // once per attempt
        once('fun:idle');
      }
    }
  }

  function dispose() {
    for (const off of offs) off?.();
  }

  /** Review G, 6: the 10th/25th death lines count this run's deaths, like the share card's RETRIES. */
  function resetRun() {
    deaths = 0;
  }
  return { update, dispose, resetRun, debug: () => ({ idleT, pounds: pounds.length, hops: hops.length, deaths, fired: [...fired] }) };
}
