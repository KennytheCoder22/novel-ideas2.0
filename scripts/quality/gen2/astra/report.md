# Which books will readers be glad they chose?

**NovelIdeas · Independent second investigation · 18 December 2026**

Ken, I recommend **protecting age and collection eligibility first, then testing a shared description of the experience a work offers**. Keep the eight-rating default. Leave semantic expansion, automatic refill and hard confidence cutoffs experimental. Nothing here authorizes a production change.

The most valuable improvement may be to make a small number of excellent books genuinely discoverable for each reader. A system that understands the joy of making something can still fail if every query asks for fantasy animals. A system that retrieves 200 school books can still leave the most relevant ones on the shelf. These are different failures with different remedies.

## Decision summary

* **Finding on production code.** A matched full-engine replay improved from 16 to 20 strong positions in 60, with first-place hits rising from two to five. The same nine of twelve familiar readers received at least one strong result. The direct scorer on 72 historical sessions was nearly unchanged. This is modest evidence for some prior fixes, with no demonstration of greater enjoyment.
* **Safety finding.** In a fresh, isolated Teen Open Library test, 81 of 120 displayed positions had first failed selection. Twenty-nine had adult, crossover or publication-shape concerns. Two credible instances of adult material surfaced. Narrowly blocking two restoration reasons retained 114 positions with no empty list in that test. Review this route before widening discovery. The test cannot say how often this happens in live mixed-source sessions. [Evidence and independently checked warnings](../EVIDENCE.md)
* **Main synthetic finding.** Among 60 previously untested readers given the same 32 choices per cohort, the current scorer produced six strong first choices. A small model using shared experience features produced 22. Readers with any strong book rose from 30 to 47, and weak positions fell from 154 to 106 in 300. Five readers lost their last strong match. The book and swipe annotations were prepared for this study. This is evidence that better descriptions and interpretation can matter, with unusually favorable conditions for the experiment.
* **School finding.** On the saved 3,613-record YVHS inventory, combining already eligible lists and ranking by corroborating text raised known strong positions from six to 13 in 60 and cut weak positions from 37 to 16. It also reduced strong first choices from two to one and increased uncertain judgments from two to six. The approach used four engine passes. An offline experiment that reveals an opportunity can still be a poor implementation.
* **Uncertainty finding.** A rule learned to shorten lists reduced weak positions substantially but gave seven of 60 readers nothing. A clerical correction to two K–2 descriptions changed the selected threshold enough to affect readers in all five cohorts. I would not ask the app to make that choice automatically today.

All enjoyment judgments here are **synthetic estimates of fit**. No student was identified or recruited, no experiment ran through live analytics, and no one was observed reading a recommended book. An improvement in reading enjoyment remains an open question.

[Reproduction guide](README.md) · [Protocol and original lock](protocol.md) · [Earlier controls, provider research and sources](../EVIDENCE.md) · [Method tables](corrected/outcomes.csv) · [Every reader comparison](corrected/readers.csv)

## 1. What changed in the first investigation?

The preserved [hybrid handoff](../../hybrid-handoff/README.md) includes the work through 5f825c4 and its subsequent archive. These measurements answer different questions.

| Population and input | Comparison | Strong first / first three / first five | Interpretation |
|---|---|---|---|
| Original 12 displayed lists | Captured order | 4 / 14 / 24 | Ten readers covered. Only some lists contain alternatives beyond position five. |
| Same 12, original blended ranking | Reorder frozen candidates | 28 in five versus 24 | Four extra strong positions, 16.7% relative. Coverage stayed ten. K1 lost its only strong top-five choice while Y1 gained one. |
| 72 captures including the 12 | Original order | 41 / 103 / 159 | Six histories apiece from twelve recurring readers. Many preserved lists stop at five. |
| 72 fixed pools, direct scorer | Before aa47c54a → current 8d5228cc | 30 / 97 / 158 → 30 / 99 / 158 | Two more early positions, 65 sessions covered each. Both had 67 weak and seven unverified in five. |
| Same eight saved Google responses by reader plus four school profiles | Full-engine boundary replay | 2 / 10 / 16 → 5 / 15 / 20 | Weak fell from 19 to 15, coverage stayed nine. Same underlying controls, different search and admission information from the display archive. |
| Fresh Open Library responses for the eight familiar public readers | Current code only | 4 / 7 / 12 | 38 returned positions of 40, six weak, three uncertain, six readers covered. Source choice alone changes the task. |

See the [original fixture definitions](../../README.md), [matched scorer](../matched.json) and [full-engine grades](../engine-review.json). The older historical scorer had 23 strong positions in the 12 current profiles and 135 in the earlier 60. The matching captured display had 24 and 135 respectively. The extra point reflects a different pipeline. Rearranging five saved items cannot increase their top-five total. Counts for a search cutoff of ten, a reconstructed candidate pool, and an actual display are never interchangeable. The full-engine comparison uses restored signals and fixed transports, with retrospective assessments. Treat it as a boundary test of code changes, not a reconstruction of individual users in the past.

| Deployed priority | Assessment | Keep or change |
|---|---|---|
| Repeatable measurement | Strong engineering benefit. Twelve recurring tastes and truncated pools hide new-reader and discovery failures. | Keep the 72 histories and eight provider replays as regression tests. Add outcome-blind new cohorts. |
| Separate search provenance | A query can describe the request without describing a book. The first relevant replay boundary moved 16 → 19 strong in five. | Keep query text out of evidence. Preserve provenance for diagnosing retrieval. |
| Series access | The next boundary moved 19 → 20 strong and weak fell 18 → 15. Accessible starting points have direct practical value even if a grade stays unchanged. | Keep. Check edition and reading order before reserving limited slots. |
| Story and character evidence | Useful premise matching, limited reach. Only 12 of 60 new profiles triggered any candidate-level story match on the controlled shelf. No additional aggregate strong positions across the later matched full-engine boundaries. | Expand carefully with verified evidence. Avoid a universal requirement for two matching Likes. |
| Familiar-card assistance | A usability safeguard when recognition is low. The 15 low-recognition scenarios purposely cannot provide more than eight recognized answers from the panel. The picker was not human-tested. | Keep optional support. Measure effort, completion and resulting reading separately. |
| Evidence-based explanations | A trust and reliability gain. No measured reading benefit here. The number of exact Like mentions alone cannot establish quality. | Explain observable features, preserve uncertainty and make it easy to disagree. |

