from pathlib import Path
from cases import ROOT,save
import sys,hashlib

def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b'\r\n',b'\n')).hexdigest()

def lock(grades):
    paths=[f for f in ROOT.glob('*') if f.is_file() and f.name not in ('lock.json','README.md','report.md')]
    paths+=list((ROOT/'evidence').glob('*.json'))
    data={p.relative_to(ROOT).as_posix():digest(p) for p in paths}
    for p in sorted(grades.glob('*.grades')):
        data['grades/'+p.name]=digest(p)
    return data

if __name__=='__main__':
    save(ROOT/'lock.json',lock(Path(sys.argv[1])),True)
