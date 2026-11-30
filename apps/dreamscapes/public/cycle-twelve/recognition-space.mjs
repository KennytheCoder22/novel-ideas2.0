import {approachApprehension} from './apprehension.mjs';
// One physical room, metres. Artwork, camera and mirror optics are unchanged.
export const clamp=v=>Math.max(0,Math.min(1,v));
export const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
export const soften=v=>{v=clamp(v);return v*v*v*(10+v*(-15+6*v));};
const mix=(a,b,p)=>a+(b-a)*p;
export const ROOM=Object.freeze({
 camera:{position:[0,.65,6],target:[0,.8,0],fov:50,aspect:1671/941},
 glassZ:2.45,rearZ:-3.65,
 // These depth-writing solids stay fixed. The shorter doorway route uses the
 // existing left partition; the character never relies on a phase mask.
 solids:[
  {name:'hall-floor',center:[0,-.08,-1],size:[15,.12,12]},
  {name:'left-corridor-wall',center:[-6.09,1.65,-5.5],size:[.18,3.3,5.4]},
  {name:'middle-rear-wall',center:[2.5,1.65,-4.05],size:[2.2,3.3,.18]},
  {name:'right-rear-wall',center:[5.95,1.65,-4.05],size:[3.1,3.3,.18]},
  {name:'middle-right-partition',center:[1.83,1.7,-2.8],size:[2.30,3.4,.22]},
  {name:'right-door-jamb-wall',center:[5.45,1.7,-2.8],size:[3.80,3.4,.22]},
  {name:'doorway-back-wall',center:[4.0,1.7,-4.8],size:[1.0,3.4,.18]},
  {name:'middle-vertical-beam',center:[.70,1.55,-1.5],size:[.30,3.1,.30]}
 ]
});
// Approved seat: rotated as a rigid performance, with the back surface at x=-6.
export const SEAT=Object.freeze({position:[-5.85386,0,-6.5723],yaw:Math.PI/2,exit:[-5.60156,0,-6.5723]});
const V=(x,z)=>[x,0,z],distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const blend=(a,b,u)=>a.map((v,i)=>mix(v,b[i],u));
// Rounded corners stay inside the waypoint corridor. Collinear end controls give
// zero curvature at each straight/curve join; heading and angular speed stay smooth.
function makeRoute(points,radius=.48){
 const samples=[{position:points[0],distance:0}];
 const append=p=>{const last=samples.at(-1);const d=distance(last.position,p);if(d>1e-7)samples.push({position:p,distance:last.distance+d});};
 const line=p=>{const a=samples.at(-1).position,n=Math.max(1,Math.ceil(distance(a,p)/.025));for(let i=1;i<=n;i++)append(blend(a,p,i/n));};
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1],r=Math.min(radius,distance(a,b)*.32,distance(b,c)*.32);
  const entry=blend(b,a,r/distance(a,b)),exit=blend(b,c,r/distance(b,c));line(entry);
  const controls=[entry,blend(entry,b,.35),blend(entry,b,.7),blend(exit,b,.7),blend(exit,b,.35),exit];
  for(let j=1;j<=64;j++){let q=controls.map(p=>p.slice());for(let n=5;n>0;n--)for(let k=0;k<n;k++)q[k]=blend(q[k],q[k+1],j/64);append(q[0]);}
 }
 line(points.at(-1));let previous;
 const atDistance=d=>{let lo=0,hi=samples.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(samples[m].distance<d)lo=m;else hi=m;}const a=samples[lo],b=samples[hi];return blend(a.position,b.position,clamp((d-a.distance)/(b.distance-a.distance)));};
 samples.forEach((s,i)=>{const window=Math.min(.06,s.distance,samples.at(-1).distance-s.distance);const a=window>.001?atDistance(s.distance-window):samples[Math.max(0,i-1)].position,b=window>.001?atDistance(s.distance+window):samples[Math.min(samples.length-1,i+1)].position;let yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);if(previous!==undefined){while(yaw-previous>Math.PI)yaw-=Math.PI*2;while(yaw-previous< -Math.PI)yaw+=Math.PI*2;}s.turn=yaw;previous=yaw;});
 // Limit walking speed through tight corners, then ease that limit over the
 // neighbouring arc. Cadence follows actual distance, including these slowdowns.
 const raw=samples.map((s,i)=>{const a=samples[Math.max(0,i-1)],b=samples[Math.min(samples.length-1,i+1)],curvature=Math.abs(b.turn-a.turn)/Math.max(.001,b.distance-a.distance);return Math.max(.38,1/Math.pow(1+Math.pow(curvature*.68/.85,4),.25));});
 samples.forEach((s,i)=>{let sum=0,weight=0;for(let j=Math.max(0,i-30);j<=Math.min(samples.length-1,i+30);j++){const d=Math.abs(samples[j].distance-s.distance),w=Math.max(0,1-d/.24);sum+=raw[j]*w;weight+=w;}s.speedFactor=sum/weight;s.clock=i?samples[i-1].clock+(s.distance-samples[i-1].distance)*2/(s.speedFactor+samples[i-1].speedFactor):0;});
 return {samples,length:samples.at(-1).distance,clock:samples.at(-1).clock};
}
const paths={
 arrival:makeRoute([SEAT.exit,V(-4.12,-3.15),V(2.85,-3.15)],.42),
 return:makeRoute([V(2.85,-3.15),V(0,-3.15),V(0,-2.55)],.42),
 approach:makeRoute([V(0,-2.55),V(0,2)])
};
export function sampleRoute(id,d){
 const {samples,length}=paths[id];d=Math.max(0,Math.min(length,d));let lo=0,hi=samples.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(samples[m].distance<d)lo=m;else hi=m;}
 const a=samples[lo],b=samples[hi],u=(d-a.distance)/(b.distance-a.distance);
 return {position:blend(a.position,b.position,u),turn:mix(a.turn,b.turn,u)};
}
const speeds={arrival:1.1,return:.95,approach:.86};
const duration=id=>Math.ceil((paths[id].clock/speeds[id]+.5)*10)/10;
// Listen in double support: left foot on its ball, right sole planted.
const listenDistance=3.48;
function clockAtDistance(id,d){const a=paths[id].samples;let i=1;while(i<a.length-1&&a[i].distance<d)i++;return mix(a[i-1].clock,a[i].clock,(d-a[i-1].distance)/(a[i].distance-a[i-1].distance));}
const listenClock=clockAtDistance('approach',listenDistance);
const approachFirst=Math.ceil((listenClock/.86+1.2+.24)*10)/10,approachLast=Math.ceil(((paths.approach.clock-listenClock)/.94+1.2)*10)/10;

