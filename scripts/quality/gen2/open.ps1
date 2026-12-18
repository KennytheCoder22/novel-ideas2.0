param([string]$z,[string]$plan,[int]$limit=4)
$ErrorActionPreference='Stop'
$file=Join-Path $z 'open.json'
$db=if(Test-Path $file){Get-Content -Raw $file | ConvertFrom-Json -AsHashtable -Depth 100}else{@{}}
$queries=Get-Content -Raw (Join-Path $z $plan) | ConvertFrom-Json -AsHashtable
$todo=foreach($profile in $queries.Values){$profile.missing | Select-Object -Unique -First $limit}
foreach($url in $todo){
 if($db.ContainsKey($url)){continue}
 if($url -notmatch '^https://openlibrary\.org/search\.json\?q=[^&]+&limit=\d+&fields=[^&]+&language=eng$'){throw 'unexpected URL'}
 Start-Sleep -Milliseconds 1150
 try{
  $r=Invoke-WebRequest -Uri $url -TimeoutSec 18 -SkipHttpErrorCheck -MaximumRedirection 0 -Headers @{'User-Agent'='NovelIdeasCatalogResearch/1.0 (https://github.com/KennytheCoder22/novel-ideas2.0)'}
  if($r.StatusCode -eq 429){break}
  if($r.StatusCode -ne 200){Write-Output $r.StatusCode;continue}
  $j=$r.Content|ConvertFrom-Json -AsHashtable
  if($null -eq $j.docs){continue}
  $db[$url]=$j
  $db|ConvertTo-Json -Depth 60 -Compress|Set-Content -LiteralPath $file -Encoding utf8NoBOM
 }catch{Write-Output $_.Exception.Message}
}
Write-Output $db.Count
