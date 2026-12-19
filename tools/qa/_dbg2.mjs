import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
for (const type of ['fixed','kinPos','kinVel','kinPos+step0']) {
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const d = type==='fixed'?RAPIER.RigidBodyDesc.fixed():type==='kinVel'?RAPIER.RigidBodyDesc.kinematicVelocityBased():RAPIER.RigidBodyDesc.kinematicPositionBased();
  const b = world.createRigidBody(d.setTranslation(0,0,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(12,0.2,3), b);
  const shape = new RAPIER.Capsule(0.34,0.28);
  world.step();
  for (const y of [0.84, 0.8401, 0.85, 0.87]) {
    const hit = world.castShape({x:0,y,z:0},{w:1,x:0,y:0,z:0},{x:1,y:0,z:0},shape,0,0.15,true);
    console.log(type,'y',y,'hit', hit?`toi ${hit.time_of_impact.toFixed(5)} n ${JSON.stringify(hit.normal1)}`:'none');
  }
}
