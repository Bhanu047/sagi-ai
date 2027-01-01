# Installs the newest Sagi on Windows, or updates it. Chats, notes, email and reminders stay as they are.
#   irm https://raw.githubusercontent.com/Bhanu047/sagi-ai/main/get.ps1 | iex
# The Update button runs this file in the background. The Windows setup program uses -From once its download is checked.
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

# Put the new files into a new folder first, with a copy of the old folder so chats and settings stay.
# A copy that stops halfway must never break the Sagi that is already working.
$stage = "$dest.new"; $old = "$dest.old"
# If a previous update stopped between the two moves, put the owner's old folder back first.
if ((Test-Path $old) -and -not (Test-Path $dest)) { Move-Item -LiteralPath $old -Destination $dest -Force }
try {
  if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
  if (Test-Path $dest) { Copy-Item $dest $stage -Recurse -Force }
  else { $null = New-Item $stage -ItemType Directory -Force }
  Copy-Item (Join-Path $From '*') $stage -Recurse -Force
  if (-not (Test-Path "$stage\install.ps1") -or -not (Test-Path "$stage\www\index.html")) { throw 'The new files are not complete. Please try again.' }
} catch {
  Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
  if ((Split-Path $From -Leaf) -like 'sagi-new-*') { Remove-Item $From -Recurse -Force -ErrorAction SilentlyContinue }
  throw
}
if ((Split-Path $From -Leaf) -like 'sagi-new-*') { Remove-Item $From -Recurse -Force -ErrorAction SilentlyContinue }

# Swap the folders. The old copy stays as Sagi.old until the new setup has finished.
$swapped = $false
try {
  if (Test-Path $old) { Remove-Item $old -Recurse -Force }
  if (Test-Path $dest) { Move-Item -LiteralPath $dest -Destination $old -Force }
  Move-Item -LiteralPath $stage -Destination $dest -Force
  $swapped = $true
  & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$dest\install.ps1"
  if ($LASTEXITCODE -ne 0) { throw "The setup stopped with code $LASTEXITCODE." }
  if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
} catch {
  if ($swapped) {
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue }
    if (Test-Path $old) { Move-Item -LiteralPath $old -Destination $dest -Force }
  } else {
    if (Test-Path $stage) { Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue }
    if ((Test-Path $old) -and -not (Test-Path $dest)) { Move-Item -LiteralPath $old -Destination $dest -Force }
  }
  throw
}
