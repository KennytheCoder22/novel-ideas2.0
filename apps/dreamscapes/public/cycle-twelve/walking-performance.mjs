import * as T from '../experiments/carnival/vendor/three.module.js';
import {ease,soften,clamp,sampleRoute,ROOM} from './recognition-space.mjs';
export const WALK=Object.freeze({stride:.72,stance:.62,halfWidth:.06,ankleY:.109,clearance:.024});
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
 for(let i=0;i<count;i++){
  reset();mixer.setTime(i/count*data.duration);root.updateMatrixWorld(true);
  for(const n of names){
   const bone=bones[n],s=source[n];
   const desired=s.getWorldQuaternion(new T.Quaternion()).multiply(bind[n].source).multiply(bind[n].world);
   bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(desired));model.updateMatrixWorld(true);
   const child=n==='Hips'?source.Spine:n.endsWith('Hand')?source[n+'Middle1']:s.children.find(c=>c.isObject3D&&bones[clean(c.name)]);
   if(child){const childName=clean(child.name),direction=pos(child).sub(pos(s)).normalize();aim(n,childName,pos(bone).add(direction).toArray());}
  }
  const hip=pos(source.Hips);hipMean.add(hip);
  const delta=source.Hips.getWorldQuaternion(new T.Quaternion()).multiply(bind.Hips.source);
  frames.push({q:Object.fromEntries(names.map(n=>[n,bones[n].quaternion.clone()])),hip,yaw:new T.Euler().setFromQuaternion(delta,'YXZ').y});
 }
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
   const wrist=pos(bones[side+'Hand']),palm=bones[side+'Hand'].getWorldQuaternion(new T.Quaternion());
   wrist.x*=.67;wrist.y+=.035;wrist.z=wrist.z*.65+.045;
   solve(side,'Arm',wrist,V([sign*.18,.94,.20]));model.updateMatrixWorld(true);
   bones[side+'Hand'].quaternion.copy(bones[side+'Hand'].parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(palm));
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
  if(stance){pitch=-.20*(1-soften(f/.10))+.32*soften((f-.46)/.14);yaw=a.yaw;point=a.point.clone().add(roll(pitch).offset.applyAxisAngle(UP,yaw));}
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
 function constrain(goals,spec){
  model.updateMatrixWorld(true);let lower=0;
  for(const g of goals){g.goal=local(g.point,spec);const hip=pos(bones[g.side+'UpLeg']),horizontal=(hip.x-g.goal.x)**2+(hip.z-g.goal.z)**2,reach=lengths[g.side+'Leg'].reduce((a,b)=>a+b)*.985;lower=Math.max(lower,hip.y-g.goal.y-Math.sqrt(Math.max(.01,reach*reach-horizontal)));}
  if(lower>0)shiftWorld(bones.Hips,[0,-lower,0]);
  for(const g of goals){
   const sign=g.side==='Left'?1:-1,forward=V([sign*.006,-.059,.069]).applyAxisAngle(X,g.pitch).applyAxisAngle(UP,g.yaw-spec.turn);
   // A stable anatomical bend plane avoids the near-extension pole flip that
   // caused the previous abrupt knee kicks. Flexion follows the contact goal.
   const pole=pos(bones[g.side+'UpLeg']).lerp(g.goal,.5);pole.x+=sign*.008;pole.z+=.60;feet(g.side,g.goal,pole,1,forward);
   const toe=g.side+'ToeBase',end=g.side+'Toe_End';if(bones[end])aim(toe,end,pos(bones[toe]).add(V([0,0,.1]).applyAxisAngle(UP,g.yaw-spec.turn)).toArray(),g.stance?1:.4);
  }
 }
 let supports=[];
 function gait(spec){
  const m=spec.motion,phase=m.distance/WALK.stride+.4,weight=ease(m.speed/.25);upper(phase,weight);if(spec.phase==='right-door-peek')shiftWorld(bones.Hips,[-.075*spec.peek/1.25*(spec.peekSide||1),0,0]);
  const goals=['Left','Right'].map(side=>strideFoot(m,side));
  if(m.settleTime!==undefined){
   const first=goals.find(g=>!g.stance)?.side||'Left';
   for(const g of goals){const u=clamp((m.settleTime-(g.side===first?0:.25))/(g.side===first?.30:.32)),target=V([g.side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,spec.turn).add(V(spec.position));g.point.lerp(target,soften(u));g.point.y+=.022*Math.sin(Math.PI*u)**2;g.pitch*=1-soften(u);g.yaw+=(spec.turn-g.yaw)*soften(u);g.stance=false;}
  }
  constrain(goals,spec);
  supports=goals.filter(g=>g.stance).map(g=>{const actual=pos(bones[g.side+'Foot']).applyAxisAngle(UP,spec.turn).add(V(spec.position));return {side:g.side,cycle:g.cycle,anchor:g.anchor.toArray(),pitch:g.pitch,error:actual.distanceTo(g.point)};});
 }
 function idle(spec){upper(0,0);if(spec.phase==='right-door-peek')shiftWorld(bones.Hips,[-.075*spec.peek/1.25*(spec.peekSide||1),0,0]);constrain(['Left','Right'].map(side=>({side,point:V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,spec.turn).add(V(spec.position)),yaw:spec.turn,pitch:0,stance:true})),spec);supports=[];}
 function turn(spec){
  upper(0,0);const {from,to,progress:p}=spec.turnStep,goals=[];
  const first=to>from?'Left':'Right';
  for(const side of ['Left','Right']){
   const u=clamp((p-(side===first?0:.52))/.48),a=V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,from),b=V([side==='Left'?WALK.halfWidth:-WALK.halfWidth,WALK.ankleY,.03]).applyAxisAngle(UP,to),point=interpolate(a,b,soften(u)).add(V(spec.position));point.y+=.025*Math.sin(Math.PI*u)**2;
   goals.push({side,point,yaw:from+(to-from)*soften(u),pitch:0,stance:u===0||u===1});
  }
  shiftWorld(bones.Hips,[(first==='Left'?-.015:.015)*Math.sin(Math.PI*p*2),0,0]);constrain(goals,spec);supports=[];
 }
 idle({position:[0,0,0],turn:0,phase:'idle',peek:0});const neutralHip=pos(bones.Hips).toArray(),neutralElbows=Object.fromEntries(['Left','Right'].map(s=>[s,pos(bones[s+'ForeArm']).toArray()]));for(const side of ['Left','Right'])neutralHands[side]=pos(bones[side+'Hand']).toArray();reset();
 return {apply(spec){if(spec.turnStep)turn(spec);else if(spec.motion)gait(spec);else idle(spec);},prepare(u){for(const n of names.filter(n=>n==='Hips'||n.startsWith('Spine')||n==='Neck'||n==='Head'||n.includes('Shoulder')))bones[n].quaternion.copy(bind[n].q).slerp(mean[n],u);rotateWorld(bones.Spine,[1,0,0],.024*u);rotateWorld(bones.Head,[1,0,0],.045*u);for(const side of ['Left','Right'])rotateWorld(bones[side+'Shoulder'],[0,0,1],(side==='Left'?1:-1)*.035*u);},neutralHands,neutralHip,neutralElbows,get supports(){return supports;},report:{clip:'Walking',samples:count,...WALK,method:'complete-joint-frame retarget, compact watchful upper body, distance-driven phase, heel/toe contact IK'},dispose(){mixer.stopAllAction();mixer.uncacheRoot(root);}};
}
