import * as T from '../experiments/carnival/vendor/three.module.js';
import {standingPose,STAND_END} from './standing-motion.mjs';
import {ease,clamp,ROOM} from './recognition-space.mjs';
const clean=n=>n.replace(/^mixamorig:?/,'');
const V=a=>new T.Vector3(...a);
const blend=(a,b,u)=>a.clone().lerp(b,u);
const STRIDE=.88;
export async function createPerformance({model,bones,aim,shiftWorld,rotateWorld}){
 const response=await fetch('/cycle-twelve/walking-motion.json');if(!response.ok)throw Error('Walking motion unavailable');
 const data=await response.json();
 const source=data.nodes.map(n=>{const o=new T.Object3D();o.name=n.name||'';if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);return o;});
 data.nodes.forEach((n,i)=>n.children?.forEach(j=>source[i].add(source[j])));
 const sourceRoot=new T.Group();data.roots.forEach(i=>sourceRoot.add(source[i]));
 const sourceBones=Object.fromEntries(data.joints.map(i=>[clean(source[i].name),source[i]]));
 const tracks=data.curves.map(c=>c.path==='rotation'?new T.QuaternionKeyframeTrack(source[c.node].uuid+'.quaternion',c.times,c.values):new T.VectorKeyframeTrack(source[c.node].uuid+'.position',c.times,c.values));
 const mixer=new T.AnimationMixer(sourceRoot);mixer.clipAction(new T.AnimationClip('Walking',data.duration,tracks)).play();
 const pos=b=>b.getWorldPosition(new T.Vector3());
 const sourceHipRestY=pos(sourceBones.Hips).y;
 const sourceLegLength=pos(sourceBones.LeftUpLeg).distanceTo(pos(sourceBones.LeftLeg))+pos(sourceBones.LeftLeg).distanceTo(pos(sourceBones.LeftFoot));
 // Retain the imported toe-off/clearance/heel-strike shape during swing. Stance
 // placement is constrained separately in room coordinates.
 const swingHeight={},sourceHipMean=new T.Vector3();let sourceHipSamples=0;
 for(const side of ['Left','Right']){
  const values=Array.from({length:65},(_,i)=>{const phase=(side==='Left'?.75:.25)+i/64*.45;mixer.setTime(phase%1*data.duration);sourceRoot.updateMatrixWorld(true);sourceHipMean.add(pos(sourceBones.Hips));sourceHipSamples++;return pos(sourceBones[side+'Foot']).y;});
  const clearance=values.map((y,i)=>Math.max(0,y-(values[0]+(values[64]-values[0])*i/64))*ease(i/64/.12)*ease((1-i/64)/.12));
  const peak=Math.max(...clearance);if(peak<=0)throw Error('Walking clip has no usable '+side+' foot swing');
  swingHeight[side]=clearance.map(y=>y/peak*.075);
 }
 sourceHipMean.multiplyScalar(1/sourceHipSamples);
 function importedLift(side,u){const x=clamp(u)*64,i=Math.min(63,Math.floor(x));const height=swingHeight[side][i]+(swingHeight[side][i+1]-swingHeight[side][i])*(x-i);return Math.max(height,.012*4*u*(1-u));}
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
 function sampleWalk(phase,weight){
  mixer.setTime(((phase%1)+1)%1*data.duration);sourceRoot.updateMatrixWorld(true);
  // Bone directions are retargeted in world space: the two GLBs have different
  // bind orientations. Copying their local quaternion tracks would twist limbs.
  for(const [name,child] of [['Spine','Spine1'],['Spine1','Spine2'],['Spine2','Neck'],['Neck','Head'],['Head','HeadTop_End'],...['Left','Right'].flatMap(s=>[[s+'Shoulder',s+'Arm'],[s+'Arm',s+'ForeArm'],[s+'ForeArm',s+'Hand'],[s+'UpLeg',s+'Leg'],[s+'Leg',s+'Foot'],[s+'Foot',s+'ToeBase']])]){
   const a=sourceBones[name],b=sourceBones[child];if(!a||!b||!bones[name]||!bones[child])continue;
   const direction=pos(b).sub(pos(a)).normalize();model.updateMatrixWorld(true);
   aim(name,child,pos(bones[name]).add(direction).toArray(),weight);
  }
  const hip=pos(sourceBones.Hips);
  // Retain the imported weight transfer and vertical rhythm, with the source
  // horizontal drift removed; room translation is supplied by choreography.
  const legScale=lengths.LeftLeg.reduce((a,b)=>a+b)/sourceLegLength;
  shiftWorld(bones.Hips,[(hip.x-sourceHipMean.x)*.8*weight,(hip.y-sourceHipRestY)*legScale*weight,0]);
 }
 function pathPoint(m,d,side,offset=.206){
  const direction=V(m.end).sub(V(m.start)).normalize(),right=new T.Vector3(direction.z,0,-direction.x);
  return V(m.start).addScaledVector(direction,Math.max(.03,Math.min(m.length,d+offset))).addScaledVector(right,side==='Left'?.14:-.14).add(V([0,.09,0]));
 }
 function local(world,spec){return world.clone().sub(V(spec.position)).applyAxisAngle(V([0,1,0]),-spec.turn);}
 function gait(t,spec){
  const m=spec.motion,phase=m?m.distance/STRIDE+.2:t/data.duration;
  const weight=m?ease(m.speed/.35):spec.walk?Math.min(1,spec.walk):0;
  sampleWalk(phase+.2,weight);
  if(!m)return;
  const goals=[];
  for(const side of ['Left','Right']){
   const offset=side==='Left'?0:.5,cycle=Math.floor(phase-offset),f=phase-offset-cycle;
   const startDistance=(cycle+offset-.2)*STRIDE;
   const planted=pathPoint(m,startDistance,side);
   let world=planted;
   if(f>.55){
    const u=cycle<0&&side==='Right'?clamp(m.distance/(.3*STRIDE)):clamp((f-.55)/.45),next=pathPoint(m,startDistance+STRIDE,side);
    world=blend(planted,next,ease(u));
    // Smooth toe-off and heel strike, using the existing clip for the skeleton.
    world.y+=importedLift(side,u);
   }
   if(m.settleTime!==undefined){
    const leftPhase=((phase%1)+1)%1,rightPhase=(((phase-.5)%1)+1)%1;
    const first=leftPhase>.55?'Left':rightPhase>.55?'Right':'Left';
    const u=clamp((m.settleTime-(side===first?0:.25))/(side===first?.35:.4));
    const end=V(spec.position).add(V([side==='Left'?.14:-.14,.09,.03]).applyAxisAngle(V([0,1,0]),spec.turn));
    world=blend(world,end,ease(u));world.y+=.035*Math.sin(Math.PI*u)**2;
   }
   goals.push({side,goal:local(world,spec)});
  }
  // Lower the pelvis slightly through terminal double support, rather than
  // stretching a leg when the root decelerates over a trailing planted foot.
  model.updateMatrixWorld(true);let lower=0;
  for(const {side,goal} of goals){const upper=pos(bones[side+'UpLeg']),horizontal=(upper.x-goal.x)**2+(upper.z-goal.z)**2,reach=lengths[side+'Leg'].reduce((a,b)=>a+b)-.002;const vertical=Math.sqrt(Math.max(.01,reach*reach-horizontal));lower=Math.max(lower,upper.y-goal.y-vertical);}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const {side,goal} of goals){
   model.updateMatrixWorld(true);
   const sourceUpper=pos(sourceBones[side+'UpLeg']),sourceAxis=pos(sourceBones[side+'Foot']).sub(sourceUpper).normalize();
   const importedKnee=pos(sourceBones[side+'Leg']).sub(sourceUpper);importedKnee.addScaledVector(sourceAxis,-importedKnee.dot(sourceAxis));
   // Near extension, tiny source bend vectors have an unstable normalized axis.
   // Preserve the clip's bend-plane cue while keeping a human knee's flexion
   // forward when stance locking changes its ankle position.
   importedKnee.y=0;importedKnee.x*=.8;importedKnee.z=.35+Math.max(0,importedKnee.z)*3;importedKnee.normalize();
   const pole=pos(bones[side+'UpLeg']).addScaledVector(importedKnee,.6);
   feet(side,goal,pole);
  }
 }
 function turnToWalk(t,spec){
  const u=clamp((t-STAND_END)/1.2),s=standingPose(STAND_END);
  const desiredHip=V(s.hip).lerp(V([0,.85,.04]),ease(u));shiftWorld(bones.Hips,desiredHip.sub(hipRest).toArray());
  const goals=[];
  for(const side of ['Right','Left']){
   const begin=V([-4,0,-3.8723]).add(V(s.feet[side]));
   const end=V([-4,0,-3.62]).add(V([side==='Left'?.14:-.14,.09,.03]).applyAxisAngle(V([0,1,0]),Math.PI/2));
   const step=clamp((u-(side==='Left'?0:.45))/.55),world=blend(begin,end,ease(step));world.y+=.065*Math.sin(Math.PI*step)**2;
   const forward=V([side==='Left'?.015:-.015,-.059,.069]).applyAxisAngle(V([0,1,0]),Math.PI/2*ease(step)-spec.turn);
   goals.push({side,goal:local(world,spec),pole:V(s.poles[side]).lerp(V([side==='Left'?.22:-.22,.5,.6]),ease(u)),forward});
   hand(side,V(s.hands[side]).lerp(V([side==='Left'?.25:-.25,.83,.055]),ease(u)),V(side==='Left'?[.48,.30,.35]:[-.55,.38,.24]).lerp(V([side==='Left'?.5:-.5,.65,0]),ease(u)));
  }
  model.updateMatrixWorld(true);let lower=0;
  for(const {side,goal} of goals){const upper=pos(bones[side+'UpLeg']),horizontal=(upper.x-goal.x)**2+(upper.z-goal.z)**2,reach=lengths[side+'Leg'].reduce((a,b)=>a+b)-.002;lower=Math.max(lower,upper.y-goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const {side,goal,pole,forward} of goals)feet(side,goal,pole,1,forward);
 }
 function turnInPlace(spec){
  const {from,to,progress:p,incoming}=spec.turnStep,goals=[],starts={};
  let first='Left';
  if(incoming){
   const phase=incoming.distance/STRIDE+.2;sampleWalk(phase+.2,0);
   for(const side of ['Left','Right']){
    const offset=side==='Left'?0:.5,cycle=Math.floor(phase-offset),f=phase-offset-cycle,d=(cycle+offset-.2)*STRIDE;
    const world=pathPoint(incoming,d,side);
    if(f>.55){const u=clamp((f-.55)/.45);world.lerp(pathPoint(incoming,d+STRIDE,side),ease(u));world.y+=importedLift(side,u);first=side;}
    starts[side]=world;
   }
  }
  const stages=Math.max(1,Math.ceil(Math.abs(to-from)/(Math.PI/2))),stage=Math.min(stages-1,Math.floor(p*stages)),q=p*stages-stage;
  const stageFrom=from+(to-from)*stage/stages,stageTo=from+(to-from)*(stage+1)/stages;
  const weight=q<.5?-.025*ease(q/.12)*(1-ease((q-.38)/.12)):.025*ease((q-.5)/.12)*(1-ease((q-.88)/.12));
  shiftWorld(bones.Hips,[weight,-.015*Math.sin(Math.PI*q)**2,0]);
  for(const side of ['Left','Right']){
   const u=clamp((q-(side===first?0:.58))/.42),angle=stageFrom+(stageTo-stageFrom)*ease(u);
   const neutral=V([side==='Left'?.14:-.14,.09,.03]);
   const begin=stage===0&&starts[side]?starts[side]:neutral.clone().applyAxisAngle(V([0,1,0]),stageFrom).add(V(spec.position));
   const end=neutral.clone().applyAxisAngle(V([0,1,0]),stageTo).add(V(spec.position));
   const world=blend(begin,end,ease(u));world.y+=.055*Math.sin(Math.PI*u)**2;
   goals.push({side,goal:local(world,spec),forward:V([side==='Left'?.015:-.015,-.059,.069]).applyAxisAngle(V([0,1,0]),angle-spec.turn)});
   hand(side,V([side==='Left'?.24:-.24,.83,.055]),V([side==='Left'?.45:-.45,.65,.05]));
  }
  model.updateMatrixWorld(true);let lower=0;
  for(const {side,goal} of goals){const upper=pos(bones[side+'UpLeg']),horizontal=(upper.x-goal.x)**2+(upper.z-goal.z)**2,reach=lengths[side+'Leg'].reduce((a,b)=>a+b)-.002;lower=Math.max(lower,upper.y-goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const {side,goal,forward} of goals)feet(side,goal,V([side==='Left'?.2:-.2,.4,.6]),1,forward);
 }
 function apply(t,spec){
  contacts=[];
  if(spec.standBlend===1){stand(spec.standTime);return;}
  if(spec.phase==='turn-to-walk'){turnToWalk(t,spec);return;}
  if(spec.turnStep){turnInPlace(spec);return;}
  gait(t,spec);
  if(!spec.motion&&!spec.walk){
   for(const side of ['Left','Right']){feet(side,V([side==='Left'?.14:-.14,.09,.03]),V([side==='Left'?.2:-.2,.4,.6]));hand(side,V([side==='Left'?.24:-.24,.83,.055]),V([side==='Left'?.45:-.45,.65,.05]));}
  }
 }
 // Calibrate the palm surface, rather than treating the wrist joint as the
 // ground contact. This reads the existing skin and changes no model geometry.
 stand(6.7);model.updateMatrixWorld(true);let palmBottom=Infinity;
 model.traverse(mesh=>{if(!mesh.isSkinnedMesh)return;mesh.skeleton.update();const a=mesh.geometry.attributes;
  for(let i=0;i<a.position.count;i++){let influence=0;for(let j=0;j<4;j++)if(mesh.skeleton.bones[a.skinIndex.getComponent(i,j)]===bones.RightHand)influence+=a.skinWeight.getComponent(i,j);if(influence<.65)continue;palmBottom=Math.min(palmBottom,mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld).y);}
 });
 const floor=ROOM.solids.find(s=>s.name==='hall-floor');
 if(Number.isFinite(palmBottom))floorHandOffset=floor.center[1]+floor.size[1]/2-palmBottom;
 contacts=[];
 return {apply,stand,solve,get contacts(){return contacts;},report:{clip:data.clip,sourceJoints:data.joints.length,targetJoints:Object.keys(bones).length,stride:STRIDE,floorHandOffset,method:'world-space bone direction retarget with path-distance phase and stance IK'},dispose(){mixer.stopAllAction();mixer.uncacheRoot(sourceRoot);}};
}
