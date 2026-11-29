import * as T from '../experiments/carnival/vendor/three.module.js';
import {GLTFLoader} from '../experiments/carnival/vendor/GLTFLoader.js';
import {createPerformance} from './kit-performance.mjs';
import {ROOM,ease,choreography,INTRO_SECONDS} from './recognition-space.mjs';
export {ease,choreography,INTRO_SECONDS};
export async function createKit(){
 const gltf=await new GLTFLoader().loadAsync('/cycle-twelve/kit-recognition.glb');
 const scene=new T.Scene(),model=gltf.scene,pivot=new T.Group();pivot.name='Kit-world-root';pivot.add(model);scene.add(pivot);
 const camera=new T.PerspectiveCamera(ROOM.camera.fov,ROOM.camera.aspect,.05,40);camera.position.fromArray(ROOM.camera.position);camera.lookAt(...ROOM.camera.target);camera.updateMatrixWorld();
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});renderer.setSize(1280,721,false);renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 scene.add(new T.HemisphereLight(0xffe7c8,0x4e4055,2.2));
 const light=new T.DirectionalLight(0xffdbad,2.1);light.position.set(-3,4,5);scene.add(light);const fill=new T.DirectionalLight(0xa8b6dd,.9);fill.position.set(4,2,-4);scene.add(fill);
 const occluders=[],depthMaterial=new T.MeshBasicMaterial({colorWrite:false,depthWrite:true,depthTest:true,side:T.DoubleSide});
 for(const spec of ROOM.solids){const solid=new T.Mesh(new T.BoxGeometry(...spec.size),depthMaterial);solid.name=spec.name;solid.position.fromArray(spec.center);solid.renderOrder=-10;scene.add(solid);occluders.push(solid);}
 const meshes=[],bones={};model.traverse(o=>{if(o.isSkinnedMesh){o.frustumCulled=false;o.material.metalness=0;o.material.roughness=.86;meshes.push(o);}if(o.isBone)bones[o.name.replace(/^mixamorig:?/,'')]=o;});
 model.updateMatrixWorld(true);
 const base=Object.values(bones).map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}));
 const worldPosition=b=>b.getWorldPosition(new T.Vector3());
 const point=new T.Vector3(),origin=new T.Vector3(),direction=new T.Vector3(),target=new T.Vector3(),q=new T.Quaternion(),parentQ=new T.Quaternion(),worldQ=new T.Quaternion();
 function aim(name,childName,xyz,weight=1){const b=bones[name],child=bones[childName];if(!b||!child||weight<=0)return;model.updateMatrixWorld(true);b.getWorldPosition(origin);child.getWorldPosition(point);direction.copy(point).sub(origin).normalize();target.set(...xyz).sub(origin).normalize();q.setFromUnitVectors(direction,target);b.getWorldQuaternion(worldQ);q.multiply(worldQ);b.parent.getWorldQuaternion(parentQ).invert();q.premultiply(parentQ);b.quaternion.slerp(q,weight);}
 function shiftWorld(b,delta){model.updateMatrixWorld(true);const p=worldPosition(b).add(new T.Vector3(...delta));b.position.copy(b.parent.worldToLocal(p));}
 function rotateWorld(b,axis,angle){model.updateMatrixWorld(true);q.setFromAxisAngle(new T.Vector3(...axis),angle);b.getWorldQuaternion(worldQ);q.multiply(worldQ);b.parent.getWorldQuaternion(parentQ).invert();b.quaternion.copy(q.premultiply(parentQ));}
 // Analytic two-bone reach: preserve the imported elbow/wrist lengths.
 function reachArm(side,xyz,weight=1,bendReference){
  model.updateMatrixWorld(true);const upper=bones[side+'Arm'],lower=bones[side+'ForeArm'],hand=bones[side+'Hand'];
  const shoulder=worldPosition(upper),elbow=worldPosition(lower),wrist=worldPosition(hand),goal=new T.Vector3(...xyz);
  const a=shoulder.distanceTo(elbow),b=elbow.distanceTo(wrist),axis=goal.clone().sub(shoulder),d=Math.max(Math.abs(a-b)+.0001,Math.min(a+b-.0001,axis.length()));axis.normalize();
  const along=(a*a-b*b+d*d)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along));
  const pole=bendReference?new T.Vector3(...bendReference).sub(shoulder):new T.Vector3(0,-1,0);pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const bend=shoulder.clone().addScaledVector(axis,along).addScaledVector(pole,height);
  aim(side+'Arm',side+'ForeArm',bend.toArray(),weight);aim(side+'ForeArm',side+'Hand',goal.toArray(),weight);
 }
 const headBindWorld=bones.Head.getWorldQuaternion(new T.Quaternion());
 const performance=await createPerformance({model,bones,pivot,aim,shiftWorld,rotateWorld});
 let lastPose;
 function pose(t,spec){
  pivot.position.set(0,0,0);pivot.rotation.set(0,0,0);pivot.updateMatrixWorld(true);for(const v of base){v.b.position.copy(v.p);v.b.quaternion.copy(v.q);v.b.scale.copy(v.s);}
  performance.apply(t,spec);
  if(spec.peek){
   const a=spec.peek*(spec.phase==='right-door-peek'?(spec.peekSide||1):1);
   if(spec.phase==='right-door-peek'){
    // A small lateral lean around the FIXED jamb. Torso stays behind its wall;
    // the same lean eases back before any concealed walking begins.
    // Face the direction of travel into the corner, then lean forward around
    // its edge. Turning her whole body toward the player first forced an
    // unnecessary concealed corner and hid almost all of the original peek.
    const lean=spec.peek;
    rotateWorld(bones.Spine,[1,0,0],.64*lean);
    rotateWorld(bones.Spine2,[1,0,0],.20*lean);
    rotateWorld(bones.Neck,[1,0,0],.18*lean);
    rotateWorld(bones.Head,[1,0,0],-1.02*lean);
    rotateWorld(bones.Spine1,[0,1,0],-.30*lean/1.25);rotateWorld(bones.Spine2,[0,1,0],-.70*lean/1.25);
    rotateWorld(bones.LeftShoulder,[0,1,0],-.4*lean/1.25);
    reachArm('Right',[-.24,1.20,.08],Math.min(1,lean));
    aim('RightHand','RightHandMiddle1',[-.24,1.30,.08],Math.min(1,lean));
   }else{
    rotateWorld(bones.Spine,[0,0,1],.24*a);
    rotateWorld(bones.Spine2,[0,0,1],.16*a);
    rotateWorld(bones.Neck,[0,0,1],.10*a);
    rotateWorld(bones.Head,[0,0,1],-.16*a);
   }
  }
  rotateWorld(bones.Head,[0,1,0],spec.headYaw||0);
  if(spec.phase==='right-door-peek'&&spec.peek){
   // Aim the face at the actual player camera, in the head's bind frame. Adding
   // Euler yaw to an already bent/twisted chain left her looking into the jamb.
   model.updateMatrixWorld(true);const h=worldPosition(bones.Head).applyAxisAngle(new T.Vector3(0,1,0),spec.turn).add(new T.Vector3(...spec.position));
   const yaw=Math.atan2(ROOM.camera.position[0]-h.x,ROOM.camera.position[2]-h.z)-spec.turn;
   const desired=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.05)).multiply(headBindWorld);
   const local=bones.Head.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(desired);bones.Head.quaternion.slerp(local,ease(spec.peek/1.25));
  }
  if(spec.reach){const a=spec.reach;aim('RightArm','RightForeArm',[-.28,1.12,.20],a);aim('RightForeArm','RightHand',[-.26,1.37,.43],a);aim('RightHand','RightHandMiddle1',[-.25,1.48,.45],a);}
  if(spec.reach>.5){for(const finger of ['Index','Middle','Ring','Pinky'])for(let joint=1;joint<4;joint++){const name='RightHand'+finger+joint,b=bones[name];if(b){model.updateMatrixWorld(true);const wp=worldPosition(b);aim(name,'RightHand'+finger+(joint+1),[wp.x,wp.y+.1,wp.z],ease((spec.reach-.5)*2));}}}
  if(spec.point){const a=spec.point;aim('RightArm','RightForeArm',[-.31,1.16,.15],a);aim('RightForeArm','RightHand',[-.46,1.24,.22],a);}
  if(spec.fear){
   const f=spec.fear,head=f.side*(.80+.20*f.strength)*f.head,torso=f.side*f.strength*f.torso*(1-.45*Math.min(1,spec.reach||0));
   const pin=(spec.reach||0)>.5,wrist=pin?worldPosition(bones.RightHand):null,elbow=pin?worldPosition(bones.RightForeArm):null,palm=pin?bones.RightHand.getWorldQuaternion(new T.Quaternion()):null;
   const spine=[bones.Spine,bones.Spine1,bones.Spine2],rest=spine.map(b=>b.quaternion.clone());
   const body=amount=>{spine.forEach((b,i)=>b.quaternion.copy(rest[i]));[.18,.16,.14].forEach((v,i)=>rotateWorld(spine[i],[0,1,0],v*torso*amount));};
   // The head leads the shoulders. A communicating hand stays on the glass;
   // reduce torso twist if that contact would otherwise stretch her arm.
   let bodyAmount=1;body(1);
   if(pin){const limit=worldPosition(bones.RightArm).distanceTo(worldPosition(bones.RightForeArm))+worldPosition(bones.RightForeArm).distanceTo(worldPosition(bones.RightHand))-.0001;
    const reachable=()=>worldPosition(bones.RightArm).distanceTo(wrist)<=limit;
    if(!reachable()){let lo=0,hi=1;for(let i=0;i<9;i++){const mid=(lo+hi)/2;body(mid);if(reachable())lo=mid;else hi=mid;}bodyAmount=lo;body(lo);}
   }
   rotateWorld(bones.Neck,[0,1,0],.38*head);rotateWorld(bones.Head,[0,1,0],1.10*head-.48*torso*bodyAmount*(1-f.head));
   rotateWorld(bones.Head,[0,0,1],f.side*.022*f.listen*f.strength);rotateWorld(bones.Head,[1,0,0],.018*f.listen*f.strength);
   if(pin){reachArm('Right',wrist.toArray(),1,elbow.toArray());model.updateMatrixWorld(true);bones.RightHand.quaternion.copy(bones.RightHand.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(palm));}
  }
  pivot.position.fromArray(spec.position||[0,0,2]);pivot.rotation.y=spec.turn||0;pivot.updateMatrixWorld(true);lastPose=spec;
 }
 function draw(t,spec){pose(t,spec);renderer.render(scene,camera);}
 const project=(xyz)=>{const p=new T.Vector3(...xyz).project(camera);return {x:(p.x+1)*1671/2,y:(1-p.y)*941/2,z:p.z};};
 const debug=new URLSearchParams(location.search).has('kit-debug-space');if(debug){depthMaterial.colorWrite=true;depthMaterial.wireframe=true;depthMaterial.color.set('#62bbd1');}
 draw(0,choreography(0));
 return {canvas:renderer.domElement,draw,pose,bones,model,pivot,renderer,scene,camera,meshes,occluders,project,performance,sourceAnimations:gltf.animations.map(c=>({name:c.name,duration:c.duration})),get currentPose(){return lastPose;},resize(w,h){renderer.setSize(w,h,false);},snapshot(){return {camera:{type:camera.type,position:camera.position.toArray(),fov:camera.fov},worldPosition:pivot.position.toArray(),worldScale:pivot.scale.toArray(),occluders:occluders.map(m=>({name:m.name,position:m.position.toArray(),dimensions:[m.geometry.parameters.width,m.geometry.parameters.height,m.geometry.parameters.depth]})),phase:lastPose?.phase,apprehension:lastPose?.fear||null};},dispose(){performance.dispose();for(const m of meshes){m.geometry.dispose();for(const v of Object.values(m.material))if(v?.isTexture)v.dispose();m.material.dispose();}for(const o of occluders)o.geometry.dispose();depthMaterial.dispose();renderer.dispose();}};
}
