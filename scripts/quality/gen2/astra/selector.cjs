// Replay actual selectTwentyQCard on a constrained panel. No persisted mood or feedback.
'use strict';
const { fs,path,assert,local,cards,bands,cardCategoryFromTags }=require('./load.cjs');
const ts=require('typescript');
const {createHash}=require('node:crypto');
const panel=require('./panel.json');
const allocation=require('./allocation.json');
const text=fs.readFileSync('screens/SwipeDeckScreen.tsx','utf8');
const bindings={
  cardCategoryFromTags,
  ...local('screens/swipe/adaptiveCardQueue.ts'),
  ...local('screens/swipe/k2DiscoveryQueue.ts'),
  ...local('screens/swipe/teenRecognitionQueue.ts'),
  ...local('screens/swipe/preteenBasketballQueue.ts'),
  ...local('screens/recommenders/recommenderProfiles.ts'),
  ...local('screens/recommenders/taste/tasteProfileBuilder.ts')
};
const part=(first,last)=>{
  const i=text.indexOf(first),j=text.indexOf(last,i);
  assert(i>=0 && j>i);
  return text.slice(i,j);
};
const source=[
  text.match(/const MAX_SINGLE_CARD_DIRECT_TRAIT_WEIGHT = [\d.]+;/)[0],
  part('function addTags(', 'function docId('),
  part('function numberOrZero(', 'function cardTagCounts('),
  part('function directTraitsFromCard(', 'function swipeSignalFromCard('),
  part('function axisValue(', 'export default function SwipeDeckScreen(')
].join('\n');
const js=ts.transpileModule(source,{ compilerOptions:{target:ts.ScriptTarget.ES2020} }).outputText;
const api=new Function(...Object.keys(bindings),js+'\nreturn {addTags,expandTeenCompanionTags,tasteVectorFromAxes,weightedDirectTraitsHistory,buildTwentyQObjectives,evaluateTwentyQObjective,selectTwentyQCard};')(...Object.values(bindings));
const hash=s=>createHash('sha256').update(s).digest('hex');
const simulate=(id,round)=>{
  const b=id[0], deckKey=bands[b][1], deck=cards(b);
  const choices=panel[b].map(i=>deck[i]);
  const ordered=choices.map((_,i)=>i).sort((i,j)=>{
    const key=n=>hash('unfamiliar-1/18-dec/presentation/'+round+'/'+id+'/'+n);
    return key(i).localeCompare(key(j));
  });
  const remaining=ordered.map(i=>choices[i]);
  const history=[], shown=[], objectives=api.buildTwentyQObjectives(deckKey);
  let signals={},count=0,t=0;
  const nativeRandom=Math.random;
  Math.random=()=>parseInt(hash(id+'/selector/'+round+'/'+(++t)).slice(0,8),16)/4294967296;
  try {
    while(count<8){
      assert(remaining.length);
      const profile=bindings.buildTasteProfile({tagCounts:signals,directTraits:api.weightedDirectTraitsHistory(history),feedback:[],itemTraitsById:{}});
      const objective=objectives.map(o=>api.evaluateTwentyQObjective(o,api.tasteVectorFromAxes(profile.axes))).find(o=>!o.resolved)||null;
      const next=api.selectTwentyQCard({deckKey,cards:remaining,tagCounts:signals,
          recentCardKeys:history.slice(-4).map(e=>bindings.cardIdentityKey(e.card)),
          recentCards:history.slice(-8).map(e=>e.card),swipeHistory:history,objective});
      const i=choices.indexOf(next);
      assert(i>=0 && !shown.includes(i));
      if (!shown.length) assert.equal(i,ordered[0]);
      const sign=allocation[id].panel[i];
      const direction=sign==='+'?'like':sign==='-'?'dislike':'skip';
      if(sign!=='.'){
        count++;
        const tags=next.tags ? api.expandTeenCompanionTags(deckKey,next.tags):next.genre?['genre:'+next.genre]:[];
        signals=api.addTags(signals,tags,sign==='+'?1:-1);
      }
      history.push({card:next,direction});
      shown.push(i);
      remaining.splice(remaining.indexOf(next),1);
    }
    return shown;
  } finally { Math.random=nativeRandom; }
};
const reps=Number(process.argv[3]||16);
const t=performance.now();
const out={};
for(const id of Object.keys(allocation)) out[id]=Array.from({length:reps},(_,r)=>simulate(id,r));
const ms=performance.now()-t;
fs.writeFileSync(path.join(process.argv[2],'selector.json'),JSON.stringify({ms,out})+'\n',{flag:'wx'});
console.log(reps,Object.keys(out).length,ms);
