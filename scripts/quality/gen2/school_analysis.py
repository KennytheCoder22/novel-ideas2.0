import json,sys,pathlib,statistics,collections,random
z=pathlib.Path(sys.argv[1])
def get(arm,seed='original'):return json.loads((z/f'school-{arm}-{seed}.json').read_text(encoding='utf8'))
all={}
def stat(rows):
 p=[r for s in rows for r in s['positives']]
 return dict(n=len(p),available=sum(r['available'] for r in p),pool=sum(r['source']>0 for r in p),scored=sum(r['scored']>0 for r in p),first=sum(r['final']==1 for r in p),top5=sum(0<r['final']<=5 for r in p),top10=sum(r['final']>0 for r in p),ms=round(statistics.median(r['ms'] for r in rows)))
for arm in ('base','subjects','description','source','score','both'):
 one,two=get(arm),get(arm,'alt-')
 assert list(one)==list(two)
 overlap=[len(set(v['list'][:5]) & set(two[k]['list'][:5])) for k,v in one.items()]
 changed=sum(v['list'][0]!=two[k]['list'][0] for k,v in one.items())
 all[arm]={'main':stat(list(one.values())),'other':stat(list(two.values())),'overlap5':sum(overlap),'changedFirst':changed,
           'byReader':{f'Y{i}':stat([v for k,v in one.items() if k.endswith(str(i))]) for i in range(1,5)}}
 print(arm,*all[arm]['main'].values(),all[arm]['other']['top5'],sum(overlap),changed)
(z/'school-analysis.json').write_text(json.dumps(all,indent=2))
# Mask a union for qualitative review. Grade once per reader and title.
school={r['title']:r for r in json.loads((z.parent/'school-private.json').read_text(encoding='utf8'))}
packet={}
for i in range(1,5):
 k=f'post386/Y{i}'
 titles=sorted({t for arm in all for t in get(arm)[k]['list'][:5]})
 random.Random(459+i).shuffle(titles)
 packet[k]=titles

(z/'school-packet.json').write_text(json.dumps(packet))
# Qualitative panel kept distinct from archive-positive recall.
grades=['PSWW WPPP SPPP PPPP PSWW PSPS PW','SPSS SSP P PUPP SSP P','SSUP PPSS PPPP','WSSS WPWP PPPW SWSP WSP S']
grades=[g.replace(' ','') for g in grades]
prior=readfile=lambda path:json.loads(path.read_text(encoding='utf8'))
original=prior(z.parent/'discovery-inputs.json')['sessions']
extra=prior(z/'baseline-marks.json')
marks=[]
for i,key in enumerate(packet):
 old=dict(original[key]['judgments']);old.update({t:g for id,t,g in extra if key.endswith('/'+id)})
 assert len(grades[i])==len(packet[key]),(key,len(grades[i]))
 for t,g in zip(packet[key],grades[i]):marks.append([key,t,old.get(t,g)])
(z/'school-review.json').write_text(json.dumps(marks,indent=2))
lookup={(k,t):g for k,t,g in marks}
for arm in all:
 d=get(arm)
 panel={k:''.join(lookup[k,t] for t in d[k]['list'][:5]) for k in packet}
 all[arm]['qualitative']=panel
 all[arm]['counts']=dict(collections.Counter(''.join(panel.values())))
 print(arm,all[arm]['counts'],*panel.values())
(z/'school-analysis.json').write_text(json.dumps(all,indent=2))
