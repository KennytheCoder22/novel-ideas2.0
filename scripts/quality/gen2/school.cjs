// Controlled, local-only counterfactuals in memory. No UI, storage writes or network.
const [a,z,arm,seed='original']=process.argv.slice(2);
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),ts=require('typescript');
const read=f=>JSON.parse(fs.readFileSync(path.join(a,f),'utf8').replace(/^\uFEFF/,''));
const disable=()=>{throw Error('offline only')};
global.fetch=disable;require('net').Socket.prototype.connect=disable;require('dgram').Socket.prototype.send=disable;
const school=read('school-private.json'), data=read('discovery-inputs.json');
const meta=new Map(school.map(r=>[r.localId,r]));
const signal=r=>[...(r?.subjects||[]),...(r?.genres||[])].join(' ');
global.studyMeta=id=>signal(meta.get(id));
const inject=(s,key,v)=>{assert(s.includes(key));return s.replace(key,key+'\n    '+v)};
require.extensions['.ts']=(m,file)=>{
 let s=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 if(file.endsWith('localLibrarySource.ts')&&['source','both','subjects','description'].includes(arm)){
   s=inject(s,'record.callNumber,',[(arm!=='description'?'...(record.subjects||[]), ...(record.genres||[]),':''),(arm!=='subjects'?'record.description,':'')].join(' '));
 }
 if(file.endsWith('score.ts')&&['score','both'].includes(arm)){
   s=inject(s,'function localLibraryTasteText(candidate: NormalizedCandidate): string {\n  return [','candidate.displayDescription, global.studyMeta(candidate.sourceId),');
 }
 m._compile(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
};
const load=f=>require(path.resolve(f)), storage=load('lib/localCollection/storage.ts');
const {sourceAdapters}=load('app/recommender-v2/sources/index.ts');
const {runRecommenderV2}=load('app/recommender-v2/engine.ts');
const scoring=load('app/recommender-v2/score.ts'),orig=scoring.scoreCandidates;
storage.loadLocalCollectionRecommendationArtifact=async id=>{assert.equal(id,'yvhs');return {records:structuredClone(school),metadata:{sourceFormat:'marc21'}}};
const source=sourceAdapters.localLibrary;
const out={};
(async()=>{
 for(const [k,v] of Object.entries(data.sessions)){
   if(v.band!=='YVHS Teens')continue;
   const id=k.split('/')[1];let pool=[],ranks=[];
   sourceAdapters.localLibrary={...source,search:async(...args)=>{let r=await source.search(...args);pool=r.rawItems.map(t=>t.title);return r}};
   scoring.scoreCandidates=(cs,p)=>{const results=orig(cs,p);ranks=results.map(c=>c.title);
     if(['score','both'].includes(arm))assert(cs.every(c=>meta.has(c.sourceId)));
     return results};
   const t=performance.now();
   const res=await runRecommenderV2({signals:v.votes,ageBand:'teens',deckKey:'ms_hs',requestId:id,
     diversitySeed:seed==='original'?id:seed+id,limit:10,libraryId:'yvhs',localLibraryCurationTrusted:true,
     enabledSources:{localLibrary:true,googleBooks:false,openLibrary:false,mock:false,kitsu:false,comicVine:false,nyt:false}});
   const ms=performance.now()-t;
   assert(res.items.every(r=>r.shelvingLocation&&r.callNumber&&meta.has(r.sourceId)));
   const list=res.items.map(r=>r.title);
   if(arm==='base'&&seed==='original'&&k.startsWith('post386'))assert.deepEqual(list,JSON.parse(fs.readFileSync(path.join(z,'8d5228cc-run.json'),'utf8'))[id].items.map(r=>r.title));
   const positives=v.judgments.filter(x=>x[1]==='S').map(([title])=>({title,available:school.some(r=>r.title===title),
    source:pool.indexOf(title)+1,scored:ranks.indexOf(title)+1,final:list.indexOf(title)+1}));
   out[k]={ms,positives,list,sourceSize:pool.length,scoredSize:ranks.length};
 }
 fs.writeFileSync(path.join(z,'school-'+arm+'-'+seed+'.json'),JSON.stringify(out,null,2),{flag:'wx'});
 console.log(arm,seed,Object.keys(out).length);
})().catch(e=>{console.error(e);process.exitCode=1})
