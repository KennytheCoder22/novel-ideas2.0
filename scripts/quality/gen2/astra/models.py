"""Competing methods. No case ID lookup, intent descriptions or judgments."""
from collections import Counter
from functools import lru_cache
import math
import re
import numpy as np
from cases import lines, read, ROOT

# Aliases reconcile vocabulary, never identify works. All feature counts are binary per item.
ALIAS = dict(peril='danger',fear='dread',ensemble='crew',dreams='effort',training='effort',trust='loyalty',
             empathy='care',surreal='wonder',rules='power',folklore='immersion',change='growth')
GENRES = frozenset('ordinary fantasy mystery comedy scifi history action animal romance science horror sport'.split())
MEDIA = {'books':1.45,'movies':1.,'tv':1.,'games':.60,'youtube':.85,'podcasts':.85,'albums':.50}

def features(topic,tags):
    assert set(topic.split())<=GENRES
    return {ALIAS.get(k,k) for k in (topic+' '+tags).split()}

def unit(x):
    return x/np.maximum(1e-9,np.linalg.norm(x,axis=-1,keepdims=True))

def order(values):
    return np.argsort(-np.round(values,9),kind='stable').tolist()

def logistic(x):
    return 1/(1+np.exp(-np.clip(x,-30,30)))

def vector(x,mode='all'):
    # Eliminate broad categories for the experience-only comparison.
    if mode=='genre':return x[:,:len(GENRES)]
    if mode=='experience':return x[:,len(GENRES):]
    return x

# A deliberately literal lower-cost vocabulary projection of the app's existing card fields.
CUES = {
'ordinary':'realistic|contemporary|slice of life|school life|everyday','scifi':'sci fi|science fiction|dystopi|futuris|space',
'mystery':'mystery|investigat|detective|crime','fantasy':'magic|fantasy|wizard','action':'action|adventure|fast pace',
'comedy':'comedy|funny|silly|humor','horror':'horror|scary|spooky|supernatural','romance':'romance|lovers|love story',
'science':'science|engineer|inventor|technology|educational','animal':'animal|nature|pets|wildlife','sport':'sport|soccer|basketball|rac[ei]ng|football',
'history':'history|historical','crew':'team|crew|group|allies','friends':'friend|bonding','family':'parent|family|siblings?|brother|sister',
'identity':'identity|self discovery|coming of age|belonging','empathy':'empat|compassion','tender':'tender|heartfelt|warm|uplifting',
'journey':'journey|quest|travel','moral':'moral|ethic|antihero','ideas':'ideas|philosoph|thoughtful|concept|complex|existential',
'space':'space|astronaut','nature':'nature|wildli|forest','survive':'surviv','clues':'mystery|detective|investiga|deduct|clues',
'deception':'deception|heist|manipulat|betray|lies','power':'power|oppress|societ|politic|rebell|authority|corrupt',
'feelings':'emotion|feelings|sadness','grief':'loss|grief|bereave|death','inner':'psycholog|introspect|inner','care':'rescue|care|protect',
'calm':'quiet|peaceful|cozy|calm|gentle','danger':'peril|danger|battle|violent|war','dread':'dark|horror|scary|haunt|creepy',
'joke':'silly|slapstick|funny|goofy|absurd','wit':'witty|satire|clever|smart humor','wonder':'wonder|awe|imaginat',
'play':'playful|interactive|sandbox','make':'creat|build|invent|engineer|construct','solve':'solv|puzzle|strateg|logic|investigat',
'explore':'explor|discover','effort':'mastery|training|persever|practice|underdog','contest':'competi|rival|tournament|contest',
'art':'artist|music|paint|creativity','school':'school|classroom','outsider':'outsider|misfit|underdog|outcast',
'home':'home|bedtime|routine','voice':'diary|confessional|voice','visual':'graphic|picture book|visual|illustrat',
'time':'time loop|time travel|nonlinear','reversal':'twist|surprise|reveal|unpredictable','agency':'rebel|independen|rule breaking|resistance'
}

@lru_cache(maxsize=64)
def project(words):
    return {ALIAS.get(t,t) for t,r in CUES.items() if re.search(r,words)}

