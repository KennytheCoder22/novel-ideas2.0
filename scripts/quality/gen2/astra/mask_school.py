"""Pool school recommendations before judging. All files produced here must stay local."""
from collections import Counter
import math
from pathlib import Path
import sys
from cases import ROOT, read, save, draw, lines
sys.path.insert(0, str(Path.cwd()/'scripts'/'quality'))
from discovery import tokens, concepts, identity, FIELDS

ARMS = ('base','source','score','both')
def data(record):
    # Omit title, call number and query. Require real descriptive evidence.
    return ' '.join([record['description'],*record.get('subjects',[]),*record.get('genres',[])])

def features(text,side):
    return set(tokens(text)) | {'#'+key for key in concepts(text,side)}

def rerank(votes,eligible,records,idf):
    # Availability-first union of already selected books under the four ablations.
    # No assumed positive taste from skips, negative-only or silent matches.
    likes,dislikes=Counter(),Counter()
    for vote in votes:
        if vote['action']=='skip':
            continue
        text=' '.join(s for f in FIELDS for s in vote.get(f,[]))
        (likes if vote['action']=='like' else dislikes).update(features(text,0))
    def score(book):
        row=features(data(records[book]),1)
        pos=sum(idf.get(k,0)*math.sqrt(likes[k]) for k in row)
        neg=sum(idf.get(k,0)*math.sqrt(dislikes[k]) for k in row)
        return (pos-.45*neg)/(5+len(row))**.5
    return sorted(eligible,key=lambda k:-round(score(k),8))

def main(root,out):
    inventory=read(root/'school-private.json')
    records={r['localId']:r for r in inventory}
    frequency=Counter(k for r in inventory for k in features(data(r),1))
    idf={k:math.log((1+len(records))/(n+1)) for k,n in frequency.items()}
    lists={arm:read(out/f'new-{arm}-first.json') for arm in ARMS}
    cases=read(ROOT/'sessions.json')
    manifest=read(ROOT/'allocation.json')
    intentions={key:t for key,_,t in [line.split('|') for line in lines('Y.intents')]}
    # Standardized titles are used only to reuse previous grades, never to rerank.
    shelf=[t.split('|')[0] for t in lines('Y.shelf')]
    from collections import defaultdict
    reuse=defaultdict(list)
    for arm in ARMS:
        measured=read(ROOT/'evidence'/f'school-{arm}-first.json')['sessions']
        for key,case in measured.items():
            for i,position in enumerate(case['selected']):
                if position:
                    reuse[lists[arm][key][position-1]].append(i)
    assert all(len(set(values))==1 for values in reuse.values())
    encoded,packets={},[]
    for key,v in cases.items():
        if v['band']!='Y' or manifest[key]['fold']!='final':continue
        methods={arm:baseline[key][:5] for arm,baseline in lists.items()}
        eligible=list(dict.fromkeys(r for candidates in lists.values() for r in candidates[key]))
        by_work={}
        for book in rerank(v['votes'],eligible,records,idf):
            row=records[book]
            by_work.setdefault((identity(row['title']),identity(row['author'])),book)
        methods['union']=list(by_work.values())[:5]
        assert all(len(ids)==5 for ids in methods.values())
        pool=draw('grade/'+key,{i for ids in methods.values() for i in ids})
        ordinal={book:key+'-'+str(n+1).zfill(2) for n,book in enumerate(pool)}
        encoded[key]={'methods':{m:[ordinal[i] for i in ids] for m,ids in methods.items()},
            'aliases':{ordinal[i]:reuse[i][0] for i in pool if i in reuse},
            'eligible':len(eligible)}
        packets.append(key+' | '+intentions[key])
        for book in pool:
            r=records[book]
            packets.append(' | '.join((ordinal[book],r['title'],r['author'],r['description'].replace('\n',' '))))
        packets.append('')
    assert len(encoded)==12
    save(out/'unmask-school.json',encoded,True)
    with open(out/'mask-school.txt','x',encoding='utf8') as f:
        f.write('\n'.join(packets))
    print(len(packets)-24,'masked items')

if __name__=='__main__':
    main(Path(sys.argv[1]),Path(sys.argv[2]))
