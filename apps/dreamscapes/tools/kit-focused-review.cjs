const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/KenBR/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=path.resolve(__dirname,'../verification/kit-performance-v2');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:process.env.KIT_SOFTWARE==='1'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});try{
 const page=await browser.newPage({viewport:{width:1200,height:820}}),errors=[];page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 const visibility=process.argv.includes('--visibility');await page.goto('http://127.0.0.1:4217/cycle-twelve/review/performance.html?view='+(visibility?'hall':'walk'));await page.waitForFunction(()=>window.kitReview);
 const beats=await page.evaluate(()=>kitReview.beats);
 if(process.argv.includes('--ui-smoke')){
  const host=await import('./playtest-server.mjs').then(m=>m.startPlaytestServer({root:path.resolve(__dirname,'../dist')}));
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  try{const ui=await context.newPage(),uiErrors=[];ui.setDefaultTimeout(90000);ui.on('pageerror',e=>uiErrors.push(e.message));await ui.goto(host.url+'/carnival/?scene=fun-house');await ui.waitForFunction(()=>window.DreamscapesKit?.snapshot().assetReady&&DreamscapesKit.snapshot().recognitionSeen);const state=await ui.evaluate(()=>DreamscapesKit.snapshot()),choices=await ui.locator('.kit-plank').count();assert.equal(choices,3,'Kit story choices remain available after the introduction');assert(Math.abs(state.introSeconds-(await page.evaluate(()=>kitReview.duration)))<.001);assert.deepEqual(uiErrors,[]);await ui.screenshot({path:path.join(out,'kit-story-handoff.png')});fs.writeFileSync(path.join(out,'kit-ui-smoke.json'),JSON.stringify({passed:true,introSeconds:state.introSeconds,choices,pageErrors:uiErrors},null,2));console.log('PASS focused Kit asset load and story-choice handoff');}finally{await context.close();await host.close();}
 }

 if(process.argv.includes('--poses')){for(const t of [0,8.3,9.55,11.2,13.99,14,14.5,15,16,16.4,16.8,17.2,18,20,27,33,beats.arrivalEnd,beats.turnEnd,beats.peekStart+1.5,beats.peekEnd,beats.returnStart+5,beats.centerStart+1,beats.approachStart+5,beats.studyStart]){await page.evaluate(t=>kitReview.draw(t),t);await page.screenshot({path:path.join(out,'walk-'+t.toFixed(2)+'.png')});}console.log('Saved walking and relocated standing inspection poses');}
 if(process.argv.includes('--walk-metrics')){
  const report=await page.evaluate(async()=>{const T=await import('/experiments/carnival/vendor/three.module.js'),{choreography,BEATS}=await import('/cycle-twelve/recognition-space.mjs'),k=kitReview.kit;let maxKneeStep=0,maxKneeAt=null,maxSupportError=0,maxHipRange=0,previous;const failures=[];let y=[];
   for(let t=12.8;t<kitReview.duration;t+=1/60){const p=choreography(t);k.pose(t,p);const knee=['Left','Right'].map(s=>k.bones[s+'Leg'].getWorldPosition(new T.Vector3()));if(previous){const d=Math.max(...knee.map((v,i)=>v.distanceTo(previous[i])));if(d>maxKneeStep){maxKneeStep=d;maxKneeAt={t,phase:p.phase};}if(d>.08)failures.push({t,phase:p.phase,d});}previous=knee;for(const s of k.performance.supports)maxSupportError=Math.max(maxSupportError,s.error);if(t>17&&t<20)y.push(k.bones.Hips.getWorldPosition(new T.Vector3()).y);}
   maxHipRange=Math.max(...y)-Math.min(...y);return {beats:BEATS,maxKneeStep,maxKneeAt,maxSupportError,maxHipRange,failures};});
  fs.writeFileSync(path.join(out,'walking-metrics.json'),JSON.stringify(report,null,2));console.log(report);assert(report.maxSupportError<.001,'Planted heel/ball supports remain within 1 mm of the locked room anchor');assert(report.maxKneeStep<.08,'No gait knee jumps above 8 cm per 60 Hz frame');
 }
 if(visibility){
  await page.evaluate(async()=>{
   const T=await import('/experiments/carnival/vendor/three.module.js'),k=kitReview.kit;window.auditMaterials=[];
   const material=new T.ShaderMaterial({vertexShader:`attribute vec3 kitRegion;varying vec3 region;\n#include <common>\n#include <skinning_pars_vertex>\nvoid main(){region=kitRegion;\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\ngl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.0);}`,fragmentShader:`varying vec3 region;void main(){if(region.r>.35)gl_FragColor=vec4(1,0,0,1);else if(region.g>.4)gl_FragColor=vec4(0,1,0,1);else if(region.b>.4)gl_FragColor=vec4(0,0,1,1);else gl_FragColor=vec4(1,1,1,1);}`,side:T.DoubleSide});
   for(const m of k.meshes){auditMaterials.push([m,m.material]);const a=m.geometry.attributes,regions=new Float32Array(a.position.count*3);for(let i=0;i<a.position.count;i++)for(let j=0;j<4;j++){const n=m.skeleton.bones[a.skinIndex.getComponent(i,j)].name,w=a.skinWeight.getComponent(i,j),channel=/Hips|UpLeg|Leg|Foot|Toe/.test(n)?0:/Head|Neck/.test(n)?1:/Spine|Shoulder/.test(n)?2:-1;if(channel>=0)regions[i*3+channel]+=w;}m.geometry.setAttribute('kitRegion',new T.BufferAttribute(regions,3));m.material=material;}
  });
  const fps=24,frames=Math.ceil((await page.evaluate(()=>kitReview.duration))*fps),bad=[],headOutside=[],headDuring=[];let maximumLowerPixels=0;
  const preview=process.argv.includes('--preview-mask'),times=preview?[0,14,25,30,33,35,37,beats.turnEnd,beats.peekStart+.5,beats.peekStart+1.5,beats.peekStart+2.5,beats.peekEnd,beats.returnStart+3,beats.returnStart+6,beats.returnStart+9,beats.returnEnd,beats.centerStart+1,beats.studyStart]:Array.from({length:frames},(_,i)=>i/fps);
  for(let i=0;i<times.length;i++){
   const t=times[i];const result=await page.evaluate(t=>{kitReview.draw(t);const c=document.querySelector('.kit-hall'),ctx=c.getContext('2d'),x=Math.floor(1163/1671*c.width),y=Math.floor(154/941*c.height),w=Math.ceil(248/1671*c.width),h=Math.ceil(522/941*c.height),data=ctx.getImageData(x,y,w,h).data;let lower=0,head=0,torso=0;for(let j=0;j<data.length;j+=4){if(data[j+3]<100)continue;if(data[j]>150&&data[j+1]<30&&data[j+2]<30)lower++;if(data[j+1]>150&&data[j]<30&&data[j+2]<30)head++;if(data[j+2]>150&&data[j]<30&&data[j+1]<30)torso++;}const p=kitReview.kit.currentPose;return {t,lower,head,torso,phase:p.phase,peek:p.peek};},t);
   if(preview)console.log(result);maximumLowerPixels=Math.max(maximumLowerPixels,result.lower);if(result.lower){bad.push(result);if(bad.length<=3)await page.screenshot({path:path.join(out,'visibility-failure-'+t.toFixed(2)+'.png')});}
   if(result.head){if(result.phase==='right-door-peek'&&result.peek>0)headDuring.push(result);else headOutside.push(result);}
   if(i%(fps*10)===0)console.log('Right mirror checked through',t,'seconds');
  }
  await page.evaluate(()=>{for(const [m,material]of auditMaterials)m.material=material;});
  const report={fps,frames,beats,maximumLowerPixels,bad,headOutside,headVisibleFrames:headDuring.length,headDuring};fs.writeFileSync(path.join(out,preview?'right-mirror-preview.json':'right-mirror-every-frame.json'),JSON.stringify(report,null,2));console.log({frames,maximumLowerPixels,bad:bad.length,headOutside:headOutside.length,headVisibleFrames:headDuring.length});assert.equal(bad.length,0,'No hips, legs, feet or lower garment visible in any right-mirror frame');assert.equal(headOutside.length,0,'Head stays concealed outside the deliberate peek');assert(headDuring.length>(preview?0:24),'Head visibly studies the player for over one second');
  for(const t of [0,14,25,beats.arrivalEnd,beats.turnEnd,beats.peekStart+.5,beats.peekStart+1.5,beats.peekStart+2.5,beats.peekEnd,beats.returnStart+3,beats.centerStart+1,beats.studyStart]){await page.evaluate(t=>kitReview.draw(t),t);await page.screenshot({path:path.join(out,'hall-'+t.toFixed(2)+'.png')});}
 }
 assert.deepEqual(errors,[],'No page errors');
 const repo=path.resolve(__dirname,'../../..'),file='apps/dreamscapes/public/cycle-twelve/kit-performance.mjs',before=execFileSync('git',['show','913abab2:'+file],{cwd:repo,encoding:'utf8'}),after=fs.readFileSync(path.join(repo,file),'utf8');
 const standing=s=>s.slice(s.indexOf(' function stand(t){'),s.indexOf(' function ',s.indexOf(' function stand(t){')+10));
 assert.equal(standing(before),standing(after),'Approved standing function remains byte-identical');
 const motion='apps/dreamscapes/public/cycle-twelve/standing-motion.mjs';assert.equal(execFileSync('git',['show','913abab2:'+motion],{cwd:repo,encoding:'utf8'}),fs.readFileSync(path.join(repo,motion),'utf8'),'Approved standing curves remain byte-identical');
 console.log('Approved standing curves and solver preserved');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
