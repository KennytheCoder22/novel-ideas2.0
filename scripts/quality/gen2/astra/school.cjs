// Run in a fresh Node process per condition. No analytics, artifact writes or network.
'use strict';
const [inventory,destination,condition='base',seed='first',privateDestination] = process.argv.slice(2);
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict'), ts=require('typescript');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const disable=()=>{ throw Error('offline only') };
global.fetch=disable;
require('node:net').Socket.prototype.connect=disable;
require('node:dgram').Socket.prototype.send=disable;
assert(['base','source','score','both','subjects','description'].includes(condition));
const school=read(inventory), data=read(path.join(__dirname,'sessions.json'));
const meta=new Map(school.map(r=>[r.localId,r]));
assert.equal(meta.size,school.length);
const strip=s=>s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const workTitle=s=>strip(s.split(/\s*[:/]/)[0]);
const identities=fs.readFileSync(path.join(__dirname,'Y.shelf'),'utf8').trim().split('\n').map(s=>s.trim().split('|'));
const toFixture=new Map();
const editionCounts=identities.map(([title,author],i)=>{
  const surname=strip(author.split(' ').at(-1));
  const rows=school.filter(r=>workTitle(r.title)===strip(title)
    && strip(r.author.replace(/tolkein/ig,'Tolkien')).includes(surname));
  assert(rows.length,'No authority match for '+title);
  for (const row of rows) {
    assert(!toFixture.has(row.localId) && row.callNumber && row.shelvingLocation);
    toFixture.set(row.localId,i);
  }
  return rows.length;
});
if(condition==='base') console.log('matched', editionCounts.length,'works across',toFixture.size,'records');
const facets=r=>[...(r?.subjects||[]),...(r?.genres||[])].join(' ');
global.studyMeta=id=>facets(meta.get(id));
const inject=(s,key,v)=>{assert(s.includes(key));return s.replace(key,key+'\n    '+v)};
require.extensions['.ts']=(m,file)=>{
 let s=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 if(file.endsWith('localLibrarySource.ts')&&['source','both','subjects','description'].includes(condition)){
   s=inject(s,'record.callNumber,',[(condition!=='description'?'...(record.subjects||[]), ...(record.genres||[]),':''),(condition!=='subjects'?'record.description,':'')].join(' '));
 }
 if(file.endsWith('score.ts')&&['score','both'].includes(condition)){
   s=inject(s,'function localLibraryTasteText(candidate: NormalizedCandidate): string {\n  return [','candidate.displayDescription, global.studyMeta(candidate.sourceId),');
 }
 m._compile(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
};
const load=f=>require(path.resolve(f)),storage=load('lib/localCollection/storage.ts');
const {sourceAdapters}=load('app/recommender-v2/sources/index.ts');
const {runRecommenderV2}=load('app/recommender-v2/engine.ts');
const scoring=load('app/recommender-v2/score.ts'),orig=scoring.scoreCandidates;
storage.loadLocalCollectionRecommendationArtifact=async id=>{assert.equal(id,'yvhs');return {records:structuredClone(school),metadata:{sourceFormat:'marc21'}}};
const source=sourceAdapters.localLibrary;
const out={}, privateLists={};
function positions(rows) {
  const positions = identities.map(()=>0);
  for(const [i,r] of rows.entries()) {
    assert(meta.has(r.sourceId));
    const f=toFixture.get(r.sourceId);
    if(f!==undefined&&!positions[f]) positions[f]=i+1;
  }
  return positions;
}
(async()=>{
 for(const [id,v] of Object.entries(data)){
   if(v.band!=='Y')continue;
   let pool=[],ranks=[],sourceCount=0,scoreCount=0;
   sourceAdapters.localLibrary={...source,search:async(...args)=>{const r=await source.search(...args);pool=r.rawItems;sourceCount++;return r}};
   scoring.scoreCandidates=(cs,p)=>{const results=orig(cs,p);ranks=results;scoreCount++;return results};
   const t=performance.now();
   const res=await runRecommenderV2({signals:v.votes,ageBand:'teens',deckKey:'ms_hs',requestId:id,
     diversitySeed:seed==='first'?id:seed+id,limit:10,libraryId:'yvhs',localLibraryCurationTrusted:true,
     enabledSources:{localLibrary:true,googleBooks:false,openLibrary:false,mock:false,kitsu:false,comicVine:false,nyt:false}});
   const ms=performance.now()-t;
   assert(res.items.every(r=>r.shelvingLocation&&r.callNumber&&meta.has(r.sourceId)));
   assert.equal(sourceCount,1);
   assert(scoreCount>0);
   const selected=res.items.map(r=>r.sourceId);
   assert(selected.every(r=>ranks.some(c=>c.sourceId===r)));
   privateLists[id]=selected;
   out[id]={ms,scoreCount,source:positions(pool),scored:positions(ranks),selected:positions(res.items),
      returned:res.items.length,sourceSize:pool.length,scoredSize:ranks.length};
 }
 const report={condition,seed,editionCounts,sessions:out};
 fs.writeFileSync(path.join(destination,'school-'+condition+'-'+seed+'.json'),JSON.stringify(report)+'\n',{flag:'wx'});
 if(privateDestination)fs.writeFileSync(path.join(privateDestination,'new-'+condition+'-'+seed+'.json'),JSON.stringify(privateLists),{flag:'wx'});
 console.log(condition,seed,Object.keys(out).length);
})().catch(e=>{console.error(e);process.exitCode=1})
