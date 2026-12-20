/**
 * Speedrun best-run ghost playback: faint translucent drone interpolated from 20 Hz samples.
 */

/**
 * Create a ghost drone visual and playback controller for a level.
 * @param {import('../core/contracts.js').GameContext} ctx
 * @param {number[][] | null} samples Array of [t, x, y, z, yaw]
 */
export function createGhost(ctx, samples) {
  const { THREE, scene } = ctx;
  const hasGhost = Array.isArray(samples) && samples.length >= 2;

  const group = new THREE.Group();
  group.visible = false;

  const bodyGeo = new THREE.CapsuleGeometry(0.18, 0.34, 4, 10);
  const finGeo = new THREE.BoxGeometry(0.62, 0.04, 0.16);
  const visorGeo = new THREE.BoxGeometry(0.22, 0.08, 0.08);

  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x8be9ff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const visorMat = new THREE.MeshBasicMaterial({
    color: 0xe9e6dc,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const body = new THREE.Mesh(bodyGeo, ghostMat);
  const fins = new THREE.Mesh(finGeo, ghostMat);
  fins.position.y = 0.06;
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.16, -0.17);

  group.add(body, fins, visor);
  scene.add(group);

  let cursor = 0;

  /**
   * Update ghost pose at level elapsed time t.
   * @param {number} t
   */
  function update(t) {
    if (!hasGhost || !samples) {
      group.visible = false;
      return;
    }
    const lastIdx = samples.length - 1;
    if (t < 0 || t > samples[lastIdx][0]) {
      group.visible = false;
      return;
    }

    if (cursor > lastIdx || samples[cursor][0] > t) cursor = 0;
    while (cursor < lastIdx - 1 && samples[cursor + 1][0] <= t) {
      cursor++;
    }

    const a = samples[cursor];
    const b = samples[Math.min(lastIdx, cursor + 1)];
    const span = b[0] - a[0];
    const alpha = span > 0.0001 ? Math.max(0, Math.min(1, (t - a[0]) / span)) : 0;

    const x = a[1] + (b[1] - a[1]) * alpha;
    const y = a[2] + (b[2] - a[2]) * alpha;
    const z = a[3] + (b[3] - a[3]) * alpha;

    // Shortest-angle yaw interpolation
    let dyaw = b[4] - a[4];
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yaw = a[4] + dyaw * alpha;

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(yaw)) {
      group.visible = false;
      return;
    }

    group.position.set(x, y, z);
    group.rotation.y = yaw;
    group.visible = true;
  }

  function reset() {
    cursor = 0;
    group.visible = false;
  }

  function dispose() {
    scene.remove(group);
    bodyGeo.dispose();
    finGeo.dispose();
    visorGeo.dispose();
    ghostMat.dispose();
    visorMat.dispose();
  }

  return {
    update,
    reset,
    dispose,
    get active() {
      return hasGhost;
    },
    /** Current ghost position, or null when the ghost isn't showing. */
    get position() {
      return group.visible ? group.position : null;
    },
  };
}