## 2. Reassessing the semantic experiments

The original 190 unjudged keyword positions now have a separate retrospective reading against the saved sessions and book evidence. They add **50 strong, 83 plausible, 55 weak and two unverified**. An additional 163 judgments cover other previously missing alternatives. These historical assessments could see context about methods. They carry less weight than the new masked comparisons. The original material remains intact. [Historical review and reconciled counts](../reconciled.json)

| Reconstructed policy, same 72 histories | Filled top-five positions / 360 | Strong first | Strong in five | Weak | U | Sessions covered |
|---|---:|---:|---:|---:|---:|---:|
| Keyword control | 262 | 32 | 86 | 68 | 2 | 45 |
| Three extra keyword candidates, protected | 296 | 32 | 93 | 77 | 3 | 47 |
| Small semantic catalog, protected | 290 | 32 | 106 | 71 | 4 | 47 |
| Small semantic catalog, unrestricted | 290 | 37 | 115 | 68 | 4 | 49 |
| Wide semantic catalog, protected | 312 | 32 | 101 | 81 | 2 | 46 |
| Wide semantic catalog, unrestricted | 312 | 32 | 101 | 84 | 2 | 46 |
| Deduplication with bounded replacements, protected | 345 | 32 | 112 | 93 | 2 | 51 |
| Same replacements, unrestricted | 345 | 37 | 117 | 95 | 2 | 52 |

The old small-catalog count went from 47 to 56 through added grading. Resolving the common unknowns raises it to 106. Likewise 51 → 101 wide and 62 → 112 with replacements. On the old grading scale, deduplication alone moved 51 to 52 strong with weak unchanged at 26. That small improvement deserves a separate engineering check. The protected 491 returned books in the last experiment include positions beyond five. Only 345 enter this assessment.

Three conclusions follow.

1. **Permanent protection can lock in mistakes.** On the small pool unrestricted selection gained nine strong and removed three weak relative to protected. On the wide pool, it gained no strong matches and added three weak. A displacement decision needs information about both books. Rank an eligible challenger against the weakest incumbent and track exactly which readers lose a useful first option.
2. **Adult replacement was mostly filling empty space.** On the protected wide run the 12 Adult histories filled only 29 of 60 positions, with zero confirmed strong and 15 weak. Replacement filled 50, including two strong and 25 weak. That is 21 additional slots for two strong and ten weak. Seven of the nine histories gaining weak choices were Adult. The single Like for *Wolf 359* in one case cannot distinguish an interest in a crew, isolation, a mystery or science fiction. A relationship drama passing broad admission offers little support for any of those hypotheses. There is no basis for a blanket Adult penalty from two repeat readers.
3. **Identity and accessibility precede taste.** Keep work-level deduplication with author, edition, series number and conflicting-identifier checks. Do not equate distinct installments or remakes. The wide keyword variant could reintroduce a previously rated first volume of *The Maze Runner* under a catalog suffix. A ninth-volume result in the refill audit is a different problem. Preventing repeats does not solve reading order. Keep the archive's bounded retry as a research comparator. Stop automatic retries in the proposed design when additional candidates lack independent support.

The historical scheme called “semantic” uses corpus-only latent factors and hand-defined concept bridges. These tests say little about a modern dense embedding model. I would compare one locally available, fixed encoder on the same pools before considering infrastructure or vendor costs.
## 3. A harder test and its limits

I wrote 120 short reading intentions before constructing the swipe responses, with 24 each in K–2, Pre-Teens, Teens, Adults and YVHS Teens. Each group has mainstream, unconventional, narrow, broad, mixed-media, strongly averse and low-recognition cases. These are stress scenarios. They intentionally overrepresent difficult users. A hash split assigns six development, six validation and twelve final readers per group. The 60 final identities were reserved from rules and fitting. A second AI evaluator saw the hidden reading brief and the entire shelf, without a ranking, recommendation source or swipe history. It graded every one of the 3,840 reader–book pairs in fixed shelf order. That establishes a relevant set independently of retrieval. Nothing needed to be called weak just because a recommender failed to find it.

I used 24 actual cards per cohort, disjoint from the 32 candidate titles. Each synthetic reader had a potential Like or Dislike on every panel card. A recognition mask independent of valence exposed 16 answers, or eight for low recognition. The default run stopped after eight ratings, averaging 12.83 presentations for final readers and 22.2 for the five low-recognition final readers. Skips supplied no taste information. The app's signal converter and direct scorer ran offline. First presentations were hash shuffled. A separate sensitivity run used the screen's real card-selection function over this smaller panel with fresh-session axes, no stored mood, no human choice of a shortcut and no feedback history. It is a proxy for the interaction, not a mobile usability test.

The 32 works on each shelf are deliberately recognizable, generally approachable starting points with authored summaries and broad categories. The school set matched 32 distinct title/creator pairs across 41 actual records, including normalization of one misspelled surname. Public shelves are simulated choice sets. They do not represent guaranteed stock, an independent sample of publishers, exact editions, reading level clearance or a serving recommendation. We do not assert that every book is suitable for every child in its group.

