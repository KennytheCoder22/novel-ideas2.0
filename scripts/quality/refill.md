# Edition deduplication and semantic replacements

Offline follow-up to [wide catalog](wide-catalog.md). Use that study's private frozen inputs, original semantic report, expanded report and school file. Choose new paths for outputs. Do not overwrite the controls.

```sh
python -B scripts/quality/wide_catalog.py OUT/inputs.json STUDY/google.json OUT/school.json OUT --refill
node scripts/quality/expansion.cjs STUDY OUT/inputs.json OUT/refill-semantic-plan.json OUT/refill.json OUT/school.json
node scripts/quality/wide-audit.cjs OUT/inputs.json OUT/semantic.json OUT/wide-semantic.json OUT/refill-audit.csv OUT/refill.json
node --test --test-isolation=none scripts/quality/refill.test.cjs
```

The same 3,629 indexed titles, keyword requests and votes feed the same model. Queue positive matches before taking three. Exclude keyword and rated identities, recognize common edition suffixes, and compare slash-delimited catalog numbers. Two different explicit numbers stay distinct at this step. A bare title and a later numbered variant need matching substantial synopsis text and no author conflict. Existing upstream index normalization and title-only joins can still conflate works or miss variants. The policy is limited to the available metadata.

Reserve at most 12 distinct titles per history to bound offline retries. Each pass submits at most three supplemental records, including previous survivors, through the normal adapters and engine alongside the original keywords. Replace missing candidates in semantic order. Stop at a full slate, a conflict with earlier selections, three accepted additions, or exhaustion. Retain the previous result if a trial would displace an accepted title. Each round preserves prior positions and uses the engine order for new arrivals. Final membership must equal the protected result of an actual joint run. Selection omissions can include ranking and diversity decisions as well as eligibility failures.

## Results

On 72 histories, 50 used retries. All original keyword positions survived. No lists shortened and no known strong top-five picks were lost or delayed past the first strong position. Ten sessions gained strong fits, six gained their first one, and nine acquired weak fits. All eight protected provider lists stayed identical. The separate product control retained 158 strong top-five picks. The following counts describe reconstructed histories only.

| Policy | Books returned | Strong @5 | Weak @5 | Histories with strong @5 |
|---|---:|---:|---:|---:|
| Previous wide catalog | 419 | 51 | 26 | 32 |
| Deduplicate only | 420 | 52 | 26 | 33 |
| One retry | 454 | 55 | 34 | 35 |
| Two retries | 472 | 58 | 35 | 36 |
| Full bounded reserve | 491 | 62 | 38 | 38 |

The intermediate policies replay prefixes of the recorded rounds. Judgment files are read only in the audit. [Additional judgments](refill-grades.json) are exploratory reader-specific estimates based on the saved swipes and catalog prose, with results visible. The same 190 original keyword positions lack judgments throughout. No estimates of live engagement or latency are implied.

- post377/K2 recovered The Awesome, Impossible, Unstoppable Gadget at #5 after all three initial candidates failed source admission.
- dec10/Y4 used one slot for Eagle Strike and gained The Complete Sherlock Holmes at #2.
- The nine histories gaining weak picks were post386/A1, post386/Y2, dec10/A2, dec11/A1, dec15/K1, dec15/A1, dec15/A2, post377/A2 and post381/A1. Seven were Adult. In post386/A1 the only Like was Wolf 359, yet a relationship drama about three marriages filled the first position. In dec15/K1 a ninth-volume chapter book reached a six-year-old's list.

Keep retries experimental. Test a minimum requirement for positive story evidence and stronger age and series checks before accepting replacements. A single retry still added eight weak picks. Deduplication alone is the lower-risk change in this sample.
