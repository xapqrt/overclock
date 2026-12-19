import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
function run(type, y0, dy, snap){
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const d = type==='f'?RAPIER.RigidBodyDesc.fixed():RAPIER.RigidBodyDesc.kinematicPositionBased();
  const b = world.createRigidBody(d.setTranslation(0,0,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(30,0.2,3), b);
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-25, y0, 0));
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28), rb);
  const c = world.createCharacterController(0.02);
  if(snap) c.enableSnapToGround(0.24);
  let x=-25,y=y0, stuck=0, minY=9;
  for (let i=0;i<100;i++){
    world.step();
    c.computeColliderMovement(col,{x:0.146,y:dy,z:0});
    const m=c.computedMovement();
    if(Math.abs(m.x)<1e-5) stuck++;
    x+=m.x;y+=m.y; minY=Math.min(minY,y); rb.setTranslation({x,y,z:0},true);
  }
  return `x=${x.toFixed(2)} y=${y.toFixed(5)} minY=${minY.toFixed(5)} stuck=${stuck}`;
}
for (const t of ['f','k']) {
  console.log(t,'y0=.85 dy=0     ', run(t,0.85,0,false));
  console.log(t,'y0=.84 dy=0     ', run(t,0.84,0,false));
  console.log(t,'y0=.8401 dy=0   ', run(t,0.8401,0,false));
  console.log(t,'y0=.84 dy=0 snap', run(t,0.84,0,true));
  console.log(t,'y0=.85 dy=-.01  ', run(t,0.85,-0.01,false));
  console.log(t,'y0=.87 dy=-.01 snap', run(t,0.87,-0.01,true));
}
