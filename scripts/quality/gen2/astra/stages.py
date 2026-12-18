"""Conditional retrieval, selection and masked judgments of full-collection returns."""
from pathlib import Path
from collections import Counter
import numpy as np
import sys
from cases import ROOT,BANDS,read,save
from calibrate import judgments,labels,outcomes
from assess import total,write_rows

def hits(grades,positions,cap):
    return {j for j,i in enumerate(positions) if i and i<=cap and grades[j]=='S'}

def selected(grades,order):
    return {j for j in order[:5] if grades[j]=='S'}

def inventory(truth,dest,pred):
    raw={stage:{b:read(dest/f'retrieval-{b}-{stage}.json') for b in (BANDS if stage in ('fixed','larger') else 'Y')}
        for stage in ['fixed','larger','catalog','subjects']}
    rows=[]
    for stage,ref in raw.items():
        for group in [*ref,'public','all']:
            if group=='public' and len(ref)==1:continue
            data={k:v for b,source in ref.items() if group=='all' or group==b or (group=='public' and b!='Y') for k,v in source['data'].items() if k in truth}
            for method in ['keyword','concept','latent','semantic','hybrid','expanded']:
                def retrieve(k,limit):
                    return hits(truth[k],data[k]['ranks'][method],limit)
                items={k:retrieve(k,10 if method!='expanded' else 13) for k in data}
                failed=[k for k in data if 'S' not in ''.join(truth[k][i] for i in pred[k]['orders']['current'][:5])]
                counts={f'hit{limit}':sum(len(retrieve(k,limit)) for k in data) for limit in [1,3,5,10,13,30,100,200,10000]}
                n=sum(truth[k].count('S') for k in data)
                rows.append(dict(stage=stage,group=group,method=method,n=len(data),totalS=n,possible=sum('S' in truth[k] for k in data),
                    covered=sum(bool(s) for s in items.values()),oracle5=sum(min(5,len(s)) for s in items.values()),
                    currentMisses=len(failed),canRescue=sum(bool(items[k]) for k in failed),**counts))
    return rows

def provider(truth,dest):
    out=[]
    for variant in ['replay','audience']:
        source=read(dest/(variant+'.json'))['simulated']
        for b in ['K','P','T','A','public']:
            ids=[k for k in source if k in truth and (b=='public' or k[0]==b)]
            nS=sum(truth[k].count('S') for k in ids)
            counts={}
            for k in ids:
                assert set(source[k]['final'])<=set(source[k]['ranked'])<=set(source[k]['admitted'])<=set(source[k]['offered'])
            for key in ['offered','admitted','ranked','final']:
                counts[key]=sum(len(set(source[k][key])) for k in ids)
                counts[key+'Strong']=sum(sum(truth[k][i]=='S' for i in set(source[k][key])) for k in ids)
                counts[key+'Covered']=sum(any(truth[k][i]=='S' for i in source[k][key]) for k in ids)
            out.append(dict(input=variant,group=b,totalS=nS,**counts,
                **total(''.join(truth[k][i] for i in source[k]['final']) for k in ids)))
    return out

def school(truth,dest,grades,packet):
    assessed=labels(grades/'real-school.grades',n=None)
    assert set(assessed)==set(packet)=={k for k in truth if k.startswith('Y')}
    rows=[]
    by_reader=[]
    overlapping=disagree=0
    for k,d in packet.items():
        assert d['n']==len(assessed[k])
        final_grades=list(assessed[k])
        for j,i in enumerate(d['aliases']):
            if i>=0:
                overlapping+=1
                disagree+=int(final_grades[j]!=truth[k][i])
                final_grades[j]=truth[k][i]
        d['grades']=''.join(final_grades)
        for m,arr in d['methods'].items():
            by_reader.append(dict(id=k,method=m,grades=''.join(final_grades[i] for i in arr),
                slots=' '.join(str(i+1) for i in arr),possible=d['grades'].count('S')))
    print('Masked:',sum(d['n'] for d in packet.values()),'overlap',overlapping,'different',disagree)
    totals={}
    for arm in list(next(iter(packet.values()))['methods']):
        totals[arm]=total(r['grades'] for r in by_reader if r['method']==arm)
    totals['pool']=dict(gradeCounts=Counter(''.join(v['grades'] for v in packet.values())),n=len(assessed),
        overlap=overlapping,disagree=disagree,canS=sum('S' in d['grades'] for d in packet.values()),
        oracle5=sum(min(d['grades'].count('S'),5) for d in packet.values()),noCues=sum(d['noCues'] for d in packet.values()))
    for arm in ['base','source','score','both','subjects','description']:
        for num,seed in enumerate(['first','repeat','third']):
            summary=read(dest/f'school-{arm}-{seed}.json')
            keep={i:r for i,r in summary['sessions'].items() if i in packet}
            counts={}
            for stage in ['source','scored','selected']:
                counts[stage]=sum(len(hits(truth[i],r[stage],500)) for i,r in keep.items())
                counts[stage+'Readers']=sum(bool(hits(truth[i],r[stage],500)) for i,r in keep.items())
            for rank in [1,5,10]:
                counts['scored'+str(rank)]=sum(len(hits(truth[i],r['scored'],rank)) for i,r in keep.items())
                counts['selected'+str(rank)]=sum(len(hits(truth[i],r['selected'],rank)) for i,r in keep.items())
            changes=[d['stability'][arm][num-1] for d in packet.values()] if num else []
            ordered=[r['ms'] for r in keep.values()]
            rows.append(dict(arm=arm,seed=seed,n=len(keep),totalS=sum(truth[k].count('S') for k in keep),
                pool=sum(r['sourceSize'] for r in keep.values()),scoredItems=sum(r['scoredSize'] for r in keep.values()),
                output=sum(r['returned'] for r in keep.values()),p50=round(float(np.median(ordered)),2),
                p95=round(float(np.percentile(ordered,95)),2),**counts,
                firstChanged=sum(c['firstChanged'] for c in changes) if num else 0,shared5=sum(c['shared'] for c in changes) if num else len(keep)*5))
    return totals,by_reader,rows

