const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
const [a,z,fresh='fresh2']=process.argv.slice(2);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const sessions=read(path.join(a,'sessions.json'));
const archived=read(path.join(a,'reasons6-provider.json'));
const all={};let last;
for(const rev of ['aa47c54a','b6e5bd35','3e85179c','44568221','8d5228cc','8d5228cc-'+fresh]){
 const data=read(path.join(z,rev+(rev.includes('-')?'':'-run')+'.json'));
 const rows={}; let sum=[];
 for(const [id,r] of Object.entries(data)){
   const s=sessions.find(b=>b.id===id), labels=new Map(s.books.map(b=>[b.title,b.grade]));
   const likes=s.signals.filter(v=>v.action==='like');
   const list=r.items.map(b=>b.title),top=list.slice(0,5);
   const grades=top.map(t=>labels.get(t)||'?').join('');
   const lost=s.books.filter(b=>b.grade==='S'&&!top.includes(b.title)).map(b=>[b.title,
    list.includes(b.title)?'below5':Object.hasOwn(r.scores,b.title)?'scored_unselected':r.raw.includes(b.title)?'raw_unscored':id[0]==='Y'?'check_export':'absent']);
   const reasons=r.items.filter(b=>likes.some(v=>b.reason.toLowerCase().includes(v.title.toLowerCase()))).length;
   assert(!r.missing.length);
   if(rev==='8d5228cc'&&archived[id]){
    assert.deepEqual(list,archived[id].trial.list);
    for(let [t,s] of Object.entries(archived[id].trial.scores))assert.equal(s[0],r.scores[t],t);
   }
   const prev=last?.[id]?.list||list;
   rows[id]={list,grades,lost,reasons,ms:Math.round(r.ms),raw:r.raw.length,scored:Object.keys(r.scores).length,
     queryCount:r.queries.length,changed:prev.join()!==list.join(),added:top.filter(t=>!prev.slice(0,5).includes(t)),out:prev.slice(0,5).filter(t=>!top.includes(t))};
   sum.push([list.length,reasons,grades.length,grades[0]==='S'?1:0,...['S','P','W','U','?'].map(c=>grades.split(c).length-1)]);
 }
 all[rev]=rows;
 console.log(rev,sum[0].map((_,i)=>sum.reduce((s,v)=>s+v[i],0)).join('/'),Object.keys(rows).filter(k=>rows[k].changed));
 last=rows;
}
fs.writeFileSync(path.join(z,'baseline.json'),JSON.stringify(all,null,2));
for(let [id,r] of Object.entries(all['8d5228cc']))console.log(id,r.grades,r.lost);
for(let [id,r] of Object.entries(last))console.log(id,r.list.slice(0,5).join('|'));
