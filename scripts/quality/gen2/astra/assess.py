"""Complete results for all systems, readers, split allocations and rank cutoffs."""
from pathlib import Path
from collections import Counter,defaultdict
import csv
import itertools
import sys
import numpy as np
from cases import ROOT,BANDS,read,save,lines,draw
from calibrate import labels,judgments,outcomes,apply,estimate

def write_rows(path,rows):
    rows=list(rows)
    assert len(rows)
    with path.open('x',encoding='utf8',newline='') as file:
        writer=csv.DictWriter(file,fieldnames=list(rows[0]),lineterminator='\n')
        writer.writeheader();writer.writerows(rows)

def tally(text):
    s=text[:5]
    return dict(slots=len(s),empty=int(not s),s1=s[:1].count('S'),s3=s[:3].count('S'),s5=s.count('S'),
        c3=int('S' in s[:3]),covered=int('S' in s),multi=int(s.count('S')>1),w1=s[:1].count('W'),
        weak=s.count('W'),p=s.count('P'),u=s.count('U'))

def total(strings):
    cases=[tally(t) for t in strings]
    return dict(n=len(cases),**{c:sum(r[c] for r in cases) for c in tally('')})

def mix(terms):
    return {k:round(float(np.mean([v[k] for v in terms])),4) for k in terms[0]}

def interval(v):
    return [round(float(x),3) for x in np.quantile(v,[.025,.975])]

def delta_sample(diff,keys):
    rnd=np.random.default_rng(14297)
    out=np.zeros((10000,diff.shape[1]))
    for b in BANDS:
        loc=[n for n,i in enumerate(keys) if i[0]==b]
        assert len(loc)==12
        j=rnd.choice(loc,(10000,len(loc)))
        out+=diff[j].sum(1)
    return out

def paired(before,after,keys):
    stats=['s1','s3','s5','covered','multi','weak','w1']
    dif=np.array([[tally(after[k])[m]-tally(before[k])[m] for m in stats] for k in keys])
    sampled=delta_sample(dif,keys)
    return {name:dict(sum=int(dif[:,j].sum()),up=int((dif[:,j]>0).sum()),down=int((dif[:,j]<0).sum()),
        equal=int((dif[:,j]==0).sum()),interval=interval(sampled[:,j])) for j,name in enumerate(stats)}

def summarize_calibration(keys,truth,rows,model):
    data={}
    for label in ['S','W']:
        base=model[label]['rate']
        data[label]={}
        for sample in ['all','ridge','gate','calibrated']:
            pairs=[]
            for i in keys:
                t=truth[i]
                p=estimate(rows[i],model,label)
                ids=range(32) if sample=='all' else rows[i]['orders'][sample][:5]
                pairs.extend((float(p[j]),int(t[j]==label)) for j in ids if t[j]!='U')
            probs,y=np.array(pairs).T
            cuts=([0,.1,.2,.3,.5,1.01] if label=='S' else [0,.25,.5,.75,1.01])
            bins=[]
            for low,high in zip(cuts,cuts[1:]):
                use=(probs>=low)&(probs<high)
                if not np.any(use):continue
                bins.append(dict(low=low,high=high,n=int(use.sum()),predicted=float(probs[use].mean()),realized=float(y[use].mean())))
            data[label][sample]=dict(n=len(pairs),predicted=float(probs.mean()),realized=float(y.mean()),
                brier=float(np.mean((probs-y)**2)),baseBrier=float(np.mean((base-y)**2)),bands=bins)
    return data

def other_judge(primary,rows):
    grades=labels(ROOT/'secondary.grades')
    manifest=read(ROOT/'allocation.json')
    selection={i for b in BANDS for i in draw('audit',[k for k in manifest if k[0]==b and manifest[k]['fold']=='final'])[:3]}
    assert set(grades)==selection
    table=Counter(c+d for i,r in grades.items() for c,d in zip(primary[i],r))
    exact=sum(v for k,v in table.items() if k[0]==k[1])/sum(table.values())
    marginal_a=Counter(''.join(primary[k] for k in grades))
    marginal_b=Counter(''.join(grades.values()))
    expected=sum(marginal_a[v]*marginal_b[v] for v in 'SPWU')/sum(table.values())**2
    stats={}
    for m in ['current','ridge','genre','rawCards','calibrated','gate','bayes']:
        stats[m]={}
        for r,e in [('primary',primary),('secondary',grades)]:
            stats[m][r]=total(''.join(e[i][j] for j in rows[i]['orders'][m]) for i in grades)
    return dict(comparison=stats,table=table,exact=exact,kappa=(exact-expected)/(1-expected))

