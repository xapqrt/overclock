/**
 * OVERCLOCK — contextual interactables (docs/INTERACTION_DESIGN.md, docs/THERMAL_SYSTEMS.md).
 *
 * One INTERACT action (default E / gamepad Y). Each level lists interactables in its config (`level.interactables`);
 * this module builds their props, shows a datasheet prompt for the nearest one in range, and runs their logic.
 *
 * Kinds:
 *   capBank  thermal discharge receptor + launch plate. INTERACT converts `charge` °C of drone heat into charge
 *            (never below 45 °C); the plate then launches the drone on a ballistic arc to `target`. Once per life.
 *   record   maintenance record terminal. INTERACT plays its text in the narrator log; the player keeps moving.
 *
 * Everything resets on respawn and zone restart (same rule as coolers), so there are no cooling loops.
 */
import { START_TEMP } from './heat.js';
import { getBindings, keyLabel } from './bindings.js';

const PROMPT_RANGE = 3.2; // m (the CAP BANK sits 2.35 m off the centre line)
const PROMPT_FACING = Math.cos((55 * Math.PI) / 180);
const GRAVITY_UP = 24; // matches TUNING.jump.gravity magnitude
const GRAVITY_DOWN = 24 * 1.6; // fallGravityScale

/**
 * Ballistic launch that peaks `apexAbove` m above the higher end and lands on `to`.
 * @returns {{ v: {x:number,y:number,z:number}, time: number }}
 */
export function solveLaunch(from, to, apexAbove = 2) {
  const apexY = Math.max(from.y, to.y) + apexAbove;
  const vy = Math.sqrt(2 * GRAVITY_UP * (apexY - from.y));
  const tUp = vy / GRAVITY_UP;
  const tDown = Math.sqrt((2 * (apexY - to.y)) / GRAVITY_DOWN);
  const time = tUp + tDown;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return { v: { x: dx / time, y: vy, z: dz / time }, time };
}

/**
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {{ level: any, player: any, heat: any, input: any, sfx: any, hud?: any, telemetry?: any, getLevelTime: () => number, heatsink: () => boolean }} deps
 */
