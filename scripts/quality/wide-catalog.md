# Wider offline catalog review

Use the branch containing [the first expansion experiment](expansion.md). No product code imports the experiment. Keep the MARC file, generated catalogs, raw sessions, and reports private and outside Git.

## Reproduce

Follow expansion.md to create OUT/inputs.json and OUT/semantic.json with the original catalog. Then run these commands from the repository root with fresh output paths. STUDY is the same private fixture directory. MARC is a local school bibliographic export.

```sh
node scripts/quality/school-catalog.cjs STUDY MARC OUT/school.json
python -B scripts/quality/wide_catalog.py OUT/inputs.json STUDY/google.json OUT/school.json OUT
node scripts/quality/expansion.cjs STUDY OUT/inputs.json OUT/wide-semantic-plan.json OUT/wide-semantic.json OUT/school.json
node scripts/quality/expansion.cjs STUDY OUT/inputs.json OUT/wide-keyword-plan.json OUT/wide-keyword.json OUT/school.json
node scripts/quality/wide-audit.cjs OUT/inputs.json OUT/semantic.json OUT/wide-semantic.json OUT/comparison.csv
```

The audit fails if the set of unjudged top-five additions changes. Review new titles against their individual histories before updating labels. Never use labels in retrieval. The MARC check requires substantial agreement with captured records and the runner verifies the exact file hash. Catalog drift requires a fresh review.

## What changed

All original keyword requests, author gaps, locations and results were held fixed. Only supplemental retrieval used a wider index. The same allowance of three proposals per session and the same eligibility, ranking and fill-only protections applied. We combined historical results and saved Google volumes by band. The school importer accepted 8,402 records, of which 3,613 had a description, author, shelf and call number. All 37 captured locations matched on title, author, shelf and call number. We omitted ambiguous exact titles from the new school rows and kept the original metadata for existing titles. Some historical items therefore remain ineligible. Counts are normalized title identities within each band, not guaranteed unique works or available copies.

| Catalog | Original | Wider |
|---|---:|---:|
| K–2 | 31 | 112 |
| Pre-Teens | 35 | 70 |
| Teens | 42 | 94 |
| Adults | 46 | 116 |
| School | 82 | 3,237 |
| Total | 236 | 3,629 |

## Judgments

One qualitative review used each synthetic reader's actual Likes and Dislikes, age, and captured publisher or school metadata. Strong means a direct, age-appropriate reason to read. Plausible means some support with an important gap. Weak includes age mismatch or little evidence of appeal. Unverified means the record cannot establish the story. No app explanation or similarity score was used to assign a grade. These are estimates by one reviewer, without independent human checkout data.

[Sixteen prior additions](semantic-grades.json) were graded before the wider run. Nine were strong, three plausible, three weak and one unverified. The three weak picks were Tom Weekly 5 for dec10/K2, Dragon Keepers #1 for dec15/K1 and Inferno of Darkness for dec15/A1. The Room That Grows Hair described a collection without establishing this particular story. [Forty-five more judgments](wide-grades.json) cover newly ungraded additions after widening. The second pass was exploratory, with output changes visible. The audit applies both sets by session and exact title only after ranking. The 190 ungraded keyword slots stay identical throughout.

| 72 histories, top five | Strong | Plausible | Weak | Unverified | Ungraded |
|---|---:|---:|---:|---:|---:|
| Fixed keyword | 36 | 23 | 13 | 0 | 190 |
| Original semantic, regraded | 56 | 26 | 16 | 2 | 190 |
| Wider semantic | 51 | 45 | 26 | 0 | 190 |

Of 216 proposals, 158 passed source admission and 140 were scored. The protected policy added 117 results to 59 histories. Compared with the previous semantic run, nine histories lost strong count (four K2, four Y2, one Y4), four gained and 59 held steady. Two lost their only strong pick (post377/K2 and dec10/Y4). Three saw their first strong title move later or disappear, 11 acquired a new weak top-five title and 17 had shorter lists. These flags overlap. All eight protected Google lists stayed identical. The separate product benchmark remained at 158 strong top-five results with no flags.

## Decision

Keep offline. More inventory exposed the cost of picking three titles before checking availability, edition duplicates or how closely a theme matches. In post377/K2 all three proposals failed admission and Benny's Blocky Bathtub Blunder disappeared. In dec10/Y4 two representations of Eagle Strike used two proposals and Warrior Girl Unearthed disappeared. I Wish You All the Best entered all six Y1 top fives despite little swipe evidence for a realistic family rejection story. Gutless was a strong sports addition for Y2 but frequently replaced multiple good options.

Next test deduplicating editions and refilling rejected proposals from deeper in the ranked pool. Check weak additions separately, especially when only one broad topic connects the story to a Like. The public pool reuses captured responses, the school sample is local, and the six histories for each reader are correlated. These comparisons cannot estimate a live lift.
