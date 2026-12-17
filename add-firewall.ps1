$ErrorActionPreference = 'Stop'
try {
  Get-NetFirewallRule -DisplayName 'Disk Analyzer 8000' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName 'Disk Analyzer 8000' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -Profile Private,Public -RemoteAddress LocalSubnet | Out-Null
  'OK: Disk Analyzer port 8000 allowed (TCP 8000, LocalSubnet only)' | Out-File -Encoding utf8 "$PSScriptRoot\firewall-result.txt"
} catch {
  ("ERROR: " + $_.Exception.Message) | Out-File -Encoding utf8 "$PSScriptRoot\firewall-result.txt"
}
