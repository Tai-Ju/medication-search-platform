# 每月 1 日 07:10：重查 RxNorm、DailyMed，再重查臨床藥品 SCD。
$ErrorActionPreference = "Continue"
$backend = Split-Path -Parent $PSScriptRoot
$log = Join-Path $backend "logs\rxnorm_monthly.log"
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
function Write-Monthly([string]$text) {
  $line = "{0} {1}" -f (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), $text
  [System.IO.File]::AppendAllText($log, $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding $false))
  Write-Output $text
}
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = "C:\Program Files\nodejs\node.exe" }
Set-Location $backend
docker start med-search-mongo | Out-Null
Write-Monthly "[rxnorm] 開始每月更新"
& $node "scripts\import_rxnorm_dailymed.js" --refresh
if ($LASTEXITCODE -ne 0) {
  Write-Monthly "[rxnorm] 成分與仿單更新失敗 $LASTEXITCODE"
  exit $LASTEXITCODE
}
& $node "scripts\import_rxnorm_clinical.js" --refresh
$code = $LASTEXITCODE
if ($code -ne 0) { Write-Monthly "[rxnorm] 臨床藥品更新失敗 $code" } else { Write-Monthly "[rxnorm] 完成" }
exit $code
