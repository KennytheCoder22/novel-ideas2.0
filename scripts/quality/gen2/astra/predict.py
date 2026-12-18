"""Build all system outputs before outcomes are opened."""
from cases import BANDS, ROOT, draw, lines, read, response, save
from models import Shelf, order
import numpy as np
import sys
from pathlib import Path
from time import perf_counter

MEDIUM='books movies tv games youtube podcasts'.split()
SELECTION=['shuffle','twentyQ','booksFirst','novel','probe','spread']
MAIN=['current','ridge','genre','rawCards','bayes','cosine','uniform']

def raw_orders(retrieval):
    return {m:[i for i,r in sorted(enumerate(pos),key=lambda pair:pair[1]) if r] for m,pos in retrieval.items()}

def union(*lists):
    return list(dict.fromkeys(t for lst in lists for t in lst))

def recommend(shelf,votes,controls,legacy,tie):
    idx,y=shelf.signals(votes)
    signals=[v for v in votes if v['action']!='skip']
    tick=perf_counter()
    m=shelf.models(idx,y)
    ms=1000*(perf_counter()-tick)
    rank={name:order(value) for name,value in m.items()}
    rank.update({k:v['order'] for k,v in controls.items()})
    rank['random']=tie
    for name,candidates in legacy.items():
        rank[name]=candidates
        rank[name+'Pad']=union(candidates,rank['current'])
    rank['cap']=shelf.cap(rank['ridge'],idx,y)
    rank['diverse']=shelf.diverse(m['ridge'])
    rank['blend']=sorted(range(32),key=lambda i:rank['current'].index(i)+rank['ridge'].index(i))
    base=legacy['keyword'][:10]
    extra=[t for t in legacy['semantic'] if t not in base][:3]
    for name,pool,ranking in [('kwControl',base,'current'),('kwRidge',base,'ridge'),
          ('expandedControl',base+extra,'current'),('expandedRidge',base+extra,'ridge'),
          ('broadRidge',union(base,legacy['semantic'][:10]),'ridge')]:
        rank[name]=[i for i in rank[ranking] if i in pool]
    rank['protected']=union(rank['kwControl'],rank['expandedControl'])
    rank['protectedRidge']=union(rank['kwRidge'],rank['expandedRidge'])
    for med in MEDIUM:
        for name,keep in [('omit',shelf.medium[idx]!=med),('only',shelf.medium[idx]==med)]:
            if keep.sum():
                rank[name+med]=order(shelf.fit(idx[keep],y[keep]))
            else:
                rank[name+med]=[]
    for n in [1,2,4,6]:
        rank['first'+str(n)]=order(shelf.fit(idx[:n],y[:n]))
    # Book-level confidence features fixed before grades. Length cap learned separately.
    hit,risk=shelf.support(idx,y)
    pos=idx[y>0]
    candidates=shelf.sim[:,pos]
    strongest=candidates.max(1) if pos.size else np.zeros(32)
    repeated=(candidates>=.25).sum(1)
    confidence=np.stack([m['ridge'],m['bayes'],strongest,repeated,hit,risk,
        np.ones(32)*pos.size,(shelf.sim[:,pos[shelf.medium[pos]=='books']]).sum(1)],axis=1)
    for ranking in rank.values():
        assert len(ranking)==len(set(ranking)) and all(type(i) is int and 0<=i<32 for i in ranking)
    # Invariance to skip content is testable for every method using the same idx,y.
    assert all(np.array_equal(a,b) for a,b in zip(shelf.signals(signals),(idx,y)))
    return dict(orders={k:v[:10] for k,v in rank.items()},confidence=np.round(confidence,6).tolist(),ms=ms,
        likes=int(pos.size),exposures=len(votes),media=shelf.medium[idx].tolist(),
        story=controls['current']['story'],positive=controls['current']['positive'])

