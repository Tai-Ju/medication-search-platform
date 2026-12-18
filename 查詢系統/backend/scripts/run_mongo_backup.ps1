# 每週把 search_system_db 匯出一份，只留最近 4 份。
$ErrorActionPreference = "Continue"
$backend = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $backend "backup"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
docker start med-search-mongo | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$inside = "/tmp/search_system_db.archive.gz"
docker exec med-search-mongo rm -f $inside | Out-Null
docker exec med-search-mongo mongodump --db search_system_db --archive=$inside --gzip
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$out = Join-Path $dest "search_system_db-$stamp.archive.gz"
docker cp "med-search-mongo:$inside" $out
docker exec med-search-mongo rm -f $inside | Out-Null
Get-ChildItem $dest -Filter "search_system_db-*.archive.gz" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 4 |
  Remove-Item -Force
Write-Output "backup $out"
exit 0
