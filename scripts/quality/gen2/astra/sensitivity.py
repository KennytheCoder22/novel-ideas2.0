"""Exploratory post-lock challenges. Never select a final winner from these outputs."""
from pathlib import Path
from collections import Counter
from itertools import combinations
import numpy as np
import sys
from cases import ROOT, BANDS, read, save, lines, draw
from calibrate import train,judgments,estimate,outcomes
from assess import total,write_rows
from models import Shelf,features,project,unit,order

def phrase_labels(rows,truth,model):
    labels={}
    for i,r in truth.items():
        p=estimate(rows[i],model,'S')
        order5=rows[i]['orders']['ridge'][:5]
        labels[i]=[(r[j],float(p[j])) for j in order5]
    return labels

def short(rows,t=0,floor=0):
    seq=[''.join(g for n,(g,p) in enumerate(r) if n<floor or p>=t) for r in rows.values()]
    return total(seq)

def threshold_scan(rows):
    candidates=[(j/100,short(rows,j/100)) for j in range(51)]
    ref=candidates[0][1]
    eligible=[p for p in candidates if p[1]['s5']>=ref['s5']*.8 and p[1]['covered']>=ref['covered']*.9]
    return min(eligible,key=lambda p:(p[1]['weak'],-p[1]['s5'],p[0]))[0]

def leave_out(data,truth,folds,model):
    dev,validation,final=[{k:v for k,v in truth.items() if folds[k]['fold']==split} for split in ['dev','validation','final']]
    output=[]
    for k in [None,*dev,*validation]:
        mod=model if k not in dev else train(data,{i:v for i,v in dev.items() if i!=k})
        val=phrase_labels(data,{i:v for i,v in validation.items() if k!=i},mod)
        threshold=threshold_scan(val)
        if k is None:assert threshold==model['threshold']
        test=phrase_labels(data,final,mod)
        output.append(dict(omitted=k or 'none',group=folds[k]['fold'] if k else 'none',
            t=threshold,**short(test,threshold)))
    fixed=phrase_labels(data,final,model)
    challenge=[]
    for t in (0,.10,.15,.18,.20,.25,.30):
        for floor in range(4):
            challenge.append(dict(t=t,protected=floor,**short(fixed,t,floor)))
    return output,challenge

def permute(data,shelves,final):
    # All 11 other same-band recommendation lists provide a wrong-reader comparison.
    out=[]
    for method in ['current','genre','experience','rawCards','ridge','bayes','positives','cosine','semanticPad','diverse','uniform','enriched']:
        groups=[]
        for reader,t in final.items():
            b=reader[0]
            ranking=data[reader]['orders'][method][:5]
            s=shelves[b]
            pair_dist=float(np.mean([1-s.diversity[i,j] for i,j in combinations(ranking,2)]))
            groups.append((b,reader,ranking,pair_dist))
        own=[];other=[]; unique=0; mode=0
        for b,reader,ranking,_ in groups:
            own.append(''.join(final[reader][j] for j in ranking))
            for band,id,alt,_ in groups:
                if b==band and reader!=id:
                    other.append(''.join(final[reader][j] for j in alt))
        for b in BANDS:
            unique+=len({j for band,_,ranking,_ in groups if b==band for j in ranking})
            mode+=max(Counter(ranking[0] for band,_,ranking,_ in groups if b==band).values())
        out.append(dict(method=method,s1=total(own)['s1'],s5=total(own)['s5'],w=total(own)['weak'],
            wrongS1=round(total(other)['s1']/11,2),wrongS5=round(total(other)['s5']/11,2),
            wrongWeak=round(total(other)['weak']/11,2),differentBooks=unique,
            meanDistance=round(float(np.mean([g[-1] for g in groups])),3),mostCommonFirst=mode))
    return out

