"""Offline candidate retrieval. No network, user profiles, grades or product dependencies."""
import html
import re
import unicodedata
from collections import Counter
from hashlib import sha256
import json

import numpy as np

# Each coordinate connects phrases on a swipe card to evidence in a synopsis.
# These rules describe story experiences, never book or card identities.
BRIDGES = {
    "deduction": (r"whodunn?it|detective|mystery|investigation|case solving",
                  r"investigat\w+|detectives?|suspects|follow\w* (?:the )?clues|solve\w* (?:a |the )?(?:crime|murder|mystery)|killer (?:is )?among"),
    "deception": (r"deception|heist|spy|cat and mouse|crime|undercover",
                  r"undercover|con artist|spies|spy|heist|double life|disguise|scams?|blackmail"),
    "spaceflight": (r"space|astronaut|interstellar|starship", r"astronauts?|space(?:ship|craft)s?|starships?|orbits?|space station|outer space|solar system|moon base|alien planet"),
    "making": (r"invent\w*|building|engineering|creativity|robots?", r"invent\w*|contraptions?|gadgets?|builds? (?:a|an|their|her|his) \w+|tinker\w*|robots?"),
    "teamwork": (r"teamwork|team (?:building|formation|up|growth)|found family|loyal crew|unlikely allies",
                 r"join\w* forces|band together|team\w* up|unlikely allies|work together|ragtag|crew of|group of friends"),
    "survival": (r"survival|dystopia\w*|escape and pursuit|post apocalypse",
                 r"(?:must|to) survive|survival|stay alive|deadly trials?|fight for (?:their|his|her) life|end of humanity|last survivors?"),
    "rebellion": (r"resistance|rebellion|dystopia\w*", r"overthrow|rebels?|uprising|revolt|oppressive|resistance|dictator"),
    "quest": (r"quest\w*|fantasy|magic\w*|wizard\w*|dragon\w*", r"quests?|curses?|enchanted|wizards?|sorcer\w*|dragons?|magic\w*|witch\w*|shapeshift\w*"),
    "comedy": (r"playful|comedy|funny|humor\w*|silly|slapstick", r"humou?r\w*|hilarious|laugh out loud|pranks?|misadventures?|funny|jokes?|mischief|silly|slapstick"),
    "belonging": (r"outsider\w*|self acceptance|identity|coming of age|misfits?|bullying", r"fit in|outcasts?|bull\w*ing|belong\w*|misfits?|outsiders?|new school|coming of age|identity"),
    "friendship": (r"loyal friends|friendship|best friends|friend group", r"befriend\w*|friendship|best friends?|unlikely friends|make friends"),
    "sport": (r"sports?|athletes?|basketball|soccer|volleyball|football|baseball", r"varsity|tournament|coach|athletes?|basketball|wrestl\w*|baseball|playoffs|soccer|football|team captain"),
    "courtship": (r"love story|courtship|romance|romantic|first love|lovers|fake relationship", r"fall\w* in love|romance|romantic|marriage of convenience|suitors?|courtship|fake dating|first love"),
    "period": (r"historical|period drama|postwar|history|old hollywood", r"(?:in|of|during|year) (?:1[5-9]\d\d)|victorian|world war|postwar|civil war|regency"),
    "haunting": (r"supernatural|paranormal|ghost\w*|horror|gothic|spooky", r"haunt\w*|ghosts?|spirits of the dead|undead|zombies?|vampires?|horror"),
    "creatures": (r"animals?|talking animals|animal friends", r"animals?|penguins?|bears?|rabbits?|dogs?|cats?|chickens?|ducklings?|mice|mouse|fox|turtles?|pupp\w+"),
}
STOP = set("and are for the with his her they their that this but has from into who she its them when what have will more about only than can one all out was not like book books media movie series game video games children teen adult kids age illustrated fiction novel juvenile story characters adventure protagonist plot young animation schoolage".split())
FIELDS = ("tags", "genres", "themes", "tones", "characterDynamics", "storyEvidence", "narrativeTraits")


