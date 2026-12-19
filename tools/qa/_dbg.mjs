import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
function box(type) {
  const d = type === 'k' ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.fixed();
  const b = world.createRigidBody(d.setTranslation(0,0,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(12,0.2,3), b); return b;
}
const kin = box(process.argv[2]);
const rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(+(process.argv[4]||-10), 0.87, 0));
const col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28), rb);
const c = world.createCharacterController(0.02);
const o=process.argv[3]||'';
if(!o.includes('noauto')) c.enableAutostep(0.36,0.2,!o.includes('nodyn'));
if(!o.includes('nosnap')) c.enableSnapToGround(0.24);
c.setSlideEnabled(true);
if(o.includes('noimp')) c.setApplyImpulsesToDynamicBodies(false);
let x=+(process.argv[4]||-10),y=0.87;
for (let i=0;i<40;i++){
  if(process.argv[3]?.includes('rest')) kin.setNextKinematicTranslation({x:0,y:0,z:0});
  if(process.argv[3]?.includes('tiny')) kin.setNextKinematicTranslation({x:0,y:0,z:(i%2)*1e-4});
  if(!process.argv[3]?.includes("nostep")) world.step(); else if(i===0) world.step();
  c.computeColliderMovement(col,{x:0.146,y:-0.01,z:0});
  const m=c.computedMovement(); x+=m.x;y+=m.y;
  rb.setTranslation({x,y,z:0},true);
  if(i===8||i===9){for(let k=0;k<Math.min(4,c.numComputedCollisions());k++){const cc=c.computedCollision(k);console.log('  col',k,'toi',cc.toi,'n1',JSON.stringify(cc.normal1),'n2',JSON.stringify(cc.normal2),'tr',JSON.stringify(cc.translationDeltaApplied),'rem',JSON.stringify(cc.translationDeltaRemaining),'c',cc.collider.handle)}}
  if(i%5==0) console.log(i,x.toFixed(3),y.toFixed(3),'g',c.computedGrounded(),'n',c.numComputedCollisions(), m.x.toFixed(3), m.y.toFixed(3));
}
