# 比對兩份路徑是不是還指向同一份檔案。內容相同才重新接上，內容不同不覆蓋。
$ErrorActionPreference = "Continue"

function Write-LinkLog([string]$text) {
  $backend = Split-Path -Parent $PSScriptRoot
  $log = Join-Path $backend "logs\sync_dictionary.log"
  New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
  $line = "{0} {1}" -f (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), $text
  [System.IO.File]::AppendAllText($log, $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding $false))
  Write-Output $text
}

function Test-SameHardlink([string]$left, [string]$right) {
  if (-not (Test-Path $left) -or -not (Test-Path $right)) { return $false }
  $listed = cmd /c "fsutil hardlink list `"$left`""
  $tail = $right.Substring(2)
  return @($listed | Where-Object { $_ -eq $tail }).Count -gt 0
}

function Repair-Hardlink([string]$keep, [string]$other) {
  if (-not (Test-Path $keep) -or -not (Test-Path $other)) {
    Write-LinkLog "[link] 找不到檔案：$keep 或 $other"
    return
  }
  if (Test-SameHardlink $keep $other) { return }
  $left = (Get-FileHash $keep -Algorithm SHA256).Hash
  $right = (Get-FileHash $other -Algorithm SHA256).Hash
  if ($left -ne $right) {
    Write-LinkLog "[link] 已斷開且內容不同，沒有覆蓋：$other"
    return
  }
  Remove-Item $other -Force
  cmd /c "mklink /H `"$other`" `"$keep`"" | Out-Null
  Write-LinkLog "[link] 已重新接上 $other"
}

# 2026-12-07：上一層的流程圖、diagram-2.png 與「參考來源\舊盤點」已刪除，
# 只保留「合併」裡的那一份，不再需要硬連結。原本的檢查保留在下面註解，需要時再打開。
# $merge = Split-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) -Parent
# $tool = Split-Path $merge -Parent
# Repair-Hardlink (Join-Path $merge "系統架構流程圖.html") (Join-Path $tool "系統架構流程圖.html")
# Repair-Hardlink (Join-Path $merge "資料盤點\最後會看到的畫面.png") (Join-Path $tool "diagram-2.png")
# foreach ($name in @("藥物小工具資料盤點.sqlite", "藥物小工具資料盤點.md", "藥物小工具資料盤點變更紀錄.txt")) {
#   Repair-Hardlink (Join-Path $merge "資料盤點\$name") (Join-Path $tool "參考來源\舊盤點\$name")
# }
Write-LinkLog "[link] 硬連結已於 2026-12-07 停用，略過檢查"
