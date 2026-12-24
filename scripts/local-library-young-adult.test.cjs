"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),Module=require("node:module"),ts=require("typescript");
require.extensions[".ts"]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,f);
const local=f=>require(path.resolve(__dirname,"..",f));
const {buildTasteProfile}=local("app/recommender-v2/tasteProfile.ts"),{buildSearchPlan}=local("app/recommender-v2/searchPlan.ts"),{normalizeSourceResults}=local("app/recommender-v2/normalize.ts"),{applyFinalStudentContentSafetyGate}=local("app/recommender-v2/studentContentSafety.ts");
let artifact;
const load=Module._load;
Module._load=function(req,...args){
 if(req.includes("localCollection/storage"))return{loadLocalCollectionRecommendationArtifact:async()=>artifact};
 if(req.includes("libraryAgeBandDesignationClient"))return{loadLibraryAgeBandDesignation:async(id)=>id==="yvhs"?"teens":"general"};
 if(req.includes("constants/runtimeConfig"))return{getRuntimeLibraryId:()=>"other"};
 return load.call(this,req,...args);
};
const {localLibrarySourceAdapter}=local("app/recommender-v2/sources/localLibrarySource.ts");
Module._load=load;
const rows=[
 ["Young Adult",undefined,undefined,"teens"],
 ["Young-Adult",undefined,undefined,"teens"],
 ["YOUNG  ADULT",undefined,undefined,"teens"],
 ["YA",undefined,"Young Adult Fiction","teens"],
 [undefined,"Young Adult",undefined,"teens"],
 [undefined,undefined,"Young Adult","teens"],
 ["Young Adult",undefined,"Adult Fiction","adult"],
 ["Young Adult / Adult",undefined,undefined,"adult"],
 ["Adult",undefined,"Young Adult","adult"],
 ["Young Adult",undefined,"New Adult","adult"],
 ["Young",undefined,"Adult","adult"],
 ["Young Adult","College",undefined,"adult"],
 ["Young Adult","Mature",undefined,"adult"],
 ["Young Adult; mature audiences only",undefined,undefined,"adult"],
 ["Young Adult","18+",undefined,"adult"],
 ["Young Adult",undefined,"Not suitable for minors","adult"],
 ["Adult",undefined,undefined,"adult"],
 ["Middle Grade",undefined,undefined,"preteens"],
 ["Children",undefined,undefined,"kids"],
 [undefined,undefined,"Fiction",undefined],
];
async function run(trusted=false){
 artifact={metadata:{libraryId:trusted?"yvhs":"other",sourceFormat:"marc21"},records:rows.map(([audience,readingLevel,shelvingLocation],i)=>({localId:String(i),title:"Catalog entry "+i,author:"Mock Creator",audience,readingLevel,shelvingLocation,copies:1}))};
 const profile=buildTasteProfile({ageBand:"teens",libraryId:trusted?"yvhs":"other",signals:[]}),plan=buildSearchPlan(profile,{localLibrary:true}).sourcePlans.find(x=>x.source==="localLibrary");
 const result=await localLibrarySourceAdapter.search({...plan,intents:[]},{profile,libraryId:trusted?"yvhs":"other"});
 return normalizeSourceResults([result]).map(c=>({...c,score:1,matchedSignals:[],rejectedReasons:[],scoreBreakdown:{}}));
}
test("actual adapter distinguishes Young Adult from explicit Adult and preserves other classifications",async()=>{
 const candidates=await run();assert.equal(candidates.length,rows.length);
 for(const c of candidates)assert.equal(c.maturityBand,rows[Number(c.sourceId)][3],JSON.stringify(rows[Number(c.sourceId)]));
});
test("Teen safety gate admits correctly classified YA but rejects conflicting Adult",async()=>{
 const candidates=await run(),gate=applyFinalStudentContentSafetyGate(candidates,"teens");
 const passed=new Set(gate.eligibleCandidates.map(c=>c.sourceId));
 for(const c of candidates)assert.equal(passed.has(c.sourceId),rows[Number(c.sourceId)][3]!=="adult",c.sourceId);
});
test("trusted YVHS curation remains independent of audience normalization",async()=>{
 const candidates=await run(true);
 assert.equal(candidates.length,rows.length);
 for(const c of candidates)assert.equal(c.maturityBand,rows[Number(c.sourceId)][3]);
 const gate=applyFinalStudentContentSafetyGate(candidates,"teens","yvhs");
 assert.equal(gate.diagnostics.curatedLibraryExemptCount,rows.length);
});
