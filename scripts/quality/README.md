# Offline recommendation quality benchmark

Run from the repo root with Node 24. Baseline, comparison and tests need no installation, credentials, database, browser or network.

```sh
node scripts/quality/benchmark.cjs
node --test scripts/quality/benchmark.test.cjs
node scripts/quality/benchmark.cjs --candidate scripts/quality/blend.json --json review.json
```

The last command intentionally exits **2**. The December 16 exploratory blend improved Strong slots from 24 to 28 out of 60. K1 lost Louise from position 4 to 7 while Y1 gained coverage. Both methods covered 10 of 12 readers. This frozen example is a regression test, never an app ranking rule.

## Read the scores

Each session is graded against its own demonstrated preferences. S means Strong, P Plausible, W Weak and U Unverified. At each cutoff (1, 3, 5), count both Strong positions and sessions with at least one Strong. Track first Strong rank across all returned books, weaker or uncertain top-five choices, and displaced Strong titles. A dash means no Strong in the available pool. The JSON report includes every session, band, reader and capture batch. Cutoff arrays always follow the cuts field. Inspect regressions individually even when total coverage improves.

|Captured orders|Sessions|Strong at 1 / 3 / 5|Sessions covered at 1 / 3 / 5|
|---|---:|---:|---:|
|post386|12|4 / 14 / 24|4 / 9 / 10|
|Five earlier batches|60|37 / 89 / 135|37 / 50 / 55|

Default exit 2 flags any reader losing **all** top-five Strong choices. Use --strict to fail on any flagged decline, including later first Strong, fewer Strong at any cutoff, more Weak or more Unverified in five. Use --allow-regressions for descriptive comparisons. Invalid evidence or orders fail independently. No candidate means a self-check of captured rankings, not a run of application code.

## Evaluate a scoring change

The scorer replay needs the existing private study directory containing sessions.json and archive.json from NovelIdeas-offline-study.zip and the project's TypeScript dependency available locally. Keep these source files outside Git. Use an unused output path. From each checkout run the same harness and compare the same candidate pools.

```sh
node scripts/quality/replay.cjs PATH_TO_STUDY trial.json
node scripts/quality/benchmark.cjs --against scripts/quality/score-aa47c54.json --candidate trial.json --strict --json trial-report.json
```

This calls the checkout's buildTasteProfile and scoreCandidates on all 72 sessions with stored V2 signals, including neutral Skips. It blocks outbound sockets and fetch. It never imports UI, search or analytics. It checks the frozen inputs before scoring. score-aa47c54.json is the matching scorer-only control generated on aa47c54a7c6b240bd6de00dfb7f27c7bc51df25e. Use that control to isolate scoring changes. For a different base, generate both orders with this harness and specify --against. Without --against the reference is the captured UI order.

The scorer sees only fields common to the captures, with Google Books as a public source proxy and localLibrary for YVHS. Missing creators, query, subjects and other fields are empty. This deliberately excludes provider retrieval, admission, recovery, list selection, availability and explanation logic. Its top-five total of 23 on the 12 current profiles is distinct from the live baseline of 24. Do not interpret the difference as a release regression.

For another reranker, use loadStudy(dir).inputs from fixtures.cjs. Feed only band, signals and books to the ranker. Keep judgments and profile descriptions out. Return the study inputHash and an orders object keyed by batch/reader, as in blend.json. Each order must contain every original one-based book position exactly once. Never tune on grade labels or encode per-title rules. Changing candidate membership needs a new blinded review with newly graded books. Never count unseen books as weak.

## Evidence and limits

study.json freezes 12 synthetic profiles, 2,236 ordered actions and 410 graded book placements from post386 and dec10, dec11, dec15, post377, post381. History pairs are title and action. The grades string corresponds to titles in original display order. The SHA-256 input hash covers band, converted signals and candidate positions, titles and synopsis text. The test digest independently pins histories, profiles and judgments. To audit regeneration run `node scripts/quality/fixtures.cjs PATH_TO_STUDY check.json` and compare parsed contents with study.json. Keep the benchmark frozen when testing changes.

Only five titles were preserved for each historical session and for current A1 and A2. Reordering these cannot affect top-five totals. Use first place and top three for those pools. YVHS uses captured returned books, not the full school catalog. Earlier judgments came from prior reviews. The same synthetic readers recur and were used during development. These are regression sentinels, not independent readers, a statistically valid lift estimate or proof of checkout intent. Use new held-out readers and human choice before shipping.

### Replaying character and story preferences

The historical signals predate narrativeTraits. After checking the frozen input hash, replay.cjs restores only those traits from the checked-out decks using the saved card ID and media tags. Skips are left alone. Missing or ambiguous rated identities with relevant traits fail the replay. The original ratings, titles, synopsis text and judgments stay fixed. The hash covers the original inputs only, so record the deck revision with comparisons. For the first preference trial the decks were identical to main at 3e85179c.

Run node scripts/run-v2-story-preferences-regressions.mjs to check the actual swipe converter, conflicting preferences and bounded ranking adjustment. Compare the scorer against a control from the same decks. Provider replays need the same trait restoration before passing saved signals to the full engine.