class Shelf:
    def __init__(self,b):
        raw=read(ROOT/'cards.json')[b]
        self.cardindex={c['sig']['title']:i for i,c in enumerate(raw)}
        self.medium=np.array([r['medium'] for r in raw]+['albums']*6)
        self.transfer=np.array([MEDIA[m] for m in self.medium])
        self.booktitles=[v.split('|')[0] for v in lines(b+'.shelf')]
        self.rows=[r.split('|') for r in lines(b+'.books')]
        self.descriptions=[v[2] for v in self.rows]
        self.topics=[v[0] for v in self.rows]
        card=[features(*v.split('|')) for v in lines(('T' if b=='Y' else b)+'.tags')]
        card.extend(features(*v.split('|')[2:]) for v in lines('albums.tags'))
        books=[features(*v[:2]) for v in self.rows]
        fields='tags genres tones themes narrativeTraits storyEvidence characterDynamics'.split()
        rawcards=[project(' '.join(t.lower() for key in fields for t in c['sig'].get(key,[])).replace('_',' ').replace('-',' ')) for c in raw]
        self.vocab=sorted(GENRES)+sorted(set.union(*(card[:24]+books+rawcards))-GENRES)
        def matrix(items):
            return np.array([[float(k in row) for k in self.vocab] for row in items])
        self.x=matrix(card)
        self.books=matrix(books)
        self.raw=matrix(rawcards)
        assert self.x.shape[0]==30 and self.books.shape[0]==32
        self.B=unit(self.books)
        self.X=unit(self.x)
        self.sim=self.B@self.X.T
        self.kernel=self.X@self.X.T
        self.rare=1+np.log((25)/(self.x[:24].sum(0)+1))
        self.rarity=self.x@self.rare/self.x.sum(1)
        self.diversity=self.B@self.B.T
        self.counter=np.maximum(self.books.sum(0),1)
        self.prior=self._prior()

    def signals(self,votes):
        chosen=[(self.cardindex[v['title']],1 if v['action']=='like' else -1) for v in votes if v['action']!='skip']
        assert len({i for i,_ in chosen})==len(chosen)
        return np.array([i for i,_ in chosen],int),np.array([j for _,j in chosen],float)

    def _prior(self):
        # One hidden attraction, optional independent aversion, plus a no-cue option.
        # The prior is independent of display order and response tables.
        f=self.x.shape[1]
        yes=np.array([.8/f]*f+[.2]); no=np.array([.55/f]*f+[.45])
        joint=np.outer(yes,no)
        joint[np.arange(f),np.arange(f)]=0
        return joint/joint.sum()

    def bayes(self,idx,y):
        w=np.log(np.maximum(1e-14,self.prior))
        for i,v in zip(idx,y):
            a=np.r_[self.x[i],0]
            p=.28+.44*a[:,None]-.17*a[None,:]-.25*np.outer(a,a)
            w += np.log(p if v==1 else 1-p)*self.transfer[i]
        post=np.exp(w-w.max());post/=post.sum()
        obs=np.c_[self.books,np.zeros(len(self.books))]
        return .28+.44*(obs@post.sum(1))-.17*(obs@post.sum(0))-.25*np.sum((obs@post)*obs,axis=1)

    def fit(self,idx,y,mode='all',transfer=True,negative=.5,rare=False):
        if mode=='raw':
            x=unit(self.raw[idx]);b=self.B
        else:
            x=vector(self.x[idx],mode)
            b=vector(self.books,mode)
            if rare:
                factor=vector(self.rare[None,:],mode)**.5
                x=x*factor
                b=b*factor
            x=unit(x);b=unit(b)
        wt=np.where(y>0,1.,-negative)
        if transfer: wt=wt*self.transfer[idx]
        if len(idx)==0: return np.zeros(32)
        # The distance is computed in a regularized feature space, not from shelf judgments.
        return (b@x.T)@np.linalg.solve(x@x.T+np.eye(len(idx))*.80,wt)

    def support(self,idx,y):
        pos,neg=idx[y>0],idx[y<0]
        count=self.x[pos].sum(0)
        aversion=self.x[neg].sum(0)
        hit=(self.books@(count>=2).astype(float))
        risk=(self.books@((aversion>=2)&(count==0)).astype(float))
        return hit,risk

    def models(self,idx,y):
        ridge=self.fit(idx,y)
        hit,risk=self.support(idx,y)
        raw=self.fit(idx,y,'raw')
        positive=self.fit(idx,y,negative=0)
        balanced=self.fit(idx,y,transfer=False)
        no_neg=self.fit(idx[y>0],y[y>0])
        attraction=self.sim[:,idx[y>0]]
        same=self.sim[:,idx]@np.where(y>0,1.,-.5)
        largest=attraction.max(1) if attraction.shape[1] else np.zeros(32)
        # A dislike requires recurrence and no same-feature like to count as a penalty here.
        repeated=no_neg-.15*risk
        return dict(genre=self.fit(idx,y,'genre'),experience=self.fit(idx,y,'experience'),rawCards=raw,
            ridge=ridge,uniform=balanced,rare=self.fit(idx,y,rare=True),bayes=self.bayes(idx,y),
            positives=no_neg,contrastOnly=positive,repeated=repeated,nearest=largest,
            cosine=same,veto=self.fit(idx,y,negative=1.50),corroborate=ridge+.08*hit-.06*risk)

    def cap(self,ranking,idx,y):
        hit,risk=self.support(idx,y)
        candidates=idx[y>0]
        above=(self.sim[:,candidates].max(1) if candidates.size else np.zeros(32))
        # A strong specific neighbor or two independent votes agreeing on one feature.
        return [i for i in ranking if (hit[i]>0 or above[i]>=.42) and risk[i]<=hit[i]]

    def diverse(self,values):
        queue=order(values)
        selected=[]
        while queue and len(selected)<10:
            penalty=np.max(self.diversity[:,selected],1) if selected else np.zeros(32)
            best=max(queue,key=lambda i:values[i]-.18*penalty[i])
            selected.append(best);queue.remove(best)
        return selected
