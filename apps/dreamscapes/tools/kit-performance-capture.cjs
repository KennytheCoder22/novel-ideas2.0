const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/KenBR/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
 if(process.argv.includes('--metrics')){await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(__dirname,'kit-focused-review.cjs'),'--walk-metrics','--visibility',...process.argv.filter(a=>['--revision-two','--revision-three','--revision-four','--native'].includes(a))],{stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error('Focused Kit verification failed: '+code)));});return;}
 const out=path.resolve(__dirname,process.argv.includes('--revision-four')?'../verification/kit-performance-v4':process.argv.includes('--revision-three')?'../verification/kit-performance-v3':process.argv.includes('--revision-two')?'../verification/kit-performance-v2':'../verification/kit-performance');fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:process.env.KIT_SOFTWARE==='1'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
 try{
  const record=process.argv.includes('--record');
  for(const view of process.argv.includes('--view')?[process.argv[process.argv.indexOf('--view')+1]]:process.argv.includes('--interaction-only')?['interaction']:process.argv.includes('--gait-only')?['walk']:process.argv.includes('--hall-only')?['hall']:process.argv.includes('--metrics')||process.argv.includes('--side-only')?['side']:['side','hall']){
   const context=await browser.newContext({viewport:{width:1200,height:820}});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000);
   await page.goto('http://127.0.0.1:4217/cycle-twelve/review/performance.html?view='+view);await page.waitForFunction(()=>window.kitReview);
   if(process.argv.includes('--offline')){
    const native=process.argv.includes('--native'),width=native?1671:960,height=native?941:540;const fps=24,duration=view==='side'?14:await page.evaluate(()=>kitReview.duration),beats=await page.evaluate(()=>kitReview.beats);
    const option=(name,fallback)=>process.argv.includes(name)?Number(process.argv[process.argv.indexOf(name)+1]):fallback;
    const from=option('--from',0),to=option('--to',duration),seconds=to-from,stem=from||to!==duration?`${view}-segment-${from}-${to}`:view+'-normal-speed',destination=path.join(out,stem+'.webm');
    const encoder=spawn(process.env.FFMPEG_EXE||'C:/Users/KenBR/AppData/Local/ms-playwright/ffmpeg-1011/ffmpeg-win64.exe',['-hide_banner','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','pipe:0','-c:v','libvpx','-deadline','realtime','-cpu-used','4','-b:v',native?'12000k':'5000k','-crf','6','-qmin','2','-qmax','16','-pix_fmt','yuv420p','-y',destination],{windowsHide:true});
    let encoderError='';encoder.stderr.on('data',x=>encoderError+=x);const finished=new Promise((resolve,reject)=>{encoder.on('error',reject);encoder.on('close',code=>code===0?resolve():reject(Error(encoderError||'Video encoder failed: '+code)));});
    await page.evaluate(({width,height})=>{kitReview.pause();kitReview.kit.resize(width,height);const hall=document.querySelector('.kit-hall');if(hall){hall.width=width;hall.height=height;}window.captureCanvas=document.createElement('canvas');captureCanvas.width=width;captureCanvas.height=height;},{width,height});
    const samples=view==='side'?[0,5.8,6.7,7.45,7.85,8.15,8.3,8.9,9.55,10,10.65,11.2,12.45,13.5]:[0,8.3,15,18.2,22,30,beats.arrivalEnd,beats.peekStart+1.5,beats.peekEnd,beats.returnStart+5,beats.centerStart+1,beats.studyStart,beats.appealStart];
    const saved=new Set();
    for(let i=0;i<Math.ceil(seconds*fps);i++){
     const t=from+i/fps;
     const jpg=await page.evaluate(({t,view})=>{kitReview.draw(t);const c=captureCanvas.getContext('2d');if(view==='hall'){c.drawImage(document.querySelector('.location-background'),0,0,captureCanvas.width,captureCanvas.height);c.drawImage(document.querySelector('.kit-hall'),0,0,captureCanvas.width,captureCanvas.height);}else c.drawImage(kitReview.kit.canvas,0,0,captureCanvas.width,captureCanvas.height);if(view==='overhead'){c.save();c.scale(captureCanvas.width/960,captureCanvas.height/540);c.fillStyle='#101820dd';c.fillRect(292,8,660,68);c.fillStyle='#fff';c.font='16px system-ui';c.fillText('OVERHEAD - '+t.toFixed(2)+' s - '+kitReview.kit.currentPose.phase,304,32);c.fillStyle='#ffb54a';c.fillText('Orange: facing',304,59);c.fillStyle='#55e6dc';c.fillText('Cyan: travel / route',454,59);c.fillStyle='#ff6688';c.fillText('Pink: feet - grid 0.5 m',639,59);for(const wall of kitReview.kit.occluders){if(wall.name==='hall-floor')continue;const p=wall.position.clone().project(kitReview.inspectionCamera),x=(p.x+1)*480,y=(1-p.y)*270;c.font='10px system-ui';c.fillStyle='#acd7f4';c.fillText(wall.name.replaceAll('-',' '),x-45,y-8);}c.restore();}return captureCanvas.toDataURL('image/jpeg',.99).split(',')[1];},{t,view});
     if(!encoder.stdin.write(Buffer.from(jpg,'base64')))await new Promise(resolve=>encoder.stdin.once('drain',resolve));
     for(const sample of samples)if(!saved.has(sample)&&Math.abs(t-sample)<=.5/fps){await page.screenshot({path:path.join(out,`${view}-${String(sample).replace('.','_')}.png`)});saved.add(sample);}
     if(i%(fps*5)===0)console.log(view,'rendered',t,'of',duration,'seconds');
    }
    encoder.stdin.end();await finished;
    const sourceHashes=Object.fromEntries(['kit-renderer.mjs','kit-performance.mjs','standing-motion.mjs','walking-performance.mjs','apprehension.mjs','recognition-space.mjs','walking-motion.json'].map(name=>[name,createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../public/cycle-twelve',name))).digest('hex')]));
    fs.writeFileSync(path.join(out,stem+'.json'),JSON.stringify({fps,width,height,duration:seconds,authoredStart:from,frames:Math.ceil(seconds*fps),sourceHashes,method:'Frame-accurate render at authored time; normal-speed 24 fps playback. Rendering wall time is not a performance benchmark.'},null,2));await context.close();console.log('Saved normal-speed',view,'recording');continue;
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