def stages(truth,pred,dest):
    allr={k:v for b in BANDS for k,v in read(dest/f'retrieval-{b}-fixed.json')['data'].items() if k in truth}
    out=[]
    for i,v in allr.items():
        g=truth[i];rank=pred[i]['orders']
        base=hits(g,v['ranks']['keyword'],10)
        broad=hits(g,v['ranks']['expanded'],13)
        for m,available in [('kwControl',base),('kwRidge',base),('expandedControl',broad),('expandedRidge',broad),('protectedRidge',broad)]:
            final=selected(g,rank[m])
            assert final<=available
            out.append(dict(id=i,method=m,total=g.count('S'),retrieved=len(available),captured=len(final),
                missing=g.count('S')-len(available),rankOmitted=len(available)-len(final),unavoidable=max(0,len(available)-5),
                avoidable=min(5,len(available))-len(final),hasPoolMatch=int(bool(available)),hit=int(bool(final))))
    return out

def timings(vals):
    return {str(n):round(float(np.percentile(vals,n)),4) for n in [50,95,100]}

def main(evidence,grades,dest):
    manifest=read(ROOT/'allocation.json')
    selected_ids=[k for k,s in manifest.items() if s['fold']=='final']
    truth=judgments(grades,selected_ids)
    pred=outcomes(evidence)
    inventories=inventory(truth,evidence,pred)
    admissions=provider(truth,evidence)
    packet=read(dest/'school-packet.json')
    tally,readers,school_stages=school(truth,evidence,grades,packet)
    flow=stages(truth,pred,evidence)
    write_rows(dest/'retrieval.csv',inventories)
    write_rows(dest/'admission.csv',admissions)
    write_rows(dest/'school-targets.csv',school_stages)
    write_rows(dest/'school-readers.csv',readers)
    write_rows(dest/'funnel.csv',flow)
    save(dest/'school-results.json',tally,True)
    replay=read(evidence/'replay.json')
    inventory_cost={}
    for file in sorted(evidence.glob('retrieval-*.json')):
        r=read(file)
        inventory_cost[file.stem]=dict(n=r['n'],buildSeconds=r['build'],ms=timings([s['ms'] for s in r['data'].values()]))
    cost=dict(current=timings([v['current']['ms'] for v in replay['out'].values()]),
        alternativesTogether=timings([v['ms'] for v in pred.values()]),
        simulated=timings([v['ms'] for v in replay['simulated'].values()]),retrieval=inventory_cost,
        selectorTotal=read(evidence/'selector.json')['ms'],resampleTotal=read(evidence/'repeat.json')['ms'])
    save(dest/'timing.json',cost,True)
    for r in inventories:
        if r['group']=='all':print('target recall',r['stage'],r['method'],*[r[k] for k in 'totalS hit10 hit13 hit30 hit200 covered oracle5 canRescue'.split()])
    for r in admissions: print('public',r['group'],r['input'],*[r[k] for k in 'totalS offeredStrong admittedStrong rankedStrong finalStrong s5 slots weak'.split()])
    for r in school_stages: print('school',r['arm'],r['seed'],*[r[k] for k in 'totalS source scored selected5 firstChanged shared5 p50 p95'.split()])
    print('MASKED',tally)
    for m in ['kwControl','kwRidge','expandedControl','expandedRidge','protectedRidge']:
        records=[r for r in flow if r['method']==m]
        print('stages',m,{k:sum(r[k] for r in records) for k in list(records[0])[2:]})
    print('runtime',cost['current'],cost['alternativesTogether'],cost['simulated'])

if __name__=='__main__':
    main(*map(Path,sys.argv[1:]))
