import * as T from '../experiments/carnival/vendor/three.module.js';
import {standingPose,STAND_END} from './standing-motion.mjs';
import {createWalkingPerformance,WALK} from './walking-performance.mjs';
import {ease,clamp,ROOM,SEAT} from './recognition-space.mjs';
const V=a=>new T.Vector3(...a);
const blend=(a,b,u)=>a.clone().lerp(b,u);
export async function createPerformance({model,bones,aim,shiftWorld,rotateWorld}){
 const response=await fetch('/cycle-twelve/walking-motion.json');if(!response.ok)throw Error('Walking motion unavailable');
 const data=await response.json();
 const pos=b=>b.getWorldPosition(new T.Vector3());
 const bindPose=Object.values(bones).map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}));
 model.updateMatrixWorld(true);
 const hipRest=pos(bones.Hips);
 let contacts=[],floorHandOffset=0;
 const lengths={};for(const side of ['Left','Right'])for(const limb of ['Arm','Leg']){
  const names=limb==='Arm'?[side+'Arm',side+'ForeArm',side+'Hand']:[side+'UpLeg',side+'Leg',side+'Foot'];
  lengths[side+limb]=[pos(bones[names[0]]).distanceTo(pos(bones[names[1]])),pos(bones[names[1]]).distanceTo(pos(bones[names[2]]))];
 }
 // Analytical two-bone IK. End points remain fixed while pelvis and torso move.
 // Bend poles distinguish the folded rear knee from the forward supporting leg.
 function solve(side,limb,goal,pole){
  model.updateMatrixWorld(true);
  const names=limb==='Arm'?[side+'Arm',side+'ForeArm',side+'Hand']:[side+'UpLeg',side+'Leg',side+'Foot'];
  const origin=pos(bones[names[0]]),axis=goal.clone().sub(origin),[a,b]=lengths[side+limb];
  const distance=axis.length(),d=Math.min(a+b-.00001,Math.max(Math.abs(a-b)+.00001,distance));axis.normalize();
  const direction=pole.clone().sub(origin);direction.addScaledVector(axis,-direction.dot(axis));
  if(direction.lengthSq()<1e-8)direction.set(0,0,1);direction.normalize();
  const along=(a*a-b*b+d*d)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along));
  const center=origin.clone().addScaledVector(axis,along);
  let bend=center.clone().addScaledVector(direction,height);
  if(limb==='Leg'&&bend.y<.035&&height>.0001){
   // A folded knee can reach the floor, never pass through it. Rotate the knee
   // around the hip/ankle axis while retaining both segment lengths/end contact.
   const up=V([0,1,0]).addScaledVector(axis,-axis.y),vertical=up.length();up.normalize();
   let lateral=direction.clone().addScaledVector(up,-direction.dot(up));
   if(lateral.lengthSq()<1e-8)lateral=axis.clone().cross(up).multiplyScalar(side==='Left'?1:-1);
   lateral.normalize();
   const v=Math.max(-1,Math.min(1,(.035-center.y)/(height*vertical)));
   direction.copy(up).multiplyScalar(v).addScaledVector(lateral,Math.sqrt(1-v*v));
   bend=center.clone().addScaledVector(direction,height);
  }
  aim(names[0],names[1],bend.toArray());aim(names[1],names[2],goal.toArray());
 }
 function feet(side,goal,pole,flat=1,forward){
  solve(side,'Leg',goal,pole);model.updateMatrixWorld(true);
  const ankle=pos(bones[side+'Foot']);
  aim(side+'Foot',side+'ToeBase',ankle.clone().add(forward||V([side==='Left'?.015:-.015,-.059,.069])).toArray(),flat);
  contacts.push({joint:side+'Foot',target:goal.toArray(),error:pos(bones[side+'Foot']).distanceTo(goal)});
 }
 function orientPalm(side,normal,weight){
  model.updateMatrixWorld(true);const wrist=pos(bones[side+'Hand']);
  const forward=pos(bones[side+'HandMiddle1']).sub(wrist).normalize();
  const current=pos(bones[side+'HandIndex1']).sub(pos(bones[side+'HandPinky1'])).cross(forward).normalize().multiplyScalar(side==='Left'?-1:1);
  const desired=normal.clone().addScaledVector(forward,-normal.dot(forward)).normalize();
  const angle=Math.atan2(forward.dot(current.clone().cross(desired)),current.dot(desired));
  rotateWorld(bones[side+'Hand'],forward.toArray(),angle*weight);
 }
 function hand(side,goal,pole,floor=false){
  solve(side,'Arm',goal,pole);model.updateMatrixWorld(true);
  const wrist=pos(bones[side+'Hand']);
  const direction=V([0,-.075,.035]).lerp(V([0,0,.1]),Number(floor));
  aim(side+'Hand',side+'HandMiddle1',wrist.clone().add(direction).toArray());
  if(floor)orientPalm(side,V([0,-1,0]),Number(floor));
  if(floor){
   // Open fingers lie along the floor while the palm bears weight.
   for(const finger of ['Index','Middle','Ring','Pinky'])for(let j=1;j<4;j++){
    const name=side+'Hand'+finger+j,next=side+'Hand'+finger+(j+1);
    if(bones[name]&&bones[next]){model.updateMatrixWorld(true);aim(name,next,pos(bones[name]).add(V([0,0,.1])).toArray(),Number(floor));}
   }
  }
  if(floor===1)contacts.push({joint:side+'Hand',target:goal.toArray(),error:pos(bones[side+'Hand']).distanceTo(goal)});
 }
 function stand(t){
  const s=standingPose(t);shiftWorld(bones.Hips,V(s.hip).sub(hipRest).toArray());
  rotateWorld(bones.Hips,[0,1,0],s.yaw);
  // Distributed flexion avoids a rigid hinge at the hips and lets the head follow.
  rotateWorld(bones.Hips,[1,0,0],s.bend*.75);
  rotateWorld(bones.Spine,[1,0,0],s.bend*.15);rotateWorld(bones.Spine1,[1,0,0],s.bend*.06);rotateWorld(bones.Spine2,[1,0,0],s.bend*.04);
  rotateWorld(bones.Spine,[0,1,0],-s.yaw*.35);
  rotateWorld(bones.Spine,[0,0,1],.40*ease((t-6)/.7)*(1-ease((t-8.5)/.4)));
  rotateWorld(bones.Head,[1,0,0],.14*(1-s.notice)-s.bend*.18);
  if(s.kneeContact){
   model.updateMatrixWorld(true);const knee=V([-.15,.035,.48]),upper=pos(bones.RightUpLeg);
   const supported=knee.clone().add(upper.clone().sub(knee).normalize().multiplyScalar(lengths.RightLeg[0]));
   shiftWorld(bones.Hips,supported.sub(upper).multiplyScalar(s.kneeContact).toArray());
   s.poles.Right=V(s.poles.Right).lerp(knee,s.kneeContact).toArray();
  }
  if(s.floorHand){
   // Keep the support wrist reachable even with this character's short arms.
   // Solve the smallest additional chest lean instead of stretching the arm or
   // allowing the hand to drift off its recorded floor contact.
   const saved=bones.Spine.quaternion.clone(),goal=V(s.hands.Right).add(V([0,floorHandOffset*s.floorHand,0])),limit=lengths.RightArm[0]+lengths.RightArm[1]-.002;
   const distance=()=>{model.updateMatrixWorld(true);return pos(bones.RightArm).distanceTo(goal);};
   if(distance()>limit){let lo=0,hi=1.05;for(let i=0;i<10;i++){const mid=(lo+hi)/2;bones.Spine.quaternion.copy(saved);rotateWorld(bones.Spine,[0,0,1],mid);if(distance()>limit)lo=mid;else hi=mid;}bones.Spine.quaternion.copy(saved);rotateWorld(bones.Spine,[0,0,1],hi);}
  }
  if(t>=10){
   model.updateMatrixWorld(true);let lower=0;
   for(const side of ['Left','Right']){const goal=V(s.feet[side]),upper=pos(bones[side+'UpLeg']),horizontal=(upper.x-goal.x)**2+(upper.z-goal.z)**2,reach=lengths[side+'Leg'].reduce((a,b)=>a+b)-.002;lower=Math.max(lower,upper.y-goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
   if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  }
  for(const side of ['Left','Right'])feet(side,V(s.feet[side]),V(s.poles[side]));
  if(s.rightKneeWeight){
   // During the airborne tuck, author the knee's arc directly. An ankle target
   // alone leaves the fully folded leg's bend plane ambiguous. Both imported
   // segment lengths stay intact; knee/floor contact is exact after landing.
   const upper=bones.RightUpLeg,lower=bones.RightLeg,foot=bones.RightFoot;
   const old=[upper.quaternion.clone(),lower.quaternion.clone(),foot.quaternion.clone()];
   aim('RightUpLeg','RightLeg',s.rightKnee);
   aim('RightLeg','RightFoot',s.feet.Right);
   model.updateMatrixWorld(true);aim('RightFoot','RightToeBase',pos(foot).add(V([-.015,-.059,.069])).toArray());
   const target=[upper.quaternion.clone(),lower.quaternion.clone(),foot.quaternion.clone()];
   [upper,lower,foot].forEach((bone,i)=>bone.quaternion.copy(old[i]).slerp(target[i],s.rightKneeWeight));model.updateMatrixWorld(true);
   contacts=contacts.filter(c=>c.joint!=='RightFoot');
   if(s.kneeContact===1)contacts.push({joint:'RightFoot',target:s.feet.Right,error:pos(foot).distanceTo(V(s.feet.Right))});
  }

  hand('Right',V(s.hands.Right).add(V([0,floorHandOffset*s.floorHand,0])),V([-.55,.38,.24]),s.floorHand);
  model.updateMatrixWorld(true);
  const thigh=pos(bones.LeftLeg).lerp(pos(bones.LeftUpLeg),.75).add(V([0,.05,.015]));
  const leftGoal=V(s.hands.Left).lerp(thigh,s.thighSupport);
  hand('Left',leftGoal,V([.48,.30,.35]));
  if(s.thighSupport){
   model.updateMatrixWorld(true);const along=pos(bones.LeftLeg).sub(pos(bones.LeftUpLeg)).normalize();
   const wrist=pos(bones.LeftHand);aim('LeftHand','LeftHandMiddle1',wrist.clone().add(along).toArray(),s.thighSupport);
   const surfaceNormal=V([0,-1,0]).addScaledVector(along,along.y).normalize();orientPalm('Left',surfaceNormal,s.thighSupport);
  }
  if(s.thighSupport===1)contacts.push({joint:'LeftHandThigh',target:leftGoal.toArray(),error:pos(bones.LeftHand).distanceTo(leftGoal)});
  return s;
 }
 function local(world,spec){return world.clone().sub(V(spec.position)).applyAxisAngle(V([0,1,0]),-spec.turn);}
 function turnToWalk(t,spec){
  const u=clamp((t-STAND_END)/1.2),s=standingPose(STAND_END);
  walking.prepare(ease(u));
  const desiredHip=V(s.hip).lerp(V(walking.neutralHip),ease(u));shiftWorld(bones.Hips,desiredHip.sub(hipRest).toArray());
  const goals=[];
  for(const side of ['Right','Left']){
   const begin=V(SEAT.position).add(V(s.feet[side]).applyAxisAngle(V([0,1,0]),SEAT.yaw));
   const end=V(SEAT.exit).add(V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(V([0,1,0]),Math.PI/2));
   const step=clamp((u-(side==='Left'?0:.45))/.55),world=blend(begin,end,ease(step));world.y+=.065*Math.sin(Math.PI*step)**2;
   const forward=V([(side==='Left'?1:-1)*(.015-.009*ease(u)),-.059,.069]).applyAxisAngle(V([0,1,0]),SEAT.yaw-spec.turn);
   goals.push({side,goal:local(world,spec),pole:V(s.poles[side]).lerp(V([side==='Left'?.22:-.22,.5,.6]),ease(u)),forward});
   hand(side,V(s.hands[side]).lerp(V(walking.neutralHands[side]),ease(u)),V(side==='Left'?[.48,.30,.35]:[-.55,.38,.24]).lerp(V(walking.neutralElbows[side]),ease(u)));
  }
  model.updateMatrixWorld(true);let lower=0;
  for(const {side,goal} of goals){const upper=pos(bones[side+'UpLeg']),horizontal=(upper.x-goal.x)**2+(upper.z-goal.z)**2,reach=lengths[side+'Leg'].reduce((a,b)=>a+b)*.985;lower=Math.max(lower,upper.y-goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const {side,goal,pole,forward} of goals)feet(side,goal,pole,1,forward);
 }
 function apply(t,spec){
  contacts=[];
  if(spec.standBlend===1){stand(spec.standTime);return;}
  if(spec.phase==='turn-to-walk'){turnToWalk(t,spec);return;}
  walking.apply(spec);
 }
 // Calibrate the palm surface, rather than treating the wrist joint as the
 // ground contact. This reads the existing skin and changes no model geometry.
 stand(6.7);model.updateMatrixWorld(true);let palmBottom=Infinity;
 model.traverse(mesh=>{if(!mesh.isSkinnedMesh)return;mesh.skeleton.update();const a=mesh.geometry.attributes;
  for(let i=0;i<a.position.count;i++){let influence=0;for(let j=0;j<4;j++)if(mesh.skeleton.bones[a.skinIndex.getComponent(i,j)]===bones.RightHand)influence+=a.skinWeight.getComponent(i,j);if(influence<.65)continue;palmBottom=Math.min(palmBottom,mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld).y);}
 });
 const floor=ROOM.solids.find(s=>s.name==='hall-floor');
 if(Number.isFinite(palmBottom))floorHandOffset=floor.center[1]+floor.size[1]/2-palmBottom;
 for(const v of bindPose){v.b.position.copy(v.p);v.b.quaternion.copy(v.q);v.b.scale.copy(v.s);}model.updateMatrixWorld(true);
 const walking=createWalkingPerformance({data,model,bones,aim,shiftWorld,rotateWorld,feet,solve,lengths,hipRest});
 contacts=[];
 return {apply,stand,solve,get contacts(){return contacts;},get supports(){return walking.supports;},report:{clip:data.clip,sourceJoints:data.joints.length,targetJoints:Object.keys(bones).length,walking:walking.report,floorHandOffset,method:'approved supported rise plus complete-joint-frame Walking retarget and heel/toe contact IK'},dispose(){walking.dispose();}};
}
