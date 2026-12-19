import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
for (const type of ['fixed','kin']) {
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const d = type==='fixed'?RAPIER.RigidBodyDesc.fixed():RAPIER.RigidBodyDesc.kinematicPositionBased();
  const b = world.createRigidBody(d.setTranslation(0,0,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(30,0.2,3), b);
  world.step();
  const shape = new RAPIER.Capsule(0.34,0.28);
  for (const y of [0.84, 0.8399, 0.83989, 0.839, 0.82]) {
    const hit = world.castShape({x:0,y,z:0},{w:1,x:0,y:0,z:0},{x:0.146,y:0,z:0},shape,0.02,1,false);
    const hit2 = world.castShape({x:0,y,z:0},{w:1,x:0,y:0,z:0},{x:0.146,y:0,z:0},shape,0.02,1,true);
    const f=(h)=>h?`toi ${h.time_of_impact.toFixed(5)} n ${h.normal1.y.toFixed(3)}`:'none';
    console.log(type,'y',y,'| stopAtPen=false:',f(hit),'| true:',f(hit2));
  }
}
