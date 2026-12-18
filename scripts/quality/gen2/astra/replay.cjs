// Comparisons on a known 32-book shelf, plus a hypothetical offline Google response.
'use strict';
const { fs, path, assert, local }=require('./load.cjs');
const { buildTasteProfile }=local('app/recommender-v2/tasteProfile.ts');
const scoring=local('app/recommender-v2/score.ts');
const { sourceAdapters }=local('app/recommender-v2/sources/index.ts');
const { runRecommenderV2 }=local('app/recommender-v2/engine.ts');
const { scoreCandidates }=scoring;
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^\uFEFF/,'').trim();
const table=name=>read(name).split(/\r?\n/).map(s=>s.trim().split('|'));
const audienceFixture = process.argv[3] === "audience";
const cohort = { K:"Picture Books", P:"Middle Grade", T:"Young Adult", A:"Adult" };
const out={}, simulated={}, fixtures={};
const cases=JSON.parse(read('sessions.json'));
const genres={scifi:'Science fiction',ordinary:'Realistic fiction',history:'Historical',sport:'Sports',animal:'Animals'};
function fixture(b) {
  const row=table(b+'.books');
  return table(b+'.shelf').map(([title,author],id)=>{
    const [topics,tags,description]=row[id];
    return {id:String(id),title,description,creators:[author],source:b==='Y'?'localLibrary':'googleBooks',
      genres:topics.split(' ').map(t=>genres[t]||t),themes:tags.split(' '),tones:[],characterDynamics:[],formats:[],
      diagnostics:{},raw:{}};
  });
}
function direct(v,items) {
  const t=performance.now();
  const profile=buildTasteProfile({ageBand:v.ageBand, signals:v.votes, localLibraryCurationTrusted:v.band==='Y'});
  const ranked=scoreCandidates(items,profile);
  const ms=performance.now()-t;
  assert.equal(ranked.length,32);
  return {order:ranked.map(c=>+c.id),ms,story:ranked.filter(c=>c.diagnostics?.storyMatch).length,
    positive:ranked.filter(c=>c.diagnostics?.positiveTasteScore>0).length};
}
async function emulate(id,v,fixture) {
  const original=sourceAdapters.googleBooks, noFetch=global.fetch;
  let offered=[], admitted=[], ranked=[], queries=[], calls=0;
  const lookup=new Map(fixture.map(c=>[c.title,+c.id]));
  const normalized=s=>{assert(lookup.has(s),s);return lookup.get(s)};
  const records=fixture.map(c=>({
    id:'fixture'+c.id,volumeInfo:{title:c.title,authors:c.creators,description:c.description,
      categories:audienceFixture?[...c.genres,cohort[v.band]]:c.genres,language:'en'}
  }));
  // Fixed order not conditioned on the taste or search query. Never invent an author,
  // publisher, ISBN or availability. Return only the remainder on each subsequent request.
  global.fetch=async url=>{
    const u=new URL(url);
    assert(u.hostname.endsWith('googleapis.com'));
    const cap=Number(u.searchParams.get('maxResults')||24);
    const items=records.splice(0,cap);
    offered.push(...items.map(r=>normalized(r.volumeInfo.title)));
    queries.push(u.searchParams.get('q'));
    return Response.json({kind:'books#volumes',items,totalItems:items.length});
  };
  sourceAdapters.googleBooks={...original,search:async(...args)=>{
    const response=await original.search(...args);
    admitted.push(...response.rawItems.map(c=>normalized(c.title)));
    return response;
  }};
  scoring.scoreCandidates=(cs,p)=>{
    const results=scoreCandidates(cs,p);
    ranked=results.map(c=>normalized(c.title));
    calls++;
    return results;
  };
  try {
    const start=performance.now();
    const result=await runRecommenderV2({signals:v.votes,ageBand:v.ageBand,deckKey:v.deckKey,requestId:id,
      diversitySeed:id,limit:10,enabledSources:{localLibrary:false,googleBooks:true,openLibrary:false,
        mock:false,kitsu:false,comicVine:false,nyt:false}});
    const ms=performance.now()-start;
    const final=result.items.map(c=>normalized(c.title));
    assert(final.every(x=>ranked.includes(x)));
    assert(ranked.every(x=>admitted.includes(x)));
    assert(admitted.every(x=>offered.includes(x)));
    return {offered,admitted,ranked,final,queries,calls,ms};
  } finally {
    scoring.scoreCandidates=scoreCandidates;
    sourceAdapters.googleBooks=original;
    global.fetch=noFetch;
  }
}
(async()=>{
  const start=performance.now();
  for(const [id,v] of Object.entries(cases)) {
    const band=v.band;
    const rich=fixtures[band]??(fixtures[band]=fixture(band));
    const modest=rich.map(c=>({...c,themes:[]}));
    const bare=modest.map(c=>({...c,genres:[]}));
    const sparse=modest.map(c=>({...c,description:''}));
    const current=direct(v,modest);
    const noSkips=direct({...v,votes:v.votes.filter(c=>c.action!=='skip')},modest);
    assert.deepEqual(current.order,noSkips.order);
    out[id]={current, sparse:direct(v,sparse), bare:direct(v,bare), enriched:direct(v,rich)};
    if (band!=='Y') simulated[id]=await emulate(id,v,modest);
  }
  assert.equal(Object.keys(out).length,120);
  const result=audienceFixture?{simulated}:{out,simulated};
  fs.writeFileSync(path.join(process.argv[2],audienceFixture?'audience.json':'replay.json'),JSON.stringify(result)+'\n',{flag:'wx'});
  console.log('Done',Object.keys(out).length,Object.keys(simulated).length,(performance.now()-start).toFixed(0),'ms');
})().catch(e=>{console.error(e);process.exitCode=1});
