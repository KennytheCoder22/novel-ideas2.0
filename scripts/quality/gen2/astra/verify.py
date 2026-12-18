"""Run offline regression assertions for the published investigation with no private inputs."""
from pathlib import Path
from collections import Counter
import csv
import sys
import numpy as np
from cases import ROOT,BANDS,read,simulate,lines
from assess import total
from lock import digest
from calibrate import judgments,train,outcomes,estimate
from sensitivity import threshold_scan,phrase_labels

def main(grades):
    fixed=read(ROOT/'lock.json')
    for path,expected in fixed.items():
        file=grades/path[7:] if path.startswith('grades/') else ROOT/path
        assert digest(file)==expected,path
    assert len(fixed)==96
    payload,alloc=simulate()
    assert payload==read(ROOT/'sessions.json') and alloc==read(ROOT/'allocation.json')
    assert all(sum(v['action']!='skip' for v in r['votes'])==8 for r in payload.values())
    truth=judgments(grades,sorted(alloc))
    assert sum(len(t) for t in truth.values())==3840
    stage=ROOT/'corrected'
    raw=lines('K.books')
    raw[27],raw[28]=raw[28],raw[27]
    assert raw==lines('corrected/K.books')
    data=outcomes(ROOT/'evidence')
    data.update(read(stage/'predictions-K.json'))
    model=read(stage/'calibration.json')
    dev,val,test=[{k:v for k,v in truth.items() if alloc[k]['fold']==fold} for fold in ['dev','validation','final']]
    assert len(dev)==len(val)==30 and len(test)==60
    trained=train(data,dev)
    assert all(np.allclose(model[k]['beta'],trained[k]['beta']) for k in ['S','W'])
    assert threshold_scan(phrase_labels(data,val,trained))==model['threshold']==.18
    table=list(csv.DictReader((stage/'readers.csv').open(encoding='utf8')))
    grouped={}
    for row in table:
        key,method=row['id'],row['method']
        pos=[int(n)-1 for n in row['positions'].split()]
        assert len(pos)==len(set(pos)) and all(0<=i<32 for i in pos)
        assert ''.join(truth[key][j] for j in pos)==row['grades']
        if method in data[key]['orders']:
            assert pos==data[key]['orders'][method][:5]
        if row['fold']=='final':grouped.setdefault(method,[]).append(row['grades'])
    for m,expected in [('current',(6,23,42,30,154)),('ridge',(22,71,97,47,106)),('gate',(21,63,84,40,57))]:
        t=total(grouped[m])
        assert tuple(t[v] for v in ['s1','s3','s5','covered','weak'])==expected
    assert all(len(v)==60 for v in grouped.values())
    for name in ['results','corrected']:
        with (ROOT/name/'funnel.csv').open(encoding='utf8') as f:
            for r in csv.DictReader(f):
                assert int(r['total'])==sum(int(r[k]) for k in ['captured','missing','unavoidable','avoidable'])
    assert read(stage/'school-results.json')==read(ROOT/'results'/'school-results.json')
    print('OK:',len(fixed),'lock digests;',len(payload),'histories; 3,840 grades;',len(table),'reader-method rows;',len(grouped),'methods; calibration, stage accounting and correction.')

if __name__=='__main__':
    main(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT.parent/'grades')
