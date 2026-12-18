# 每天 06:10：先向 FDA、健保署檢查新資料，再把字典與現有 WHO Excel 寫進 MongoDB。
# 下載失敗仍繼續寫入。WHO 爬蟲與 RxNorm 不在這支排程。
$ErrorActionPreference = "Continue"
$backend = Split-Path -Parent $PSScriptRoot
$log = Join-Path $backend "logs\sync_dictionary.log"
$dict = Join-Path (Split-Path (Split-Path $backend -Parent) -Parent) "藥物字典"
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
& (Join-Path $PSScriptRoot "check_hardlinks.ps1")

function Write-Log([string]$text) {
  $line = "{0} {1}" -f (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), $text
  [System.IO.File]::AppendAllText($log, $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding $false))
  Write-Output $text
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = "C:\Program Files\nodejs\node.exe" }
docker start med-search-mongo | Out-Null

$python = $null
try { $python = (& py -3 -c "import sys; print(sys.executable)").Trim() } catch { $python = $null }
if (-not $python) {
  Write-Log "[download] 找不到 Python 3，略過政府資料檢查，仍寫入現有檔案"
} else {
  Write-Log "[download] 開始檢查 FDA 與健保"
  $temp = Join-Path $env:TEMP "dict-update-out.txt"
  if (Test-Path $temp) { Remove-Item $temp -Force }
  $env:PYTHONUTF8 = "1"
  $env:PYTHONIOENCODING = "utf-8"
  & $python -X utf8 -u (Join-Path $dict "update_sources.py") > $temp 2>&1
  $downloadCode = $LASTEXITCODE
  if (Test-Path $temp) {
    $text = Get-Content -Path $temp -Raw -Encoding Unicode
    if ($text) {
      [System.IO.File]::AppendAllText($log, $text, (New-Object System.Text.UTF8Encoding $false))
      Write-Host $text
    }
  }
  if ($downloadCode -ne 0) {
    Write-Log "[download] 結束代碼 $downloadCode，仍繼續寫入資料庫"
  } else {
    Write-Log "[download] 完成"
  }
}

# 中藥用藥品項表（健保署單方、複方）：有新版才下載到 合併\中藥，平台會自動匯入。失敗不影響西藥同步。
if ($python) {
  $tcmOut = Join-Path $env:TEMP "tcm-update-out.txt"
  & $python -X utf8 -u (Join-Path $dict "update_tcm.py") > $tcmOut 2>&1
  Write-Log ("[tcm] 結束代碼 {0}" -f $LASTEXITCODE)
  if (Test-Path $tcmOut) {
    $tcmText = Get-Content -Path $tcmOut -Raw -Encoding Unicode
    if ($tcmText) { [System.IO.File]::AppendAllText($log, $tcmText, (New-Object System.Text.UTF8Encoding $false)) }
  }
}

& $node (Join-Path $PSScriptRoot "sync_dictionary_csv.js")
exit $LASTEXITCODE
