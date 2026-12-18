"""Make inputs before offline replay. Summarize captured outputs afterwards."""
import sys,json,hashlib,collections
from pathlib import Path
z=Path(sys.argv[1])
def get(name):return json.loads((z/(name+'.json')).read_text(encoding='utf-8-sig'))
def out(name,data):(z/(name+'.json')).write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf8')
sessions=get('astra/sessions')
# Exploratory coding, not blinded. Protect the order against provider drift.
labels=dict(A02='WWWWW',A04='',K01='',K03='',P01='SUWPS',P02='SPPPS',T01='PPPWU',T02='WWSWW',A19='PPW',K13='WPPWW',P05='WWWWW',T11='UWUPU')
if sys.argv[2]=='prepare':
 for name,ids in [('newPublic',labels),('allTeen',[k for k in sessions if k.startswith('T')])]:
  out(name,[dict(id=k,signals=sessions[k]['votes']) for k in ids])
 sys.exit()
frozen=(z/'open.json').read_bytes()
report=dict(sha256=hashlib.sha256(frozen).hexdigest(),queries=len(get('open')),new={},guards={})
for k,v in get('8d5228cc-new2').items():
 assert not v['missing'] and len(v['items'][:5])==len(labels[k])
 report['new'][k]=dict(queries=v['queries'],scored=len(v['scores']),titles=[[b['title'],b['author'],g] for b,g in zip(v['items'],labels[k])])
for policy in ('stock','audience','none'):
 d=get('8d5228cc-safeguard-'+policy)
 assert len(d)==24 and not any(v['missing'] for v in d.values())
 items=[b for v in d.values() for b in v['items']]
 report['guards'][policy]=dict(count=len(items),empty=[k for k,v in d.items() if not v['items']],rescued=sum(v['rescueCount'] for v in d.values()),reasons=collections.Counter(b['reasonCode'] for b in items),panel={k:[[b['title'],b['author'],b['reasonCode']] for b in v['items']] for k,v in d.items()})
ref=Path(__file__).with_name('fresh.json')
if ref.exists():
 assert json.loads(ref.read_text(encoding='utf8'))==json.loads(json.dumps(report)), 'Review changed candidates before grading'
out('fresh',report)
print(collections.Counter(''.join(labels.values())),[(k,d['count'],d['rescued']) for k,d in report['guards'].items()])
