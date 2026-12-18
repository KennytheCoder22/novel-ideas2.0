"""Convert the local masked pool into replayable anonymous orders. No grades are read.
Post-lock exploratory stress test: project the existing cue rules over real MARC text.
Never use the held-out assessor's shelf labels to choose a title.
"""
from pathlib import Path
import sys
import numpy as np
import re
from cases import ROOT,read,save
from models import Shelf,unit,project,order
sys.path.insert(0,str(Path.cwd()/'scripts'/'quality'))
from discovery import identity
from mask_school import ARMS,rerank,data,features
from collections import Counter
import math

def school_packet(root,private):
    # Reconstruct random pseudonyms from masked file. Do not release metadata or IDs.
    inventory=read(root/'school-private.json')
    records={r['localId']:r for r in inventory}
    frequency=Counter(k for r in inventory for k in features(data(r),1))
    idf={k:math.log((1+len(records))/(n+1)) for k,n in frequency.items()}
    originals=read(private/'unmask-school.json')
    lists={arm:read(private/f'new-{arm}-first.json') for arm in ARMS}
    variants=['base','source','score','both','subjects','description']
    repeats={arm:[read(private/f'new-{arm}-{seed}.json') for seed in ['first','repeat','third']] for arm in variants}
    cases=read(ROOT/'sessions.json')
    shelf=Shelf('Y')
    out={}
    for key,sample in originals.items():
        eligible=list(dict.fromkeys(i for group in lists.values() for i in group[key]))
        by_work={}
        for book in rerank(cases[key]['votes'],eligible,records,idf):
            r=records[book]
            by_work.setdefault((identity(r['title']),identity(r['author'])),book)
        choices={m:lst[key][:5] for m,lst in lists.items()}
        choices['union']=list(by_work.values())[:5]
        toslot=lambda name:int(name.split('-')[1])-1
        methods={arm:[toslot(name) for name in arr] for arm,arr in sample['methods'].items()}
        mapping={}
        for arm,arr in methods.items():
            for local,n in zip(choices[arm],arr):
                assert mapping.setdefault(n,local)==local
        assert set(mapping)==set(range(len(mapping)))
        pool=[records[mapping[n]] for n in range(len(mapping))]
        base_alias={toslot(n):i for n,i in sample['aliases'].items()}
        aliases=[base_alias.get(n,-1) for n in range(len(pool))]
        # Additional transductive comparison within reviewed union only. No reader-specific features.
        idx,y=shelf.signals(cases[key]['votes'])
        projected=[project(data(r).lower()) for r in pool]
        raw_matrix=np.array([[float(v in featureset) for v in shelf.vocab] for featureset in projected])
        orig,origB=shelf.books,shelf.B
        shelf.books,shelf.B=raw_matrix,unit(raw_matrix)
        methods['projected']=order(shelf.fit(idx,y))[:5]
        methods['projectedRaw']=order(shelf.fit(idx,y,'raw'))[:5]
        shelf.books,shelf.B=orig,origB
        ties={}
        for arm in variants:
            r=[group[key] for group in repeats[arm]]
            ties[arm]=[dict(firstChanged=r[0][0]!=lst[0],shared=len(set(r[0][:5])&set(lst[:5]))) for lst in r[1:]]
        out[key]=dict(n=len(pool),methods=methods,aliases=aliases,stability=ties,
            eligible=sample['eligible'],noCues=int((raw_matrix.sum(1)==0).sum()))
    return out

if __name__=='__main__':
    save(Path(sys.argv[3])/'school-packet.json',school_packet(Path(sys.argv[1]),Path(sys.argv[2])),True)
