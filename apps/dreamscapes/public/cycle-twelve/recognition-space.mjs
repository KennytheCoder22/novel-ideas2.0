// One physical room, metres. All three apertures view the same perspective camera.
export const INTRO_SECONDS=50;
export const clamp=v=>Math.max(0,Math.min(1,v));
export const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
const mix=(a,b,p)=>a+(b-a)*p;
export const ROOM=Object.freeze({
 camera:{position:[0,.65,6],target:[0,.8,0],fov:50,aspect:1671/941},
 glassZ:2.45,rearZ:-3.65,
 // These depth-writing solids remain fixed for the entire scene. In particular
 // the return passage runs BEHIND the doorway's rear wall, not through its opening.
 solids:[
  {name:'hall-floor',center:[0,-.08,-1],size:[15,.12,12]},
  {name:'left-rear-wall',center:[-3.6,1.65,-4.05],size:[7.3,3.3,.18]},
  {name:'middle-rear-wall',center:[2.5,1.65,-4.05],size:[2.2,3.3,.18]},
  {name:'right-rear-wall',center:[5.95,1.65,-4.05],size:[3.1,3.3,.18]},
  {name:'middle-right-partition',center:[1.83,1.7,-2.8],size:[2.30,3.4,.22]},
  {name:'right-door-jamb-wall',center:[5.45,1.7,-2.8],size:[3.80,3.4,.22]},
  {name:'doorway-back-wall',center:[3.29,1.7,-4.8],size:[.68,3.4,.18]},
  {name:'middle-vertical-beam',center:[.70,1.55,-1.5],size:[.30,3.1,.30]}
 ]
});
// Root paths and travelled distance are the same signal used by the retargeted gait.
// Each corner includes a stopped, balanced turn; no instantaneous root yaw changes.
const START=[-4.0,0,-3.8723];
export function routePose(start,end,from,to,t,phase,turn){
 const u=clamp((t-from)/(to-from)),ramp=Math.min(.25,.8/(to-from)),length=Math.hypot(end[0]-start[0],end[2]-start[2]);
 // Smooth acceleration into a steady walking speed, then a smooth stop. A
 // whole-path smoothstep would make her rush at the middle of each traverse.
 const integral=x=>x*x*x-.5*x*x*x*x;
 const v=u<ramp?ramp*integral(u/ramp)/(1-ramp):u>1-ramp?1-ramp*integral((1-u)/ramp)/(1-ramp):(u-ramp/2)/(1-ramp);
 const velocity=u<ramp?ease(u/ramp):u>1-ramp?ease((1-u)/ramp):1;
 return {position:start.map((x,i)=>mix(x,end[i],v)),turn,phase,walk:1,
  motion:{start,end,length,distance:length*v,speed:length*velocity/((to-from)*(1-ramp))}};
}
function turnPose(position,from,to,start,end,t,phase,incoming){const progress=clamp((t-start)/(end-start));return {position,phase,turn:mix(from,to,ease(progress)),turnStep:{from,to,progress,incoming}};}
export function choreography(seconds){
 const t=Math.max(0,Math.min(INTRO_SECONDS,seconds));
 const p={position:[...START],turn:0,walk:0,reach:0,peek:0,headYaw:0,phase:'seated',standTime:Math.min(t,12.8),standBlend:1,gaze:'down',emotion:'resignation'};
 if(t<5)return p;
 p.headYaw=.36*ease((t-5)/.8)*(1-ease((t-6)/.7));
 p.phase=t<6?'recognition':t<6.7?'hand-plant':t<8.9?'weight-transfer':t<10?'half-kneel':t<11.2?'supported-push':'standing-balance';
 p.gaze='toward-player';p.emotion='disbelief';
 if(t<12.8)return p;
 p.standBlend=1-ease((t-12.8)/1.2);p.phase='turn-to-walk';p.position[2]=mix(START[2],-3.62,ease((t-12.8)/1.2));p.turn=Math.PI/2*ease((t-12.8)/1.2);
 if(t<14)return p;
 p.standBlend=0;p.emotion='wary';
 if(t<22.5)return {...p,...routePose([-4,0,-3.62],[4.15,0,-3.62],14,22.5,t,'rear-crossing',Math.PI/2),headYaw:-.35};
 p.position=[4.15,0,-3.62];p.turn=Math.PI/2*(1-ease((t-22.5)/.8));p.phase='behind-right-wall';
 if(t<23.3)return {...p,...turnPose(p.position,Math.PI/2,0,22.5,23.3,t,p.phase,routePose([-4,0,-3.62],[4.15,0,-3.62],14,22.5,22.5,'',0).motion)};
 p.turn=0;p.phase='right-door-peek';p.headYaw=0;
 // Ease out, confirm the sight for 1.8 seconds, then reverse the same modest lean.
 p.peek=1.25*ease((t-23.3)/.75)*(1-ease((t-25.85)/.85));p.headYaw=-.36*p.peek/1.25;
 if(t<26.7)return p;
 p.peek=0;p.phase='concealed-turn';p.turn=Math.PI*ease((t-26.7)/.8);
 if(t<27.5)return {...p,...turnPose(p.position,0,Math.PI,26.7,27.5,t,p.phase)};
 if(t<29.5)return {...p,...routePose([4.15,0,-3.62],[4.15,0,-5.45],27.5,29.5,t,'concealed-return',Math.PI)};
 p.position=[4.15,0,-5.45];p.turn=mix(Math.PI,Math.PI*1.5,ease((t-29.5)/.6));
 if(t<30.1)return {...p,...turnPose(p.position,Math.PI,Math.PI*1.5,29.5,30.1,t,p.phase,routePose([4.15,0,-3.62],[4.15,0,-5.45],27.5,29.5,29.5,'',0).motion)};
 if(t<33)return {...p,...routePose([4.15,0,-5.45],[.98,0,-5.45],30.1,33,t,'concealed-return',-Math.PI/2)};
 p.position=[.98,0,-5.45];p.turn=-Math.PI/2*(1-ease((t-33)/.65));
 if(t<33.65)return {...p,...turnPose(p.position,-Math.PI/2,0,33,33.65,t,p.phase,routePose([4.15,0,-5.45],[.98,0,-5.45],30.1,33,33,'',0).motion)};
 if(t<35.3)return {...p,...routePose([.98,0,-5.45],[.98,0,ROOM.rearZ],33.65,35.3,t,'concealed-return',0)};
 p.position=[.98,0,ROOM.rearZ];p.turn=0;p.phase='middle-beam-peek';p.emotion='curiosity';p.peek=ease((t-35.3)/.65);p.headYaw=-.08;
 if(t<35.95){const end=routePose([.98,0,-5.45],[.98,0,ROOM.rearZ],33.65,35.3,35.3,p.phase,0);end.motion.settleTime=t-35.3;return {...p,...end};}
 if(t<36.5)return p;
 p.phase='leaving-middle-beam';p.peek=1-ease((t-36.5)/.5);p.turn=-Math.PI/2*ease((t-36.5)/.5);
 if(t<37)return {...p,...turnPose(p.position,0,-Math.PI/2,36.5,37,t,p.phase)};
 if(t<38.3)return {...p,...routePose([.98,0,ROOM.rearZ],[0,0,ROOM.rearZ],37,38.3,t,'stepping-into-view',-Math.PI/2),peek:0};
 p.position=[0,0,ROOM.rearZ];p.peek=0;p.turn=-Math.PI/2*(1-ease((t-38.3)/.6));p.phase='turning-toward-player';
 if(t<38.9)return {...p,...turnPose(p.position,-Math.PI/2,0,38.3,38.9,t,p.phase,routePose([.98,0,ROOM.rearZ],[0,0,ROOM.rearZ],37,38.3,38.3,'',0).motion)};
 if(t<46)return {...p,...routePose([0,0,ROOM.rearZ],[0,0,2],38.9,46,t,'slow-approach',0),peek:0,headYaw:0};
 p.position=[0,0,2];p.walk=0;p.peek=0;p.turn=0;p.headYaw=0;
 if(t<46.65){const end=routePose([0,0,ROOM.rearZ],[0,0,2],38.9,46,46,'approach-settle',0);end.motion.settleTime=t-46;return {...p,...end};}
 p.phase='studying-player';p.headYaw=.035*Math.sin((t-46.65)*1.5);
 if(t<47.2)return p;
 p.phase='palm-to-glass';p.reach=ease((t-47.2)/1.8);p.headYaw=0;
 if(t>=49){p.phase='silent-appeal';p.reach=1;p.emotion='fragile-hope';}
 return p;
}
