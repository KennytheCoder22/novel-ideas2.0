# Reproduce the second reader study

Read [the report](report.md), [the evidence supplement](../EVIDENCE.md), and the [design before opening grades](protocol.md). Results under [corrected](corrected/outcomes.csv) are the recommended reference. The original [results](results/outcomes.csv) and [prediction lock](lock.json) remain available. The only input correction was a reversal of the descriptions and labels for K–2 rows 28 and 29. Keep the original files unedited to preserve the lock. The verified metadata rows are in [corrected/K.books](corrected/K.books).

## Check the archive

From this branch's repository root, use Python with NumPy. Tested with Python 3.14 and NumPy 2.5.3. No network, application server, service keys or school material are needed for verification.

~~~powershell
$D = 'scripts/quality/gen2/astra'
$Grades = 'scripts/quality/gen2/grades'
python -B -X utf8 "$D/verify.py" $Grades
~~~

The verifier checks 96 frozen SHA-256 hashes with normalized line endings, regenerates the first 120 histories, checks the 3,840 judgments, validates the correction, development coefficients and validation cutoff, and verifies grade strings against the candidate indices in all 7,800 rows. The methods include 65 policy and diagnostic variants. These are related comparisons. Many use the same rankings with different lengths.

## Re-score from saved outputs

Start with fresh folders. Timestamps and timings will differ. Run the following from the repository root, preserving the paths to the study scripts. The outputs of the four commands reproduce the original run from versioned positions. The masked school assessments rely on the order file in results/school-packet.json. It contains only within-session ordinal positions, anchor references and summary counts.

~~~powershell
$D = 'scripts/quality/gen2/astra'
$Grades = 'scripts/quality/gen2/grades'
$Run = Join-Path ([System.IO.Path]::GetTempPath()) ('reader-study-' + [Guid]::NewGuid().ToString('N'))
$Original = Join-Path $Run 'original'
New-Item -ItemType Directory -Path $Original -Force
Copy-Item -LiteralPath "$D/results/school-packet.json" -Destination $Original
python -B -X utf8 "$D/calibrate.py" "$D/evidence" $Grades $Original
python -B -X utf8 "$D/assess.py" "$D/evidence" $Grades $Original
python -B -X utf8 "$D/stages.py" "$D/evidence" $Grades $Original
~~~

To rerun the corrected version without private sources, supplement the original evidence with the corrected K–2 predictions and retriever positions. The 16 orders per reader additionally require regenerated controlled metadata replays, since each summary belongs to its book. Node 24 and the project's TypeScript module are required. Expose the local TypeScript installation with NODE_PATH if the scratch directory is outside the project. Use an unused scratch folder.

~~~powershell
$env:NODE_PATH = (Resolve-Path 'node_modules').Path
$env:OPENBLAS_NUM_THREADS = '1'
$Work = Join-Path $Run 'inputs'
$Evidence = Join-Path $Run 'evidence'
$Output = Join-Path $Run 'corrected'
New-Item -ItemType Directory -Path $Work,$Evidence,$Output
Get-ChildItem -LiteralPath $D -File | Copy-Item -Destination $Work
Copy-Item -LiteralPath "$D/corrected/K.books" -Destination "$Work/K.books" -Force
Get-ChildItem -LiteralPath "$D/evidence" -File | Where-Object { $_.Name -match '^(selector|school-|retrieval-)' } | Copy-Item -Destination $Evidence
Copy-Item -Path "$D/corrected/retrieval-K-*.json" -Destination $Evidence -Force
Copy-Item -LiteralPath "$D/results/school-packet.json" -Destination $Output
Copy-Item -LiteralPath "$D/corrected/K.books" -Destination $Output
node "$Work/replay.cjs" $Evidence
node "$Work/replay.cjs" $Evidence audience
python -B -X utf8 "$Work/predict.py" $Evidence
python -B -X utf8 "$Work/stability.py" $Evidence
node "$Work/repeat.cjs" $Evidence
python -B -X utf8 "$D/calibrate.py" $Evidence $Grades $Output
python -B -X utf8 "$D/assess.py" $Evidence $Grades $Output
python -B -X utf8 "$D/stages.py" $Evidence $Grades $Output
Copy-Item -LiteralPath "$Evidence/predictions-K.json" -Destination $Output
python -B -X utf8 "$D/sensitivity.py" $Evidence $Grades $Output
~~~