def policy_trials(keys,dest,truth):
    policies={i:r for b in BANDS for i,r in read(dest/f'policies-{b}.json').items()}
    repeat=read(dest/'repeat.json')['out'];stability=read(dest/'stability.json')
    n=len(next(iter(policies.values())))
    summary=[]
    paired_cases=defaultdict(lambda:defaultdict(list))
    for policy in ['shuffle','twentyQ','booksFirst','novel','spread','probe','ten','music1','music2']:
        ids=[k for k in keys if policy in policies[k][0]]
        methods=['ridge']
        if policy in stability[ids[0]][0]:
            methods+=['current','genre','rawCards','positive']
        for method in methods:
            exposed=[];likes=[];books=[]; trials=[]
            for r in range(n):
                aggregate=[]
                for k in ids:
                    p=policies[k][r][policy]
                    if method=='current':
                        chosen=repeat[k][r][policy]
                    elif method=='ridge':
                        chosen=p['top']
                    else:
                        chosen=stability[k][r][policy][method]
                    actual=''.join(truth[k][j] for j in chosen)
                    aggregate.append(actual)
                    if 'exposed' in p:exposed.append(p['exposed'])
                    if 'likes' in p:likes.append(p['likes']); books.append(p['books'])
                    paired_cases[policy+'-'+method][k].append(tally(actual))
                trials.append(total(aggregate))
            avg=lambda values:round(float(np.mean(values)),3) if values else ''
            summary.append(dict(policy=policy,method=method,meanShown=avg(exposed),meanLikes=avg(likes),
                meanBooks=avg(books),**mix(trials),s1Min=min(r['s1'] for r in trials),s1Max=max(r['s1'] for r in trials),
                s5Min=min(r['s5'] for r in trials),s5Max=max(r['s5'] for r in trials)))
        if policy.startswith('music') or policy=='ten':
            matched=[total(''.join(truth[k][j] for j in policies[k][r]['shuffle']['top']) for k in ids) for r in range(n)]
            summary.append(dict(policy='matched-'+policy,method='ridge',
                meanShown=avg([policies[k][r]['shuffle']['exposed'] for k in ids for r in range(n)]),meanLikes='',meanBooks='',
                **mix(matched),s1Min=min(v['s1'] for v in matched),s1Max=max(v['s1'] for v in matched),
                s5Min=min(v['s5'] for v in matched),s5Max=max(v['s5'] for v in matched)))
    mean_by_reader={m:{i:mix(scores) for i,scores in data.items()} for m,data in paired_cases.items()}
    shifts={}
    for a,b in [('shuffle-current','shuffle-ridge'),('twentyQ-current','twentyQ-ridge'),
        ('twentyQ-ridge','booksFirst-ridge'),('twentyQ-ridge','probe-ridge'),
        ('twentyQ-ridge','shuffle-ridge'),('shuffle-genre','shuffle-ridge')]:
        measures=['s1','s5','covered','weak']
        diff=np.array([[mean_by_reader[b][i][m]-mean_by_reader[a][i][m] for m in measures] for i in keys])
        boot=delta_sample(diff,keys)
        shifts[a+' vs '+b]={m:dict(sum=float(diff[:,j].sum()),interval=interval(boot[:,j]),
            up=int((diff[:,j]>0).sum()),down=int((diff[:,j]<0).sum())) for j,m in enumerate(measures)}
    return summary,shifts

