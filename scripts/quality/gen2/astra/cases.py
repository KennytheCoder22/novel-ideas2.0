"""Generate a reproducible eight-rating sample. Only this simulator sees the response table."""
from collections import Counter
from pathlib import Path
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parent
BANDS = 'KPTAY'
SEED = 'unfamiliar-1/18-dec'
AGE = dict(K='kids', P='preteens', T='teens', Y='teens', A='adult')
DECK = dict(K='k2', P='36', T='ms_hs', Y='ms_hs', A='adult')

def lines(name):
    return [line.strip() for line in (ROOT / name).read_text(encoding='utf-8-sig').splitlines() if line.strip()]

def read(name):
    return json.loads(Path(name).read_text(encoding='utf-8-sig'))

def save(path, data, pretty=False):
    with open(path, 'x', encoding='utf8', newline='\n') as f:
        json.dump(data, f, ensure_ascii=False, indent=2 if pretty else None, allow_nan=False)
        f.write('\n')

def draw(key, pool):
    return sorted(pool, key=lambda i: hashlib.sha256(f'{SEED}/{key}/{i}'.encode()).digest())

def response(label):
    return {'+':'like', '-':'dislike', '.':'skip'}[label]

def votes(cards, responses, order, stop=8):
    result, seen = [], 0
    for i in order:
        action = response(responses[i])
        result.append(dict(cards[i]['sig'], action=action, weight=int(action!='skip')))
        seen += int(action != 'skip')
        if seen == stop:
            break
    return result

def simulate():
    cards = read(ROOT/'cards.json')
    cases, secret = {}, {}
    for b in BANDS:
        profiles = {i:(t, text) for i,t,text in [s.split('|') for s in lines(b+'.intents')]}
        answers = {i:raw.replace(' ','') for i,raw in [r.split('|') for r in lines(b+'.reactions')]}
        assert len(profiles) == 24 and set(profiles) == set(answers)
        # A complete 6/6/12 per band and a balanced low-recognition total across all bands.
        for low in (False, True):
            ids = draw('split', [i for i,(kind,_) in profiles.items() if (kind=='low')==low])
            q = (len(ids)+1)//4
            for j,ident in enumerate(ids):
                fold = 'dev' if j < q else 'validation' if j < 2*q else 'final'
                response_table = answers[ident]
                assert len(response_table) == 24 and set(response_table) <= set('+-')
                # Two thirds versus one third recognition on this deliberately familiar panel.
                # Availability is drawn independently of valence. It is identical across policies.
                known = set(draw('known/'+ident, range(24))[:8 if low else 16])
                masked = ''.join(label if i in known else '.' for i,label in enumerate(response_table))
                order = draw('presentation/0/'+ident, range(24))
                history = votes(cards[b], masked, order)
                assert sum(v['weight'] for v in history) == 8
                cases[ident] = dict(band=b, ageBand=AGE[b], deckKey=DECK[b], votes=history)
                secret[ident] = dict(fold=fold, category=profiles[ident][0], panel=masked)
        assert Counter(secret[i]['fold'] for i in profiles) == dict(dev=6,validation=6,final=12)
    return dict(sorted(cases.items())),dict(sorted(secret.items()))

if __name__ == '__main__':
    payload, manifest = simulate()
    out = Path(sys.argv[1])
    save(out/'sessions.json', payload)
    save(out/'allocation.json', manifest, True)
    print(len(payload),'cases, likes',sorted(Counter(sum(v['action']=='like' for v in c['votes']) for c in payload.values()).items()))
    for fold in ['dev','validation','final']:
        print(fold, Counter(m['category'] for m in manifest.values() if m['fold']==fold))
        print(' '.join(i for i in manifest if manifest[i]['fold']==fold))
