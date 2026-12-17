"""Freeze search inputs before admission. No grade or profile is used for retrieval."""
import argparse
import json
from pathlib import Path
from discovery import Index, identity


def additions(keyword, semantic, limit=3):
    if limit <= 0:
        return []
    seen = {identity(t) for t in keyword}
    extras = []
    for title in semantic:
        token = identity(title)
        if token and token not in seen:
            extras.append(title)
            seen.add(token)
        if len(extras) >= limit:
            break
    return extras


def plans(data, captures, method="semantic"):
    output = {}
    for scope in ("study", "provider"):
        keys = data["providerKeys"] if scope == "provider" else data["sessions"]
        records = data["provider" if scope == "provider" else "books"]
        indexes = {}
        output[scope] = {}
        for key in keys:
            session = data["sessions"][key]
            band = session["band"]
            if band not in indexes:
                indexes[band] = Index(records, band)
            index = indexes[band]
            titles = dict(zip(index.ids, index.titles))
            ranked = index.search(session["votes"])
            if scope == "study":
                keyword = [titles[k] for k in ranked["keyword"][:10]]
            else:
                # Preserve every existing response, including hits below first page cutoffs.
                keyword = [row["volumeInfo"]["title"] for response in captures[key.split("/")[1]]
                           for row in response["rows"] if row.get("volumeInfo", {}).get("title")]
            extra = additions(keyword, (titles[k] for k in ranked[method]))
            output[scope][key] = dict(keyword=keyword, extra=extra, catalog=index.digest)
    return dict(method=method, sourceHash=data["sourceHash"], **output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", type=Path)
    parser.add_argument("captures", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--method", choices=("semantic", "keyword"), default="semantic")
    args = parser.parse_args()
    results = plans(json.loads(args.inputs.read_text(encoding="utf8")),
                    json.loads(args.captures.read_text(encoding="utf-8-sig")), args.method)
    with args.destination.open("x", encoding="utf8") as out:
        json.dump(results, out, ensure_ascii=False, indent=2)
