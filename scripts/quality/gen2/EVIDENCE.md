# What the live code and catalogs can actually support

Read with [Astra's investigation](astra/report.md) and the [outcome protocol](astra/protocol.md). This companion audit separates historical observations, controlled reconstructions, new public searches and actual school holdings. These are distinct tests. No swipe went to the app. We verified main 8d5228cc9c4127cf189478c3bfd35cc94e4d8f9a and the ready production deployment dpl_9cnbQPNTsUvicfiVU5pMCRmWKxy4 at baseline. No change to either. The study descends from preservation commit 25523e6c, including 5f825c4, on a private local research branch. All earlier evidence remains intact.

## Four different baselines

S1, S3 and S5 count strong recommendations in the first one, three and five slots respectively. W counts weak books in the first five. Covered means at least one strong. Multiple means two or more. Each session contributes once, even when it returns nothing. Repeat readers make the historical rows correlated. No pooling across tables.

| Comparison | S1 | S3 | S5 | Covered | Interpretation |
|---|---:|---:|---:|---:|---|
| Twelve original captured lists |4|14|24|10/12|What the earlier panel saw|
| Sixty older lists |37|89|135|55/60|Several versions and retrieval dates|
| All captured |41|103|159|65/72|Historical record|
| Original blend on twelve | | |28|10/12|Four extra hits, same reach. K1 lost Louise at #4 to #7, Y1 gained coverage|
| Pre-study score replay |30|97|158|65/72|Frozen candidates and scoring fields|
| Current score replay |30|99|158|65/72|Only two additional S3, post386/Y4 and post377/T2. 67 W and 7 uncertain|

The 72-session check [matched.json](matched.json) detects known regressions and changes in ordering, but cannot measure newly found books, every selector rule or whether anyone finished a book. It is especially forgiving of new methods that retrieve poor matches outside the judged set. The experimental blend's +16.7% on twelve cannot be extrapolated to all 72.

### Matched engine reconstruction

Eight saved Google Books response sets and four YVHS histories with the archived 3,613-record collection. Same signals, same seeds and source restrictions across revisions. Current public lists and scoring control checked against the saved replays. Both Adult lists stopped at five, others at ten, 110 results and 60 top positions. All current school results carried a call number and shelf. The UI's original mix of sources, randomization, display filters and live provider state cannot be reconstructed from these inputs. The control uses the relevant historical ranking and explanation files in an otherwise common harness.

| Revision | S1 | S3 | S5 | W | Covered | Multiple |
|---|---:|---:|---:|---:|---:|---:|
| aa47c54a pre-study |2|10|16|19|9|5|
| b6e5bd35 evidence separation |5|14|19|18|9|6|
| 3e85179c series |5|15|20|15|9|7|
| 44568221 story |5|15|20|15|9|7|
| 8d5228cc current |5|15|20|15|9|7|

The matched gain is four more S (+25%) and four fewer W (−21%), no net reach gain. In this pool the early evidence and series steps account for most movement. P2 went from three to five strong, T2 from one to two, T1 from one to two. A1 lost a weak result without finding a strong one. A2 still got five weak. Y4 had four weak. T1 moved a strong book from third to second at the story step, invisible in S3. Example changes include A1 getting The Icarus Hunt instead of a later Golden Amazon adventure and T2 getting Valiant Ladies in place of Light Parade. Median elapsed harness time about 191 to 205 ms excludes live provider and UI costs.

Labels were inherited by reader and title, then supplemented where missing. Comparing only the original known labels would give 13 vs 14 strong with 17 vs 24 unresolved positions. New historical grades are an unblinded sensitivity analysis. Changing a judgment applies to both arms. Title-only joins can conflate two works. See [stage lists and omissions](baseline.json), [supplement](baseline-marks.json) and [results](engine-review.json).

**What shipped.** The benchmark contributes detection. Query provenance improves evidentiary integrity and these lists. Series logic improves entry points in this sample. Story evidence has limited incremental support here. The low-recognition route responds to seven skips in eight, with no intrinsic change to identical full-history orders. It needs a comparison of effort, abandonment and usefulness at actual exit. Reason generation can improve truthfulness even if it says less. Exact title mentions of Likes went from 53 to 51 of 110, generic fallback from 57 to 59. Y3's The Power of Six gained a team-up connection to Nimona while Devil's Pocket lost a survival claim. Counting mentions cannot establish accuracy, trust or enjoyment. Audit each explanation for a verified book fact, actual Like and inference strength, separately from appeal.

### Locate the missing book before changing the score

* Several previous strong T2 books, including A Good Girl's Guide to Murder, were absent from that public pool. A2's His Bloody Project and Child 44 were absent from Google yet first and second from fresh Open Library. This makes access to independent retrieval channels a better first experiment for A2 than another ranking bonus.
* P2's Pudding Problem and Timmy Failure prequel reached scoring but missed selection. P2 already had five strong choices. Penalizing every missed target would reward reproducing history.
* School titles could be present in the export but miss the first 200. A reader can also get a strong book outside the original positives. Treat target recall as a stage diagnostic alongside complete list review.
* Instrument work and edition IDs, disqualifiers, source, feature provenance, recovery reason and final displacement in **offline** traces. Maintain a separate adjudication queue for conflicting audience and authorship evidence.

## Reconcile the semantic experiments

[Recomputed results](reconciled.json) use the same judgment for a reader-session and title across methods. Re-examined the [190 keyword positions](keyword-review.json) across 56 titles using actual preferences and book evidence independently of their scores. 50 S, 83 plausible, 55 W and 2 U (The Room That Grows Hair, uncertain collection/record). [Further review](other-review.json) fills 163 other gaps. These retrospective assessments were exposed to prior work and lack the prospective masking used for new readers. U can add at most the listed count to S or W. Empty slots remain empty. Each arm has 360 opportunities.

| Arm | Occupied | S1 | S3 | S5 | W | U | Covered | Multiple |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Keyword starting pool |262|32|76|86|68|2|45|29|
| Small keyword unrestricted |296|33|82|95|76|3|47|30|
| Small semantic protected |290|32|81|106|71|4|47|35|
| Small semantic unrestricted |290|37|93|115|68|4|49|35|
| Wide keyword unrestricted |306|33|72|92|76|5|46|28|
| Wide semantic protected |312|32|79|101|81|2|46|32|
| Wide semantic unrestricted |312|32|77|101|84|2|46|32|
| Deduplicate and refill protected |345|32|81|112|93|2|51|35|
| Deduplicate and refill unrestricted |345|37|86|117|95|2|52|35|

The old 51→62 S and 26→38 W were partially judged protected wide vs refill. Restoring common positions leaves the +11 S and +12 W change unchanged. At larger scale, protected refill delivered 32.5% S vs 32.4% wide, W rose from 26.0% to 27.0%. Unrestricted refill vs small unrestricted gains two strong and 27 weak over 55 extra slots. Small unrestricted gave 39.7% strong vs 33.9% on wide refill. The original small shelf was enriched with known results. Its precision is an optimistic ceiling for that distribution. The earlier retrieval-only increase from 56 to 73 strong at ten also hid seven regressions. None of these rows is the production UI.

Expansion can introduce multiple editions, weak neighbors and late volumes, with more chances for one misleading match. Recovery then treats eligibility as sufficient evidence for filling. Adult topical overlap can mask a conflict over emotional purpose, romance or protagonist. Require a positive reading payoff, check specific aversions and uncertainty, and measure the displaced book. In the wide keyword unrestricted experiment all six Y3 sessions promoted The Maze Runner / Book 1 to first despite a Like for the same book. The protected version left it below five. This experimental identity leak does not establish a deployed recurrence. Deduplicate by normalized work and author before filling, recheck after merging providers, and preserve the best obtainable edition. Keep replacement retrieval optional and test it against stopping.

Of the protected refill changes, K–2 gained eight strong and one weak in nine extra positions. Adults gained only two strong and ten weak in 21 extra positions, accounting for 10 of the 12 extra weak. Adult weak share actually fell from 15/29 to 25/50. The absolute harm grew with the volume being restored in a particularly poor pool. A claim that semantic replacements uniquely damaged Adult precision would overstate this evidence.

## Fresh retrieval stress test

Captured 126 public Open Library searches, then replayed offline with the actual current engine and single-source restrictions. Cached responses covered the audit queries. No reader profile or student record was sent to a search service. Unauthenticated Google Books returned HTTP 429, so Google comparisons use saved responses. Five optional nonfiction follow-up searches did not run because automatic approval review reported exhausted credits. This is an availability-constrained test, separate from a production traffic sample.

* Eight familiar public readers, 38 occupied of 40, 4/7/12 S at 1/3/5, 6 W, 3 U, six covered and three with multiple hits. K2 had Astronauts first alongside older Astronaut Academy. For T2 the third result was [Mysterious Skin](https://search.worldcat.org/title/Mysterious-skin-%3A-a-novel/oclc/32048391), a serious subject and audience concern on a mystery search.
* Twelve deliberately selected new histories, 43/60 occupied, 5 S, 12 plausible, 21 W, 5 U. Only P01, P02 and T02 got a strong. The additional grades in [fresh.json](fresh.json) are diagnostic judgments with order visible. Unknown authorship or inadequate evidence was marked U. This subset was chosen for investigating failures. Do not use its yield to estimate site-wide accuracy or to tune on final readers.
* P01 got [Book Scavenger](https://bookscavenger.com/books/book-scavenger/), a clue-solving book hunt, fifth after an adult detective series at third. K01 had a visual puzzle candidate in [I Spy Fantasy](https://shop.scholastic.com/parent-ecommerce/books/i-spy-fantasy-9781338810554.html) but no results. Of 20 scored, 19 failed the evidence gate and one was removed during expansion. K03's two provisional choices disappeared downstream out of 15 scored. A04's 29 included 15 nonpositive, seven generic, four age and three insufficient-metadata rejections. An empty result can reflect conservative selection even when search worked.
* P05 liked Mark Rober and National Geographic Kids. The explicit nonfiction evidence was lost in three searches for animal fantasy and adventure. None of five suited the true science and engineering brief. The Phoenix and the Carpet and Wild Born illustrate the gap. The difference between an author or topic and a reader's desired activity is critical. [The Boy Who Harnessed the Wind, young readers edition](https://openlibrary.org/works/OL20943315W/The_Boy_Who_Harnessed_the_Wind_Young_Reader%27s_Edition) exists in the provider. It ranked first on the richer experimental shelf. Its availability under a better query is **untested**. Try a parallel factual channel when explicit nonfiction survives the evidence audit. Keep the fiction candidates for readers who like both.

### Audience recovery is a release blocker for expansion

In app/recommender-v2/select.ts inspect isTeenSoftMetadataGateRejectReason around 8215 and the recovery paths around 9479 and 9801. The broad source-prefix test allows many earlier failures to be reconsidered to reach five, including some audience concerns. Some hard score, avoidance and maturity checks remain. The issue concerns how soft failures are classified. Temporarily changed only the recovery policy in memory across all 24 new public Teen histories on the same search cache.

| Open Library policy | Returned of 120 | Recovered | Empty histories |
|---|---:|---:|---:|
| Current |120|81|0|
| Disallow two adult-shape codes |114|72|0|
| No soft recovery |61|0|4|

22/24 histories had a recovered book, seven relied on recovery for the entire list. 29 restored records had an adult/crossover or non-narrative code, 25 only generic or contextual evidence, five no positive metadata taste and three negative codes. A suspicion code alone cannot settle appropriateness.

T02 wants awkward, funny and hopeful romance, with Likes including Heartstopper, Lady Bird and The Perks of Being a Wallflower. All ten scored candidates failed initial checks. The restored five included [Let It Snow](https://www.penguinrandomhouse.com/books/319233/let-it-snow-movie-tie-in-by-john-green-lauren-myracle-and-maureen-johnson/9780142412145/) at #3, [Keeping 13](https://www.overdrive.com/media/4519313/keeping-13) at #4 and [Brutal Prince](https://pagesandpeonies.com/products/brutal-prince-by-lark-sophie) at #5. The latter two have mature-reader warnings. All three shared a rejection reason. Blocking the two codes also lost the promising holiday romance and still returned [Before We Were Innocent](https://www.penguinrandomhouse.com/books/612531/before-we-were-innocent-reeses-book-club-by-ella-berman/) and [Holding on to Heaven](https://bingebooks.com/book/holding-on-to-heaven-a-contemporary-reverse-harem-romance). Neither replacement is cleared by this test. With recovery disabled T02, T10, T19 and T23 got nothing.

**Decision.** Separate affirmative audience evidence, explicit exclusions and lack of evidence. Carry hard rejections through every fallback and require independent age support on disputed records. Use fresh retrieval within the age band or stop. Test exceptions like an established YA edition independently of title. Require review of replacements, empty-list rate and displaced good books before changing recovery. This experiment establishes a reachable path under provider isolation. It cannot measure its production frequency.

## YVHS retrieval, stability and presentation

The 3,613-record local snapshot has 3,549 subject-bearing and 1,828 genre-bearing records. The source's recordCatalogHaystack in app/recommender-v2/sources/localLibrarySource.ts chiefly sees placement, audience and call number information alongside identity. lib/localCollection/presentation.ts and normalize.ts keep display descriptions apart from scoring. The local display metadata regression explicitly guards that separation. The trials below change a copy in memory. Do not import unreviewed display text directly into taste evidence.

24 familiar school histories, 68 historical strong book-session targets. All present. Same alternate seed comparison per arm. Overlap is shared books at five summed across sessions, maximum 120. Panel column grades only the four latest familiar histories, 20 positions, with 74 distinct reader-title assessments shuffled across arms and earlier grades reused. Some earlier exposure and title collisions remain possible.

| Policy | Targets scored | @5 | @10 | Median ms | Panel S/W/U |
|---|---:|---:|---:|---:|---|
| Stock |45|4|11|170|5/4/0|
| Subject and genre |30|6|8|187|5/4/0|
| Description |33|4|6|208|4/4/0|
| Source only |34|5|10|210|7/2/0|
| Score only |45|5|12|261|8/0/2|
| Both |34|3|5|296|10/4/1|

Stock alternation changed the first book 20/24 times with only 18/120 shared at five. Both changed two firsts and shared 110/120. Yet its four weak choices were **all Y1**, while Y4 got five strong. Consistency can repeat a bad decision. Score-only looks attractive in four histories. The larger unseen-reader result in the report is more relevant. Compare [school results](school-analysis.json) and [panel](school-review.json). Keep eligibility, local identity, edition and locator checks authoritative. Stabilize high-confidence first choices, then vary the equally suitable alternatives. Test explicit subject facts for scoring separately from widening retrieval. Holdings prove a catalog entry, not immediate checkout availability.

## External checks and interpretation

* A useful question is whether a reader wants to laugh, work something out or sit with a difficult feeling. [Oliver and Bartsch's work on appreciation](https://epub.ub.uni-muenchen.de/20996/1/11-01%20-%20Oliver%20and%20Bartsch%20Final%20Submission_web.pdf) distinguishes meaningful engagement from simpler pleasure. Validate the inference with actual reading choices. A game can supply action through control, a book through suspense. Music can signal energy without implying a plot preference.
* [A cross-domain recommendation study](https://doi.org/10.1145/3626772.3657735) found a perception penalty in its setting. Test a concise explanation about a reading experience against one foregrounding the medium. Avoid confident claims about why a person liked a song. [Preference elicitation research](https://research.google/pubs/preference-elicitation-as-an-optimization-problem/) motivates selecting a useful set of questions. Recognition, effort and engagement need direct validation.
* [Exposure and selection bias](https://proceedings.mlr.press/v48/schnabel16.html) apply to collected responses. People cannot like an unseen card or borrow an unseen book. An opt-in, age-appropriate trial should distinguish unavailable, did not try, stopped and glad to have read. Do not infer a negative reading outcome from silence.
* The [young readers memoir](https://www.penguinrandomhouse.com/books/314792/the-boy-who-harnessed-the-wind-movie-tie-in-edition-by-william-kamkwamba-and-bryan-mealer-illustrated-by-anna-hymas/9780147510426/) describes invention amid scarcity in Malawi. [The Crossover](https://kwamealexander.com/product/the-crossover-tie-in-edition/) connects verse, brothers, basketball and family consequences. In [The Rabbit Listened](https://www.penguinrandomhouse.com/the-read-down/books-to-read-before-kindergarten/) Taylor loses a block creation and receives quiet companionship. These checks substantiate three proposed bridges. K03's frightened-animal request is only partially literal. A supportive rabbit meets the emotional purpose. Human readers may disagree.

Sources informed interpretation and spot checks. No external evaluator observed a child or measured reading satisfaction. The strongest evidence for using richer metadata would be a gain on unseen works annotated independently from reader briefs, with comparable audience, availability and source coverage.
