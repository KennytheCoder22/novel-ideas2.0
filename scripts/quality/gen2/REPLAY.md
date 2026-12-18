# Second investigation • local handoff

Use this branch at its research HEAD. The app tree matches the previous preservation commit. No keys or network needed to verify the results. Use Python 3 with UTF-8, Node with the existing TypeScript dependency on NODE_PATH and PowerShell 7. Run from the repo root.

```powershell
$d = 'scripts/quality/gen2'
python -X utf8 -B "$d/audit.py"
```

Checks 96 locked files with normalized newlines. Recalculates the current, ridge and gate outcomes for both versions directly from held-out positions and grades. Also checks historical keyword label count and Teen guard totals. The corrected files supersede only their corresponding analysis outputs. See [protocol](astra/protocol.md), [report](astra/report.md) and [companion audit](EVIDENCE.md). Do not change the outcome lock when extending the study. Use new readers and new titles for confirmation.

## Private reproductions

The prior hybrid-handoff manifest identifies protected fixtures. On the research machine, $a is the original visualization directory ending 01a2424d-6513-7b40-80e4-5f46c3fb29b0, containing the sessions, school-private, Google and prior discovery archives. Its gen2 child contains the new private search cache and sealed study. Keep those inputs local. No public repository or new external request is needed. Point $z at a **new** child of $a for every replay. Do not overwrite gen2. Use the archived input tree with restricted access. The checked-in anonymized results can be inspected without these inputs.

```powershell
$ErrorActionPreference='Stop'
$z=Join-Path $a ('recheck-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $z
Copy-Item -LiteralPath "$a/gen2/open.json" -Destination $z
Copy-Item -LiteralPath "$d/astra" -Destination $z -Recurse
foreach($n in 'keyword-review','other-review','baseline-marks'){Copy-Item -LiteralPath "$d/$n.json" -Destination $z}
& "$d/snapshots.ps1" $z
node -r "$a/offline.cjs" scripts/quality/replay.cjs $a "$z/main.json"
node scripts/quality/benchmark.cjs --candidate "$z/main.json" --against scripts/quality/score-aa47c54.json --allow-regressions --json "$z/matched.json"
foreach($rev in '8d5228cc','aa47c54a','b6e5bd35','3e85179c','44568221'){
  node "$d/engine.cjs" $a $z $rev
  if($LASTEXITCODE){throw $rev}
}
node "$d/engine.cjs" $a $z 8d5228cc open fresh2
node "$d/summary.cjs" $a $z
python -X utf8 -B "$d/review.py" $a $z
foreach($seed in 'original','alt-'){
  foreach($arm in 'base','score','source','both','subjects','description'){
    node "$d/school.cjs" $a $z $arm $seed
    if($LASTEXITCODE){throw $arm}
  }
}
python -X utf8 -B "$d/school_analysis.py" $z
python -X utf8 -B "$d/fresh.py" $z prepare
node "$d/trace.cjs" $a $z 8d5228cc open new2 "$z/newPublic.json"
foreach($p in 'stock','audience','none'){
  node "$d/safety.cjs" $a $z 8d5228cc open "safeguard-$p" "$z/allTeen.json" $p
  if($LASTEXITCODE){throw $p}
}
python -X utf8 -B "$d/fresh.py" $z report
```

The engines block live requests and substitute captured responses. open.ps1 is an archival record of public acquisition, **not** an offline replay step. The trace variant writes diagnostics for a subset. Keep those private. Compare titles and metrics, excluding elapsed times. Invalidate historical judgments when titles change. For new experimental policies, use a new output directory and versioned cohort. Reuse the old tests only to catch regressions.

A separate replay in a clean output directory reproduced baseline.json, engine-review.json, reconciled.json, fresh.json, school-analysis.json and school-review.json after excluding elapsed time. The branch also includes astra/verify.py for the full synthetic analysis. Data for the new work can be reviewed without access to the private provider or library cache.
