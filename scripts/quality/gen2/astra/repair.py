"""Correct a single transposition of two metadata rows, leaving the original lock untouched.

Pass an empty scratch location, private historical directory, grades, and fresh result path.
Post-lock correction reconstructs the same scoring, calibration and analysis procedures.
"""
import hashlib
import os
import json
import shutil
import subprocess
import sys
from pathlib import Path
from cases import ROOT,read,lines,save
from lock import digest

def stage(scratch,private):
    assert not scratch.exists()
    scratch.mkdir(parents=True)
    fixed=read(ROOT/'lock.json')
    for key,sha in fixed.items():
        if '/' in key:continue
        src=ROOT/key
        assert digest(src)==sha,key
        shutil.copyfile(src,scratch/key)
    topics=lines('K.books')
    titles=lines('K.shelf')
    assert titles[27].startswith('Actual Size|') and titles[28].startswith('Over and Under the Pond|')
    assert 'across a pond' in topics[27] and 'actual size' in topics[28]
    topics[27],topics[28]=topics[28],topics[27]
    (scratch/'K.books').write_text('\n'.join(topics)+'\n',encoding='utf8',newline='\n')
    evidence=scratch/'evidence'
    evidence.mkdir()
    # Other cohorts' source retrieval, school measurements, and panel selector do not use K summary rows.
    for src in (ROOT/'evidence').glob('*.json'):
        if (src.name.startswith('school-') or src.name=='selector.json' or
          (src.name.startswith('retrieval-') and not src.name.startswith('retrieval-K-'))):
            assert digest(src)==fixed['evidence/'+src.name]
            shutil.copyfile(src,evidence/src.name)
    # Only the two affected retrieval indexes need rebuilding.
    import retrieve
    retrieve.lines=lambda name:(scratch/name).read_text(encoding='utf-8-sig').splitlines()
    for stage,rows in retrieve.materials('K',private):
        result=retrieve.inspect(rows,'K',read(scratch/'sessions.json'))
        save(evidence/f'retrieval-K-{stage}.json',result)
    return evidence

def main(scratch,private,grades,dest):
    assert not dest.exists()
    evidence=stage(scratch,private)
    dest.mkdir(parents=True)
    shutil.copyfile(ROOT/'results'/'school-packet.json',dest/'school-packet.json')
    shutil.copyfile(scratch/'K.books',dest/'K.books')
    def run(name,*args):
        print('Running',name,flush=True)
        runtime=['node'] if name.endswith('.cjs') else [sys.executable,'-B','-X','utf8']
        result=subprocess.run([*runtime,str((scratch if (scratch/name).is_file() else ROOT)/name),*map(str,args)],
            capture_output=True,text=True,encoding='utf8')
        if result.returncode:
            print(result.stdout,result.stderr)
            result.check_returncode()
    run('replay.cjs',evidence)
    run('replay.cjs',evidence,'audience')
    run('predict.py',evidence)
    run('stability.py',evidence)
    run('repeat.cjs',evidence)
    for b in 'PTAY':
        before=read(ROOT/'evidence'/f'predictions-{b}.json')
        after=read(evidence/f'predictions-{b}.json')
        for k in before:
            assert before[k]['orders']==after[k]['orders'] and before[k]['confidence']==after[k]['confidence']
    run('calibrate.py',evidence,grades,dest)
    run('assess.py',evidence,grades,dest)
    run('stages.py',evidence,grades,dest)
    for f in ['predictions-K.json','retrieval-K-larger.json','retrieval-K-fixed.json','policies-K.json']:
        shutil.copyfile(evidence/f,dest/f)
    print('Verified identical non-K method orders and confidence inputs.')
    print('Original gate', read(ROOT/'results'/'calibration.json')['threshold'], 'corrected',read(dest/'calibration.json')['threshold'])

if __name__=='__main__':
    os.environ['OPENBLAS_NUM_THREADS']='1'
    main(*map(Path,sys.argv[1:]))
