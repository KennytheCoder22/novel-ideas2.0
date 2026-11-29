import * as T from '../experiments/carnival/vendor/three.module.js';
import {ease,soften,clamp,sampleRoute,ROOM} from './recognition-space.mjs';
export const WALK=Object.freeze({stride:.80,stance:.58,halfWidth:.06,ankleY:.109,clearance:.024});
const V=a=>new T.Vector3(...a),UP=V([0,1,0]),X=V([1,0,0]);
const clean=n=>n.replace(/^mixamorig:?/,'');
const pos=b=>b.getWorldPosition(new T.Vector3());
const interpolate=(a,b,u)=>a.clone().lerp(b,u);
// Retarget the original Walking clip's complete joint frames (including twist),
// then constrain ground contacts. The approved standing solver is independent.
export function createWalkingPerformance({data,model,bones,aim,shiftWorld,rotateWorld,feet,solve,lengths,hipRest}){
 const nodes=data.nodes.map(n=>{const o=new T.Object3D();o.name=n.name||'';if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);return o;});
 data.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])));
 const root=new T.Group();data.roots.forEach(i=>root.add(nodes[i]));root.updateMatrixWorld(true);model.updateMatrixWorld(true);
 const source=Object.fromEntries(data.joints.map(i=>[clean(nodes[i].name),nodes[i]]));
 const names=Object.keys(bones).filter(n=>source[n]);
 const bind=Object.fromEntries(names.map(n=>[n,{p:bones[n].position.clone(),q:bones[n].quaternion.clone(),world:bones[n].getWorldQuaternion(new T.Quaternion()),source:source[n].getWorldQuaternion(new T.Quaternion()).invert()}]));
 const reset=()=>{for(const n of names){bones[n].position.copy(bind[n].p);bones[n].quaternion.copy(bind[n].q);}model.updateMatrixWorld(true);};
 const tracks=data.curves.map(c=>c.path==='rotation'?new T.QuaternionKeyframeTrack(nodes[c.node].uuid+'.quaternion',c.times,c.values):new T.VectorKeyframeTrack(nodes[c.node].uuid+'.position',c.times,c.values));
 const mixer=new T.AnimationMixer(root);mixer.clipAction(new T.AnimationClip('Walking',data.duration,tracks)).play();
 const count=96,frames=[];let hipMean=new T.Vector3();
 const sourceLength=pos(source.LeftUpLeg).distanceTo(pos(source.LeftLeg))+pos(source.LeftLeg).distanceTo(pos(source.LeftFoot));
 const legScale=lengths.LeftLeg.reduce((a,b)=>a+b)/sourceLength;
 const sourceAcrossMean=new T.Vector3();for(let i=0;i<count;i++){mixer.setTime(i/count*data.duration);root.updateMatrixWorld(true);sourceAcrossMean.add(pos(source.LeftArm).sub(pos(source.RightArm)).normalize());}
 const sourceHeading=Math.atan2(sourceAcrossMean.z,sourceAcrossMean.x);
 for(let i=0;i<count;i++){
  reset();mixer.setTime(i/count*data.duration);root.updateMatrixWorld(true);
  for(const n of names){
   const bone=bones[n],s=source[n];
   const desired=s.getWorldQuaternion(new T.Quaternion()).multiply(bind[n].source).multiply(bind[n].world);
   bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(desired));model.updateMatrixWorld(true);
   const child=n==='Hips'?source.Spine:n.endsWith('Hand')?source[n+'Middle1']:s.children.find(c=>c.isObject3D&&bones[clean(c.name)]);
   if(child){const childName=clean(child.name),direction=pos(child).sub(pos(s)).normalize();aim(n,childName,pos(bone).add(direction).toArray());}
  }
  // The target bind pose has a different torso heading from the source bind.
  // Quaternion deltas alone retain that offset: root +Z then differs from the
  // actual shoulder plane. Register the anatomical forward frames explicitly.
  const targetAcross=pos(bones.LeftArm).sub(pos(bones.RightArm));
  const sourceAcross=pos(source.LeftArm).sub(pos(source.RightArm));
  rotateWorld(bones.Hips,[0,1,0],Math.atan2(targetAcross.z,targetAcross.x)-(Math.atan2(sourceAcross.z,sourceAcross.x)-sourceHeading));
  const hip=pos(source.Hips);hipMean.add(hip);
  const delta=source.Hips.getWorldQuaternion(new T.Quaternion()).multiply(bind.Hips.source);
  const headDelta=bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(bind.Head.world.clone().invert());
  frames.push({headYaw:new T.Euler().setFromQuaternion(headDelta,'YXZ').y,q:Object.fromEntries(names.map(n=>[n,bones[n].quaternion.clone()])),hip,yaw:new T.Euler().setFromQuaternion(delta,'YXZ').y});
 }
 // Register the clip's gaze independently: the source neutral face and its
 // torso have different bind headings. Preserve relative motion, remove the
 // fixed offset instead of letting Kit stare forty degrees away while walking.
 const headHeading=Math.atan2(frames.reduce((a,f)=>a+Math.sin(f.headYaw),0),frames.reduce((a,f)=>a+Math.cos(f.headYaw),0));
 for(const f of frames){for(const n of names)bones[n].quaternion.copy(f.q[n]);model.updateMatrixWorld(true);rotateWorld(bones.Head,[0,1,0],-headHeading);f.q.Head.copy(bones.Head.quaternion);}
 hipMean.multiplyScalar(1/count);
 const mean={};for(const n of names){mean[n]=frames[0].q[n].clone();for(let i=1;i<count;i++)mean[n].slerp(frames[i].q[n],1/(i+1));}
 // A short, symmetric filter preserves phase and removes retargeting jitter.
 const filtered=frames.map((f,i)=>({hip:f.hip,yaw:f.yaw,q:Object.fromEntries(names.map(n=>{
  const q=frames[(i+count-2)%count].q[n].clone();let total=1;
  for(const [j,w] of [[-1,4],[0,6],[1,4],[2,1]]){q.slerp(frames[(i+count+j)%count].q[n],w/(total+w));total+=w;}
  const amplitude=n==='Hips'?.38:n.startsWith('Spine')?.32:n.includes('Shoulder')?.12:n.includes('Arm')?.25:n.includes('Hand')?.32:1;
  return [n,mean[n].clone().slerp(q,amplitude)];
 }))}));
 reset();
 function upper(phase,weight=1){
  const f=((phase%1)+1)%1*count,i=Math.floor(f),u=f-i,a=filtered[i],b=filtered[(i+1)%count];
  for(const n of names)bones[n].quaternion.copy(mean[n]).slerp(a.q[n].clone().slerp(b.q[n],u),weight);
  const hip=interpolate(a.hip,b.hip,u).sub(hipMean);
  shiftWorld(bones.Hips,[hip.x*legScale*.22*weight,-.028+hip.y*legScale*.12*weight,0]);
  rotateWorld(bones.Spine,[0,1,0],-(a.yaw+(b.yaw-a.yaw)*u)*.08*weight);
  // Compact, watchful posture: a little tension, without a crouch or arm pumping.
  rotateWorld(bones.Spine,[1,0,0],.024);rotateWorld(bones.Head,[1,0,0],.045);
  for(const side of ['Left','Right']){
   const sign=side==='Left'?1:-1;rotateWorld(bones[side+'Shoulder'],[0,0,1],sign*.035);
   // Retargeted wrist trajectory is retained, but a front-of-body world pole
   // cannot define a human elbow hinge. Solve in the chest anatomical frame:
   // elbow posterior, forearm flexing forward, with bounded flexion and reach.
   const wrist=pos(bones[side+'Hand']);wrist.x*=.67;wrist.y+=.035;wrist.z=wrist.z*.65+.045;
   const shoulder=pos(bones[side+'Arm']),axis=wrist.clone().sub(shoulder),[a,b]=lengths[side+'Arm'];
   const reach=flex=>Math.sqrt(a*a+b*b+2*a*b*Math.cos(flex));
   axis.setLength(Math.max(reach(100*Math.PI/180),Math.min(reach(12*Math.PI/180),axis.length())));wrist.copy(shoulder).add(axis);
   // Start from the target bind twist. Restoring the old world palm after IK
   // used to add a second, unrelated forearm/wrist rotation.
   for(const part of ['Arm','ForeArm','Hand'])bones[side+part].quaternion.copy(bind[side+part].q);
   model.updateMatrixWorld(true);
   const chest=bones.Spine2.getWorldQuaternion(new T.Quaternion()).multiply(bind.Spine2.world.clone().invert());
   const posterior=V([sign*.08,0,-1]).applyQuaternion(chest);
   solve(side,'Arm',wrist,shoulder.clone().add(posterior));
   bones[side+'Hand'].quaternion.copy(bind[side+'Hand'].q);model.updateMatrixWorld(true);
   const hand=pos(bones[side+'Hand']),fore=hand.clone().sub(pos(bones[side+'ForeArm'])).normalize();
   aim(side+'Hand',side+'HandMiddle1',hand.clone().addScaledVector(fore,.1).toArray());
   const fingers=pos(bones[side+'HandMiddle1']).sub(hand).normalize();
   const palm=pos(bones[side+'HandIndex1']).sub(pos(bones[side+'HandPinky1'])).cross(fingers).normalize().multiplyScalar(side==='Left'?-1:1);
   const inward=V([-sign,0,-.15]).applyQuaternion(chest);inward.addScaledVector(fingers,-inward.dot(fingers)).normalize();
   const twist=Math.atan2(fingers.dot(palm.clone().cross(inward)),palm.dot(inward));
   rotateWorld(bones[side+'ForeArm'],fore.toArray(),Math.max(-1.3,Math.min(1.3,twist)));model.updateMatrixWorld(true);
  }
 }
 upper(0,0);model.updateMatrixWorld(true);
 const neutralHands=Object.fromEntries(['Left','Right'].map(s=>[s,pos(bones[s+'Hand']).toArray()]));reset();
 function pathPoint(m,d,side){
  const frame=sampleRoute(m.pathId,Math.max(.03,Math.min(m.length,d+WALK.stride*.2+.03)));
  const lateral=V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,0,0]).applyAxisAngle(UP,frame.turn);
  return {point:V(frame.position).add(lateral).add(V([0,WALK.ankleY,0])),yaw:frame.turn};
 }
 const local=(world,spec)=>world.clone().sub(V(spec.position)).applyAxisAngle(UP,-spec.turn);
 function roll(pitch){const sole=V([0,-.129,pitch<0?-.075:.105]);return {offset:sole.clone().sub(sole.clone().applyAxisAngle(X,pitch)),sole};}
 function strideFoot(m,side){
  const phase=m.distance/WALK.stride+.2,offset=side==='Left'?0:.5,cycle=Math.floor(phase-offset),f=phase-offset-cycle;
  const d=(cycle+offset-.2)*WALK.stride,a=pathPoint(m,d,side),b=pathPoint(m,d+WALK.stride,side);
  let point,yaw,pitch,stance=f<=WALK.stance;
  if(stance){pitch=-.20*(1-soften(f/.18))+.32*soften((f-(WALK.stance-.16))/.16);yaw=a.yaw;point=a.point.clone().add(roll(pitch).offset.applyAxisAngle(UP,yaw));}
  else{
   let u=clamp((f-WALK.stance)/(1-WALK.stance));if(cycle<0&&side==='Right')u=clamp(m.distance/(.3*WALK.stride));
   const start=a.point.clone().add(roll(.32).offset.applyAxisAngle(UP,a.yaw));
   const end=b.point.clone().add(roll(-.20).offset.applyAxisAngle(UP,b.yaw));
   if(cycle<0&&side==='Right'){const neutral=sampleRoute(m.pathId,0);start.copy(V(neutral.position).add(V([-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,neutral.turn)));}
   point=interpolate(start,end,soften(u));point.y+=WALK.clearance*Math.sin(Math.PI*u)**2;
   yaw=a.yaw+(b.yaw-a.yaw)*soften(u);pitch=.32+(-.20-.32)*soften(u);if(cycle<0&&side==='Right')pitch=-.20*soften(u)+.22*Math.sin(Math.PI*u);
  }
  return {side,point,yaw,pitch,stance,cycle,f,anchor:a.point};
 }
 let footFrames=null;
 function constrain(goals,spec){
  model.updateMatrixWorld(true);let lower=0;
  for(const g of goals){g.goal=local(g.point,spec);const hip=pos(bones[g.side+'UpLeg']),horizontal=(hip.x-g.goal.x)**2+(hip.z-g.goal.z)**2,reach=lengths[g.side+'Leg'].reduce((a,b)=>a+b)*.985;lower=Math.max(lower,hip.y-g.goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const g of goals){
   const sign=g.side==='Left'?1:-1,forward=V([sign*.006,-.059,.069]).applyAxisAngle(X,g.pitch).applyAxisAngle(UP,g.yaw-spec.turn);
   // A stable anatomical bend plane avoids the near-extension pole flip that
   // caused the previous abrupt knee kicks. Flexion follows the contact goal.
   const pole=pos(bones[g.side+'UpLeg']).lerp(g.goal,.5);pole.x+=sign*.008;pole.z+=.60;feet(g.side,g.goal,pole,1,forward);
   // Ankle position alone does not lock a sole. Preserve its complete ground
   // frame through root pivots instead of inheriting knee/hip axial twist.
   if(footFrames){model.updateMatrixWorld(true);const desired=new T.Quaternion().setFromAxisAngle(UP,g.yaw-spec.turn).multiply(new T.Quaternion().setFromAxisAngle(X,g.pitch)).multiply(footFrames[g.side]);bones[g.side+'Foot'].quaternion.copy(bones[g.side+'Foot'].parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(desired));}

   const toe=g.side+'ToeBase',end=g.side+'Toe_End';if(bones[end])aim(toe,end,pos(bones[toe]).add(V([0,0,.1]).applyAxisAngle(UP,g.yaw-spec.turn)).toArray(),g.stance?1:.4);
  }
 }
 function cornerBalance(spec){
  let w=spec.phase==='right-door-peek'?1:0;
  if(spec.motion?.pathId==='arrival')w=Math.max(w,soften((spec.motion.distance-(spec.motion.length-.5))/.5));
  if(spec.motion?.pathId==='return')w=Math.max(w,1-soften(spec.motion.distance/.3));
  // Plant the feet behind the jamb, then transfer weight forward toward the
  // supporting hand. The lean includes pelvis translation, not just spinal
  // rotation that formerly left both shoulders hidden. Counterbalance persists through
  // leaning and the withdrawal turn, rather than vanishing with the lean value.
  const turnSetback=spec.turnStep?.04*Math.sin(Math.PI*spec.turnStep.progress):0;
  if(w)shiftWorld(bones.Hips,V([-.09*w-turnSetback+.065*(spec.peek||0)/1.25,.035*(spec.peek||0)/1.25,0]).applyAxisAngle(UP,-spec.turn).toArray());
 }
 let supports=[];
 function gait(spec){
  const m=spec.motion,phase=m.distance/WALK.stride+.4,weight=ease(m.speed/.25);upper(phase,weight);cornerBalance(spec);
  const goals=['Left','Right'].map(side=>strideFoot(m,side));
  if(m.settleTime!==undefined){
   const first=goals.find(g=>!g.stance)?.side||'Left';
   for(const g of goals){const u=clamp((m.settleTime-(g.side===first?0:.25))/(g.side===first?.30:.32)),target=V([g.side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,spec.turn).add(V(spec.position));g.point.lerp(target,soften(u));g.point.y+=.022*Math.sin(Math.PI*u)**2;g.pitch*=1-soften(u);g.yaw+=(spec.turn-g.yaw)*soften(u);g.stance=false;}
  }
  constrain(goals,spec);
  supports=goals.filter(g=>g.stance).map(g=>{const actual=pos(bones[g.side+'Foot']).applyAxisAngle(UP,spec.turn).add(V(spec.position));return {side:g.side,cycle:g.cycle,anchor:g.anchor.toArray(),pitch:g.pitch,error:actual.distanceTo(g.point)};});
 }
 function idle(spec){upper(0,0);cornerBalance(spec);constrain(['Left','Right'].map(side=>({side,point:V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,spec.turn).add(V(spec.position)),yaw:spec.turn,pitch:0,stance:true})),spec);supports=[];}
 function turn(spec){
  upper(0,0);cornerBalance(spec);const {from,to,progress:p}=spec.turnStep,goals=[];
  // Split a reversal into quarter-turns. A single 180-degree target swaps
  // left/right footprints and makes the first foot land on the planted one.
  const stages=Math.abs(to-from)>Math.PI*.75?2:1,stage=Math.min(stages-1,Math.floor(p*stages)),progress=p*stages-stage;
  const start=from+(to-from)*stage/stages,end=from+(to-from)*(stage+1)/stages;
  const startWidth=stage===0?WALK.halfWidth:.10,endWidth=stage===stages-1?WALK.halfWidth:.10;
  const first=to>from?'Left':'Right';
  for(const side of ['Left','Right']){
   const u=clamp((progress-(side===first?0:.52))/.48),blend=soften(u),yaw=start+(end-start)*blend;
   const width=startWidth+(endWidth-startWidth)*blend+.035*Math.sin(Math.PI*u)**2;
   const point=V([side==='Left'?width:-width,WALK.ankleY,.03]).applyAxisAngle(UP,yaw).add(V(spec.position));point.y+=.045*Math.sin(Math.PI*u)**2;
   goals.push({side,point,yaw,pitch:0,stance:u===0||u===1});
  }
  shiftWorld(bones.Hips,[(first==='Left'?-.015:.015)*Math.sin(Math.PI*p*2),0,0]);constrain(goals,spec);supports=[];
 }
 idle({position:[0,0,0],turn:0,phase:'idle',peek:0});const neutralHip=pos(bones.Hips).toArray(),neutralElbows=Object.fromEntries(['Left','Right'].map(s=>[s,pos(bones[s+'ForeArm']).toArray()]));for(const side of ['Left','Right'])neutralHands[side]=pos(bones[side+'Hand']).toArray();footFrames=Object.fromEntries(['Left','Right'].map(s=>[s,bones[s+'Foot'].getWorldQuaternion(new T.Quaternion())]));reset();
 return {apply(spec){if(spec.turnStep)turn(spec);else if(spec.motion)gait(spec);else idle(spec);},prepare(u){for(const n of names.filter(n=>n==='Hips'||n.startsWith('Spine')||n==='Neck'||n==='Head'||n.includes('Shoulder')))bones[n].quaternion.copy(bind[n].q).slerp(mean[n],u);rotateWorld(bones.Spine,[1,0,0],.024*u);rotateWorld(bones.Head,[1,0,0],.045*u);for(const side of ['Left','Right'])rotateWorld(bones[side+'Shoulder'],[0,0,1],(side==='Left'?1:-1)*.035*u);},neutralHands,neutralHip,neutralElbows,get supports(){return supports;},report:{clip:'Walking',samples:count,sourceHeadingDegrees:sourceHeading*180/Math.PI,headHeadingDegrees:headHeading*180/Math.PI,...WALK,method:'complete-joint-frame retarget, compact watchful upper body, distance-driven phase, heel/toe contact IK'},dispose(){mixer.stopAllAction();mixer.uncacheRoot(root);}};
}
