# Installs the newest Sagi on Windows, or updates it. Chats, notes, email and reminders stay as they are.
#   irm https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/get.ps1 | iex
# The app's Update button uses this too: first with -DownloadOnly, then with -From once the download is checked.
param([string]$From, [switch]$DownloadOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dest = Join-Path $env:LOCALAPPDATA 'Sagi'

if (-not $From) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  if (-not $DownloadOnly) { Write-Host 'Downloading the newest Sagi (about 20 MB)...' }
  # GitHub's API answers only 60 times an hour per internet address (an office or a VPN shares one). Then the plain file
  # with the fingerprints, which is a normal download, gives the same.
  $tag = $null; $digest = $null
  try {
    $release = Invoke-RestMethod 'https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest' -Headers @{ 'User-Agent' = 'Sagi' } -TimeoutSec 20
    $asset = $release.assets | Where-Object { $_.name -eq 'Sagi-Windows.zip' } | Select-Object -First 1
    $tag = $release.tag_name; $digest = $asset.digest
  } catch { }
  if ($tag -notmatch '^v\d+$' -or $digest -notmatch '^sha256:[0-9a-f]{64}$') {
    $sums = (Invoke-WebRequest 'https://github.com/Bhanu047/sagi-ai/releases/latest/download/SHA256SUMS.txt' -UseBasicParsing -TimeoutSec 30).Content
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
    $lines = $sums -split "`r?`n"; $tag = $lines[0].Trim()
    $line = $lines | Where-Object { $_ -match '^([0-9a-f]{64}) +\*?Sagi-Windows\.zip$' } | Select-Object -First 1
    if ($line -match '^([0-9a-f]{64})') { $digest = 'sha256:' + $Matches[1] }
  }
  if ($tag -notmatch '^v\d+$' -or $digest -notmatch '^sha256:[0-9a-f]{64}$') { throw 'The newest version is not ready yet. Please try again later.' }
  $From = Join-Path ([IO.Path]::GetTempPath()) ('sagi-new-' + [guid]::NewGuid().ToString('N'))
  $null = New-Item $From -ItemType Directory
  $zip = "$From.zip"
  try {
    Invoke-WebRequest "https://github.com/Bhanu047/sagi-ai/releases/download/$tag/Sagi-Windows.zip" -OutFile $zip -UseBasicParsing
    if ('sha256:' + (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $digest) { throw 'The download was damaged. Please try again.' }
    Expand-Archive $zip $From -Force
  } finally { Remove-Item $zip -Force -ErrorAction SilentlyContinue }
  if (-not (Test-Path "$From\install.ps1")) { throw 'The download is not complete. Please try again.' }
}
if ($DownloadOnly) { return $From }

# Close Sagi, so its files can be replaced.
Get-Process -Name Sagi -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$dest\Sagi.exe" } | Stop-Process -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$dest\start.ps1*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 1
$null = New-Item $dest -ItemType Directory -Force
Copy-Item (Join-Path $From '*') $dest -Recurse -Force
if ((Split-Path $From -Leaf) -like 'sagi-new-*') { Remove-Item $From -Recurse -Force -ErrorAction SilentlyContinue }
& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$dest\install.ps1"
