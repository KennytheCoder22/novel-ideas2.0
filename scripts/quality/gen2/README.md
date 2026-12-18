# NovelIdeas • decision brief for Ken

[Full independent investigation](astra/report.md) · [Historical, fresh and school evidence](EVIDENCE.md) · [New study reproduction](astra/README.md) · [Historical replay instructions](REPLAY.md)

**Keep production unchanged.** A richer description of what happens for the reader is the most promising investment. First protect eligibility through fallback. Then compare two ways of extracting that description on new reader and book pairs, with actual metadata and an unchanged age and availability policy. The simple alternatives were close enough that there is no strong case for paying for inference at request time.

## How much of the apparent opportunity survives?

| Conditions | Strong in first five | Weak | Readers with a strong pick |
|---|---:|---:|---:|
| Current scorer, whole authored shelf |42|154|30/60|
| Same shelf, experience model (ridge) |97|106|47/60|
| Same expanded search candidates, current scoring |55|115|35/60|
| Same expanded search candidates, experience model |74|107|39/60|
| Actual YVHS engine and inventory |6|37|3/12|
| School rerank over four eligible outputs |13|16|10/12|

Compare within pairs. The first pair has 300 positions each, the second 267 each and four empty lists, the third 60 each. The second pair changes scoring with a fixed restricted pool. It is a separate retrieval simulation, independent of live Google or Open Library results. The third pair changes both access and scoring. Its top pick actually worsened from two strong to one and unknowns grew from two to six. It is too small to estimate production lift. [All arms](astra/corrected/outcomes.csv) · [School outcomes](astra/corrected/school-results.json)

A real win includes a book the reader can get, start and feel glad they tried. Until readers tell us, these counts are predictions of fit. The most important human comparison is masked sampling of two obtainable, appropriate books, one per system in randomized order. Let either or neither appeal. Ask separately about trying, actual reading, stopping and enjoyment after enough time. Count access failures and nonresponses separately. Use opt-in participation, appropriate school consent processes and anonymous trial codes. No tracking is enabled here.

## What would have prevented the five complete losses?

[Individual outcomes](astra/corrected/readers.csv) use the numbered titles in each band’s shelf. Below, the preferences were withheld from the ranking models. A useful remedy must follow from observable swipes or be tested as an optional clarification.

| Reader | What the system saw | Strong choices lost | What to test |
|---|---|---|---|
| K01 | Bluey, Untitled Goose Game, Octonauts | The Little Mouse, the Red Ripe Strawberry, and the Big Hungry Bear and The Watermelon Seed | Distinguish anticipation and playful audience participation from a general funny character. These are lenient strong judgments for someone who specifically wants visual puzzles. Ask a second reader to assess literal puzzle fit. |
| K08 | Minecraft, New Pokémon Snap, WALL·E | The Most Magnificent Thing | Preserve an alternative about making and retrying alongside worlds and machines. None of the three Likes proves a preference for the process in print. |
| K18 | Eight Dislikes, no Likes | Sam and Dave Dig a Hole | The reader wanted a joke between pictures and words. The old hit could be luck. Avoid inferring a positive preference from the complement of rejected tags. Offer a recognizable choice or a simple illustrated format choice. |
| P10 | Only Zelda liked | The Graveyard Book | A game about exploration gives weak evidence for wanting a genuinely unsettling book. Compare two intensities at the next ordinary card opportunity. |
| P23 | Frindle, Holes, Tetris | The Last Kids on Earth and Hoot | Retain a complementary group-plan option alongside an intricate plot. When You Reach Me requires puzzle-solving but fails the hidden ensemble brief. |

All five losses concentrate in younger cohorts. Even after removing both zero-Like readers (K18 lost coverage and Y05 gained it), the coverage difference remains +17. Test visual participation, adult read-aloud interaction and group dynamics on a fresh children's shelf before relying on an average across bands. No rule should refer to these titles.

**Research sequence.** Start with a fallback audit and explicit audience proof. On the engineering side, keep the same eight ratings, neutral Skips and adaptive card selector. Next compare independent low-cost book and card annotations on unseen works with a frozen retrieval budget. Check the first choice, last-strong losses, weak choices, audience, work identity, access and empty lists. In school, stabilize the top candidate pool before reranking. Confirm gains against the same cards and a human comparison before revisiting model complexity or automated list shortening. Preserve the original lock and reserve fresh readers for any new decision.
