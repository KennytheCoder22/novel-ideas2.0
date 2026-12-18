"""Estimate likelihoods on development data and fix an abstention threshold on validation."""
from pathlib import Path
import math
from collections import Counter
import sys
import numpy as np
from cases import BANDS, ROOT, lines, read, save
from models import order, logistic

def labels(file,selected=None,n=32):
    output={}
    for line in Path(file).read_text(encoding='utf-8-sig').splitlines():
        if not line.strip():continue
        key,grades=line.strip().split('|')
        if selected is not None and key not in selected:continue
        grades=''.join(grades.split())
        assert key not in output and set(grades)<=set('SPWU'),(file,key)
        if n:assert len(grades)==n,(file,key,len(grades))
        output[key]=grades
    return output

def judgments(loc,selected):
    values={i:v for b in BANDS for i,v in labels(loc/(b+'.grades'),selected).items()}
    assert sorted(values)==sorted(selected)
    return values

def outcomes(dest):
    return {i:v for b in BANDS for i,v in read(dest/f'predictions-{b}.json').items()}

def train(rows,truth):
    x=np.vstack([rows[k]['confidence'] for k in truth])
    y=np.array(list(''.join(truth.values())))
    use=y!='U'
    x=x[use];y=y[use]
    mu=x.mean(0);sd=x.std(0).clip(1.e-8)
    z=np.c_[np.ones(len(x)),(x-mu)/sd]
    def fit(label):
        target=(y==label).astype(float)
        beta=np.zeros(z.shape[1])
        penalty=np.diag(np.r_[0.,np.repeat(10.,z.shape[1]-1)])
        for _ in range(50):
            p=logistic(z@beta)
            gradient=z.T@(p-target)+penalty@beta
            hessian=(z.T*(p*(1-p)))@z+penalty
            delta=np.linalg.solve(hessian,gradient)
            beta-=delta
            if np.linalg.norm(delta)<1e-8:break
        return dict(beta=beta.tolist(),rate=float(target.mean()))
    return dict(mu=mu.tolist(),sd=sd.tolist(),n=len(y),S=fit('S'),W=fit('W'))

def estimate(case,model,label):
    z=(np.array(case['confidence'])-model['mu'])/model['sd']
    return logistic(np.c_[np.ones(len(z)),z]@model[label]['beta'])

def apply(case,model):
    p=estimate(case,model,'S')
    w=estimate(case,model,'W')
    ridge=case['orders']['ridge']
    result={'calibrated':order(p)[:10],'utility':order(p-w)[:10]}
    if 'threshold' in model:
        # The cap considers the first five only, no refill into less relevant ranks.
        result['gate']=[i for i in ridge[:5] if p[i]>=model['threshold']]
    for k in range(1,6):
        result['top'+str(k)]=ridge[:k]
    return result

def scan_thresholds(rows,model,truth):
    scan=[]
    for step in range(51):
        model['threshold']=step/100
        shown=[''.join(v[t] for t in apply(rows[k],model)['gate']) for k,v in truth.items()]
        scan.append(dict(threshold=step/100,slots=sum(map(len,shown)),S=sum(s.count('S') for s in shown),
            W=sum(s.count('W') for s in shown),covered=sum('S' in s for s in shown)))
    eligible=[r for r in scan if r['S']>=scan[0]['S']*.8 and r['covered']>=scan[0]['covered']*.9]
    winner=min(eligible,key=lambda r:(r['W'],-r['S'],r['threshold']))
    model['threshold']=winner['threshold']
    model['validation']=scan
    print('Validation, unrestricted and selected',scan[0],winner)

if __name__=='__main__':
    evidence,grades,dest=map(Path,sys.argv[1:])
    rows=outcomes(evidence)
    manifest=read(ROOT/'allocation.json')
    dev=judgments(grades,[k for k in manifest if manifest[k]['fold']=='dev'])
    validation=judgments(grades,[k for k in manifest if manifest[k]['fold']=='validation'])
    assert len(dev)==len(validation)==30 and not (set(dev)&set(validation))
    model=train(rows,dev)
    print('Dev',model['n'],'known pairs. S, W rates',model['S']['rate'],model['W']['rate'])
    scan_thresholds(rows,model,validation)
    save(dest/'calibration.json',model,True)
