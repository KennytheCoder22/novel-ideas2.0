// Authored against IMG_9337.mp4. Coordinates are metres in Kit's local room frame.
// Contacts are targets for length-preserving IK, not interpolated bone positions.
import {ease} from './recognition-space.mjs';
const lerp=(a,b,u)=>Array.isArray(a)?a.map((v,i)=>lerp(v,b[i],u)):a+(b-a)*u;
function curve(i,column,u){
 const get=(k,path=[])=>path.reduce((v,n)=>v[n],keys[k][column]);
 function sample(path){
  const a=get(i,path),b=get(i+1,path);if(Array.isArray(a))return a.map((_,j)=>sample([...path,j]));
  const slope=k=>{
   if(k===0||k===keys.length-1)return 0;
   const h0=keys[k][0]-keys[k-1][0],h1=keys[k+1][0]-keys[k][0];
   const d0=(get(k,path)-get(k-1,path))/h0,d1=(get(k+1,path)-get(k,path))/h1;
   if(d0*d1<=0)return 0;
   return 3*(h0+h1)/((2*h1+h0)/d0+(h1+2*h0)/d1);
  };
  const dt=keys[i+1][0]-keys[i][0],m0=slope(i)*dt,m1=slope(i+1)*dt;
  return (2*u**3-3*u*u+1)*a+(u**3-2*u*u+u)*m0+(-2*u**3+3*u*u)*b+(u**3-u*u)*m1;
 }return sample([]);
}
const keys=[
 // time, pelvis, forward bend, hip turn, right/left ankle, right/left wrist
 [0,[0,.18,.08],-.08,0,[-.15,.09,.43],[.15,.09,.43],[-.02,.53,.40],[.03,.55,.45]],
 [5,[0,.18,.08],-.08,0,[-.15,.09,.43],[.15,.09,.43],[-.02,.53,.40],[.03,.55,.45]],
 [6,[0,.18,.08],.25,0,[-.15,.09,.43],[.15,.09,.43],[-.26,.34,.20],[.21,.48,.49]],
 [6.7,[-.045,.18,.09],.75,-.12,[-.15,.12,.40],[.15,.14,.49],[-.32,.045,.38],[.23,.48,.48]],
 [7.45,[-.08,.20,.16],.85,-.38,[-.20,.30,.27],[.15,.09,.53],[-.32,.045,.38],[.22,.46,.54]],
 [7.85,[-.075,.275,.21],.90,-.35,[-.45,.23,.12],[.15,.09,.53],[-.32,.045,.38],[.21,.455,.54]],
 [8.3,[-.04,.34,.28],.85,-.20,[-.15,.09,.106],[.15,.09,.53],[-.32,.045,.38],[.18,.45,.53]],
 [8.5,[-.01,.34,.29],.65,-.08,[-.15,.09,.106],[.15,.09,.53],[-.32,.045,.38],[.17,.47,.53]],
 [8.9,[0,.34,.30],.30,0,[-.15,.09,.106],[.15,.09,.53],[-.27,.47,.22],[.17,.48,.53]],
 [9.55,[0,.34,.30],.30,0,[-.15,.09,.106],[.15,.09,.53],[-.27,.47,.22],[.17,.48,.53]],
 [10,[.035,.44,.35],.37,0,[-.15,.09,.106],[.15,.09,.53],[-.26,.65,.26],[.17,.51,.51]],
 [10.65,[.045,.65,.38],.28,0,[-.14,.16,.18],[.15,.09,.53],[-.25,.83,.27],[.17,.69,.50]],
 [11.2,[.025,.83,.39],.07,0,[-.14,.12,.29],[.15,.09,.53],[-.25,.86,.39],[.22,.85,.46]],
 [11.65,[0,.85,.39],0,0,[-.15,.09,.30],[.15,.09,.53],[-.25,.83,.43],[.25,.83,.43]],
 [12.05,[-.025,.84,.32],0,0,[-.15,.09,.30],[.16,.14,.39],[-.25,.83,.36],[.25,.83,.36]],
 [12.45,[0,.85,.24],0,0,[-.15,.09,.30],[.16,.09,.24],[-.25,.83,.28],[.25,.83,.28]],
 [12.8,[0,.85,.22],0,0,[-.15,.09,.30],[.16,.09,.24],[-.25,.83,.26],[.25,.83,.26]]
];
export const STAND_END=12.8;
export function standingPose(seconds){
 const t=Math.max(0,Math.min(STAND_END,seconds));
 let i=0;while(i<keys.length-2&&t>keys[i+1][0])i++;
 const a=keys[i],b=keys[i+1],u=(t-a[0])/(b[0]-a[0]);
 const v=a.slice(1).map((_,k)=>curve(i,k+1,u));
 const rightPole=t<7.7?lerp([-.2,.7,.65],[-.65,.12,.50],ease((t-6.7)/1)):lerp([-.65,.12,.50],[-.15,.035,.48],ease((t-7.7)/1.2));
 const knees=[[6.5,[-.15,.39,.28]],[6.7,[-.15,.38,.31]],[7.45,[-.35,.20,.36]],[7.85,[-.28,.12,.43]],[8.5,[-.15,.035,.48]],[10.65,[-.15,.035,.48]]];
 let j=0;while(j<knees.length-2&&t>knees[j+1][0])j++;
 const knee=lerp(knees[j][1],knees[j+1][1],ease((t-knees[j][0])/(knees[j+1][0]-knees[j][0])));
 return {hip:v[0],bend:v[1],yaw:v[2],feet:{Right:v[3],Left:v[4]},hands:{Right:v[5],Left:v[6]},
  notice:ease((t-5)/.8),floorHand:ease((t-6.3)/.4)*(1-ease((t-8.5)/.4)),
  kneeContact:ease((t-8.15)/.35)*(1-ease((t-9.8)/.2)),thighSupport:ease((t-8.5)/.4)*(1-ease((t-10.6)/.4)),
  rightKnee:knee,rightKneeWeight:ease((t-6.5)/.2)*(1-ease((t-9.8)/.2)),
  // The rear knee bends toward the floor, the leading knee toward the chest.
  poles:{Right:rightPole,Left:[.20,.8,.76]}};
}
