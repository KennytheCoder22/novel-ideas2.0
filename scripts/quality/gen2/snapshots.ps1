param([string]$z)
$ErrorActionPreference='Stop';foreach($rev in 'aa47c54a','b6e5bd35','3e85179c','44568221','8d5228cc'){
git archive --format=zip --output="$z\$rev.zip" $rev -- app/recommender-v2/score.ts app/recommender-v2/select.ts app/recommender-v2/tasteProfile.ts app/recommender-v2/types.ts screens/swipe/recommendationReason.ts
if($LASTEXITCODE){exit 1};Expand-Archive -LiteralPath "$z\$rev.zip" -DestinationPath "$z\$rev"}