def variants(data,shelves,final,session,corrected):
    import copy
    # Only information available during inference. No access to any reader label when ranking.
    results={}
    for id in final:
        b=id[0]
        shelf=shelves[b]
        x,y=shelf.signals(session[id]['votes'])
        assert order(shelf.fit(x,y))[:5]==data[id]['orders']['ridge'][:5]
        alternative=copy.copy(shelf)
        cues=[project(t.lower()) for t in shelf.descriptions]
        gen=[features(t,'') for t in shelf.topics]
        probes={}
        for flavor,rows in [('description',cues),('description+genre',[a|b for a,b in zip(cues,gen)])]:
            alternative.books=np.array([[float(k in tags) for k in alternative.vocab] for tags in rows])
            alternative.B=unit(alternative.books)
            for mode in ['raw','all']:
                probes[flavor+'/'+mode]=order(alternative.fit(x,y,mode))[:5]
        # Reassign the eight signs over the reader's actual cards while keeping like counts constant.
        for n in range(32):
            scrambled=np.array(draw('permutation/'+id+'/'+str(n),range(8)))
            probes['permuted-'+str(n)]=order(shelf.fit(x,y[scrambled]))[:5]
        unliked=np.where(y>0)[0]
        for k in range(8):
            probes['omit'+str(k)]=order(shelf.fit(np.delete(x,k),np.delete(y,k)))[:5]
        probes['signed']=order(shelf.fit(x,y))[:5]
        probes['positive']=order(shelf.fit(x[y>0],y[y>0]))[:5]
        results[id]=(probes,shelf.medium[x],y)
    checks={}
    for m in next(iter(results.values()))[0]:
        checks[m]=total(''.join(final[i][j] for j in variants[m]) for i,(variants,_,_) in results.items())
    changes=[]
    for id,(choices,media,y) in results.items():
        def score(m):return ''.join(final[id][j] for j in choices[m])
        for k in range(8):
            baseline=score('omit'+str(k))
            current=score('signed')
            changes.append(dict(id=id,slot=k+1,medium=media[k],action='like' if y[k]>0 else 'dislike',
                firstChanges=int(choices['signed'][0]!=choices['omit'+str(k)][0]),
                s1=int(current[0]=='S')-int(baseline[0]=='S'),s5=current.count('S')-baseline.count('S'),
                w5=current.count('W')-baseline.count('W')))
    return checks,changes

def main(evidence,grades,corrected):
    data=outcomes(evidence)
    data.update(read(corrected/'predictions-K.json'))
    manifest=read(ROOT/'allocation.json')
    truth=judgments(grades,sorted(manifest))
    final={i:r for i,r in truth.items() if manifest[i]['fold']=='final'}
    model=read(corrected/'calibration.json')
    jack,grid=leave_out(data,truth,manifest,model)
    write_rows(corrected/'jackknife.csv',jack)
    write_rows(corrected/'caps.csv',grid)
    print('Leave out',Counter(r['t'] for r in jack[1:]))
    print('Caps', [r for r in grid if r['t']==.18])
    shelves={b:Shelf(b) for b in BANDS}
    # Restore the transposition correction exactly. Preserve source files and historical lock.
    k=shelves['K']
    k.rows[27],k.rows[28]=k.rows[28],k.rows[27]
    k.descriptions=[v[2] for v in k.rows]
    k.topics=[v[0] for v in k.rows]
    k.books[[27,28]]=k.books[[28,27]]
    k.B=unit(k.books)
    k.diversity=k.B@k.B.T
    transfer=permute(data,shelves,final)
    write_rows(corrected/'personalization.csv',transfer)
    for row in transfer:print(row)
    checks,changes=variants(data,shelves,final,read(ROOT/'sessions.json'),corrected)
    save(corrected/'projection.json',checks,True)
    write_rows(corrected/'signals.csv',changes)
    print('Auto feature transfer', {k:v for k,v in checks.items() if k.startswith('description')})
    print('Scramble',{s:np.mean([v[s] for k,v in checks.items() if k.startswith('permuted-')]) for s in ['s1','s5','weak']})
    for action in ['like','dislike']:
        rows=[r for r in changes if r['action']==action]
        print(action,len(rows),sum(v['firstChanges'] for v in rows),Counter(v['s5'] for v in rows))

if __name__=='__main__':
    main(*map(Path,sys.argv[1:]))
