$env:DISK_ANALYZER_PORT = "8000"
$env:DISK_SCAN_ROOT = "C:\"
Set-Location $PSScriptRoot
node server.js
