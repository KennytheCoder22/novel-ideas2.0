"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),Module=require("node:module"),ts=require("typescript");
require.extensions[".ts"]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,f);
const local=f=>require(path.resolve(__dirname,"..",f));
const {readScopedLibraryAgeBandDesignation:read,LIBRARY_AGE_BAND_OPTIONS}=local("lib/libraryAgeBandDesignation.ts");
const {loadLibraryAgeBandDesignation}=local("lib/libraryAgeBandDesignationClient.ts");
const {adminConfigStorageKeyForScope}=local("constants/brandTheme.ts");
const {saveSharedLibraryConfig,loadSharedLibraryConfigPayload}=local("lib/librarySharing/storage.ts");
const {normalizeSourceResults}=local("app/recommender-v2/normalize.ts");
const {scoreCandidates,ageSuitabilityScore}=local("app/recommender-v2/score.ts");
const {selectRecommendations}=local("app/recommender-v2/select.ts");
const {applyFinalStudentContentSafetyGate}=local("app/recommender-v2/studentContentSafety.ts");
const {buildTasteProfile}=local("app/recommender-v2/tasteProfile.ts");
const {buildSearchPlan}=local("app/recommender-v2/searchPlan.ts");
const config=(id,designation)=>({library:{id,...(designation===undefined?{}:{ageBandDesignation:designation})},branding:{libraryId:id},admin:{pinEnabled:false}});
let artifact;
const load=Module._load;
Module._load=function(req,...args){
 if(req.includes("localCollection/storage"))return{loadLocalCollectionRecommendationArtifact:async()=>artifact};
 if(req.includes("constants/runtimeConfig"))return{getRuntimeLibraryId:()=>"yvhs"};
 return load.call(this,req,...args);
};
const {localLibrarySourceAdapter}=local("app/recommender-v2/sources/localLibrarySource.ts");
Module._load=load;
let remote=new Map(),saved=new Map(),httpStatus=200,routeReached=true;
global.window={location:{origin:"https://example.invalid",hostname:"example.invalid",protocol:"https:",pathname:"/library"},localStorage:{getItem:key=>saved.get(key)??null}};
global.fetch=async url=>({ok:httpStatus===200,status:httpStatus,headers:{get:k=>k==="x-library-config-route"?(routeReached?"reached":null):"application/json"},json:async()=>({config:remote.get(new URL(url).searchParams.get("libraryId"))||null})});
test("five options, conservative defaults and scoped YVHS migration",()=>{
 assert.deepEqual(LIBRARY_AGE_BAND_OPTIONS.map(o=>o.value),["general","kids","preteens","teens","adult"]);
 assert.equal(read(config("y"),"yvhs"),"teens");
 assert.equal(read(config("yvhs","general"),"yvhs"),"general");
 assert.equal(read(config("yvhs","bad"),"yvhs"),"general");
 assert.equal(read(config("other","teens"),"yvhs"),"general");
 assert.equal(read({library:{id:"yvhs"},branding:{libraryId:"other"}},"yvhs"),"general");
 assert.equal(read({library:{ageBandDesignation:"teens"}},"yvhs"),"general");
 assert.equal(read(config("default","teens"),"default"),"general");
});
test("real server filesystem persistence, independent libraries, YVHS migration and General override",async()=>{
 const cwd=process.cwd(),token=process.env.BLOB_READ_WRITE_TOKEN;
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"ni-designation-test-"));
 delete process.env.BLOB_READ_WRITE_TOKEN;
 try{
  process.chdir(temp);
  await saveSharedLibraryConfig("yvhs",config("y"));
  await saveSharedLibraryConfig("alpha",config("alpha","kids"));
  await saveSharedLibraryConfig("beta",config("beta","adult"));
  assert.equal((await loadSharedLibraryConfigPayload("yvhs")).library.ageBandDesignation,"teens");
  assert.equal((await loadSharedLibraryConfigPayload("alpha")).library.ageBandDesignation,"kids");
  assert.equal((await loadSharedLibraryConfigPayload("beta")).library.ageBandDesignation,"adult");
  await saveSharedLibraryConfig("yvhs",config("yvhs","general"));
  assert.equal((await loadSharedLibraryConfigPayload("yvhs")).library.ageBandDesignation,"general");
  await saveSharedLibraryConfig("alpha",config("beta","teens"));
  assert.equal((await loadSharedLibraryConfigPayload("alpha")).library.ageBandDesignation,"general");
  assert.equal((await loadSharedLibraryConfigPayload("beta")).library.ageBandDesignation,"adult");
 }finally{process.chdir(cwd);if(token!==undefined)process.env.BLOB_READ_WRITE_TOKEN=token;}
});
test("hosted config ignores stale local draft and failing/mismatched response; downloaded save is scoped",async()=>{
 remote.set("yvhs",config("yvhs","general"));saved.set(adminConfigStorageKeyForScope("yvhs"),JSON.stringify(config("yvhs","teens")));
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");
 remote.set("yvhs",config("yvhs","teens"));httpStatus=500;
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");httpStatus=200;
 remote.set("yvhs",config("other","teens"));
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");
 window.location.hostname="localhost";
 remote.set("yvhs",config("yvhs","general"));
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");
 httpStatus=500;
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");
 routeReached=false; httpStatus=404;
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"teens");
 assert.equal(await loadLibraryAgeBandDesignation("another"),"general");
 saved.delete(adminConfigStorageKeyForScope("yvhs"));
 saved.set("novelideas_admin_config_v2:y",JSON.stringify(config("y")));
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"teens");
 saved.set(adminConfigStorageKeyForScope("yvhs"),JSON.stringify(config("yvhs","general")));
 assert.equal(await loadLibraryAgeBandDesignation("yvhs"),"general");
 window.location.hostname="example.invalid";routeReached=true;httpStatus=200;saved.clear();remote.clear();
});
const baseRecord={localId:"a",title:"Cataloged Research on Censorship",author:"A. Author",description:"A discussion of censorship and pornography in public libraries.",audience:"Adult",readingLevel:"Adult",shelvingLocation:"Nonfiction",copies:1};
async function get({id="yvhs",artifactId=id,versionId,age="teens",designation="teens",profileId=id,records=[baseRecord],legacy=true,signals=[{action:"like",title:"Mock documentary",genres:["nonfiction"],format:"book"}]}={}){
 artifact={metadata:{libraryId:artifactId,sourceFormat:"marc21"},...(versionId===undefined?{}:{collectionVersion:{libraryId:versionId}}),records};
 remote.set(id==="y"?"yvhs":id,config(id,designation));
 const p=buildTasteProfile({libraryId:profileId,ageBand:age,localLibraryCurationTrusted:legacy,signals});
 const plan=buildSearchPlan(p,{localLibrary:true}).sourcePlans.find(x=>x.source==="localLibrary");
 const r=await localLibrarySourceAdapter.search({...plan,intents:[]},{profile:p,libraryId:id});
 return {p,candidates:scoreCandidates(normalizeSourceResults([r]),p),raw:r.rawItems};
}
test("verified designated records survive actual scoring and final selection for each band, metadata unchanged",async()=>{
 for(const band of ["kids","preteens","teens","adult"]){
  const record=band==="adult"?{...baseRecord,audience:"Children",readingLevel:"Children",description:"Juvenile fiction picture books"}:baseRecord;
  const {p,candidates,raw}=await get({id:"alpha",age:band,designation:band,records:[record],legacy:false});
  assert.equal(candidates.length,1);
  const c=candidates[0];
  assert.equal(c.raw.catalogAudience,record.audience);
  assert.equal(c.raw.catalogReadingLevel,record.readingLevel);
  assert.equal(c.raw.description,record.description);
  assert.equal(c.maturityBand,band==="adult"?"kids":"adult");
  assert.ok(ageSuitabilityScore(c,p)>=0);
  const r=selectRecommendations([{...c,score:10}],p,5);
  assert.equal(r.selected.length,1,JSON.stringify(r.rejectedReasons));
  assert.equal(r.rejectedReasons.studentContentSafety.curatedLibraryExemptCount,1);
 }
});
test("scope mismatch is rejected; other band, General, legacy boolean and unmarked flags retain safeguards",async()=>{
 for(const args of [{id:"other",designation:"general"},{designation:"general"},{age:"preteens"},{profileId:"other"},{profileId:"default"},{designation:"adult"}]){
  const {p,candidates}=await get(args);
  assert.equal(candidates.length,1);
  const r=applyFinalStudentContentSafetyGate(candidates,p.ageBand,p.libraryId);
  assert.equal(r.diagnostics.rejectedCount,1,JSON.stringify(args));
  assert.equal(r.diagnostics.curatedLibraryExemptCount,0);
  assert.equal(selectRecommendations(candidates.map(c=>({...c,score:10,rejectedReasons:[]})),p,5).selected.length,0,JSON.stringify(args));
 }
 for(const artifactId of ["other",""]){
  assert.equal((await get({artifactId})).candidates.length,0);
 }
 assert.equal((await get({versionId:"other"})).candidates.length,0);
 const {candidates}=await get({id:"y",artifactId:"yvhs"});
 const c=candidates[0];
 for(const [candidate,age,scope] of [
  [{...c,raw:{...c.raw,curated:true}},"teens","yvhs"],
  [{...c,source:"openLibrary"},"teens","yvhs"],
  [{...c,source:"googleBooks"},"teens","yvhs"],
  [{...c,sourceId:"different"},"teens","yvhs"],
  [{...c,title:"Different title"},"teens","yvhs"],
  [c,"teens",true],[c,"teens","other"],[c,"kids","yvhs"]
 ])assert.equal(applyFinalStudentContentSafetyGate([{...candidate,rejectedReasons:[]}],age,scope).diagnostics.rejectedCount,1);
});
test("a stale runtime library id and legacy flag cannot grant exemption without explicit session scope",async()=>{
 artifact={metadata:{libraryId:"yvhs",sourceFormat:"marc21"},records:[baseRecord]};
 remote.set("yvhs",config("yvhs","teens"));
 const p=buildTasteProfile({ageBand:"teens",localLibraryCurationTrusted:true,signals:[]});
 const plan=buildSearchPlan(p,{localLibrary:true}).sourcePlans.find(x=>x.source==="localLibrary");
 const r=await localLibrarySourceAdapter.search({...plan,intents:[]},{profile:p});
 const scored=scoreCandidates(normalizeSourceResults([r]),p);
 assert.equal(scored.length,1);
 assert.equal(selectRecommendations(scored,p,5).selected.length,0);
});
test("mixed provider selection retains external safeguards and genuine relevance ordering",async()=>{
 const {p,candidates}=await get({signals:[{action:"like",title:"Space journey",genres:["fiction","science fiction"],themes:["space exploration"],format:"book"}],records:[
  {...baseRecord,title:"Space Journey of Discovery",description:"Science fiction adventure and space exploration",shelvingLocation:"Fiction",localPlacement:"Science fiction"},
  {...baseRecord,localId:"b",title:"Unrelated Romance",description:"A contemporary romance about a wedding",shelvingLocation:"Fiction"}
 ]});
 assert.equal(candidates.length,2);
 const a=candidates.find(c=>c.sourceId==="a"),b=candidates.find(c=>c.sourceId==="b");
 assert.ok(a.score>b.score,JSON.stringify(candidates.map(c=>[c.title,c.score])));
 const external={...a,source:"googleBooks",sourceId:"external",score:999,rejectedReasons:[]};
 const openLibrary={...a,source:"openLibrary",sourceId:"external-ol",score:998,rejectedReasons:[]};
 // Conflicting external metadata for the exact same title must not reject the scoped local record.
 const r=selectRecommendations([external,openLibrary,a,b],p,5);
 assert.equal(r.selected[0].sourceId,"a");
 assert.ok(r.selected.every(c=>c.source==="localLibrary"));
 assert.equal(r.rejectedReasons.studentContentSafety.rejectedCount,2);
});
test("admin selector is wired to existing Save/Discard config schema, not deck toggles",()=>{
 const s=fs.readFileSync(path.resolve(__dirname,"../app/app_admin-web.tsx"),"utf8");
 assert.match(s,/Library Age-Band Designation/);
 assert.match(s,/setPath\(\["library", "ageBandDesignation"\], option.value\)/);
 assert.match(s,/saveSharedLibraryConfigWithDiagnostics\(nextLibraryId, next/);
 assert.match(s,/localStorage.setItem\(targetDraftStorageKey, serializedNext\)/);
 const screen=fs.readFileSync(path.resolve(__dirname,"../screens/SwipeDeckScreen.tsx"),"utf8");
 assert.doesNotMatch(screen,/localLibraryCurationTrusted:/);
 assert.equal((screen.match(/libraryId: props.libraryId,/g)||[]).length,3);
});
