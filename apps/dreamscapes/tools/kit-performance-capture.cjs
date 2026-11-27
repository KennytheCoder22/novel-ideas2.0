const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/KenBR/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
 const out=path.resolve(__dirname,'../verification/kit-performance');fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const record=process.argv.includes('--record');
  for(const view of process.argv.includes('--gait-only')?['walk']:process.argv.includes('--hall-only')?['hall']:process.argv.includes('--metrics')||process.argv.includes('--side-only')?['side']:['side','hall']){
   const context=await browser.newContext({viewport:{width:1200,height:820}});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000);
   await page.goto('http://127.0.0.1:4217/cycle-twelve/review/performance.html?view='+view);await page.waitForFunction(()=>window.kitReview);
   if(process.argv.includes('--offline')){
    const fps=24,duration=view==='side'?14:50;
    const option=(name,fallback)=>process.argv.includes(name)?Number(process.argv[process.argv.indexOf(name)+1]):fallback;
    const from=option('--from',0),to=option('--to',duration),seconds=to-from,stem=from||to!==duration?`${view}-segment-${from}-${to}`:view+'-normal-speed',destination=path.join(out,stem+'.webm');
    const encoder=spawn(process.env.FFMPEG_EXE||'C:/Users/KenBR/AppData/Local/ms-playwright/ffmpeg-1011/ffmpeg-win64.exe',['-hide_banner','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','pipe:0','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-b:v','2200k','-pix_fmt','yuv420p','-y',destination],{windowsHide:true});
    let encoderError='';encoder.stderr.on('data',x=>encoderError+=x);const finished=new Promise((resolve,reject)=>{encoder.on('error',reject);encoder.on('close',code=>code===0?resolve():reject(Error(encoderError||'Video encoder failed: '+code)));});
    await page.evaluate(()=>{kitReview.pause();kitReview.kit.resize(960,540);window.captureCanvas=document.createElement('canvas');captureCanvas.width=960;captureCanvas.height=540;});
    const samples=view==='side'?[0,5.8,6.7,7.45,7.85,8.15,8.3,8.9,9.55,10,10.65,11.2,12.45,13.5]:[0,8.3,15,18.2,22,24.5,25.4,26.7,31.5,36,42,46.9,48.5,50];
    const saved=new Set();
    for(let i=0;i<Math.round(seconds*fps);i++){
     const t=from+i/fps;
     const jpg=await page.evaluate(({t,view})=>{kitReview.draw(t);const c=captureCanvas.getContext('2d');if(view==='hall'){c.drawImage(document.querySelector('.location-background'),0,0,960,540);c.drawImage(document.querySelector('.kit-hall'),0,0,960,540);}else c.drawImage(kitReview.kit.canvas,0,0,960,540);return captureCanvas.toDataURL('image/jpeg',.9).split(',')[1];},{t,view});
     if(!encoder.stdin.write(Buffer.from(jpg,'base64')))await new Promise(resolve=>encoder.stdin.once('drain',resolve));
     for(const sample of samples)if(!saved.has(sample)&&Math.abs(t-sample)<=.5/fps){await page.screenshot({path:path.join(out,`${view}-${String(sample).replace('.','_')}.png`)});saved.add(sample);}
     if(i%(fps*5)===0)console.log(view,'rendered',t,'of',duration,'seconds');
    }
    encoder.stdin.end();await finished;
    const sourceHashes=Object.fromEntries(['kit-renderer.mjs','kit-performance.mjs','standing-motion.mjs','recognition-space.mjs','walking-motion.json'].map(name=>[name,createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../public/cycle-twelve',name))).digest('hex')]));
    fs.writeFileSync(path.join(out,stem+'.json'),JSON.stringify({fps,duration:seconds,authoredStart:from,frames:Math.round(seconds*fps),sourceHashes,method:'Frame-accurate render at authored time; normal-speed 24 fps playback. Rendering wall time is not a performance benchmark.'},null,2));await context.close();console.log('Saved normal-speed',view,'recording');continue;
   }
   if(process.argv.includes('--metrics')){
    const report=await page.evaluate(async()=>{
     const {choreography}=await import('/cycle-twelve/recognition-space.mjs'),T=await import('/experiments/carnival/vendor/three.module.js');
     let worst={error:0},previous,maxKneeStep={distance:0};const jumps=[];
     for(let t=0;t<=14.001;t+=1/60){kitReview.kit.pose(t,choreography(t));const joints=Object.fromEntries(['RightLeg','RightHand','LeftFoot','RightFoot'].map(n=>[n,kitReview.kit.bones[n].getWorldPosition(new T.Vector3()).toArray()]));for(const c of kitReview.kit.performance.contacts)if(c.error>worst.error)worst={t,...c};if(previous){const distance=Math.hypot(...joints.RightLeg.map((v,i)=>v-previous.RightLeg[i]));if(distance>maxKneeStep.distance)maxKneeStep={t,distance};if(distance>.035)jumps.push({t,distance});}previous=joints;}
     kitReview.kit.pose(0,choreography(0));const seated={backZ:Infinity,hipBottomY:Infinity,lowestY:Infinity};
     for(const mesh of kitReview.kit.meshes){mesh.skeleton.update();const a=mesh.geometry.attributes;for(let i=0;i<a.position.count;i+=2){const p=mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld);seated.lowestY=Math.min(seated.lowestY,p.y);let dominant=0;for(let n=1;n<4;n++)if(a.skinWeight.getComponent(i,n)>a.skinWeight.getComponent(i,dominant))dominant=n;const bone=mesh.skeleton.bones[a.skinIndex.getComponent(i,dominant)].name;if(/Spine|Hips/.test(bone)&&p.y>.10&&p.y<.8)seated.backZ=Math.min(seated.backZ,p.z);if(/Hips/.test(bone))seated.hipBottomY=Math.min(seated.hipBottomY,p.y);}}
     const contactChecks={};
     for(const [name,joint,start,end] of [['floor-hand','RightHand',6.7,8.5],['leading-foot','LeftFoot',7.45,11.65],['kneeling-knee','RightLeg',8.6,9.8]]){const points=[];for(let t=start;t<end;t+=1/60){kitReview.kit.pose(t,choreography(t));points.push(kitReview.kit.bones[joint].getWorldPosition(new T.Vector3()));}contactChecks[name]={maximumDrift:Math.max(...points.map(p=>p.distanceTo(points[0]))),start:points[0].toArray()};}
     const visibility=[];const k=kitReview.kit,boxes=k.occluders.map(o=>new T.Box3().setFromObject(o));
     for(const t of [23.3,24.7,26.7]){
      k.pose(t,choreography(t));const visible={head:0,arm:0,body:0};
      for(const mesh of k.meshes){mesh.skeleton.update();const a=mesh.geometry.attributes;for(let i=0;i<a.position.count;i++){
       const p=mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld),d=p.clone().sub(k.camera.position),distance=d.length(),ray=new T.Ray(k.camera.position,d.normalize());
       if(boxes.some(box=>{const hit=ray.intersectBox(box,new T.Vector3());return hit&&hit.distanceTo(k.camera.position)<distance-.001;}))continue;
       let dominant=0;for(let n=1;n<4;n++)if(a.skinWeight.getComponent(i,n)>a.skinWeight.getComponent(i,dominant))dominant=n;
       const name=mesh.skeleton.bones[a.skinIndex.getComponent(i,dominant)].name;visible[/Head|Neck/.test(name)?'head':/Arm|Hand|Shoulder/.test(name)?'arm':'body']++;
      }}visibility.push({t,visible});
     }
     let maximumGaitStanceDrift=0,maximumGaitKneeStep=0,gaitKneeMaximumAt=null;
     for(const [start,end] of [[14,22.5],[38.9,46.65]]){let previous={};for(let t=start;t<end;t+=1/60){k.pose(t,choreography(t));const current={};for(const side of ['Left','Right']){const foot=k.bones[side+'Foot'].getWorldPosition(new T.Vector3()),knee=k.bones[side+'Leg'].getWorldPosition(new T.Vector3()),contact=k.performance.contacts.find(c=>c.joint===side+'Foot'),planted=contact&&Math.abs(contact.target[1]-.09)<1e-8;current[side]={foot,knee,planted};if(previous[side]){if(planted&&previous[side].planted)maximumGaitStanceDrift=Math.max(maximumGaitStanceDrift,foot.distanceTo(previous[side].foot));if(knee.distanceTo(previous[side].knee)>maximumGaitKneeStep){maximumGaitKneeStep=knee.distanceTo(previous[side].knee);gaitKneeMaximumAt={t,side,phase:choreography(t).phase,knee:knee.toArray(),previousKnee:previous[side].knee.toArray(),foot:foot.toArray(),previousFoot:previous[side].foot.toArray(),target:contact?.target};}}}previous=current;}}
     const palmNormals=[];
     for(const [t,side] of [[6.7,'Right'],[8.3,'Right'],[9.55,'Left']]){k.pose(t,choreography(t));const point=n=>k.bones[side+n].getWorldPosition(new T.Vector3()),forward=point('HandMiddle1').sub(point('Hand')).normalize(),normal=point('HandIndex1').sub(point('HandPinky1')).cross(forward).normalize().multiplyScalar(side==='Left'?-1:1);palmNormals.push({t,side,normal:normal.toArray()});}
     return {worst,maxKneeStep,jumps,seated,contactChecks,visibility,maximumGaitStanceDrift,maximumGaitKneeStep,gaitKneeMaximumAt,palmNormals};
    });console.log(JSON.stringify(report,null,2));fs.writeFileSync(path.join(out,'contact-metrics.json'),JSON.stringify(report,null,2));
    for(const [name,contact] of Object.entries(report.contactChecks))assert(contact.maximumDrift<.001,name+' must stay planted within 1 mm');
    assert(report.maxKneeStep.distance<.04,'No knee jump above 4 cm in one 60 Hz frame');
    assert(report.visibility.every(x=>x.visible.body===0),'Lower body and torso remain behind the fixed doorway wall');
    assert(report.visibility[1].visible.head>0,'Peek actually reveals part of the head');
    assert.equal(report.visibility[0].visible.head,0,'Concealed before peeking');assert.equal(report.visibility[2].visible.head,0,'Concealed after withdrawal');
    assert(report.maximumGaitStanceDrift<.001,'Walking stance feet must stay planted within 1 mm');
    assert(report.palmNormals.filter(p=>p.side==='Right').every(p=>p.normal[1]<-.98),'The supporting palm faces the floor');
    await context.close();continue;
   }
   if(record){
    await page.evaluate(()=>{
     const stream=kitReview.kit.canvas.captureStream(30),chunks=[];
     window.motionRecorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:5000000});
     motionRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
     window.motionRecording=new Promise(resolve=>motionRecorder.onstop=()=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));stream.getTracks().forEach(t=>t.stop());});
     motionRecorder.start();kitReview.play();
    });
    await page.waitForFunction(()=>!kitReview.playing,{},{timeout:180000});
    const encoded=await page.evaluate(async()=>{motionRecorder.stop();return await motionRecording;});fs.writeFileSync(path.join(out,view+'-normal-speed.webm'),Buffer.from(encoded,'base64'));
    await page.screenshot({path:path.join(out,view+'-end.png')});
   }
   else{
    const report=[];
    for(const t of (view==='side'?[0,5.8,6.7,7.45,7.85,8.15,8.3,8.9,9.55,10,10.65,11.2,12.45,13.5]:[0,8.3,14.8,17,21.8,24.5,25.4,26.7,28,32,36,41,48])){
     await page.evaluate(t=>kitReview.draw(t),t);await page.screenshot({path:path.join(out,`${view}-${String(t).replace('.','_')}.png`)});report.push(await page.evaluate(()=>kitReview.snapshot()));
    }fs.writeFileSync(path.join(out,view+'-poses.json'),JSON.stringify(report,null,2));
   }
   if(errors.length)throw Error(errors.join('\n'));const video=page.video();await page.close();if(video)await video.saveAs(path.join(out,view+'-normal-speed.webm'));await context.close();console.log('Captured',view,record?'normal speed recording':'inspection poses');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