def normalize(text):
    return " ".join(re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKD", text).lower()))


def identity(title):
    return normalize(re.sub(r"(?i)\s*/\s*(?:book|vol(?:ume)?)\s*\d+\s*/?\s*$", "", title))


def tokens(text):
    return [word for word in normalize(text).split() if len(word) > 2 and word not in STOP]


def passages(synopsis):
    text = re.sub("<[^>]+>", " ", html.unescape(synopsis))
    text = re.split(r"\b(?:keywords?|tags|search terms|also by|series order|reviews?)\s*:|what readers are saying", text, flags=re.I)[0]
    for part in re.split(r"(?<=[.!?])\s+", text):
        if re.search(r"fans of|author of|readers of|praise for|if you (?:like|love)", part, re.I):
            continue
        chunks = re.split(r"[,;|]", part)
        if len(chunks) >= 5 and sum(len(c.split()) <= 5 for c in chunks) >= .75 * len(chunks):
            continue
        if part.strip():
            yield part.strip()


def concepts(text, side):
    norm = normalize(text)
    return {name for name, pair in BRIDGES.items()
            for hit in re.finditer(r"\b(?:" + pair[side] + r")\b", norm)
            if not re.search(r"\b(?:no|never|not|without)(?: \w+){0,3} $", norm[:hit.start()])}


def unit(matrix):
    return matrix / np.maximum(1e-10, np.linalg.norm(matrix, axis=-1, keepdims=True))


def evidence(signals):
    words, topics = Counter(), Counter()
    rated = set()
    for vote in signals:
        if vote["action"] not in {"like", "dislike"}:
            continue
        key = identity(vote["title"])
        if key in rated:
            continue
        rated.add(key)
        text = " | ".join(tag for f in FIELDS for tag in vote.get(f, []))
        direction = 1 if vote["action"] == "like" else -1
        for store, features in ((words, set(tokens(text))), (topics, concepts(text, 0))):
            for feature in features:
                store[feature] += direction
    return rated, words, topics


def vector(counts, keys):
    values = np.array([counts[k] for k in keys], dtype=float)
    return np.sqrt(np.abs(values)) * np.where(values < 0, -0.6, 1)


class Index:
    def __init__(self, records, band):
        # No session IDs or query frequency. Resolve duplicate records deterministically.
        unique = {}
        for row in records:
            if row["band"] != band:
                continue
            key = identity(row["title"])
            if not key:
                continue
            entry = (row["title"], row["synopsis"])
            unique[key] = max(unique.get(key, ("", "")), entry, key=lambda x: (len(x[1]), x))
        if not unique:
            raise ValueError("Empty catalog for " + band)
        self.ids = sorted(unique)
        self.titles = [unique[k][0] for k in self.ids]
        self.digest = sha256(json.dumps(sorted(unique.items())).encode()).hexdigest()
        counts, self.support = [], []
        for key in self.ids:
            title, synopsis = unique[key]
            sentences = list(passages(synopsis))
            counts.append(Counter(tokens(title + " " + " ".join(sentences))))
            self.support.append(set().union(*(concepts(p, 1) for p in sentences)))

        self.terms = sorted(set().union(*counts))
        tf = np.array([[row[t] for t in self.terms] for row in counts], dtype=float)
        n = len(counts)
        df = (tf > 0).sum(axis=0)
        self.idf = np.log(1 + (n - df + .5) / (df + .5))
        length = tf.sum(axis=1, keepdims=True)
        self.bm25 = self.idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * length / max(1, length.mean())))

        # Corpus-only latent semantic indexing. Fit before seeing any votes or grades.
        matrix = unit(np.log1p(tf) * self.idf)
        eigenvalues, basis = np.linalg.eigh(matrix @ matrix.T)
        keep = np.flatnonzero(eigenvalues > 1e-9)[-max(2, int(np.sqrt(n))):]
        self.projection = (matrix.T @ basis[:, keep]) / np.sqrt(eigenvalues[keep])
        self.documents = unit(matrix @ self.projection)
        self.topics = unit(np.array([[float(k in row) for k in BRIDGES] for row in self.support]))

    def search(self, signals):
        rated, words, topics = evidence(signals)
        q = vector(words, self.terms)
        lexical = self.bm25 @ q
        # Negatives can suppress a similarity but cannot create a match
        # through a negative dot product in the latent space.
        def similarity(weights):
            return np.maximum(0, self.documents @ unit((weights * self.idf) @ self.projection))

        latent = similarity(q.clip(min=0)) - 0.6 * similarity((-q).clip(min=0))
        concept = self.topics @ unit(vector(topics, BRIDGES))

        def order(scores):
            return sorted((i for i, score in enumerate(scores) if self.ids[i] not in rated and score > 1e-8),
                          key=lambda i: (-round(scores[i], 9), self.ids[i]))

        keyword = order(lexical)
        semantic = order(.75 * concept + .25 * latent)
        # Reciprocal rank fusion. Missing results contribute zero, including cold starts.
        fused = np.zeros(len(self.ids))
        for ranking in [keyword, semantic]:
            for rank, i in enumerate(ranking, 1):
                fused[i] += 1 / (10 + rank)
        # Second policy: preserve the first ten keyword hits, spend at most
        # three extra slots on new semantic candidates. Never force a filler.
        first = keyword[:10]
        extra = [i for i in semantic if i not in first][:3]
        methods = {"keyword": keyword, "latent": order(latent), "concept": order(concept),
                   "semantic": semantic, "hybrid": order(fused), "expanded": first + extra}
        return {name: [self.ids[i] for i in ids] for name, ids in methods.items()}