* **S** requires a clear central payoff consistent with the reader's brief and no prominent conflict. **P** indicates a meaningful partial match. **W** includes poor relevance and clear conflicts. **U** is insufficient evidence. No quota. The 1,920 final pairs contained 252 S, 541 P, 1,127 W and no U. At most 58 readers could get any strong result, 54 could get multiple and even a perfect five-item selector could deliver only 208 strong positions.
* **Second assessment.** I graded 15 complete final shelves before inspecting the rankings or the primary labels. Across 480 judgments, exact agreement was 75.2% and Cohen's κ was 0.585. On those 75 displayed positions the two judges saw 13 versus 11 current strong matches and 20 versus 21 for the main challenger. Both preferred the genre baseline to the main challenger by strong count on this particular subset. Most disagreements involved W versus P. The two AI sessions share model tendencies. My own assessment was aware of the design, and neither replaces readers.
* **Bias.** I authored the preferences, reactions, summaries and experience labels. This can make a synthetic preference easier to recover using the vocabulary I chose. A held-out reader can share the same assumptions, titles and cards as the designers. A grader who recognizes famous books can reward familiarity or infer qualities absent from a provider record. A fixed shelf order may influence judgments. In the older benchmark the reader brief was sometimes inferred from the same swipe evidence the system used. Grading only returned titles and later revisiting changed results can favor the existing system or the most recent experiment. The new study reduces those problems without eliminating all bias.
* **Correction.** An alignment audit found two reversed descriptions and feature sets in the original K–2 rows. [Actual Size](https://natlib.govt.nz/records/22054219) and [Over and Under the Pond](https://www.chroniclebooks.com/products/over-and-under-the-pond) were restored to their correct rows. The original [locked design](protocol.md), [hashes](lock.json), [outcomes](results/outcomes.csv) and [restricted correction procedure](repair.py) are preserved. No rules, judgments or histories changed. The same calibration procedure was refit. Main totals are unchanged. The confidence result changed materially, discussed below. All subsequent tables use the correction.

## 4. What improved the ranking?

The reference is the checked-out production scorer on 32 works with the same author, broad category and short descriptive premise available for each run. It deliberately bypasses search and admission. The main challenger represents a work by broad categories plus narrative, emotional and structural features. It fits an eight-observation regularized linear model, also called ridge regression, with similar titles sharing evidence. Each input is one vote. Books have weight 1.45, games 0.6, TV and movies 1 and Dislikes half the magnitude of Likes. These are hypotheses tested against equal weighting, not measured psychological constants.

[Method definitions](models.py) · [First-order comparisons](corrected/outcomes.csv) · [Paired differences and calibration](corrected/analysis.json)

| Equal-length methods, 60 readers | Strong at 1 / 3 / 5 | Readers with ≥1 / ≥2 | Weak in five |
|---|---:|---:|---:|
| Shuffled shelf | 4 / 16 / 35 | 28 / 6 | 180 |
| Current scoring | 6 / 23 / 42 | 30 / 11 | 154 |
| Current scoring plus prepared book themes | 9 / 35 / 60 | 39 / 18 | 142 |
| Previous keyword search completed by current order | 14 / 37 / 56 | 34 / 16 | 150 |
| Previous latent + concept search completed the same way | 10 / 33 / 57 | 37 / 15 | 151 |
| Reciprocal-rank fusion completed the same way | 13 / 36 / 62 | 36 / 19 | 157 |
| Ridge, broad categories only | 13 / 43 / 74 | 41 / 19 | 139 |
| Ridge, finer features only | 18 / 54 / 88 | 46 / 25 | 114 |
| Ridge, existing card fields projected onto prepared book features | 22 / 52 / 82 | 46 / 24 | 121 |
| **Ridge, both sides prepared** | **22 / 71 / 97** | **47 / 30** | **106** |
| Same, equal media weights | 21 / 67 / 98 | 48 / 31 | 106 |
| Same, distinctive features weighted more | 23 / 71 / 96 | 47 / 30 | 106 |
| Sum of signed cosine similarities | 23 / 65 / 100 | 51 / 30 | 110 |
| Bayesian model of an attraction and possible aversion | 25 / 70 / 99 | 49 / 31 | 100 |
| Average ranks of current and main challenger | 16 / 43 / 75 | 42 / 24 | 122 |
| Development-trained strong estimate minus weak estimate | 24 / 67 / 102 | 49 / 31 | 105 |

The main challenger's strong-first rate rose from 10% to 36.7%, **+26.7 percentage points** or +267% relative to a very low baseline. Strong positions rose from 14.0% to 32.3% of the 300 slots, +131% relative. Coverage rose from 50.0% to 78.3%, +28.3 points. Multiple-hit coverage rose from 18.3% to 50%. Weak share fell from 51.3% to 35.3%, a 31.2% relative reduction. The ratio improved from 0.27 to 0.92 strong per weak. The first choice was still weak 16 times. A person given one excellent book and four bad ones can quite reasonably distrust the whole list.

Across paired readers, 18 gained and two lost a strong first choice. At five, 38 gained strong positions, seven lost them and 15 were unchanged. Twenty-two gained coverage, five lost it. Twelve received more weak titles. Resampling readers within cohort 10,000 times gives a descriptive 95% range of +8 to +24 strong firsts, +38 to +72 strong in five and −72 to −24 weak in five. These intervals quantify how much the chosen synthetic profiles matter. They exclude uncertainty about the authors, real readers, sources, ages and book labels. The many related alternatives were not independent confirmatory tests.

**What drives the difference?** Genre matters, but richer representation supplied more than the choice of mathematical model. The simple similarity model was competitive with both sophisticated options. Equal transfer weights essentially tied the initial assumptions. A rank average washed out much of the signal. Compare designs on first choices, coverage and weak exposure before choosing one from close counts. The posterior model deserves further testing because it allows competing explanations of a Like, but the data do not establish that readers each have exactly one attraction.

Three additional post-lock tests challenge this interpretation.

* Using fixed text cues on both existing card fields and the short description with broad book categories still produced 19 / 41 / 68 strong and 139 weak. Removing even the book categories reduced that to 14 / 38 / 59 and 152 weak. Prepared card features with automatically extracted book cues plus genre reached 22 / 55 / 83 and 127 weak. These summaries were authored, not unfiltered publisher copy. The inexpensive automated version is a useful comparator. [Automatic projection](corrected/projection.json)
* Give each reader all eleven other same-band readers' lists in turn. The main challenger averaged 37.5 strong positions versus 97 on the reader's own list. The current scorer averaged 33.7 versus 42. Shuffling only the sign assignments among the eight observed cards while preserving the number of Likes averaged 43.5 strong over 32 trials. These checks argue against improvement from selecting the same famous books for everyone.
* The challenger exposed 141 of 160 cohort-specific shelf choices versus 83 for current scoring, but each individual's five books were **more similar** in the study vocabulary. Mean pairwise cosine distance fell from 0.774 to 0.710. A diversity penalty moved distance to 0.742, covered two more readers, and added six weak picks. Variety across readers and variety within one list are different goals. [Personalization and diversity checks](corrected/personalization.csv)

## 5. Who gained, and who did we lose?

| Cohort, 12 final readers each | Current strong 1 / 3 / 5 | Main challenger 1 / 3 / 5 | Covered, current → challenger | Weak, current → challenger |
|---|---:|---:|---:|---:|
| K–2 | 2 / 5 / 8 | 5 / 11 / 12 | 5 → 7 | 34 → 24 |
| Pre-Teens | 1 / 5 / 13 | 6 / 11 / 16 | 9 → 9 | 30 → 26 |
| Teens | 2 / 6 / 8 | 5 / 18 / 23 | 7 → 10 | 30 → 18 |
| Adults | 1 / 5 / 9 | 4 / 17 / 28 | 5 → 11 | 29 → 18 |
| YVHS, closed shelf | 0 / 2 / 4 | 2 / 14 / 18 | 4 → 10 | 31 → 20 |

The Adult result is a useful challenge to the prior experiment. When good candidates were available and well described, Adults improved most by strong count. Their earlier weak replacements are consistent with a retrieval, metadata and forced-fill problem. They do not show that adult tastes are intrinsically harder to infer.

| Designated challenge | Readers | Strong in five, current → challenger | Weak in five | Coverage |
|---|---:|---:|---:|---:|
| Hard to name by genre | 10 | 12 → 26 | 17 → 13 | 8 → 9 |
| Strong aversion | 11 | 7 → 18 | 30 → 22 | 6 → 8 |
| Different tastes across media | 12 | 7 → 16 | 28 → 19 | 5 → 8 |
| Low recognition | 5 | 1 → 8 | 19 → 9 | 1 → 5 |
| Narrow | 10 | 7 → 13 | 33 → 24 | 5 → 8 |
| Broad | 6 | 5 → 10 | 11 → 6 | 3 → 5 |
| Mainstream | 6 | 3 → 6 | 17 → 13 | 2 → 4 |
| More Dislikes than Likes, overlapping | 50 | 35 → 77 | 129 → 97 | 24 → 37 |
| Zero or one Like, overlapping | 9 | 8 → 10 | 21 → 26 | 5 → 6 |

No general user mix can be inferred from a deliberately difficult panel. The last row is especially important. An overall improvement can leave a thin-evidence reader worse off. On just two zero-Like histories the challenger found one strong and eight weak among ten positions. Neither offered a strong book first.

### What a better first book looks like

* **P05, few familiar cards.** Two Likes, Mark Rober and Nat Geo Kids, amid six Dislikes. The hidden reader wanted true ingenuity. The scorer led with *The Fourteenth Goldfish*, a plausible fictional science story. The challenger led with *The Boy Who Harnessed the Wind*, Young Readers Edition. The fresh provider experiment instead formed animal-fantasy searches. A supportable explanation would be “William uses library research and materials he can find to build a working windmill. If the experiments were what appealed to you, this is a true account.” The evidence supports the book fact and leaves room for a different reason for liking a creator.
* **K03, quiet reassurance.** The reader liked *Animal Crossing* and *Inside Out* but rejected several loud or threatening stories. Current first was *The Hello, Goodbye Window*. The alternative led with *The Rabbit Listened* and *A Sick Day for Amos McGee*. Taylor's fallen block tower and the rabbit's quiet attention address the need for company after something goes wrong. Even here, the central distressed character is a child and the supportive character an animal. A reader demanding a particular animal protagonist might grade it lower.
* **Y16, language before topic.** The reader liked *Long Way Down* and *Life Is Strange*. The challenger moved from *The Princess Bride* to *The Crossover*. A novel in verse about brothers and family tension can make sense without any stated interest in basketball. The explanation should mention the form and relationship. It should never claim the reader likes basketball. This is a matched school title in the closed test, not a claim that the full inventory search returned it.

The [source checks](../EVIDENCE.md) cover these examples. These are hypothetical explanations subject to the product's stricter evidence and age checks.

### All five losses of the only strong result

| Case | What changed | What to investigate |
|---|---|---|
| K01 | Two strong labels disappeared. Pictures, anticipation and reader involvement were not reliably inferred from *Bluey*, *Untitled Goose Game* and *Octonauts*. | Grade sensitivity is high. A strict puzzle fan might downgrade the original comic build-ups too. Test the interaction the child can perform, such as spotting what characters miss. |
| K08 | *The Most Magnificent Thing* fell out. Minecraft and WALL·E suggested invention, but nature, travel and space were also plausible. | Distinguish making and debugging from exploring. A second maker card would resolve more than a second fantasy landscape. |
| K18 | All eight rated cards were Dislikes. The existing list happened to include *Sam and Dave Dig a Hole*, whose pictures let the reader see what the diggers miss. | No positive basis for asserting that this reader likes visual irony. Offer optional familiar choices and an honest fallback. [Candlewick](https://www.candlewick.com/9780763662295/sam-and-dave-dig-a-hole/) |
| P10 | One Like for a Zelda game led away from *The Graveyard Book* toward exploratory adventure. | Ask which of two already available cards to show next. A spooky secret and an open landscape are both consistent with the game. |
| P23 | Two strong titles, *The Last Kids on Earth* and *Hoot*, disappeared. The first alternative, *When You Reach Me*, foregrounds puzzling messages. | Liking *Frindle*, *Holes* and *Tetris* supports clever problem solving. The missing payoff was teammates contributing distinct skills. The specific social structure was not reliably identified. [Publisher's account](https://www.penguinrandomhouse.com/books/172230/when-you-reach-me-by-rebecca-stead/) |

P23 and T05 lost a strong first choice. K14 and P03 also lost strong positions but retained coverage. All seven decreases in strong count deserve review, even though the majority improved. [Individual outcomes](corrected/readers.csv)
## 6. What eight ratings can and cannot reveal

A genre is often a setting. A reader can enjoy solving a problem, anticipating the punch line, feeling cared for, planning with friends, following two versions of a story, or sitting with an uncomfortable moral choice. Those activities can occur across genres. They can also disappear during a change of medium. In games, mastery, agency and social interaction may carry the enjoyment. In film it may be a performance or a score. For a book, voice, difficulty, chapter length, illustrations and who reads it aloud can decide whether the same premise works.

The experimental vocabulary covers 58–73 dimensions per cohort including broad categories. A finite vocabulary still misses many distinctions. “Funny” can describe a physical gag, a dry reversal, language play or social satire. “Scary” can mean a brief thrill with the comfort of control, or sustained dread. The meaning of a second Like depends on what it shares with the first and what it rules out. For A07, *Parasite* and *The Good Place* together suggest social observation and wit across different settings. The alternative led with *Pride and Prejudice* and *Convenience Store Woman*. The same list also included a weak romance. The evidence supported a hypothesis but did not establish how much romance the reader wanted.

This is a reason to capture both immediate pleasure and meaningful appreciation in validation. A disturbing story can be valued and a pleasant one soon forgotten. See [Oliver and Bartsch on appreciation](https://epub.ub.uni-muenchen.de/20996/1/11-01%20-%20Oliver%20and%20Bartsch%20Final%20Submission_web.pdf). Readers may also react differently to being told a recommendation crossed from one medium to another. A [SIGIR study of perceptions and intentions](https://doi.org/10.1145/3626772.3657735) motivates testing the explanation separately. That study cannot validate any result in this report.

### Likes, Dislikes and competing interpretations

Removing all negatives from the main model reduced strong firsts from 22 to 15 and strong in five from 97 to 83. Increasing their weight from 0.5 to 1.5 gave 95 strong and 114 weak. A repeated-only penalty yielded 79 and 116. Giving a Dislike a target value of zero, so it provides a contrast without a large penalty, still gave 95 strong and 106 weak. This supports distinguishing evidence against a particular interpretation from a veto on an entire topic.

In 480 exploratory single-vote removals, 72 of 159 Likes changed first place, as did 72 of 321 Dislikes. Adding the Like back increased strong count in 40 comparisons and reduced it in 24. Adding the Dislike back improved 37 and hurt 17. The rest held count constant. These are dependent perturbations. They explain why the same eight actions need not contain the same information. Raw distinctiveness weighting gave almost no overall change. We did not measure actual recognition probability or popularity by title, so rarity of a feature cannot establish that popular titles are less useful. [Signal-level results](corrected/signals.csv)

### Cross-media evidence

Books alone produced 78 strong positions, compared with 74 when every book rating was removed and 97 using all ratings. Everyone in this particular first draw rated at least one book. Omitting movies, TV or games separately yielded 89, 91 and 95. Games alone produced 44 strong and 139 weak in 275 filled positions. These conditions differ in evidence count. The small apparent benefit of games could reflect the particular deck or overlap with other media. A fixed hierarchy of media is not justified.

There are no album entries in the examined swipe decks. A separate Adult simulation substituted one or two ratings drawn from six albums for the last one or two of eight. On 12 final Adults averaged over 16 presentation orders, strong in five fell from 25.63 to 23.88 or 24.25. First-choice counts were close. The invented album reactions deliberately omit production availability, discovery and recognition. There is no evidence here to justify displacing a book rating with an album rating. An optional music pathway for someone otherwise unable to rate anything is a different, untested question.

### Choosing cards

| Eight ratings, same people and recognition masks, 16 orders | Cards shown per person | Strong first | Strong in five | Readers covered | Weak |
|---|---:|---:|---:|---:|---:|
| Shuffled, current scorer | 12.66 | 6.19 | 43.56 | 32.75 | 153.88 |
| Screen selector, current scorer | 12.65 | 6.75 | 43.69 | 32.81 | 156.38 |
| Shuffled, main challenger | 12.66 | 22.56 | 96.63 | 49.63 | 103.44 |
| Screen selector, main challenger | 12.65 | 24.75 | 106.63 | 52.44 | 97.44 |
| Books first after initial shuffle, main challenger | 12.35 | 26.56 | 106.19 | 50.44 | 93.31 |
| Distinctive features first, main challenger | 12.36 | 26.81 | 101.75 | 51.13 | 103.25 |
| Reduce uncertainty across candidate books, main challenger | 12.49 | 27.75 | 115.44 | 52.94 | 89.31 |
| Same, favor partial overlap with a Like and media weight | 12.23 | 26.13 | 114.06 | 52.88 | 89.75 |

These are averages over 60 people, not 960 independent users. A useful new direction is to ask which **available books** the next card could help distinguish. If all likely recommendations already provide an intricate mystery, another detective rating has limited value. A funny story with no crime, or a serious puzzle without humor, might separate the alternatives. The variance method projects each possible card onto the book features still uncertain after previously rated cards. The partial-overlap option also responds to the Likes. It never reads a hidden answer before choosing the card. Expected usefulness should eventually be multiplied by the probability of recognition.

The partial-overlap advantage over the screen selector was +7.44 strong in five with a reader-resampled range of −1.56 to +16.31. It was much less useful with the current scorer. The plain variance method deserves an independent replication, including actual title recognition. Its performance was observed alongside many policies. Keep the screen selector as the benchmark.

In a matched 55-person subset with ten recognizable answers, ten ratings instead of eight under shuffle increased strong in five from 88.63 to 98.81 while requiring 14.76 versus 11.80 presentations. The lowest-recognition people could not take part. A small quality gain under that assumption does not justify burdening every reader. Keep eight and test better questions first. [All card-order and effort comparisons](corrected/resampling.csv)

## 7. Where did good books disappear?

**Known relevant books on the closed shelves.** Across 60 final readers there were 252 potential strong pairs. The older keyword search returned only 68 of them in its first ten. Thirty readers had a strong candidate in that pool. The current scorer surfaced 46 in five. Of the other 22 retrieved strong pairs, two would not fit within five, leaving 20 avoidable misses under a perfect selector. The challenger surfaced 57. Better ranking alone cannot recover the 184 missing pairs.

Adding at most three semantic candidates made 98 strong pairs available across 41 readers. The current score admitted to this comparison selected 55, the main challenger selected 74, and preserving the old order before adding new challenger picks selected 67. Five strong pairs could not have fit even with ideal selection, with another 19 avoidable omissions under the joint challenger. Of the 30 readers who missed any strong result with the current direct scorer on the full shelf, 15 had a retrievable strong result in this expanded search. [Per-reader accounting](corrected/funnel.csv)

| Discovery method, same 252 known targets | Hits at ten on 32 works per cohort | Hits at ten after adding competitors | Readers with a hit, small → larger |
|---|---:|---:|---:|
| Keyword | 68 | 23 | 30 → 16 |
| Concept rules | 28 | 11 | 20 → 11 |
| Corpus latent factors | 83 | 26 | 42 → 19 |
| Semantic mix | 89 | 17 | 42 → 15 |
| Reciprocal-rank fusion | 102 | 19 | 44 → 13 |

The public inventories grew to 142, 99, 124 and 147 normalized titles. The school comparison grew to 3,404 normalized identities, using a different identity policy from the historical 3,629 mixed catalog. It kept the original 32 descriptions stable while adding competitors. This dilutes any target set at a fixed cutoff. The alternative books may be better. A lower count of old targets does not imply that every new match is weak. Original response pools reflect prior query themes and are not a representative inventory. Longer summaries, incidental words, a changed latent basis and broad signals can all compete with a short precise description. We have isolated the effect of adding competitors on target ranks, not the share caused by any one of those mechanisms.

### Real provider evidence and admission

Separate the following mechanisms when diagnosing a miss.

| Failure | Diagnostic evidence | Implication |
|---|---|---|
| Preference identification | K18 never provided a positive anchor. | Acknowledge uncertainty and preserve low-effort choice. |
| Interpretation | P23 combined problem solving with group action. The first alternative captured only part of the request. | Keep more than one hypothesis, including relationships and format. |
| Query generation | P05's factual signals turned into fantasy-animal searches. | Let explicit factual evidence support an independent nonfiction search. |
| Coverage and discovery | Adult A2's *His Bloody Project* and *Child 44* were absent from the saved Google pool but first and second from fresh Open Library. | Distinguish a provider miss from a missing catalog record. Test multiple sources before using a larger ranker. |
| Metadata and eligibility | K01 had a visual puzzle candidate in retrieval but no final result. | Audit why a promising book fails an evidence requirement. Do not simply remove the requirement. |
| Edition and access | A rated title reappeared under a volume suffix in one historical variant. | Match work and author, check conflicts, then verify an accessible entry point. |
| Ranking and selection | The expanded search exposed 98 known strong pairs but only 74 were displayed by the challenger. | Store source, eligibility, scored rank and final rejection separately. |

A fresh production-code Open Library subset of twelve new public histories filled 43 of 60 positions. Five were strong, 12 plausible, 21 weak and five uncertain. Only P01, P02 and T02 had a strong pick. This diagnostic subset used selected cases, a single source and visible ordering. It illustrates the gap between the excellent controlled opportunity and an actual retrieval route. The current Google path could not be refreshed under the available quota. The eight saved Google response sets remain a separate control. [Provider details](../EVIDENCE.md)

An additional **offline** Google-shaped experiment held author, category and short descriptions fixed but omitted publisher, ISBN, edition date and live availability. Of 209 possible strong public pairs, 202 reached a mock response, 44 made source admission, 34 reached scoring and 21 landed in five. Adding an intended audience category increased them to 63, 60 and 26 respectively, and K–2 went from zero scored strong pairs to seven. Yet the first five now contained 90 weak versus 69 in 175 versus 130 positions. These fixtures are intentionally incomplete and are not empirical Google acceptance rates. Trusted metadata can help the right book survive, but cannot guarantee relevance. [Admission counts](corrected/admission.csv)

### YVHS needs separate evidence

The production local source builds its search text from audience, reading level, shelf, placement and call number. Subjects and descriptions rich in story information do not normally reach taste matching. Presentation text is deliberately segregated. A responsible experiment should extract reviewable facts separately and keep display text intact.

We ran 24 new school histories under six conditions and three tie-break seeds, 432 runs. Only the twelve held-out readers are summarized below. We required valid catalog identity, call number and shelf on every result and used the trusted school collection setting. This is an archived holdings snapshot, not a current checkout or circulation guarantee.

Of 43 independently designated strong book–reader pairs, production retrieved six, scored all six, and selected none within five. Altering the source to include subjects alone retrieved eight. Adding both descriptions and subjects in retrieval and scoring recovered seven at the first seed. No condition placed one of the 43 in the first five. At the same time the first alternate seed changed nine first choices and kept only 11 of 60 top-five identities for the unmodified engine. With both interventions it changed one and kept 50. Stability is valuable only when what survives is good. In the older histories production found 45 of 68 *previously displayed* strong targets and selected four in five. The difference partly reflects how the targets were obtained. [Target and timing audit](corrected/school-targets.csv)

To investigate what readers actually would have seen, we independently graded the pooled 218 reader–record pairs from five different first-seed policies, with no method, rank or source hint. The pool contained 29 strong, 78 plausible, 102 weak and nine uncertain. Three previously judged pairs retained their original labels. All three agreed on reassessment.

| School policy, 60 filled positions | Strong 1 / 3 / 5 | Readers with any / multiple | Weak | Uncertain |
|---|---:|---:|---:|---:|
| Current | 2 / 4 / 6 | 3 / 1 | 37 | 2 |
| Include subjects, genre and description in retrieval | 4 / 7 / 10 | 6 / 4 | 36 | 1 |
| Include evidence at scoring only | 2 / 5 / 9 | 6 / 2 | 27 | 2 |
| Include at both stages | 1 / 3 / 6 | 5 / 1 | 24 | 3 |
| Merge four approved lists and rerank by signed, rarity-weighted evidence | 1 / 7 / 13 | 10 / 3 | 16 | 6 |

The union pools up to ten accepted outputs per run, resolves work duplicates, then compares real subject and description terms with Like and Dislike features. It favors distinctive matches, saturates repeated terms and penalizes unsupported breadth. It cost four passes. Even counting both uncertain control positions as strong, 13 exceeds eight. Counting every union uncertainty as weak gives 22 compared with 37. However, Y11 lost the first strong placement and Y22 fell from four strong to two. The gain was in reach and fewer bad suggestions. It did not solve first placement. Y05 and Y23 had no strong work in the reviewed pool, while Y16 had five and the original selector found none. These are distinct search and selection failures.

The target-set result alone would have called all these policies equal. The actual output review reveals a useful difference. An exploratory application of automatic description cues within the pooled, already graded titles produced 11 strong, 21 weak and four uncertain using prepared card features. This is a selected subset rather than fresh discovery. Test a single-pass implementation with separately capped candidate channels and a common eligible pool. Preserve the existing school rules, use no external substitutions, and verify against the current librarian-approved collection before any trial. [Masked school positions](corrected/school-readers.csv)
## 8. When would I show fewer books?

The study fit separate regularized estimates for S and W using 960 development pairs from 30 readers. Inputs describe agreement, risk, similarity and signal counts. No work identity or reader type appears in the estimator. Thirty validation readers set a cutoff using the recorded rule of retaining at least 80% of strong positions and 90% of coverage while minimizing weak positions. Neither percentage is a product requirement. The remaining 60 readers were assessed once by the fixed procedure.

| Main method and display choice | Filled | Strong 1 / 3 / 5 | Covered | Multiple | Weak | Empty |
|---|---:|---:|---:|---:|---:|---:|
| Five | 300 | 22 / 71 / 97 | 47 | 30 | 106 | 0 |
| Four | 240 | 22 / 71 / 84 | 46 | 26 | 80 | 0 |
| Three | 180 | 22 / 71 / 71 | 43 | 21 | 55 | 0 |
| Require corroboration or a close neighbor, constrain risk | 236 | 17 / 60 / 78 | 37 | 25 | 69 | 9 |
| Original fitted gate at 0.15, before correction | 251 | 23 / 71 / 93 | 45 | 28 | 76 | 3 |
| Corrected validation gate at 0.18 | 212 | 21 / 63 / 84 | 40 | 25 | 57 | 7 |
| Exploratory protection of first three, gate remainder at 0.18 | 251 | 22 / 71 / 93 | 45 | 29 | 78 | 0 |

Four fixed titles and the corrected gate produced the same 84 strong positions. The gate avoided 23 additional weak positions but reached six fewer readers. Against the full list the gate removed 49 weak and 13 strong, and lost coverage for A04, A13, P01, P16, Y05, Y15 and Y17. Narrow interests fell from eight readers covered to four. A global objective overlooked those users.

Two corrected metadata rows moved the validation threshold from 0.15 to 0.18. Refitting while omitting one development or validation reader changed the chosen value in 24 of 60 trials, spanning 0.15–0.20. Across all final shelf pairs, mean predicted S was 12.9% versus 13.1% observed, with Brier score 0.106 versus 0.114 for a constant development rate. But the 34 predictions over 0.50 averaged 58.7% while only nine were strong. Calibration on the average shelf hides a large error exactly where someone might be tempted to write “perfect match.” These probabilities estimate a judge's categorization, never a person's chance of enjoyment. [Validation choices](corrected/calibration.json) · [Leave-one-out sensitivity](corrected/jackknife.csv) · [Caps](corrected/caps.csv)

**My recommendation** is to test a compact initial presentation and make additional eligible results available separately. Keep an honest fallback for a session with no positive support. Never protect three unsafe or demonstrably poor titles merely to avoid an empty list. The final row is exploratory. It suggests retaining access to promising lower-confidence choices while separating them from the most strongly supported recommendations. It is not permission to hard-code three or 0.18.

## 9. A practical design to test

1. **Build a work record once.** Join a work to its actual editions, language, series position and available sources. Distinguish a creator, a franchise, an adaptation, and a later installment. Keep audience, eligibility and location authoritative. Record missing data explicitly.
2. **Record an observable payoff and its evidence.** For example, a sequence of clues the reader can solve, two accounts of one event, making a device after failures, or a quiet response to loss. Include narrative voice, illustration dependence, difficulty and likely sources of mismatch. A rule, editor or offline model should identify the supporting passage and provenance. Retain uncertainty rather than completing every field from genre stereotypes. Only reviewed evidence should appear in explanations.
3. **Keep competing explanations alive.** Represent the likely reading activity, desired emotional intensity, relationship and reading form separately. A game Like can indicate agency, cooperation or immersion. A Dislike can reduce belief in one of these without condemning everything associated with the title. Separate medium-specific hooks from transferable ones. Compare simple signed similarity, regularized evidence and a small posterior model on exactly the same input. None requires a hosted model for every reader.
4. **Retrieve multiple modest pools.** Maintain keyword coverage, add targeted factual and narrative channels when supported, and test corpus similarity as another channel. Protect eligibility and query diversity before ranking. Check duplicate works, rated identities and accessible starts again after joining sources. At YVHS every channel must intersect the actual allowed local collection with a verifiable location. Do not use public substitutions.
5. **Choose for the first reader action.** Compare challengers with incumbents, giving first position explicit evaluation. Require documented positive evidence for a confident claim. Let marginal positions offer a different supported interpretation only if the individual match remains plausible. An explanation should make a concrete promise about the book and leave the reader's motive open.

Offline AI enrichment is worth testing in a limited, reviewer-checked batch. The author-prepared annotations here simulate a possible data product. They are not a measured operating precision for an automated enrichment vendor. Human reviewers should label a new unseen sample independently, verify factual support and assess false assertions, omitted facets and inter-rater disagreement. Version the evidence and regenerate only when an underlying record changes. Measure how well the same representation transfers to a new library and a different population. A title-specific scoring exception would defeat that test.

### Cost and maintenance

| Work measured or proposed | Cost evidence | Implication |
|---|---|---|
| Current direct scorer, 32 choices | Median 3.2 ms, 95th percentile 5.7 ms in Node | Cheap locally. Excludes provider requests. |
| Fourteen prepared-feature comparisons together | Median 0.79 ms, 95th percentile 0.94 ms under NumPy | Excludes feature construction, retrieval, transport and the app. Different runtimes preclude a speedup claim. |
| Previous retrieval index, 3,404 school identities | About 18 s build, 46 ms median and 57 ms 95th percentile for all search variants on catalog descriptions | Rebuild off the request path. Dense document and similarity matrices are a scaling concern. |
| Full YVHS engine on final readers, first seed | Median 123 ms current, 159 ms retrieval intervention, 187 ms score intervention, 222 ms both | Four sequential runs would consume about 0.69 s by sum of medians, before merge and any UI work. Share candidate extraction and profile construction. |
| Maintaining descriptions | 160 shelf entries, 96 panel card entries and six album probes in this pilot | A few thousand records would need quality checks and provenance maintenance. Budget editorial time before committing to scale. |

[Timing records](corrected/timing.json) and [school runs](corrected/school-targets.csv) are local measurements, including ordinary warm-up variability. Network latency, real browser responsiveness, memory under concurrent school use and ongoing staff time are unmeasured. No hosted inference, paid dependency or recurring expense was introduced. A low-cost path is to start with structured fields already present and review one small sample of derived book features before more annotation.

## 10. Priorities, milestones and stop conditions

This is an ordered recommendation for work **after review and approval**. The rankings reflect potential effect on readers, confidence in the mechanism, and difficulty of making it safe.

| Priority | Expected effect | Confidence | Implementation / recurring cost | What would change my mind |
|---|---|---|---|---|
| 1. Separate hard audience conflicts from recoverable missing evidence throughout fallback | Very high harm prevention | High that a reachable defect exists, unknown live prevalence | Medium / ongoing exception review | A narrow rule still admits unsuitable replacements or excludes verified age-appropriate editions without recovery. |
| 2. Preserve identity, edition, series and school availability checks at every join | High practical access | High on observed failure paths | Medium / low to medium | Excess false merges or loss of the best obtainable edition. |
| 3. Add independently evidenced factual and narrative retrieval channels | High discovery benefit for underserved readers | Medium | Medium / metadata maintenance | No gain in newly reviewed suitable works at a fixed candidate budget, or a group loses its last match more often. |
| 4. Prepare shared evidence on both sides, benchmark simple similarity, ridge and Bayesian scoring | Highest controlled fit opportunity | Medium on synthetic data, low for human enjoyment | Medium / potentially high editorial work | Gains disappear with independent annotations, existing source metadata or human selection. |
| 5. Build a single-pass YVHS comparison with stable first choices | High locally | Medium for reduced weak exposure, low for first rank | Medium / periodic inventory checks | Only improved repeatability, no better first choices, or any failure of locator or librarian rules. |
| 6. Test purposeful card choice within eight and optional familiar picks | Moderate usability and quality opportunity | Low to medium | Medium / low | More skips, more time to finish or no paired benefit over the real selector. |
| 7. Test adjustable depth and evidence-based explanations | Moderate risk reduction | Low on the proper cutoff | Low to medium / monitoring | Fewer people receive any useful option or confidence remains poorly calibrated. |
| 8. Broader embedding search, music expansion or real-time AI | Unproven | Low | Variable to high | Advance only after a fixed-cost comparison improves actual reader outcomes beyond the simpler alternatives. |

**First checkpoint.** Retain every existing regression test. Add restoration-path fixtures for rejected candidates, safe substitutes, edition conflicts, age evidence, and missing school locators. Log why a candidate failed in local experiments without sending student data to analytics. Test the original, narrowly restricted and no-recovery policies. The diagnostic two-code restriction removed the two concerning T02 titles but also a credible YA title and left replacements requiring review. It is not ready to deploy.

**Second checkpoint.** Commission a blind annotation and retrieval challenge on unseen cards and unseen works. Keep assessor judgments separate from data enrichment. Give every discovery route the same number of candidates and access checks. Evaluate union versus single source, adjudicate the pooled alternatives, and report per-person first rank, time and loss of the only strong result. Preserve the simple signed model and unchanged production as meaningful controls. Rebuild a compact YVHS index from the approved snapshot and compare a single shared run with the four-run research upper bound.

**Third checkpoint.** With separate authorization, pilot with actual readers. Use age-appropriate consent and school review. Randomize readers into equally presented current and challenger arms, at eight decisions by default, with the same availability checks. A blinded side-by-side choice can cheaply test initial interest, but the primary outcome should be the fraction of all assigned readers who later say they were glad they read a recommended title. Record access failures, did not start, stopped, finished, appreciated despite discomfort, and missing follow-up separately. Distinguish inability to borrow from choosing not to start. Show conservative and optimistic bounds for missing outcomes. Follow up at a realistic interval for each book form, such as after a read-aloud or several weeks for longer books. Do not treat silence as dislike.

Define the smallest worthwhile difference after measuring initial response and start rates. Power the comparison from those rates with a reader-level analysis and school or class clustering where applicable. Review every age group, adverse content incident and severe loss separately. Do not deploy for a gain in clicks, explanation preference or aggregate prediction accuracy alone. See [why observed choices are exposure-biased](https://proceedings.mlr.press/v48/schnabel16.html).

## Independent judgment

There is substantial room to improve **which books get a fair chance and what evidence selects them**. I am most confident about eliminating identifiable avoidable failures. I have moderate confidence that shared reading-experience evidence can improve first-choice fit when suitable books are present. I have considerably less confidence in a single global cutoff, medium hierarchy or automatic refill policy.

The closed test moved first-choice fit by 26.7 percentage points and coverage by 28.3 points. The masked school comparison improved coverage markedly but moved first place in the wrong direction. The familiar full-engine comparison improved first placement without net new coverage. Those three results rule out treating one headline percentage as a forecast. For planning, I would consider **five additional readers per hundred saying they were glad they read a recommendation** a meaningful initial target to test, with no deterioration in audience safety or access. That is a proposed decision threshold, not a predicted lift. Current evidence cannot establish whether even a one-point increase in actual enjoyment will generalize.

The next investment should make it easier to find one verifiably suitable book, keep the reader's reason for liking it open to correction, and learn whether it was worth their time. That result would justify expansion far more convincingly than another increase in the size of the catalog.
