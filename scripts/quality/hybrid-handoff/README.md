# Astra handoff — NovelIdeas hybrid discovery

This is a research checkpoint on `codex/hybrid-discovery` based on `8d5228cc` (main after #392). The last experimental commit is `5f825c4c`. The checkpoint above it only preserves evidence and notes. The application has no runtime dependency on this research. No rollout is approved. Keep work offline and obtain Ken's approval before integrating, merging or deploying.

## Start here without rerunning anything

1. Read [the final 80-row audit](refill-comparison.csv) with [the policy notes](../refill.md). Filter scope to study for the 72 histories. Provider contains the eight public replays. Compare prior (wide catalog) with candidate (deduplication and replacements). S, P, W, U and ? mean strong, plausible, weak, unverified and unjudged. Short strings are short lists.
2. For an exact case, open [results.zip](results.zip) locally and look up `refill-2.json → study → post377/K2` or `dec10/Y4`. Use `provider → post386/K1` for the provider stress test. The rounds show fresh proposals, retained titles and rejection stages. The duplicates field identifies matched titles. The before list is the keyword control, after is unrestricted engine selection, and filled is the protected output being evaluated. The planned reserve was bounded to 12 distinct works with at most three supplements per engine pass. Source and pre-score failures are distinct from selection omissions and conflicts with prior positions.
3. Use the audit CSV for final grades. Raw reports contain the labels available at run time. Later review labels live in [semantic-grades](../semantic-grades.json), [wide-grades](../wide-grades.json) and [refill-grades](../refill-grades.json). These apply only to the exact history and book. [study.json](../study.json) holds synthetic profiles and swipe histories. Do not train, tune or route on fixture names, titles or judgments.
4. Use [the manifest](manifest.json) to find exact saved output names. Identical files share an archive entry. The checksum for each original is SHA-256 of its bytes. The CSV copies beside this note are for quick inspection. The archive retains original bytes, including line endings.

## What has already been tried

| Commit | Question and evidence | Decision |
| --- | --- | --- |
| 9fcafed0 | [Retrieval](../discovery.md) and [reader comparisons](hybrid-readers.csv). BM25, corpus latent factors, concept matches, semantic scoring and reciprocal rank fusion. | Hybrid retrieved 73 strong hits at ten against 56 for keyword, but seven histories lost hits and four lost their only hit. Protect keyword candidates. |
| 08e3d3fe | [Engine admission](../expansion.md) and [initial comparison](expansion-audit.csv). Compare three extra semantic candidates with three extra keyword candidates. | Unrestricted ranking cost K1 a strong provider pick. Keep keyword order and extend only from an engine-approved joint list. |
| 98d12f67 | [Wider catalog](../wide-catalog.md) and [audit](wide-audit.csv). Expand 236 band-specific identities to 3,629, including 3,237 school identities. All 37 captured school records matched on title, author, shelf and call number. | The first 16 outstanding judgments were frozen before widening. Regraded strong @5 fell from 56 to 51 and weak rose from 16 to 26. Two histories lost their only strong pick. |
| 5f825c4c | [Deduplication and retries](../refill.md). First retry implementation let a later candidate push Happy Paws out of K2's top five. | Keep previously accepted positions across passes. Deduplication is promising. Replacements need a better relevance safeguard before any rollout. |

The previous 47 versus regraded 56 for the small catalog reflects new judgments, not a different engine. The product benchmark, retrieval hit counts and reconstructed final recommendations use different pools or cutoffs. Never compare them as one time series.

## Latest measured state

| 72 reconstructed histories | Returned | Strong @5 | Weak @5 | Histories with a strong @5 |
| --- | ---: | ---: | ---: | ---: |
| Wide catalog | 419 | 51 | 26 | 32 |
| Deduplicate only | 420 | 52 | 26 | 33 |
| One retry | 454 | 55 | 34 | 35 |
| Two retries | 472 | 58 | 35 | 36 |
| Full bounded reserve | 491 | 62 | 38 | 38 |

The intermediate results use saved round prefixes. Ten histories gained strong picks, six gained their first, none lost a known strong top-five pick, and no lists shortened. Nine gained a weak pick. Seven were Adult. The same 190 keyword positions have no grade. These are synthetic, repeated histories of 12 readers, not independent checkout observations. The second and third grading passes had visibility into output changes. Additional slots can increase both good and bad counts.

All eight protected provider lists stayed identical. The separate frozen product control stayed at 23 current plus 135 historical strong @5 with zero flags. The last run passed 52 checks across Python discovery and expansion (12), Node benchmark and policy tests (15), rated exclusion (5), story preferences (6), series entry (7) and query evidence (7). These are recorded outcomes from the prior session. No new runs were needed for this checkpoint.

## Next question for Ken to authorize

Can a replacement demonstrate a specific positive connection to a Like through verified book evidence before it fills an open position? Keep the deduplication-only policy as the conservative comparator. One retry alone introduced eight weak picks. Consider abstaining when evidence is thin, checking age and series entry earlier, and examining repeated Dislikes separately. Keep the same engine gates and protections. Assess each reader and the new slots, including weak additions, first strong rank, short lists and opportunity cost. No title overrides.

- Inspect the weak additions for post386/A1, post386/Y2, dec10/A2, dec11/A1, dec15/K1, dec15/A1, dec15/A2, post377/A2 and post381/A1. The Women and the Girls reached #1 with Wolf 359 as the sole Like. A ninth-volume chapter book reached dec15/K1.
- Preserve the gains in post377/K2 (Gadget #5 after three admission failures) and dec10/Y4 (one Eagle Strike edition and The Complete Sherlock Holmes #2). Watch post386/K2 for displacement on retry.
- Before drawing live conclusions, seek blinded judgments for ungraded slots and an independent inventory. The school export is a snapshot. Source coverage and title joins are incomplete. Repeated full engine passes have unmeasured live cost.

## Archive and private inputs

The archive contains discovery-v1 and v2 (v2 is final), the early expansion-first and expansion-final reports, the paired expansion-semantic and expansion-keyword reports, both wide reports, refill-1 (superseded) and refill-2 (final), CSV audits, product controls and provider outputs. The original offline and provider helper sources are preserved as text for provenance. The provider helper expects study files next to the script, runs from the repo root and writes picker-provider.json. Preserve originals and use a fresh private output directory if future work is authorized.

On Ken's desktop the original private evidence directory is under the user profile at `.codex/visualizations/2026/12/04/01a2424d-6513-7b40-80e4-5f46c3fb29b0`. The manifest identifies local-only files by hash. Keep the bibliographic export, school inventory, raw captures, private inputs and full search queues outside Git. No raw data is needed to read the comparisons. Future full reruns need the private files. The original school file is ExportBibJob3129433USMarc.001 on the desktop. Use the saved school-private.json when available. The archived original expansion-semantic.json, wide-semantic.json and refill-2.json correspond to semantic.json, wide-semantic.json and refill.json in the policy notes. See the linked stage documents for exact commands and prerequisites. Use the final wide-audit.cjs with all three reports to apply all judgment layers.