def main(evidence,grades,dest):
    manifest=read(ROOT/'allocation.json')
    sessions=read(ROOT/'sessions.json')
    data=outcomes(evidence)
    model=read(dest/'calibration.json')
    truth=judgments(grades,list(manifest))
    ordered=sorted(truth)
    final=[i for i in ordered if manifest[i]['fold']=='final']
    for i,v in data.items():
        v['orders'].update(apply(v,model))
    methods=list(data[ordered[0]]['orders'])
    observed={m:{k:''.join(truth[k][j] for j in data[k]['orders'][m][:5]) for k in ordered} for m in methods}
    partitions={f:[k for k in ordered if manifest[k]['fold']==f] for f in ('dev','validation','final')}
    partitions['all']=ordered
    for b in BANDS:
        partitions[b]=[i for i in final if i[0]==b]
    for kind in sorted({m['category'] for m in manifest.values()}):
        partitions[kind]=[i for i in final if manifest[i]['category']==kind]
    for count in [0,1,2,3]:
        partitions['likes'+str(count)]=[i for i in final if data[i]['likes']==count]
    partitions['likes4+']=[i for i in final if data[i]['likes']>=4]
    partitions['dislikeMajority']=[i for i in final if data[i]['likes']<4]
    partitions['thin']=[i for i in final if data[i]['likes']<2]
    partitions['noBooks']=[i for i in final if 'books' not in data[i]['media']]
    partitions['lowRecognition']=[i for i in final if manifest[i]['category']=='low']
    table=[]
    for group,ids in partitions.items():
        for name in methods:
            t=total(observed[name][i] for i in ids)
            table.append(dict(group=group,method=name,**t))
        perfect=[''.join(sorted(truth[i],key=lambda g:'SPUW'.index(g)))[:5] for i in ids]
        table.append(dict(group=group,method='perfectShelf',**total(perfect)))
    print('FINAL RESULTS')
    for r in table:
        if r['group']=='final':
            print(r['method'],*(r[key] for key in ['slots','s1','s3','s5','covered','multi','weak','u']))
    write_rows(dest/'outcomes.csv',table)
    coverage=Counter(''.join(truth[i] for i in final))
    by_case=[]
    for i in ordered:
        for m in methods:
            row=data[i]
            grades5=observed[m][i]
            indices=row['orders'][m]
            first=next((n+1 for n,j in enumerate(indices) if truth[i][j]=='S'),'')
            by_case.append(dict(id=i,fold=manifest[i]['fold'],category=manifest[i]['category'],
                likes=row['likes'],shown=row['exposures'],books=row['media'].count('books'),method=m,
                firstSWithin10=first,grades=grades5,positions=' '.join(str(j+1) for j in indices[:5]),**tally(grades5)))
    write_rows(dest/'readers.csv',by_case)
    comparisons=[('current','ridge'),('current','genre'),('current','bayes'),('current','calibrated'),
        ('genre','ridge'),('rawCards','ridge'),('ridge','gate'),('ridge','positives'),
        ('current','enriched'),('current','uniform'),('ridge','corroborate'),('ridge','calibrated')]
    diff={a+' -> '+b:paired(observed[a],observed[b],final) for a,b in comparisons}
    judge=other_judge(truth,data)
    simulation,policydiff=policy_trials(final,evidence,truth)
    write_rows(dest/'resampling.csv',simulation)
    exposures={g:dict(n=len(partitions[g]),meanShown=float(np.mean([data[i]['exposures'] for i in partitions[g]])),
        likes=Counter(data[i]['likes'] for i in partitions[g]),media=Counter(m for i in partitions[g] for m in data[i]['media']),
        story=sum(data[i]['story']>0 for i in partitions[g])) for g in ['final','all','lowRecognition']}
    # Count the amount of resolution we could have obtained from a properly supported result.
    save(dest/'analysis.json',dict(gradeCounts=coverage,paired=diff,secondary=judge,exposures=exposures,
        policyShifts=policydiff,calibration=summarize_calibration(final,truth,data,model)),True)
    print('Other judge',judge['exact'],judge['kappa'])
    print('Main',diff['current -> ridge'])
    print('Panel',policydiff['twentyQ-current vs twentyQ-ridge'])
    print('Counterfactuals')
    for row in simulation:
        print(row['policy'],row['method'],row['n'],row['meanShown'],row['s1'],row['s5'],row['covered'],row['weak'])

if __name__=='__main__':
    main(*map(Path,sys.argv[1:]))
