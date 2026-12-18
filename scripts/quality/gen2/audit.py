"""Read-only, no network. Check locked input hashes and recalculate selected endpoints."""
from pathlib import Path
import hashlib,json,csv
d=Path(__file__).resolve().parent
a=d/'astra'
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
lock=read(a/'lock.json')
for key,want in lock.items():
 p=(d if key.startswith('grades/') else a)/key
 assert hashlib.sha256(p.read_bytes().replace(b'\r\n',b'\n')).hexdigest()==want,key
print(len(lock),'locked artifacts match')
marks={k:g for band in 'KPTAY' for k,g in [l.split('|') for l in (d/'grades'/(band+'.grades')).read_text(encoding='utf8').splitlines() if l]}
assert len(marks)==120 and all(len(g)==32 for g in marks.values())
for name in ['results','corrected']:
 rows=list(csv.DictReader((a/name/'readers.csv').read_text().splitlines()))
 by={}
 for method in ('current','ridge','gate'):
  r=[i for i in rows if i['method']==method and i['fold']=='final']
  assert len(set(i['id'] for i in r))==len(r)==60
  m={i['id']:''.join(marks[i['id']][int(j)-1] for j in i['positions'].split()) for i in r}
  assert all(m[i['id']]==i['grades'] for i in r)
  by[method]=m
  v=list(m.values())
  counts=[sum(i[:j].count('S') for i in v) for j in (1,3,5)]+[sum('S'in i for i in v),sum(i.count('S')>=2 for i in v),sum(i.count('W') for i in v),sum(map(len,v)),v.count('')]
  print(name,method,counts)
  out=next(i for i in csv.DictReader((a/name/'outcomes.csv').read_text().splitlines()) if i['group']=='final' and i['method']==method)
  assert counts==[int(out[k]) for k in 's1 s3 s5 covered multi weak slots empty'.split()]
 print('lost coverage',[k for k,g in by['current'].items() if 'S'in g and 'S'not in by['ridge'][k]])
assert len(read(d/'keyword-review.json'))==190
for k,v in read(d/'fresh.json')['guards'].items():
 assert v['count']==sum(map(len,v['panel'].values()))
 assert v['rescued']==sum(1 for r in v['panel'].values() for _,_,code in r if not code.startswith('selected_clean'))
print('Historical label count and Teen recovery totals checked')