export function createInteractables(ctx, deps) {
  const { THREE, scene, bus, camera } = ctx;
  const { level, player, heat, input, sfx, telemetry } = deps;
  const defs = Array.isArray(level.interactables) ? level.interactables : [];
  const group = new THREE.Group();
  group.name = 'interactables';
  scene.add(group);
  const disposables = [];
  const track = (o) => (disposables.push(o), o);

  // ---------------------------------------------------------------- shared materials
  const copper = track(new THREE.MeshStandardMaterial({ color: 0xb8693a, metalness: 0.95, roughness: 0.32 }));
  const ceramic = track(new THREE.MeshStandardMaterial({ color: 0xd9d2c3, metalness: 0, roughness: 0.62 }));
  const can = track(new THREE.MeshStandardMaterial({ color: 0x1d2a3a, metalness: 0.35, roughness: 0.42 }));
  const canTop = track(new THREE.MeshStandardMaterial({ color: 0xb9c1c8, metalness: 0.9, roughness: 0.3 }));
  const plateMat = track(new THREE.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.85, roughness: 0.36 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xd6a64a, metalness: 1, roughness: 0.28 }));
  const pcbMat = track(new THREE.MeshStandardMaterial({ color: 0x14301f, metalness: 0.1, roughness: 0.55 }));

  const LED = { idle: 0x3aa8ff, ready: 0xffb347, hot: 0xfff1d6, spent: 0x101418 };

  function ledMaterial() {
    return track(new THREE.MeshStandardMaterial({ color: 0x111111, emissive: LED.idle, emissiveIntensity: 2.2, roughness: 0.4 }));
  }

  // ---------------------------------------------------------------- prompt (datasheet tag, screen-projected)
  const prompt = document.createElement('div');
  prompt.className = 'oc-prompt';
  prompt.style.display = 'none';
  (document.getElementById('ui') || document.body).appendChild(prompt);
  const tmpV = new THREE.Vector3();

  function keyLabelFor() {
    if (input.gamepadActive) return 'Y';
    return keyLabel(getBindings().interact?.[0] || 'KeyE'); // review F, 8: follows a rebound key
  }

  // ---------------------------------------------------------------- builders
  function buildCapBank(def) {
    const root = new THREE.Group();
    root.position.copy(def.position);
    if (def.yaw) root.rotation.y = def.yaw;
    group.add(root);

    // Ceramic base + PCB pad
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 0.18, 1.2)), pcbMat);
    base.position.y = 0.09;
    root.add(base);
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.04, 1.0)), goldMat);
    pad.position.y = 0.2;
    root.add(pad);
    // Wound copper coil (torus stack) on a ceramic former
    const former = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20)), ceramic);
    former.position.set(-0.35, 0.67, 0);
    root.add(former);
    const turnGeo = track(new THREE.TorusGeometry(0.34, 0.055, 8, 28));
    for (let i = 0; i < 9; i++) {
      const t = new THREE.Mesh(turnGeo, copper);
      t.rotation.x = Math.PI / 2;
      t.position.set(-0.35, 0.3 + i * 0.09, 0);
      root.add(t);
    }
    // Two electrolytic cans
    const canGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.72, 20));
    const capGeo = track(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 20));
    for (const [x, z] of [[0.38, -0.25], [0.38, 0.25]]) {
      const c = new THREE.Mesh(canGeo, can);
      c.position.set(x, 0.58, z);
      root.add(c);
      const top = new THREE.Mesh(capGeo, canTop);
      top.position.set(x, 0.955, z);
      root.add(top);
    }
    const ledMat = ledMaterial();
    const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.06, 0.08)), ledMat);
    led.position.set(0.05, 0.25, 0.5);
    root.add(led);
    // Round K, 3: a 5-segment charge gauge that fills with the drone's temperature, so "heat is fuel" is visible
    // before the prompt explains it; full = amber, and the sled's rim starts to glow so it can be spotted from afar
    const gaugeMats = [];
    const segGeo = track(new THREE.BoxGeometry(0.1, 0.05, 0.16));
    for (let i = 0; i < 5; i++) {
      const m = ledMaterial();
      m.emissiveIntensity = 0;
      gaugeMats.push(m);
      const s = new THREE.Mesh(segGeo, m);
      s.position.set(-0.7 + i * 0.13, 0.24, 0.52); // round M: clear of the status LED at x 0.05
      s.castShadow = false;
      root.add(s);
    }
    for (const m of root.children) {
      m.castShadow = !gaugeMats.includes(m.material); // gauge segments are tiny lamps: no shadow pass
      m.receiveShadow = true;
    }

    // Launch plate (spring-loaded maintenance sled) on the route
    const plate = new THREE.Group();
    plate.position.copy(def.plate);
    group.add(plate);
    const sled = new THREE.Mesh(track(new THREE.BoxGeometry(def.plateSize, 0.08, def.plateSize)), plateMat);
    sled.position.y = 0.04;
    sled.receiveShadow = true;
    plate.add(sled);
    const rimMat = ledMaterial();
    rimMat.emissiveIntensity = 0.0;
    const rimGeo = track(new THREE.BoxGeometry(def.plateSize, 0.03, 0.08));
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(rimGeo, rimMat);
      r.position.set(0, 0.095, s * (def.plateSize / 2 - 0.04));
      plate.add(r);
      const r2 = new THREE.Mesh(rimGeo, rimMat);
      r2.rotation.y = Math.PI / 2;
      r2.position.set(s * (def.plateSize / 2 - 0.04), 0.095, 0);
      plate.add(r2);
    }

    const state = { charged: false, used: false, flash: 0, pressT: 0 };
    return {
      def,
      kind: 'capBank',
      anchor: new THREE.Vector3().copy(def.position).add(new THREE.Vector3(0, 0.6, 0)),
      label() {
        if (state.used) return null;
        if (state.charged) return `CAP BANK · CHARGED · STEP ON THE SLED`;
        const after = heat.temp - def.charge;
        if (after < START_TEMP) return `CAP BANK · CHARGING ${heat.temp.toFixed(0)}/${Math.ceil(START_TEMP + def.charge)} °C`;
        return `[${keyLabelFor()}] DISCHARGE ${def.charge} °C · CAP BANK · → ${after.toFixed(0)} °C`;
      },
      canPrompt: () => !state.used && !state.charged,
      use() {
        if (state.used || state.charged) return;
        const before = heat.temp;
        if (before - def.charge < START_TEMP) {
          sfx.playDischargeRefused?.(def.position);
          deps.hud?.showEvent?.(`CAP BANK · NEED ${Math.ceil(START_TEMP + def.charge)} °C`, true);
          bus.emit('interact:refused', { id: def.id });
          return;
        }
        heat.addHeat(-def.charge, false, 'discharge');
        state.charged = true;
        state.flash = 1;
        sfx.playDischarge?.(def.position);
        deps.hud?.showEvent?.(`DISCHARGED −${def.charge.toFixed(1)} °C · CAP BANK CHARGED`);
        telemetry?.interaction(def.id, deps.getLevelTime(), before, heat.temp);
        bus.emit('interact:discharge', { id: def.id, charge: def.charge });
      },
      update(dt) {
        state.flash = Math.max(0, state.flash - dt * 1.6);
        const fill = state.used ? 0 : state.charged ? 1 : Math.max(0, Math.min(1, (heat.temp - START_TEMP) / def.charge));
        const lit = fill >= 1 ? 6 : Math.min(5, Math.ceil(fill * 5 - 0.001));
        if (lit !== state.gaugeLit) {
          // round P: only repaint the gauge when a segment changes
          state.gaugeLit = lit;
          for (let i = 0; i < 5; i++) {
            const m = gaugeMats[i];
            m.emissive.setHex(lit === 6 ? LED.ready : LED.idle);
            m.emissiveIntensity = i < lit ? (lit === 6 ? 2.6 : 1.5) : 0.04;
          }
        }
        if (state.used) {
          ledMat.emissive.setHex(LED.spent);
          rimMat.emissiveIntensity = 0;
        } else if (state.charged) {
          ledMat.emissive.setHex(state.flash > 0.4 ? LED.hot : LED.ready);
          ledMat.emissiveIntensity = 2.4 + state.flash * 6;
          rimMat.emissive.setHex(LED.ready);
          rimMat.emissiveIntensity = 1.4 + Math.sin(performance.now() * 0.008) * 0.6;
          // Launch when the drone stands on the sled
          const p = player.position;
          const half = def.plateSize / 2 + 0.1;
          if (player.grounded && Math.abs(p.x - def.plate.x) < half && Math.abs(p.z - def.plate.z) < half && Math.abs(p.y - def.plate.y) < 1.6) {
            const from = { x: p.x, y: p.y, z: p.z };
            const to = { x: def.target.x, y: def.target.y + (p.y - def.plate.y), z: def.target.z };
            const sol = solveLaunch(from, to, def.apexAbove ?? 2);
            player.launch(sol.v, sol.time + 0.1);
            state.used = true;
            state.charged = false;
            state.launchedAt = performance.now();
            sfx.playLaunch?.(def.plate);
            bus.emit('interact:launch', { id: def.id });
          }
        } else {
          ledMat.emissive.setHex(LED.idle);
          ledMat.emissiveIntensity = 1.6 + Math.sin(performance.now() * 0.003) * 0.4;
          // ready to discharge: a faint amber pulse on the sled marks where the launch will happen
          rimMat.emissive.setHex(LED.ready);
          rimMat.emissiveIntensity = fill >= 1 ? 0.5 + 0.3 * Math.sin(performance.now() * 0.004) : 0;
        }
        sled.position.y = 0.04 + (state.used ? 0.06 : 0);
      },
      reset() {
        state.charged = false;
        state.used = false;
        state.flash = 0;
      },
      // Fall respawn (review A, finding 12): a spent bank stays spent, so falling can't farm free cooling. The one
      // exception is a launch that ended in a fall within 4 s: the sled is re-armed (no heat taken) for another try.
      respawn() {
        if (state.used && performance.now() - (state.launchedAt || 0) < 4000) {
          state.used = false;
          state.charged = true;
        }
      },
    };
  }

  function buildRecord(def) {
    const root = new THREE.Group();
    root.position.copy(def.position);
    if (def.yaw) root.rotation.y = def.yaw;
    group.add(root);
    // A debug header: PCB tab, a row of gold pins, a status LED, a silkscreen strip
    const tab = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.06, 0.6)), pcbMat);
    tab.position.y = 0.03;
    root.add(tab);
    const pinGeo = track(new THREE.BoxGeometry(0.05, 0.32, 0.05));
    for (let i = 0; i < 8; i++) {
      for (const z of [-0.06, 0.06]) {
        const pin = new THREE.Mesh(pinGeo, goldMat);
        pin.position.set(-0.35 + i * 0.1, 0.2, z);
        root.add(pin);
      }
    }
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.1, 0.24)), can);
    housing.position.y = 0.1;
    root.add(housing);
    const ledMat = ledMaterial();
    const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.05, 0.08)), ledMat);
    led.position.set(0.45, 0.09, 0.2);
    root.add(led);
    const state = { read: false };
    return {
      def,
      kind: 'record',
      anchor: new THREE.Vector3().copy(def.position).add(new THREE.Vector3(0, 0.4, 0)),
      label: () => (state.read ? null : `[${keyLabelFor()}] READ · ${def.title}`),
      canPrompt: () => !state.read,
      use() {
        if (state.read) return;
        state.read = true;
        sfx.playUi?.('confirm');
        telemetry?.interaction(def.id, deps.getLevelTime(), heat.temp, heat.temp);
        bus.emit('record:read', { id: def.id, title: def.title, lines: def.lines });
      },
      update() {
        ledMat.emissive.setHex(state.read ? LED.spent : LED.idle);
        ledMat.emissiveIntensity = state.read ? 0 : 1.5 + Math.sin(performance.now() * 0.004) * 0.6;
      },
      reset() {
        /* records stay read for the rest of the zone attempt */
      },
    };
  }

  const items = defs
    .map((d) => (d.kind === 'capBank' ? buildCapBank(d) : d.kind === 'record' ? buildRecord(d) : null))
    .filter(Boolean);

  let focused = null;

  function pickFocus() {
    const p = player.position;
    let best = null;
    let bestD = PROMPT_RANGE;
    camera.getWorldDirection(tmpV);
    const fx = tmpV.x;
    const fz = tmpV.z;
    const fl = Math.hypot(fx, fz) || 1;
    for (const it of items) {
      if (!it.canPrompt()) continue;
      const dx = it.anchor.x - p.x;
      const dz = it.anchor.z - p.z;
      const dy = it.anchor.y - p.y;
      const d = Math.hypot(dx, dz, dy * 0.6);
      if (d > bestD) continue;
      const facing = d < 0.8 ? 1 : (dx * fx + dz * fz) / (Math.hypot(dx, dz) * fl || 1);
      if (facing < PROMPT_FACING) continue;
      best = it;
      bestD = d;
    }
    return best;
  }

  function placePrompt(it) {
    const text = it ? it.label() : null;
    if (!it || !text) {
      prompt.style.display = 'none';
      return;
    }
    tmpV.copy(it.anchor).project(camera);
    if (tmpV.z > 1) {
      prompt.style.display = 'none';
      return;
    }
    const x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
    if (prompt.textContent !== text) prompt.textContent = text; // write only on change (review A, 14)
    prompt.style.display = 'block';
    prompt.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  return {
    get count() {
      return items.length;
    },
    /** Per frame while playing. */
    update(dt, active) {
      for (const it of items) it.update(dt);
      if (!active) {
        prompt.style.display = 'none';
        focused = null;
        input.consumeInteract?.();
        return;
      }
      focused = pickFocus();
      if (input.consumeInteract?.() && focused) focused.use();
      placePrompt(focused);
    },
    hidePrompt() {
      prompt.style.display = 'none';
    },
    respawn() {
      for (const it of items) it.respawn?.();
    },
    reset() {
      for (const it of items) it.reset();
    },
    /** Debug/QA: use the interactable with this id regardless of range. */
    debugUse(id) {
      const it = items.find((i) => i.def.id === id);
      it?.use();
      return Boolean(it);
    },
    dispose() {
      scene.remove(group);
      prompt.remove();
      for (const d of disposables) d.dispose?.();
    },
  };
}
