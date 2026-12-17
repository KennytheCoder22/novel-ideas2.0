"""Compare candidate sets against partial, session-specific judgments."""
import argparse
from collections import Counter
import json
from pathlib import Path
from discovery import Index, identity


def evaluate(data, provider=False):
    inputs = data["sessions"]
    keys = data["providerKeys"] if provider else list(inputs)
    books = data["provider" if provider else "books"]
    indexes = {band: Index(books, band) for band in sorted({inputs[k]["band"] for k in keys})}
    totals, rows = Counter(), {}
    for key in keys:
        session = inputs[key]
        index = indexes[session["band"]]
        rankings = index.search(session["votes"])
        labels = {identity(t): grade for t, grade in session["judgments"]}
        strong = {k for k, grade in labels.items() if grade == "S"}
        catalog = dict(zip(index.ids, index.titles))
        matched = strong.intersection(catalog)
        totals.update(sessions=1, strong=len(strong), inCatalog=len(matched))
        row = {"strong": len(strong), "inCatalog": len(matched)}
        for name, ids in rankings.items():
            row[name] = [[catalog[k], labels.get(k, "?")] for k in ids[:13]]
            for depth in (5, 10, 13):
                selected = ids[:depth]
                hits = len(strong.intersection(selected))
                totals[f"{name}@{depth}"] += hits
                totals[f"{name}Coverage@{depth}"] += int(hits > 0)
                totals[f"{name}Weak@{depth}"] += sum(labels.get(k) == "W" for k in selected)
                totals[f"{name}Unknown@{depth}"] += sum(k not in labels for k in selected)
                totals[f"{name}Returned@{depth}"] += len(selected)
        for depth in (5, 10):
            control, trial = (set(rankings[n][:depth]) for n in ("keyword", "hybrid"))
            lost = sorted(strong & (control - trial))
            gained = sorted(strong & (trial - control))
            row[f"lost@{depth}"] = [catalog[k] for k in lost]
            row[f"gained@{depth}"] = [catalog[k] for k in gained]
            row[f"newWeak@{depth}"] = [catalog[k] for k in sorted(trial - control) if labels.get(k) == "W"]
            totals[f"lostSessions@{depth}"] += int(len(lost) > len(gained))
            totals[f"gainedSessions@{depth}"] += int(len(gained) > len(lost))
            totals[f"lostOnlyStrong@{depth}"] += int(bool(strong & control) and not strong & trial)
        # Compare expansion both to the protected baseline and to an equal budget.
        trial = set(rankings["expanded"])
        for size in (10, 13):
            control = set(rankings["keyword"][:size])
            added = strong & (trial - control)
            removed = strong & (control - trial)
            row[f"expandedLostVs{size}"] = [catalog[k] for k in sorted(removed)]
            row[f"expandedGainedVs{size}"] = [catalog[k] for k in sorted(added)]
            row[f"expandedNewWeakVs{size}"] = [catalog[k] for k in sorted(trial - control) if labels.get(k) == "W"]
            totals[f"expandedLossesVs{size}"] += int(len(removed) > len(added))
            totals[f"expandedWinsVs{size}"] += int(len(added) > len(removed))
            totals[f"expandedLostOnlyStrongVs{size}"] += int(bool(strong & control) and not strong & trial)
        rows[key] = row
    return {"catalogs": {k: [len(idx.ids), idx.digest] for k, idx in indexes.items()},
            "totals": dict(totals), "rows": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = json.loads(args.inputs.read_text(encoding="utf8"))
    results = {"sourceHash": data["sourceHash"], "study": evaluate(data), "provider": evaluate(data, True)}
    for name in ("study", "provider"):
        totals = results[name]["totals"]
        print(name, "Strong hits / sessions with a hit / known weak hits")
        for method in ("keyword", "latent", "concept", "semantic", "hybrid", "expanded"):
            for k in ((13,) if method == "expanded" else (10, 13)):
                print(method, k, *(totals[f"{method}{metric}@{k}"] for metric in ("", "Coverage", "Weak")))
    with args.output.open("x", encoding="utf8") as out:
        json.dump(results, out, indent=2, ensure_ascii=False)
