$script = Join-Path $PSScriptRoot "run_dictionary_sync.ps1"
$taskName = "藥物字典同步MongoDB"
$action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
schtasks /Create /TN $taskName /SC DAILY /ST 06:10 /RL LIMITED /F /TR $action
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
schtasks /Query /TN $taskName /FO LIST /V
