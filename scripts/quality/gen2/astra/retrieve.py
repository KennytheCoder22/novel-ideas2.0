"""Separate retrieval from judgments. Full public/school descriptions stay out of outputs."""
from collections import Counter
import gc
import hashlib
from pathlib import Path
import re
import sys
import time
from cases import ROOT, read, save, lines
sys.path.insert(0, str(Path.cwd()/'scripts'/'quality'))
from discovery import Index, identity, normalize, evidence

NAMES={'K':'K–2','P':'Pre-Teens','T':'Teens','A':'Adults','Y':'YVHS Teens'}

def materials(b,a):
    shelf=[r.split('|') for r in lines(b+'.shelf')]
    books=[r.split('|') for r in lines(b+'.books')]
    neutral=[dict(band=b,title=title,synopsis=description) for (title,_),(_,_,description) in zip(shelf,books)]
    yield 'fixed',neutral
    if not a:return
    if b!='Y':
        db=read(a/'discovery-inputs.json')
        other=[dict(band=b,title=r['title'],synopsis=r['synopsis']) for r in db['books']+db['provider'] if r['band']==NAMES[b]]
        own={identity(r['title']) for r in neutral}
        yield 'larger',neutral+[r for r in other if identity(r['title']) not in own]
        return
    rows=read(a/'school-private.json')
    # Exact title before MARC subtitle and normalized author surname.
    def key(title):
        return normalize(re.split(r'\s*[:/]',title)[0]).replace(' ','')
    def match(row):
        for name,creator in shelf:
            if key(row['title'])==key(name) and key(creator.split()[-1]) in key(row['author'].lower().replace('tolkein','tolkien')):
                return name
        return None
    matched={r['localId']:match(r) for r in rows}
    assert sum(bool(v) for v in matched.values())==41
    assert len({v for v in matched.values() if v})==32
    keep={identity(t) for t,_ in shelf}
    other=[dict(band=b,title=r['title'],synopsis=r['description']) for r in rows if not matched[r['localId']] and identity(r['title']) not in keep]
    yield 'larger',neutral+other
    for variant in ('catalog','subjects'):
        actual=[]
        for r in rows:
            title=matched[r['localId']] or r['title']
            if not matched[r['localId']] and identity(title) in keep:
                continue
            text=r['description']
            if variant=='subjects':
                text+=' . '+' . '.join(r.get('subjects',[])+r.get('genres',[]))
            actual.append(dict(band=b,title=title,synopsis=text))
        yield variant,actual

def inspect(rows,b,cases):
    start=time.perf_counter()
    idx=Index(rows,b)
    build=time.perf_counter()-start
    targets=[identity(s.split('|')[0]) for s in lines(b+'.shelf')]
    assert len(set(targets))==32 and set(targets)<=set(idx.ids)
    results={}
    for k,v in cases.items():
        if v['band']!=b:continue
        start=time.perf_counter()
        rankings=idx.search(v['votes'])
        elapsed=(time.perf_counter()-start)*1000
        _,words,_=evidence(v['votes'])
        # Number of distinct positive query terms present in the catalog.
        qkeys={w for w,wt in words.items() if wt>0}
        ranks={}
        for method,order in rankings.items():
            inv={t:i+1 for i,t in enumerate(order)}
            ranks[method]=[inv.get(t,0) for t in targets]
        results[k]=dict(ms=elapsed,ranks=ranks,terms=len(qkeys),known=len(qkeys.intersection(idx.terms)))
    return dict(n=len(idx.ids),corpus=idx.digest,build=build,data=results)

if __name__=='__main__':
    dest=Path(sys.argv[1]); a=Path(sys.argv[2]) if len(sys.argv)>2 else None
    cases=read(ROOT/'sessions.json')
    for b in 'KPTAY':
        for stage,rows in materials(b,a):
            target=dest/f'retrieval-{b}-{stage}.json'
            if target.exists():
                raise FileExistsError(target)
            result=inspect(rows,b,cases)
            save(target,result)
            print(b,stage,result['n'],result['build'],flush=True)
            gc.collect()
