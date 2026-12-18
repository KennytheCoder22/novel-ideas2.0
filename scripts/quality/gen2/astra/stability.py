"""Matched replays for 16 independent initial shuffles on the same recognition mask."""
import sys
from pathlib import Path
import numpy as np
from cases import ROOT,BANDS,read,draw,save
from models import Shelf,order
from predict import select

dest=Path(sys.argv[1])
manifest=read(ROOT/'allocation.json')
selectors=read(dest/'selector.json')['out']
out={}
for b in BANDS:
    shelf=Shelf(b)
    for key,app in selectors.items():
        if key[0]!=b:continue
        out[key]=[]
        panel=manifest[key]['panel']
        for r,selected in enumerate(app):
            start=draw('presentation/'+str(r)+'/'+key,range(24))
            item={}
            for k in ['shuffle','twentyQ','booksFirst','probe']:
                seen,known=select(k,shelf,start,panel,selected)
                idx=np.array(known)
                y=np.array([1 if panel[i]=='+' else -1 for i in known])
                item[k]=dict(idx=known,ridge=order(shelf.fit(idx,y))[:5],genre=order(shelf.fit(idx,y,'genre'))[:5],
                    rawCards=order(shelf.fit(idx,y,'raw'))[:5],positive=order(shelf.fit(idx[y>0],y[y>0]))[:5])
            out[key].append(item)
save(dest/'stability.json',out)
