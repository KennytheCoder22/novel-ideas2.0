'use strict';
const { fs,path,assert,local,convert,cards }=require('./load.cjs');
const {buildTasteProfile}=local('app/recommender-v2/tasteProfile.ts');
const {scoreCandidates}=local('app/recommender-v2/score.ts');
const panel=require('./panel.json'), manifest=require('./allocation.json'), cases=require('./sessions.json');
const source=fs.readFileSync(path.join(__dirname,'replay.cjs'),'utf8');
const block=source.slice(source.indexOf('const read='),source.indexOf('function direct('));
const fixture=new Function('fs','path','__dirname','process',block+'\nreturn fixture;')(fs,path,__dirname,process);
const dest=process.argv[2], draw=require(path.resolve(dest,'stability.json')),control=require(path.resolve(dest,'replay.json')).out;
const out={}, t=performance.now();
for(const [id,orders] of Object.entries(draw)){
  const {ageBand,band}=cases[id], deck=cards(band);
  const items=fixture(band).map(c=>({...c,themes:[]}));
  const saved=new Map();
  out[id]=orders.map((row,r)=>{
    const repeat={};
    for(const [k,inputs] of Object.entries(row)){
      const key=inputs.idx.join(',');
      if(!saved.has(key)){
        const signals=convert(inputs.idx.map(i=>({
          card:deck[panel[band][i]],direction:manifest[id].panel[i]==='+'?'like':'dislike'
        })));
        const profile=buildTasteProfile({ageBand,signals,localLibraryCurationTrusted:band==='Y'});
        saved.set(key,scoreCandidates(items,profile).slice(0,5).map(c=>+c.id));
      }
      repeat[k]=saved.get(key);
      if(r===0&&k==='shuffle')assert.deepEqual(repeat[k],control[id].current.order.slice(0,5));
    }
    return repeat;
  });
}
const ms=performance.now()-t;
fs.writeFileSync(path.join(dest,'repeat.json'),JSON.stringify({ms,out})+'\n',{flag:'wx'});
console.log('Matched',Object.keys(out).length,ms);
