// Acting only: no creature, sound, story text or player-choice state.
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*x*(10+x*(-15+6*x));};
function envelope(t,e){
 const age=t-e.start,back=e.in+e.hold;
 if(age<0||age>back+e.bodyOut+.08)return null;
 const head=smooth(age/e.in)*(1-smooth((age-back)/e.out));
 const torso=smooth((age-e.lag)/e.bodyIn)*(1-smooth((age-back-.06)/e.bodyOut));
 const listen=e.listen?smooth((age-e.in)/.16)*(1-smooth((age-back)/.16)):0;
 return {id:e.id,side:e.side,strength:e.strength,head,torso,listen};
}
export function approachApprehension(t,beats){
 const events=[
  {id:'approach-check',start:beats.approachStart+1.25,in:.56,hold:.52,out:.34,lag:.21,bodyIn:.45,bodyOut:.56,side:1,strength:.91,listen:false},
  {id:'approach-listen',start:beats.listenStart-.78,in:.60,hold:beats.listenEnd-beats.listenStart+.40,out:.38,lag:.18,bodyIn:.48,bodyOut:.62,side:-1,strength:.98,listen:true}
 ];
 for(const event of events){const pose=envelope(t,event);if(pose)return pose;}
 return null;
}
function noise(i,salt){let n=(Math.imul(i+1,0x9e3779b9)+Math.imul(salt+1,0x85ebca6b))>>>0;n=Math.imul(n^(n>>>16),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);return ((n^(n>>>15))>>>0)/4294967296;}
const events=[];let next=5.4;
// Aperiodic appointments on the active encounter clock, not a repeating clip.
// Choice changes do not restart the schedule; hidden rooms/dialogs pause its clock.
export function interactionApprehension(seconds){
 const t=Math.max(0,seconds);
 while(!events.length||events.at(-1).start<t+20){
  const i=events.length,listen=noise(i,5)>.48;
  events.push({id:'interaction-'+i,start:next,in:.50+.18*noise(i,1),hold:.48+.46*noise(i,2)+(listen?.20:0),out:.34+.12*noise(i,3),lag:.16+.11*noise(i,4),bodyIn:.43+.14*noise(i,6),bodyOut:.55+.17*noise(i,7),side:noise(i,8)>.48?1:-1,strength:.80+.18*noise(i,9),listen});
  next+=8.5+9.5*noise(i,10);
 }
 let lo=0,hi=events.length;while(lo<hi){const m=(lo+hi)>>1;if(events[m].start<=t)lo=m+1;else hi=m;}
 return lo?envelope(t,events[lo-1]):null;
}
