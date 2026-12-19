import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
function run(type, opts){
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const d = type==='dyn0'?RAPIER.RigidBodyDesc.dynamic().setGravityScale(0):type==='dyn'?RAPIER.RigidBodyDesc.dynamic():type==='f'?RAPIER.RigidBodyDesc.fixed():type==='kv'?RAPIER.RigidBodyDesc.kinematicVelocityBased():RAPIER.RigidBodyDesc.kinematicPositionBased();
  if(opts.nosleep) d.setCanSleep(false); if(opts.ccd) d.setCcdEnabled(true);
  const b = world.createRigidBody(d.setTranslation(0,0,0));
  if(opts.log) console.log('sleeping?',b.isSleeping());
  world.createCollider(RAPIER.ColliderDesc.cuboid(30,0.2,3), b);
  let rb=null, col;
  if(opts.parentless){ col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28).setTranslation(-25,0.87,0)); }
  else { rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-25, 0.87, 0)); col = world.createCollider(RAPIER.ColliderDesc.capsule(0.34,0.28), rb); }
  const c = world.createCharacterController(opts.offset??0.02);
  if(opts.mass!=null) c.setCharacterMass(opts.mass); if(opts.noimp) c.setApplyImpulsesToDynamicBodies(false);
  if(opts.nudge) c.setNormalNudgeFactor(opts.nudge);
  if(opts.auto!==false) c.enableAutostep(0.36,0.2,true);
  c.enableSnapToGround(0.24); c.setMaxSlopeClimbAngle(52*Math.PI/180); c.setMinSlopeSlideAngle(58*Math.PI/180); c.setSlideEnabled(true);
  let x=-25,y=0.87, stuck=0;
  for (let i=0;i<200;i++){
    world.step();
    c.computeColliderMovement(col,{x:0.146,y:-0.01,z:0}, opts.flags);
    const m=c.computedMovement();
    if(Math.abs(m.x)<1e-5) stuck++;
    x+=m.x;y+=m.y; if(rb) rb.setTranslation({x,y,z:0},true); else col.setTranslation({x,y,z:0});
  }
  return `x=${x.toFixed(2)} stuckFrames=${stuck}`;
}
for (const [n,o] of Object.entries({'fixed':['f',{}],'k n.05':['k',{nudge:0.05}],'k n.2':['k',{nudge:0.2}],'k n1':['k',{nudge:1}],'k n5':['k',{nudge:5}], 'f n1':['f',{nudge:1}]})) console.log(n.padEnd(20), run(o[0],o[1]));
