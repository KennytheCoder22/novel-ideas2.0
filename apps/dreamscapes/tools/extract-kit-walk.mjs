// Extract only the existing walk skeleton/curves. Neither character GLB is edited.
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as T from '../public/experiments/carnival/vendor/three.module.js';
const root=new URL('../',import.meta.url);
function read(name){
 const bytes=fs.readFileSync(new URL('public/cycle-twelve/'+name,root));
 const size=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+size)),bin=bytes.subarray(28+size);
 function acc(i){const a=json.accessors[i],v=json.bufferViews[a.bufferView];const n={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type];return Array.from(new Float32Array(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*n));}
 const objects=json.nodes.map(n=>{const o=new T.Object3D();o.name=n.name||'';if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);return o;});
 json.nodes.forEach((n,i)=>n.children?.forEach(c=>objects[i].add(objects[c])));
 const scene=new T.Group();json.scenes[json.scene||0].nodes.forEach(i=>scene.add(objects[i]));scene.updateMatrixWorld(true);
 return {bytes,json,acc,objects,scene};
}
const source=read('kit.glb'),target=read('kit-recognition.glb');
const clean=n=>n.replace(/^mixamorig:?/,'');
const sourceBones=source.json.skins[0].joints.map(i=>source.objects[i]);
const targetBones=new Map(target.json.skins[0].joints.map(i=>[clean(target.objects[i].name),target.objects[i]]));
const animation=source.json.animations.find(a=>a.name==='Walking');
if(!animation)throw Error('Original Walking clip missing');
const missing=sourceBones.filter(b=>!targetBones.has(clean(b.name))).map(b=>b.name);
if(missing.length)throw Error('Incompatible skeleton: '+missing.join(', '));
const curves=animation.channels.filter(c=>c.target.path==='rotation'||clean(source.objects[c.target.node].name)==='Hips'&&c.target.path==='translation').map(c=>{const s=animation.samplers[c.sampler];return {node:c.target.node,path:c.target.path,times:source.acc(s.input),values:source.acc(s.output),interpolation:s.interpolation||'LINEAR'};});
const data={source:'kit.glb',sourceSha256:crypto.createHash('sha256').update(source.bytes).digest('hex'),clip:'Walking',duration:Math.max(...curves.flatMap(c=>c.times)),nodes:source.json.nodes.map(n=>({name:n.name,translation:n.translation,rotation:n.rotation,scale:n.scale,matrix:n.matrix,children:n.children})),roots:source.json.scenes[source.json.scene||0].nodes,joints:source.json.skins[0].joints,curves};
fs.writeFileSync(new URL('public/cycle-twelve/walking-motion.json',root),JSON.stringify(data));
const report={sourceClip:animation.name,duration:data.duration,sourceJoints:sourceBones.length,targetJoints:targetBones.size,missing,rest:sourceBones.filter(b=>/Hips|UpLeg|Leg$|Foot$|Spine2|Arm$/.test(clean(b.name))).map(b=>{const other=targetBones.get(clean(b.name));return {bone:clean(b.name),sourcePosition:b.getWorldPosition(new T.Vector3()).toArray(),targetPosition:other.getWorldPosition(new T.Vector3()).toArray(),sourceRotation:b.getWorldQuaternion(new T.Quaternion()).toArray(),targetRotation:other.getWorldQuaternion(new T.Quaternion()).toArray()};})};
fs.mkdirSync(new URL('verification/kit-performance/',root),{recursive:true});
fs.writeFileSync(new URL('verification/kit-performance/walk-compatibility.json',root),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
const tracks=curves.map(c=>c.path==='rotation'?new T.QuaternionKeyframeTrack(source.objects[c.node].uuid+'.quaternion',c.times,c.values):new T.VectorKeyframeTrack(source.objects[c.node].uuid+'.position',c.times,c.values));
const mixer=new T.AnimationMixer(source.scene),clip=new T.AnimationClip('Walking',data.duration,tracks);mixer.clipAction(clip).play();
console.log('WALK SAMPLE',JSON.stringify(Array.from({length:9},(_,i)=>{mixer.setTime(i*data.duration/8);source.scene.updateMatrixWorld(true);return {t:i*data.duration/8,feet:sourceBones.filter(b=>/Foot$/.test(b.name)).map(b=>({name:b.name,p:b.getWorldPosition(new T.Vector3()).toArray()}))};})));
