import json,sys,statistics,pathlib,collections,csv
a,z=map(pathlib.Path,sys.argv[1:3])
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
data=read(a/'discovery-inputs.json')['sessions']
labels={(k,t):g for k,s in data.items() for t,g in s['judgments']}
for f in ['semantic','wide','refill']:
 for keys,t,g,why in read(pathlib.Path('scripts/quality')/(f+'-grades.json')):
  for k in keys.split():
   assert (k,t) not in labels
   labels[k,t]=g
missing=read(z/'keyword-review.json')
assert len(missing)==190
for k,t,g in missing:
 assert (k,t) not in labels
 labels[k,t]=g
for k,t,g in read(z/'other-review.json'):
 assert (k,t) not in labels
 labels[k,t]=g
def summarize(m):
 g=[''.join(labels.get((k,t),'?') for t in v[:5]) for k,v in m.items()]
 full=''.join(g)
 return dict(n=len(m),books=sum(map(len,m.values())),slots=len(full),s1=sum(v.startswith('S') for v in g),s3=sum(v[:3].count('S') for v in g),s5=full.count('S'),w=full.count('W'),p=full.count('P'),u=full.count('U'),unknown=full.count('?'),covered=sum('S'in v for v in g),multiple=sum(v.count('S')>=2 for v in g))
summary={}
compare={}
for file in ['expansion-keyword','expansion-semantic','wide-keyword','wide-semantic','refill-2']:
 d=read(a/(file+'.json'))['study']
 for arm in ['before','filled','after']:
  m={k:v[arm]['list'] for k,v in d.items()}
  key=file+'/'+arm
  summary[key]=summarize(m)
  compare[key]=m
  print(key,*summary[key].values())
for f in ['wide-semantic','refill-2']:
 for group in 'KPTAY':
  summary[f+'/'+group]=summarize({k:v for k,v in compare[f+'/filled'].items() if k.split('/')[1][0]==group})
def dump(n,o):(z/n).write_text(json.dumps(o,indent=2),encoding='utf8')
dump('reconciled.json',summary)
controls=read(z/'baseline.json')
bnew=read(z/'bnew.json')
extra='SSPPWSPWW'+'SPPPSPPPPSP'+'WPWWPPWP'+'SPWPP'+'SPWWS'+'PPPSP'+'SSWSS'+'PPUUU'+'WSWPP'+'PPPPPS'
assert len(extra)==len(bnew),(len(extra),len(bnew))
for i,(id,t,_,_) in enumerate(bnew):
 k='post386/'+id
 if (k,t) not in labels:labels[k,t]=extra[i]
dump('baseline-marks.json',[[id,t,labels['post386/'+id,t]] for id,t,*_ in bnew])
matched={}
for rev,entries in controls.items():
 m={'post386/'+k:r['list'] for k,r in entries.items()}
 stats=summarize(m)
 stats['exactLikeMentions']=sum(r['reasons'] for r in entries.values())
 stats['grades']={id:''.join(labels['post386/'+id,t] for t in r['list'][:5]) for id,r in entries.items()}
 stats['medTimeMs']=statistics.median(r['ms'] for r in entries.values())
 stats['fallback']=sum('specific match' in i['reason'] for r in read(z/(rev+('.json' if '-' in rev else '-run.json'))).values() for i in r['items'])
 matched[rev]=stats
 print(rev,stats)
dump('engine-review.json',matched)