const b={walkStart:14.9};b.arrivalEnd=b.walkStart+duration('arrival');b.turnStart=b.arrivalEnd+.57;b.turnEnd=b.turnStart;b.peekStart=b.arrivalEnd-.23;b.peekEnd=b.peekStart+3.35;b.returnTurn=b.peekStart+2.55;b.returnStart=b.returnTurn+1.1;b.returnEnd=b.returnStart+duration('return');b.centerStart=b.returnEnd+.60;b.approachStart=b.centerStart+.35;b.listenStart=b.approachStart+approachFirst;b.listenEnd=b.listenStart+.42;b.approachEnd=b.listenEnd+approachLast;b.studyStart=b.approachEnd+.60;b.reachStart=b.studyStart+.50;b.appealStart=b.reachStart+1.8;b.end=b.appealStart+1;
export const BEATS=Object.freeze(b);
export const INTRO_SECONDS=BEATS.end;
export function travelPose(id,from,to,t,phase,range=[0,paths[id].clock]){
 const path=paths[id],u=clamp((t-from)/(to-from)),ramp=(id==='approach'?1.2:.5)/(to-from),integral=x=>x*x*x-.5*x*x*x*x;
 const fraction=u<ramp?ramp*integral(u/ramp)/(1-ramp):u>1-ramp?1-ramp*integral((1-u)/ramp)/(1-ramp):(u-ramp/2)/(1-ramp);
 const velocity=u<ramp?ease(u/ramp):u>1-ramp?ease((1-u)/ramp):1;
 const targetClock=range[0]+(range[1]-range[0])*fraction;let lo=0,hi=path.samples.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(path.samples[m].clock<targetClock)lo=m;else hi=m;}
 const a=path.samples[lo],z=path.samples[hi],clockU=(targetClock-a.clock)/(z.clock-a.clock),travelled=mix(a.distance,z.distance,clockU),speedFactor=mix(a.speedFactor,z.speedFactor,clockU);
 return {...sampleRoute(id,travelled),phase,walk:1,motion:{pathId:id,length:path.length,distance:travelled,speed:(range[1]-range[0])*velocity*speedFactor/((to-from)*(1-ramp))}};
}
function approachPose(t){
 let p;
 if(t<b.listenStart){const u=clamp((t-b.approachStart-1.0)/.9),delay=.24*soften(u),rate=1-(u>0&&u<1?.24/.9*30*u*u*(1-u)*(1-u):0);p=travelPose('approach',b.approachStart,b.listenStart-.24,t-delay,'slow-approach',[0,listenClock]);p.motion.speed*=rate;}
 else if(t<b.listenEnd)p={...sampleRoute('approach',listenDistance),phase:'slow-approach',walk:1,motion:{pathId:'approach',length:paths.approach.length,distance:listenDistance,speed:0}};
 else p=travelPose('approach',b.listenEnd,b.approachEnd,t,'slow-approach',[listenClock,paths.approach.clock]);
 p.fear=approachApprehension(t,b);return p;
}
function turnPose(position,from,to,start,end,t,phase){const progress=clamp((t-start)/(end-start)),quarters=Math.abs(to-from)>Math.PI*.75?2:1,stage=Math.min(quarters-1,Math.floor(progress*quarters)),u=progress*quarters-stage,heading=(stage+ease(u))/quarters;return {position,phase,turn:mix(from,to,heading),turnStep:{from,to,progress}};}
function settle(id,from,to,t,phase){const p=travelPose(id,from,to,to,phase);p.motion.settleTime=t-to;return p;}
function rightPeek(p,t){p.phase='right-door-peek';p.peekSide=-1;p.peek=1.25*soften((t-b.peekStart)/.55)*(1-soften((t-(b.peekStart+2.55))/.8));p.headYaw=-(Math.PI/2-1.0)*p.peek/1.25;return p;}
export function choreography(seconds){
 const t=Math.max(0,Math.min(INTRO_SECONDS,seconds)),s=SEAT.position;
 const p={position:[...s],turn:SEAT.yaw,walk:0,reach:0,peek:0,headYaw:0,phase:'seated',standTime:Math.min(t,12.8),standBlend:1,gaze:'down',emotion:'resignation'};
 if(t<5)return p;
 p.headYaw=-.62*ease((t-5)/.8)*(1-ease((t-6)/.7));
 p.phase=t<6?'recognition':t<6.7?'hand-plant':t<8.9?'weight-transfer':t<10?'half-kneel':t<11.2?'supported-push':'standing-balance';p.gaze='toward-player';p.emotion='disbelief';
 if(t<12.8)return p;
 p.standBlend=1-ease((t-12.8)/1.2);p.phase='turn-to-walk';p.position=blend(s,SEAT.exit,ease((t-12.8)/1.2));p.turn=SEAT.yaw;
 if(t<14)return p;
 if(t<b.walkStart)return {...p,standBlend:0,...turnPose(SEAT.exit,SEAT.yaw,sampleRoute('arrival',0).turn,14,b.walkStart,t,'corridor-turn')};
 p.standBlend=0;p.emotion='wary';
 if(t<b.arrivalEnd){const move={...p,...travelPose('arrival',b.walkStart,b.arrivalEnd,t,'rear-crossing')};return t<b.peekStart?move:rightPeek(move,t);}
 if(t<b.turnStart)return rightPeek({...p,...settle('arrival',b.walkStart,b.arrivalEnd,t,'behind-right-wall')},t);
 const door=V(2.85,-3.15),arrivalYaw=sampleRoute('arrival',paths.arrival.length).turn;
 if(t<b.turnEnd)return {...p,...turnPose(door,arrivalYaw,0,b.turnStart,b.turnEnd,t,'behind-right-wall')};
 p.position=door;p.turn=Math.PI/2;p.phase='right-door-peek';p.peekSide=-1;
 if(t<b.returnTurn)return rightPeek(p,t);
 if(t<b.returnStart)return rightPeek({...p,...turnPose(door,Math.PI/2,-Math.PI/2,b.returnTurn,b.returnStart,t,'right-door-peek')},t);
 if(t<b.returnEnd){const move={...p,...travelPose('return',b.returnStart,b.returnEnd,t,'concealed-return')};return t<b.peekEnd?rightPeek(move,t):move;}
 if(t<b.centerStart)return {...p,...settle('return',b.returnStart,b.returnEnd,t,'center-appearance')};
 p.position=V(0,-2.55);p.turn=0;p.phase='center-appearance';p.emotion='apprehension';p.peek=0;p.headYaw=0;
 if(t<b.approachStart)return p;
 if(t<b.approachEnd)return {...p,...approachPose(t),peek:p.peek*(1-soften((t-b.approachStart)/.8)),headYaw:0};
 p.peek=0;p.headYaw=0;
 if(t<b.studyStart){const end=approachPose(b.approachEnd);end.motion.settleTime=t-b.approachEnd;return {...p,...end,phase:'approach-settle'};}
 p.position=V(0,2);p.turn=0;p.phase='studying-player';
 if(t<b.reachStart)return p;
 p.phase='palm-to-glass';p.reach=ease((t-b.reachStart)/1.8);
 if(t>=b.appealStart){p.phase='silent-appeal';p.reach=1;p.emotion='fragile-hope';}
 return p;
}
