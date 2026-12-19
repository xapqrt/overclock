import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const type=process.argv[2];
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
const d = type==='f'?RAPIER.RigidBodyDesc.fixed():RAPIER.RigidBodyDesc.kinematicPositionBased();
const b = world.createRigidBody(d.setTranslation(0,0,0));
world.createCollider(RAPIER.ColliderDesc.cuboid(12,0.2,3), b);
const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.87, 0));
const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28), rb);
const c = world.createCharacterController(0.02);
let x=0,y=0.87;
for (let i=0;i<14;i++){
  world.step();
  const ct=col.translation();
  c.computeColliderMovement(col,{x:0.146,y:-0.01,z:0});
  const m=c.computedMovement(); 
  console.log(i,'colPos',ct.x.toFixed(4),ct.y.toFixed(5),'move',m.x.toFixed(4),m.y.toFixed(5),'n',c.numComputedCollisions());
  x+=m.x;y+=m.y; rb.setTranslation({x,y,z:0},true);
}
