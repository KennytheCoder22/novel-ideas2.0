"""Compare supplements against identical frozen keyword requests in both scopes."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from discovery import Index, identity
from expansion import additions, plans


def expand(data, captures, school_bytes, refill=False):
    school = json.loads(school_bytes)
    counts = Counter(r["title"] for r in school)
    # Engine fixture joins are by title. Do not attach ambiguous editions or
    # an unrelated location to a saved result with the same display title.
    previous = {(r["band"], r["title"]) for r in data["books"]}
    rows = data["books"] + data["provider"] + [
        dict(band="YVHS Teens", title=r["title"], synopsis=r["description"])
        for r in school if counts[r["title"]] == 1 and ("YVHS Teens", r["title"]) not in previous]
    original = plans(data, captures)
    outputs = {method: dict(sourceHash=data["sourceHash"], method=method,
                            schoolHash=hashlib.sha256(school_bytes).hexdigest(), study={}, provider={})
               for method in (("semantic",) if refill else ("semantic", "keyword"))}
    for band in sorted({r["band"] for r in rows}):
        index = Index(rows, band)
        titles = dict(zip(index.ids, index.titles))
        print(band, len({identity(r["title"]) for r in data["books"] if r["band"] == band}),
              "->", len(titles), flush=True)
        for key, session in data["sessions"].items():
            if session["band"] != band:
                continue
            ranked = index.search(session["votes"])
            for scope in ("study", "provider"):
                if key not in original[scope]:
                    continue
                base = original[scope][key]["keyword"]
                for method, output in outputs.items():
                    if refill:
                        # Keep the full positive ranking until the runner can resolve work metadata.
                        output[scope][key] = dict(keyword=base, queue=[titles[k] for k in ranked[method]],
                                                  catalog=index.digest)
                        continue
                    extra = additions(base, (titles[k] for k in ranked[method]))
                    output[scope][key] = dict(keyword=base, extra=extra, catalog=index.digest)
    for output in outputs.values():
        for scope in ("study", "provider"):
            output[scope] = {k: output[scope][k] for k in original[scope]}
    return outputs


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("inputs", "google", "school", "output_dir"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--refill", action="store_true")
    args = parser.parse_args()
    results = expand(json.loads(args.inputs.read_text(encoding="utf-8-sig")),
                     json.loads(args.google.read_text(encoding="utf-8-sig")), args.school.read_bytes(), args.refill)
    prefix = "refill" if args.refill else "wide"
    for method, output in results.items():
        with (args.output_dir / f"{prefix}-{method}-plan.json").open("x", encoding="utf8") as out:
            json.dump(output, out, ensure_ascii=False, indent=2)
