# Semantic expansion through the existing recommender

Research only, extending [the retrieval experiment](discovery.md). Keep this offline. The saved labels cover too few new books to judge broad quality, and there was no gain on the eight captured provider slates.

## Method

Freeze ten BM25 hits per study history (all available if fewer), or every captured Google response for the provider replay. Ask for up to three unseen titles in the same catalog from the existing concept and latent similarity index. Compare against spending the same allowance on subsequent lexical hits. Deduplicate by normalized title before admission. Neither retrieval nor the policy reads grades.

Replay twice per method with the same votes, source settings and diversity seed. Feed supplements separately through the same Google or local library adapter to protect keyword fallback queries and cutoffs. Append admitted records before the engine's normal filtering, scoring, selection and recovery. Give no similarity bonus. Assert unchanged original admission and keyword scores. Report both the engine's combined selection (after) and a conservative presentation policy (filled). Extend only when the combined final selection grew and retained every original result. Preserve the original prefix and append surviving supplemental results in engine order. No forced fills. This requires two runs and deliberately cannot improve full lists.

## Reproduce

Use the dependencies and private files from discovery.md. Replace STUDY with the fixture directory and OUT with an existing private directory. Use fresh output names. No live catalog, analytics, credentials or app startup required.

```sh
node scripts/quality/discovery-inputs.cjs STUDY OUT/inputs.json
python -B scripts/quality/expansion.py OUT/inputs.json STUDY/google.json OUT/s.json
python -B scripts/quality/expansion.py OUT/inputs.json STUDY/google.json OUT/k.json --method keyword
node scripts/quality/expansion.cjs STUDY OUT/inputs.json OUT/s.json OUT/semantic.json
node scripts/quality/expansion.cjs STUDY OUT/inputs.json OUT/k.json OUT/keyword.json
node scripts/quality/expansion-audit.cjs OUT/inputs.json OUT/semantic.json OUT/keyword.json OUT/audit.csv
python -B -m unittest discover -s scripts/quality -p "test_*.py"
node --test --test-isolation=none scripts/quality/benchmark.test.cjs scripts/quality/expansion.test.cjs
```

## Results on the 72 reconstructed histories

| Mode | Books returned | Known strong @5 | Sessions with strong @5 | Known weak @5 | Ungraded @5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword control | 302 | 36 | 26 | 13 | 190 |
| Extra keywords, fill only | 381 | 39 | 27 | 14 | 219 |
| Semantic, combined ranking | 378 | 55 | 30 | 14 | 199 |
| Semantic, fill only | 373 | 47 | 27 | 13 | 206 |

216 semantic suggestions yielded 85 admitted, 79 scored and 71 appended across 42 histories. Of 28 new top-five slots, 11 were strong across nine histories, 16 ungraded and one previously unverified (The Room That Grows Hair, post381/A2 #1). K2 gained The Awesome, Impossible, Unstoppable Gadget at #4 and Y2 gained Alondra and After the Shot Drops at #3 and #4 in post386. The weak Hawks Trilogy box set entered post386/P1 at #9 instead of #5 in the unrestricted combination. Two A1 histories still returned nothing. The lexical comparison found 192 extras, so the budget was equal but the number available differed.

On the eight separate saved Google replays, 19 of 24 suggestions passed source admission and 17 reached scoring. Combined ranking changed six lists and dropped strong @5 from 12 to 11. K1 lost Louise, The Adventures of a Chicken at #3 to Bradley's Dragons. Fill-only preserved all eight lists exactly, including the two five-book Adult lists.

The independent frozen-pool benchmark remained at 158 strong @5 with zero flagged histories. Its original candidate pools differ from this reconstruction. Never interpret 36 to 47 as a production uplift. Captures overlap, reader judgments are session-specific and missing grades are unknown. Public metadata is reconstructed by band and title from saved volumes and cards, with possible edition collisions and missing authors. Only 37 of 82 school works had captured locations. The fixed-pool transport simulates a single supplemental response and cannot measure live retrieval coverage or latency. Validate on a fuller independent catalog and blind-grade additions before considering a rollout.
