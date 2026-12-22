import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Shared level construction & cleanup utility for OVERCLOCK levels.
 * Guarantees matching Rapier colliders, edge-lit platform silhouettes (DESIGN.md §6.3),
 * low draw calls via geometry merging / InstancedMesh, and clean disposal.
 */
export function createLevelBuilder(ctx) {
  const { THREE, RAPIER, world, scene } = ctx;
  const root = new THREE.Group();
  scene.add(root);

  const bodies = [];
  const customGeometries = [];
  const customMaterials = [];

  function trackGeo(geo) {
    customGeometries.push(geo);
    return geo;
  }

  function trackMat(mat) {
    customMaterials.push(mat);
    return mat;
  }

  function addStaticCuboid(x, y, z, hx, hy, hz, friction = 0.7) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
    );
    const col = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(friction);
    world.createCollider(col, body);
    bodies.push(body);
    return body;
  }

  function addStaticCylinder(x, y, z, halfHeight, radius, friction = 0.7) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
    );
    const col = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setFriction(friction);
    world.createCollider(col, body);
    bodies.push(body);
    return body;
  }

  /**
   * Build a static box platform with an optional top bevel/edge-trim ring so jump edges read clearly.
   * Top surface is at `topY` (or center `y` if `topY` is omitted).
   */
  function addPlatform({
    x,
    z,
    topY,
    y,
    w,
    h,
    d,
    material,
    trimMaterial = null,
    trimThickness = 0.08,
    castShadow = false,
    receiveShadow = true,
  }) {
    const centerY = typeof topY === 'number' ? topY - h * 0.5 : y;
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, centerY, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    root.add(mesh);

    if (trimMaterial) {
      const trimH = trimThickness;
      const trimGeo = trackGeo(new THREE.BoxGeometry(w + 0.06, trimH, d + 0.06));
      const trim = new THREE.Mesh(trimGeo, trimMaterial);
      trim.position.set(x, centerY + h * 0.5 - trimH * 0.5 + 0.005, z);
      root.add(trim);
    }

    addStaticCuboid(x, centerY, z, w * 0.5, h * 0.5, d * 0.5);
    return { mesh, centerY, topY: centerY + h * 0.5 };
  }

  /**
   * Build a cylindrical tower platform (capacitor, standoff, hub) with metallic cap + lit rim.
   */
  function addCylinderPlatform({
    x,
    z,
    topY,
    radius,
    height,
    material,
    capMaterial = null,
    trimMaterial = null,
    radialSegments = 24,
  }) {
    const centerY = topY - height * 0.5;
    const bodyGeo = trackGeo(new THREE.CylinderGeometry(radius, radius, height, radialSegments));
    const mesh = new THREE.Mesh(bodyGeo, material);
    mesh.position.set(x, centerY, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    if (capMaterial) {
      const capGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, 0.08, radialSegments));
      const cap = new THREE.Mesh(capGeo, capMaterial);
      cap.position.set(x, topY + 0.01, z);
      cap.receiveShadow = true;
      root.add(cap);
    }

    if (trimMaterial) {
      const ringGeo = trackGeo(new THREE.TorusGeometry(radius + 0.01, 0.045, 6, radialSegments));
      ringGeo.rotateX(Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, trimMaterial);
      ring.position.set(x, topY - 0.02, z);
      root.add(ring);
    }

    addStaticCylinder(x, centerY, z, height * 0.5, radius);
    return { mesh, topY };
  }

  /**
   * Create a kinematic moving platform (e.g. Data Packet or Lift).
   * Gameplay rides it via Rapier KinematicPositionBased body.
   */
  function addKinematicBox({ x, y, z, w, h, d, material, trimMaterial = null }) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (trimMaterial) {
      const trimGeo = trackGeo(new THREE.BoxGeometry(w + 0.07, 0.08, d + 0.07));
      const trim = new THREE.Mesh(trimGeo, trimMaterial);
      trim.position.y = h * 0.5 - 0.035;
      group.add(trim);
    }

    root.add(group);

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z)
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5).setFriction(0.9), body);
    bodies.push(body);

    const kinT = { x: 0, y: 0, z: 0 };
    const kinQ = { x: 0, y: 0, z: 0, w: 1 };
    return {
      group,
      body,
      setPose(nx, ny, nz, quat = null) {
        group.position.set(nx, ny, nz);
        kinT.x = nx; // round S: scratch objects, no allocation per frame
        kinT.y = ny;
        kinT.z = nz;
        body.setNextKinematicTranslation(kinT);
        if (quat) {
          group.quaternion.copy(quat);
          kinQ.x = quat.x;
          kinQ.y = quat.y;
          kinQ.z = quat.z;
          kinQ.w = quat.w;
          body.setNextKinematicRotation(kinQ);
        }
      },
    };
  }

  /**
   * Merge an array of positioned BufferGeometries into one Mesh (1 draw call).
   */
  function addMergedGroup(geometries, material, { castShadow = false, receiveShadow = true } = {}) {
    if (!geometries.length) return null;
    const normalized = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(normalized, false);
    geometries.forEach((g) => g.dispose());
    normalized.forEach((g) => g.dispose());
    if (!merged) return null;
    trackGeo(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    root.add(mesh);
    return mesh;
  }

  /**
   * Create volumetric-looking additive cone light shafts (1 draw call total if merged, or few cones).
   */
  function addLightShafts(shafts, color = 0x55d8ff, opacity = 0.085) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const geos = [];
    for (const s of shafts) {
      const g = new THREE.ConeGeometry(s.radius ?? 4.5, s.length ?? 24, 16, 1, true);
      if (s.rotX) g.rotateX(s.rotX);
      if (s.rotZ) g.rotateZ(s.rotZ);
      g.translate(s.x, s.y, s.z);
      geos.push(g);
    }
    return addMergedGroup(geos, mat, { castShadow: false, receiveShadow: false });
  }

  /**
   * Create an instanced floating dust / spark mote field (1 draw call).
   */
  function addFloatingMotes({ count = 220, bounds, color = 0x8be8ff, size = 0.06, litBy = null }) {
    const geo = trackGeo(new THREE.OctahedronGeometry(size, 0));
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(inst);

    const seeds = [];
    const dummy = new THREE.Object3D();
    const moteTint = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const sx = bounds.minX + Math.random() * (bounds.maxX - bounds.minX);
      const sy = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);
      const sz = bounds.minZ + Math.random() * (bounds.maxZ - bounds.minZ);
      const speed = 0.35 + Math.random() * 0.8;
      const phase = Math.random() * Math.PI * 2;
      const scale = 0.6 + Math.random() * 0.9;
      seeds.push({ sx, sy, sz, speed, phase, scale });
      // Round J: dust only shows where light falls on it (a list of {x, y, z, r} light volumes); elsewhere it fades
      // to a faint floor, the way motes appear in a light shaft in macro photos
      if (litBy && litBy.length) {
        let l = 0;
        for (const L of litBy) {
          const d = Math.hypot(sx - L.x, sy - L.y, sz - L.z) / L.r;
          if (d < 1) l = Math.max(l, (1 - d) * (1 - d));
        }
        inst.setColorAt(i, moteTint.setScalar(Math.max(0.12, Math.min(1, l * 1.6))));
      }
      dummy.position.set(sx, sy, sz);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    return {
      mesh: inst,
      update(t) {
        for (let i = 0; i < count; i++) {
          const p = seeds[i];
          const nx = p.sx + Math.sin(t * p.speed + p.phase) * 0.7;
          const ny = p.sy + Math.cos(t * p.speed * 0.7 + p.phase) * 0.45;
          const nz = p.sz + Math.sin(t * p.speed * 0.5 + p.phase * 1.7) * 0.7;
          dummy.position.set(nx, ny, nz);
          dummy.rotation.set(t * p.speed, t * 0.5, 0);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      },
    };
  }

  /**
   * Add a single directional shadow-casting key light + hemisphere ambient fill.
   */
  function addRigLighting({
    keyColor = 0xdff2ff,
    keyIntensity = 2.6,
    keyPos = [22, 38, 18],
    keyTarget = [0, 0, -40],
    shadowBounds = 55,
    hemiSky = 0x5088cc,
    hemiGround = 0x161210,
    hemiIntensity = 0.95,
  } = {}) {
    const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
    root.add(hemi);

    const dir = new THREE.DirectionalLight(keyColor, keyIntensity);
    dir.position.set(keyPos[0], keyPos[1], keyPos[2]);
    dir.target.position.set(keyTarget[0], keyTarget[1], keyTarget[2]);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 180;
    dir.shadow.camera.left = -shadowBounds;
    dir.shadow.camera.right = shadowBounds;
    dir.shadow.camera.top = shadowBounds;
    dir.shadow.camera.bottom = -shadowBounds;
    dir.shadow.bias = -0.0008;
    root.add(dir, dir.target);

    return { hemi, dir };
  }

  function dispose() {
    scene.remove(root);
    root.traverse((o) => o.isInstancedMesh && o.dispose()); // round U: free instance buffers too
    for (const b of bodies) {
      if (world.getRigidBody(b.handle)) {
        world.removeRigidBody(b);
      }
    }
    bodies.length = 0;
    for (const g of customGeometries) g.dispose();
    customGeometries.length = 0;
    for (const m of customMaterials) m.dispose();
    customMaterials.length = 0;
  }

  return {
    root,
    trackGeo,
    trackMat,
    addStaticCuboid,
    addStaticCylinder,
    addPlatform,
    addCylinderPlatform,
    addKinematicBox,
    addMergedGroup,
    addLightShafts,
    addFloatingMotes,
    addRigLighting,
    dispose,
  };
}
