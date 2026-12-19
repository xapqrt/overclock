import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
function run(mode){
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,0,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(30,0.2,3), b);
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-25, 0.87, 0));
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28), rb);
  const c = world.createCharacterController(0.02); c.enableSnapToGround(0.24); c.enableAutostep(0.36,0.2,true);
  let x=-25,y=0.87, stuck=0;
  for (let i=0;i<200;i++){
    b.setNextKinematicTranslation({x:0,y:Math.sin(i*0.05)*0.3,z:0});
    world.step();
    if(mode==='swap') b.setBodyType(RAPIER.RigidBodyType.Fixed,false);
    c.computeColliderMovement(col,{x:0.146,y:-0.01,z:0});
    if(mode==='swap') b.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
    const m=c.computedMovement();
    if(Math.abs(m.x)<1e-5) stuck++;
    x+=m.x;y+=m.y; rb.setTranslation({x,y,z:0},true);
  }
  return `x=${x.toFixed(2)} stuck=${stuck} platY=${b.translation().y.toFixed(3)} type=${b.bodyType()}`;
}
console.log('plain', run('plain')); console.log('swap ', run('swap'));
