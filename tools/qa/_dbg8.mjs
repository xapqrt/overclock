import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createPlayerController } from '../../src/player/controller.js';
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
const input = { tickBuffers(){}, getMoveAxes:()=>({forward:0,right:0}), consumeDash:()=>false, consumePound:()=>false, consumeMouse:()=>({dx:0,dy:0}), consumeJumpBuffer:()=>false, jumpBuffered:false, jumpHeld:false, sprintHeld:false };
const sfx = new Proxy({}, { get: () => () => {} });
const player = createPlayerController({ THREE, RAPIER, world, camera:new THREE.PerspectiveCamera(), bus:{on(){},emit(){}} }, input, sfx);
const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
world.createCollider(RAPIER.ColliderDesc.cuboid(4,0.2,4), body);
player.teleport({x:0,y:0.9,z:0});
let t=0;
for (let i=0;i<200;i++){
  t+=1/60;
  body.setNextKinematicTranslation({ x: Math.sin(t) * 3, y: Math.sin(t * 0.7) * 0.5, z: 0 });
  player.prePhysicsStep(); world.step(); player.fixedUpdate(1/60,{});
  if(i%10===0){const bt=body.translation(); console.log(i,'plat',bt.x.toFixed(3),bt.y.toFixed(3),'player',player.position.x.toFixed(3),player.position.y.toFixed(3),'g',player.grounded,'vel',player.velocity.x.toFixed(2),player.velocity.y.toFixed(2));}
}