The correction can also be reproduced directly by passing the earlier **private** archive path as $Private. This command reconstructs the original lock in scratch, corrects the transposition, recomputes both K retrieval indexes, reruns the engine fixtures and estimator, and asserts unaffected non-K orders. It needs discovery-inputs.json. Inputs for other bands are loaded from evidence. The second command runs the exploratory stress tests.

~~~powershell
$Output2 = Join-Path $Run 'corrected-from-archive'
python -B -X utf8 "$D/repair.py" "$Run/work2" $Private $Grades $Output2
python -B -X utf8 "$D/sensitivity.py" "$D/evidence" $Grades $Output2
~~~

## Rebuild evidence from raw inputs

The archived application TypeScript and data/swipeDecks must match the isolated checkout. The inherited hybrid work is based on production 8d5228cc. For raw retrieval use the same preserved discovery-inputs.json and school-private.json as the [previous handoff](../../hybrid-handoff/README.md). They and all masked title packets stay outside Git. Set $Private to that directory. Use an empty private path for $Run. Keep the Node runtime isolated with no externally configured module preloaders. When using an external TypeScript install, point NODE_PATH at that install's node_modules parent instead of the example above.

~~~powershell
$D = 'scripts/quality/gen2/astra'
$Grades = 'scripts/quality/gen2/grades'
$Run = Join-Path ([System.IO.Path]::GetTempPath()) ('reader-raw-' + [Guid]::NewGuid().ToString('N'))
$Evidence = Join-Path $Run 'evidence'
New-Item -ItemType Directory -Path $Evidence -Force
$env:OPENBLAS_NUM_THREADS = '1'
node "$D/cards.cjs" "$Run/cards.json"
python -B -X utf8 "$D/cases.py" $Run
node "$D/selector.cjs" $Evidence
node "$D/replay.cjs" $Evidence
node "$D/replay.cjs" $Evidence audience
python -B -X utf8 "$D/retrieve.py" $Evidence $Private
foreach ($Arm in 'base','source','score','both','subjects','description') {
  foreach ($Seed in 'first','repeat','third') {
    node "$D/school.cjs" "$Private/school-private.json" $Evidence $Arm $Seed $Run
  }
}
python -B -X utf8 "$D/predict.py" $Evidence
python -B -X utf8 "$D/stability.py" $Evidence
node "$D/repeat.cjs" $Evidence
python -B -X utf8 "$D/mask_school.py" $Private $Run
python -B -X utf8 "$D/school_packet.py" $Private $Run $Run
python -B -X utf8 "$D/calibrate.py" $Evidence $Grades $Run
python -B -X utf8 "$D/assess.py" $Evidence $Grades $Run
python -B -X utf8 "$D/stages.py" $Evidence $Grades $Run
~~~

Regenerated cards and sessions are checks against the frozen fixtures. The scoring scripts consume the checked-in copies. Compare JSON content if native line endings differ. Reproducing the overall study does not require new requests to an online provider, and the network methods are disabled inside the Node replays. The historical and fresh public retrieval instructions are separate in [EVIDENCE](../EVIDENCE.md).

## File map

* Each .intents line contains reader ID, description group and desired reading experience. Each .shelf line gives work and author. The .books files contain broad categories, features and a short synthetic description for that work in shelf order. Each .tags file covers 24 swipe cards. T and Y share the teen panel. Albums are separate hypothetical Adult ratings.
* A plus or minus sign in .reactions encodes a potential rating. A dot in allocation.json means the card is unknown and always skipped. Panel indices in JSON start at zero. Displayed positions and ranks in CSV start at one. Zero in school and retrieval rank arrays means absent. The field selected5 in school-targets.csv counts named targets alone.
* [readers.csv](corrected/readers.csv) includes first strong rank within ten when available and grades in display order. [outcomes.csv](corrected/outcomes.csv) gives the condensed tables. [resampling.csv](corrected/resampling.csv) averages over presentations of the same readers. [analysis.json](corrected/analysis.json) contains paired intervals and grading agreement.
* [funnel.csv](corrected/funnel.csv) separates limits on discovery, ranking, and space for five selections. [admission.csv](corrected/admission.csv) uses offline Google-shaped fixtures. [retrieval.csv](corrected/retrieval.csv) counts only 32 known targets per reader as catalog size changes. [school-results.json](corrected/school-results.json) measures actual selected records against masked judgments, independent of those targets.
* [personalization.csv](corrected/personalization.csv), [caps.csv](corrected/caps.csv), [signals.csv](corrected/signals.csv), [projection.json](corrected/projection.json) and [jackknife.csv](corrected/jackknife.csv) are explicitly exploratory checks after opening the locked results. Never treat their most favorable value as a validated choice.
