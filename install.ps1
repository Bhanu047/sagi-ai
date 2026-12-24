# Sets up the Sagi app for this Windows user. No admin rights needed.
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
# Stop an older copy of Sagi's helper so the new one is used.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$here\start.ps1*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# Close the open Sagi window, so its files can be replaced.
Get-Process -Name Sagi -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$here\Sagi.exe" } | Stop-Process -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$here\data*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 700

# Build Sagi's own window from window\Sagi.cs. If this computer can't, Sagi opens in a browser window instead.
$exe = "$here\Sagi.exe"
try {
  Copy-Item "$here\window\*.dll" $here -Force
  if (Test-Path $exe) { Remove-Item $exe -Force }
  $refs = "$here\Microsoft.Web.WebView2.Core.dll", "$here\Microsoft.Web.WebView2.WinForms.dll", 'System.dll', 'System.Core.dll', 'System.Web.Extensions.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll'
  $c = New-Object System.CodeDom.Compiler.CompilerParameters
  $c.GenerateExecutable = $true; $c.OutputAssembly = $exe
  $refs | ForEach-Object { $null = $c.ReferencedAssemblies.Add($_) }
  $c.CompilerOptions = "/target:winexe /optimize /platform:x64 /win32icon:`"$here\sagi.ico`""
  $r = (New-Object Microsoft.CSharp.CSharpCodeProvider).CompileAssemblyFromFile($c, "$here\window\Sagi.cs")
  if ($r.Errors.HasErrors) { throw (($r.Errors | Where-Object { -not $_.IsWarning } | Select-Object -First 3) -join "`n") }
  # Bring the chats from the older browser window along, once.
  $old = "$here\data\Default"; $new = "$here\window-data\EBWebView\Default"
  if ((Test-Path "$old\Local Storage") -and -not (Test-Path "$new\Local Storage")) {
    $null = New-Item $new -ItemType Directory -Force
    foreach ($d in 'Local Storage', 'IndexedDB') { if (Test-Path "$old\$d") { Copy-Item "$old\$d" $new -Recurse -Force } }
    Write-Host 'Moved your chats to the new window.'
  }
} catch { Write-Host "The new window could not be built, so Sagi will open in a browser window. $($_.Exception.Message)" -ForegroundColor Yellow; Remove-Item $exe -ErrorAction SilentlyContinue }

$shell = New-Object -ComObject WScript.Shell
foreach ($dir in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) {
  $s = $shell.CreateShortcut((Join-Path $dir 'Sagi AI.lnk'))
  if (Test-Path $exe) { $s.TargetPath = $exe; $s.Arguments = '' }
  else { $s.TargetPath = $ps; $s.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$here\start.ps1`"" }
  $s.WorkingDirectory = $here
  $s.IconLocation = "$here\sagi.ico"
  $s.WindowStyle = 7
  $s.Description = 'Sagi AI, your personal assistant'
  $s.Save()
}
Write-Host 'Added Sagi AI to your Desktop and Start menu.'
if (Get-Command ollama -ErrorAction SilentlyContinue) {
  $ErrorActionPreference = 'Continue'
  $have = (& ollama list | Out-String)
  if ($LASTEXITCODE -eq 0 -and $have -notmatch '(?m)^sagi:') {
    # The big AI does not fit in 8 GB of memory: it would be very slow, or stop. Such a PC gets the smaller one of the same family.
    $model = "$here\Sagi.modelfile"; $size = 'about 7 GB'
    try {
      if ((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory -lt 12GB) {
        $model = Join-Path ([IO.Path]::GetTempPath()) 'Sagi-small.modelfile'; $size = 'about 4 GB'
        [IO.File]::WriteAllText($model, ([IO.File]::ReadAllText("$here\Sagi.modelfile") -replace '(?m)^FROM qwen3\.5:9b', 'FROM qwen3.5:4b'))
        Write-Host 'This PC has 8 GB of memory, so Sagi uses her smaller AI.'
      }
    } catch { $model = "$here\Sagi.modelfile" }
    Write-Host "Setting up the Sagi model. The first time, this downloads $size. If it stops, run this setup again: it goes on where it was."
    & ollama create sagi -f $model
  }
} else { Write-Host 'Ollama was not found. Install it from https://ollama.com/download' }

# Voice files: Whisper small for listening (375 MB) and Kokoro for speaking (354 MB). Downloaded once and checked.
$ErrorActionPreference = 'Stop'
$hf = 'https://huggingface.co/csukuangfj'
$files = @(
  @('voice', 'small-tokens.txt',        "$hf/sherpa-onnx-whisper-small", 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126'),
  @('voice', 'small-encoder.int8.onnx', "$hf/sherpa-onnx-whisper-small", '4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9'),
  @('voice', 'small-decoder.int8.onnx', "$hf/sherpa-onnx-whisper-small", 'acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee'),
  @('speak', 'voices.bin',              "$hf/kokoro-multi-lang-v1_0",    '1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29'),
  @('speak', 'model.onnx',              "$hf/kokoro-multi-lang-v1_0",    'b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11')
)
function Test-Hash($path, $hash) { (Test-Path $path) -and ((Get-FileHash $path -Algorithm SHA256).Hash -eq $hash) }
# Two setups at the same time would write the same file, so the second one waits.
$one = New-Object Threading.Mutex($false, 'SagiVoiceFiles'); try { [void]$one.WaitOne(900000) } catch { }
$bad = $false
foreach ($f in $files) {
  $path = Join-Path (Join-Path $here $f[0]) $f[1]
  if (Test-Hash $path $f[3]) { continue }
  Write-Host "Downloading $($f[1]) ..."
  # A lost connection goes on where it stopped.
  foreach ($i in 1..5) { & curl.exe -L --fail --retry 3 --connect-timeout 30 --speed-limit 1000 --speed-time 60 -C - --progress-bar -o "$path.part" "$($f[2])/resolve/main/$($f[1])"; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep ($i * 3) }
  if ((Test-Hash "$path.part" $f[3])) { Move-Item "$path.part" $path -Force }
  else { $bad = $true; Write-Host "Could not get $($f[1])." -ForegroundColor Yellow; Remove-Item "$path.part" -ErrorAction SilentlyContinue }
}
try { $one.ReleaseMutex() } catch { }
if ($bad) { Write-Host 'A voice download did not finish. Sagi still works for typing. Run this setup again to retry.' -ForegroundColor Yellow }
else { Write-Host 'Voice is ready.' }
if ($env:SAGI_NO_OPEN) { exit 0 }
Write-Host 'Opening Sagi...'
if (Test-Path $exe) { Start-Process $exe }
else { Start-Process $ps -WindowStyle Hidden -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$here\start.ps1`"" }
