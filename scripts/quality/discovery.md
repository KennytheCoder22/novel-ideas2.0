# Offline discovery experiment

This is a candidate generator for research only. No screen, adapter or production configuration imports it. Do not display its results directly.

## Reproduce

Use Node 24 with TypeScript available and Python 3 with NumPy (tested on 3.14 and NumPy 2.5.3). From the repository root, give the first command the private benchmark directory containing sessions.json, archive.json and google.json. Keep both output files outside Git. Choose new filenames on each run.

```sh
node scripts/quality/discovery-inputs.cjs STUDY_DIRECTORY PRIVATE_DIRECTORY/inputs.json
python -B scripts/quality/test_discovery.py
python -B scripts/quality/compare_discovery.py PRIVATE_DIRECTORY/inputs.json PRIVATE_DIRECTORY/comparison.json
```

The first command checks the saved study against study.json, restores the missing card traits from the checked-out decks, and freezes the data. Reuse that file across algorithms. The report records the source digest, per-index digests, all candidate IDs as titles, session-specific grades and individual gains and losses. The provider input is a separate stress test using the Google responses for the eight current public readers. Run the regular quality benchmark and provider engine controls separately.

## Method

- Fit the index once per band before querying. Keep school inventory separate. Use only title and synopsis, strip sales footers, and deduplicate by normalized title with the longest available synopsis. Missing author and edition metadata can conflate distinct works.
- Use the same saved tags, genres, tones and story traits for each method. Each rated title contributes once per distinct feature. Opposing votes cancel, repeated votes have diminishing weight, and remaining negative signals receive a 0.6 multiplier. Skips never vote or exclude. Exclude rated titles conservatively, including slash-delimited volume labels. The swipe's title itself adds no relevance.
- Keyword search uses BM25. Latent semantic indexing projects TF-IDF vectors onto the leading singular directions of the fixed corpus. A second semantic channel matches card traits to short story passages using interpretable concepts. The semantic score uses 75% concept cosine similarity and 25% latent similarity. The hybrid combines semantic and keyword ranks by reciprocal rank fusion with offset 10. No trained external model, reader labels, provider query text or title-specific bonuses are used.
- The expansion variant preserves up to ten keyword candidates and appends up to three distinct semantic candidates. Compare with both ten and thirteen keyword candidates. There is no padding when evidence runs out.
- A hit is a book judged Strong for that exact history. Coverage counts histories with at least one hit. W is a known Weak, U an explicitly unverified judgment and ? an unjudged result. A net loss counts a reader with fewer hits. The per-session lists also expose displaced titles even when counts tie. These are retrieval measures, not ratings of the final recommendations.

## Observations on 8d5228cc

The display captures yielded 236 band-specific entries across 72 sessions, including 82 school titles. The separate raw response indexes had 308 entries. Only 17 of the 22 previously judged Strong public picks were in those response indexes.

| Method | Candidate limit | Strong hits of 176 | Histories covered of 72 | Known weak hits |
| --- | ---: | ---: | ---: | ---: |
| Keyword | 10 | 56 | 41 | 22 |
| Latent only | 10 | 55 | 44 | 25 |
| Concepts only | 10 | 67 | 43 | 17 |
| Semantic | 10 | 73 | 47 | 22 |
| Hybrid | 10 | 73 | 45 | 21 |
| Keyword | 13 | 71 | 47 | 27 |
| Hybrid | 13 | 89 | 48 | 25 |
| Expansion | 10 + 3 | 87 | 50 | 25 |

Hybrid at ten helped 21 histories and hurt seven. Four lost their only known strong hit. Expansion protected the first ten by construction, but against thirteen keyword slots it improved 22 histories and regressed 11. On the 62 histories where all three methods filled thirteen positions, keyword, hybrid and expansion retrieved 65, 79 and 76 strong picks respectively.

On the eight public response pools, keyword and hybrid at ten found four and six strong picks respectively. Both expansion and hybrid at thirteen found eight against six for thirteen keyword slots. These response pools overlap the study and are not independent validation.

## Decision

Keep the experiment offline. A current school sports reader gained Alondra and After the Shot Drops, while the post377 adult period-mystery reader lost A Christmas Party from the first ten. A historical children's comic appeared first for an adult reader in both keyword and hybrid retrieval. A historical band label does not establish eligibility. The indexes lack the product's full age, safety, duplicate, series, availability and library checks.

The study pools come from prior results, so known judgments are sparse and selection-biased. Of 720 hybrid candidates at ten, 577 have no judgment for that reader. The historical catalog and raw provider pool are not a complete school inventory or an independent catalog. Do not compare these counts to production top-five totals. Next, evaluate supplemental candidates on an independently sourced age-verified catalog, run every candidate through existing admission and ranking, and blind-grade previously unseen books before testing with readers.