def select(kind,shelf,order0,react,app):
    options=order0.copy()
    known=[];likes=[];presented=[]
    var=np.eye(shelf.x.shape[1])
    while len(known)<8:
        if kind=='twentyQ':
            i=app[len(presented)]
        elif not presented or kind=='shuffle':
            i=options[0]
        elif kind=='booksFirst':
            i=max(options,key=lambda k:shelf.medium[k]=='books')
        elif kind=='novel':
            i=max(options,key=lambda k:shelf.rarity[k])
        else:
            # Expected reduction in variance across book predictions, conditional on
            # observed responses. Skips reveal no positive or negative taste.
            ax=shelf.X[options]@var
            projected=ax@shelf.B.T
            gain=np.mean(projected**2,1)/(.8+np.sum(ax*shelf.X[options],axis=1))
            if kind=='probe':
                match=shelf.kernel[options][:,likes].max(1) if likes else np.zeros(len(options))
                # Favor a partially overlapping, book-relevant test. Do not ask clones.
                gain*=shelf.transfer[options]*(1+2*match*(1-match))
            i=options[int(np.argmax(gain.round(10)))]
        options.remove(i)
        presented.append(i)
        if react[i]!='.':
            known.append(i)
            if react[i]=='+':likes.append(i)
            u=var@shelf.X[i]
            var-=np.outer(u,u)/(.8+shelf.X[i]@u)
    return presented,known

def policy(id,shelf,panel,app,albums):
    out=[]
    for r,baseline in enumerate(app):
        start=draw('presentation/'+str(r)+'/'+id,range(24))
        assert baseline[0]==start[0]
        policies={}
        for name in SELECTION:
            presented,known=select(name,shelf,start,panel,baseline)
            assert len(known)==8 and len(set(presented))==len(presented)
            x=np.array(known,int)
            y=np.array([1 if panel[i]=='+' else -1 for i in known])
            ranked=order(shelf.fit(x,y))[:5]
            policies[name]=dict(top=ranked,exposed=len(presented),likes=int((y==1).sum()),
                books=int((shelf.medium[x]=='books').sum()))
            if name=='shuffle':
                if id in albums:
                    # Paired, effort-matched hypothetical replacement of the last two ratings.
                    for j in (1,2):
                        a=draw('album/'+str(r)+'/'+id,range(6))[:2]
                        if j==1: a=a[:1]
                        new_x=np.r_[x[:-j],np.array(a)+24]
                        new_y=np.r_[y[:-j],[1 if albums[id][i]=='+' else -1 for i in a]]
                        policies['music'+str(j)]={'top':order(shelf.fit(new_x,new_y))[:5]}
                extension=known+[i for i in start[len(presented):] if panel[i]!='.'][:2]
                if len(extension)==10:
                    y10=np.array([1 if panel[i]=='+' else -1 for i in extension])
                    policies['ten']={'top':order(shelf.fit(np.array(extension),y10))[:5],
                        'exposed':start.index(extension[-1])+1}
        out.append(policies)
    return out

def main(dest):
    cases=read(ROOT/'sessions.json')
    manifest=read(ROOT/'allocation.json')
    controls=read(dest/'replay.json')['out']
    selectors=read(dest/'selector.json')['out']
    albums=dict(r.split('|') for r in lines('albums.reactions'))
    for b in BANDS:
        shelf=Shelf(b)
        legacy=read(dest/f'retrieval-{b}-fixed.json')['data']
        predictions,policies={},{}
        for id,v in cases.items():
            if v['band']!=b:continue
            predictions[id]=recommend(shelf,v['votes'],controls[id],raw_orders(legacy[id]['ranks']),draw('tie/'+id,range(32)))
            policies[id]=policy(id,shelf,manifest[id]['panel'],selectors[id],albums)
            assert policies[id][0]['shuffle']['top']==predictions[id]['orders']['ridge'][:5]
        save(dest/f'predictions-{b}.json',predictions)
        save(dest/f'policies-{b}.json',policies)
        print(b,'ready',len(predictions),len(shelf.vocab),'features',flush=True)

if __name__=='__main__':
    main(Path(sys.argv[1]))
