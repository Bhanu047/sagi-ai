# Starts the Sagi app: a tiny web server that only this PC can reach, and the app window.
param([switch]$NoWindow, [switch]$Background, [switch]$FromApp, [int]$IdleSeconds = 900)
$ErrorActionPreference = 'Stop'
$url  = 'http://localhost:8765/'
$www  = Join-Path $PSScriptRoot 'www'
$types = @{ '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.png'='image/png'; '.webp'='image/webp'; '.jpg'='image/jpeg'; '.svg'='image/svg+xml'; '.woff2'='font/woff2'; '.mjs'='text/javascript; charset=utf-8'; '.wasm'='application/wasm' }

function Open-Sagi {
  if ($NoWindow -or $Background -or $FromApp) { return }
  $own = Join-Path $PSScriptRoot 'Sagi.exe'
  if (Test-Path $own) { Start-Process $own; return }
  $browsers = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
  $b = $browsers | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($b) {
    $data = Join-Path $PSScriptRoot 'data'
    Start-Process $b -ArgumentList "--app=$url", "--user-data-dir=`"$data`"", '--no-first-run', '--no-default-browser-check', '--window-size=1180,820'
  } else { Start-Process $url }
}

# Turns recorded speech into text with the speech engine in the voice folder. Nothing leaves this PC.
$voice = Join-Path $PSScriptRoot 'voice'
$voiceFiles = 'sherpa-onnx-offline.exe', 'small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt' | ForEach-Object { Join-Path $voice $_ }
function Test-Voice { -not ($voiceFiles | Where-Object { -not (Test-Path $_) }) }
$threads = [Math]::Max(2, [Math]::Min(8, [int]([Environment]::ProcessorCount / 2)))
$script:earsBad = $false
function Start-Listening([string]$lang) {
  if ($lang -notmatch '^[a-z]{2}$') { $lang = '' }
  if (-not ('SagiSpeak' -as [type])) { Add-Type -Path (Join-Path $speak 'Speak.cs') }
  [SagiSpeak]::StartListening($speak, $voice, $lang, $threads)
}
function Convert-Speech($request, [string]$lang) {
  if ($lang -notmatch '^[a-z]{2}$') { $lang = '' }
  $m = New-Object IO.MemoryStream
  $request.InputStream.CopyTo($m)
  $data = $m.ToArray()
  # Fast way: the engine that is already loaded. If it fails, use the separate program below.
  if (-not $script:earsBad) {
    try { Start-Listening $lang; return [string]([SagiSpeak]::Hear($data) | ConvertFrom-Json).text } catch { $script:earsBad = $true }
  }
  $wav = Join-Path ([IO.Path]::GetTempPath()) ('sagi-' + [guid]::NewGuid().ToString('N') + '.wav')
  try {
    [IO.File]::WriteAllBytes($wav, $data)
    $i = New-Object System.Diagnostics.ProcessStartInfo
    $i.FileName = $voiceFiles[0]
    $i.Arguments = "--whisper-encoder=`"$($voiceFiles[1])`" --whisper-decoder=`"$($voiceFiles[2])`" --tokens=`"$($voiceFiles[3])`" --whisper-language=$lang --whisper-task=transcribe --num-threads=$threads `"$wav`""
    $i.UseShellExecute = $false; $i.CreateNoWindow = $true
    $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
    $i.StandardOutputEncoding = [Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($i)
    $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit(120000)) { $p.Kill(); throw 'The speech engine took too long.' }
    $line = $o.Result -split "`r?`n" | Where-Object { $_ -match '^\s*\{.*"text"' } | Select-Object -First 1
    if (-not $line) { $err = $e.Result; throw ('The speech engine stopped (code ' + $p.ExitCode + '). ' + $err.Substring([Math]::Max(0, $err.Length - 200))) }
    return [string]($line | ConvertFrom-Json).text
  } finally { Remove-Item $wav -ErrorAction SilentlyContinue }
}

# Speaks text with the natural voice in the speak folder.
$speak = Join-Path $PSScriptRoot 'speak'
function Test-Speak { (Test-Path (Join-Path $speak 'model.onnx')) -and (Test-Path (Join-Path $speak 'voices.bin')) }
function Convert-Text($request) {
  $r = New-Object IO.StreamReader($request.InputStream, [Text.Encoding]::UTF8)
  $text = $r.ReadToEnd()
  if (-not ('SagiSpeak' -as [type])) { Add-Type -Path (Join-Path $speak 'Speak.cs') }
  $sid = 2; $null = [int]::TryParse($request.QueryString['sid'], [ref]$sid)
  $pct = 90; $null = [int]::TryParse($request.QueryString['speed'], [ref]$pct)
  return ,[SagiSpeak]::Say($speak, $voice, $text, [Math]::Max(0, [Math]::Min(52, $sid)), [Math]::Max(50, [Math]::Min(150, $pct)) / 100, [string]$request.QueryString['lang'], $threads)
}

# Reminders. The page sends the list; Windows shows the message even when the Sagi window is closed.
$remFile = Join-Path $PSScriptRoot 'reminders.json'
$script:reminders = @()
function Read-Reminders([string]$json) {
  $list = @()
  foreach ($r in @($json | ConvertFrom-Json)) { foreach ($x in @($r)) { if ($x.id -and $x.text -and $x.due) { $list += [pscustomobject]@{ id = [string]$x.id; text = [string]$x.text; due = [int64]$x.due } } } }
  return ,$list
}
function Save-Reminders { [IO.File]::WriteAllText($remFile, (ConvertTo-Json -InputObject @($script:reminders) -Compress), (New-Object Text.UTF8Encoding $false)) }
function Show-Message([string]$title, [string]$text) {
  $app = 'SagiAI'
  $key = "HKCU:\Software\Classes\AppUserModelId\$app"
  if (-not (Test-Path $key)) { $null = New-Item $key -Force }
  Set-ItemProperty $key DisplayName 'Sagi AI'; Set-ItemProperty $key IconUri (Join-Path $www 'icon.png')
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $x = New-Object Windows.Data.Xml.Dom.XmlDocument
  $x.LoadXml("<toast scenario='reminder'><visual><binding template='ToastGeneric'><text>$([Security.SecurityElement]::Escape($title))</text><text>$([Security.SecurityElement]::Escape($text))</text></binding></visual><actions><action content='OK' arguments='dismiss' activationType='system'/></actions></toast>")
  $n = New-Object Windows.UI.Notifications.ToastNotification $x
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($n)
}
function Step-Reminders {
  if (-not $script:reminders.Count) { return }
  $now = [int64]([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalMilliseconds
  $due = @($script:reminders | Where-Object { $_.due -le $now })
  if (-not $due.Count) { return }
  $script:reminders = @($script:reminders | Where-Object { $_.due -gt $now })
  Save-Reminders
  foreach ($d in $due) {
    $title = 'Reminder from Sagi'; if ($now - $d.due -gt 120000) { $title = 'You missed a reminder' }; if ("$($d.text)" -match '^Sagi \d+\.\d+ is ready\.') { $title = 'New version' }
    try { Show-Message $title $d.text } catch { Write-Host "$title - $($d.text)" }
  }
}
try { if (Test-Path $remFile) { $script:reminders = Read-Reminders ([IO.File]::ReadAllText($remFile)) } } catch { }

# Start with Windows: a shortcut in the user's own Startup folder.
function Get-StartupLink { "$([Environment]::GetFolderPath('Startup'))\Sagi AI.lnk" }
function Set-Startup([string]$how) {
  $on = $how -eq 'on' -or $how -eq 'tray'
  $link = Get-StartupLink
  if (-not $on) { if (Test-Path $link) { Remove-Item $link }; return }
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
  $s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $s.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSScriptRoot\start.ps1`" -Background"
  # With "stay ready" on, Sagi's own window starts hidden near the clock.
  $own = Join-Path $PSScriptRoot 'Sagi.exe'
  if ($how -eq 'tray' -and (Test-Path $own)) { $s.TargetPath = $own; $s.Arguments = '/tray' }
  $s.WorkingDirectory = $PSScriptRoot; $s.IconLocation = Join-Path $PSScriptRoot 'sagi.ico'; $s.WindowStyle = 7
  $s.Save()
}
# Files, apps and email for Sagi. The limits are in act\Act.cs.
function Start-App([string]$json) {
  $want = ([string]($json | ConvertFrom-Json).name).Trim()
  if (-not $want) { throw 'That is not the name of an app.' }
  $apps = @(Get-StartApps)
  $a = $apps | Where-Object { $_.Name -eq $want } | Select-Object -First 1
  if (-not $a) { $a = $apps | Where-Object { $_.Name.StartsWith($want, 'OrdinalIgnoreCase') } | Sort-Object { $_.Name.Length } | Select-Object -First 1 }
  if (-not $a) { $a = $apps | Where-Object { $_.Name.IndexOf($want, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.Name -notmatch 'uninstall' } | Sort-Object { $_.Name.Length } | Select-Object -First 1 }
  if (-not $a) { throw "I could not find an app called $want." }
  Start-Process explorer.exe "shell:AppsFolder\$($a.AppID)"
  return (ConvertTo-Json @{ ok = $true; name = $a.Name } -Compress)
}
# Downloads and checks the newest version, then lets it install itself. Sagi closes and opens again.
# Runs in the background, so the server keeps answering while the new version downloads.
function Start-Update {
  $get = Join-Path $PSScriptRoot 'get.ps1'
  Start-Process "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WindowStyle Hidden -WorkingDirectory $env:TEMP -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$get`""
}
function Invoke-Act([string]$op, [string]$body) {
  if ($op -eq 'update') { Start-Update; return ,[Text.Encoding]::UTF8.GetBytes('{"ok":true}') }
  if ($op -eq 'app') { return ,[Text.Encoding]::UTF8.GetBytes((Start-App $body)) }
  if ($op -like 'pilot_*') {
    if (-not ('SagiPilot' -as [type])) { Add-Type -Path (Join-Path $PSScriptRoot 'act\Pilot.cs') -ReferencedAssemblies System, System.Core, System.Web.Extensions, System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes, WindowsBase }
    return ,[SagiPilot]::Do($op, $body)
  }
  if (-not ('SagiAct' -as [type])) { Add-Type -Path (Join-Path $PSScriptRoot 'act\Act.cs'), (Join-Path $PSScriptRoot 'act\Control.cs') -ReferencedAssemblies System, System.Core, System.Security, System.Web.Extensions, System.Drawing, System.Management, Microsoft.VisualBasic }
  return ,[SagiAct]::Do($op, $body, $PSScriptRoot)
}
function Read-Body($request, [int64]$max = 25MB) {
  if ($request.ContentLength64 -gt $max) { throw 'The request is too large.' }
  $m = New-Object IO.MemoryStream
  $buf = New-Object byte[] 81920
  $total = 0
  while (($n = $request.InputStream.Read($buf, 0, $buf.Length)) -gt 0) {
    $total += $n
    if ($total -gt $max) { throw 'The request is too large.' }
    $m.Write($buf, 0, $n)
  }
  [Text.Encoding]::UTF8.GetString($m.ToArray())
}
$errLog = Join-Path $PSScriptRoot 'sagi-error.log'
function Write-ErrLog([string]$where, $err) {
  try { [IO.File]::AppendAllText($errLog, (Get-Date).ToString('s') + ' ' + $where + ': ' + $err.Exception.GetBaseException().Message + "`r`n") } catch { }
}

function Start-Ollama {
  if ($NoWindow -or $Background) { return }
  try { $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 } catch {
    $app = "$env:LOCALAPPDATA\Programs\Ollama\ollama app.exe"
    try { if (Test-Path $app) { Start-Process $app -WindowStyle Hidden } else { Start-Process ollama -ArgumentList 'serve' -WindowStyle Hidden } } catch { }
  }
}

# Already running? Just open the window.
$running = $false
try { $running = (Invoke-RestMethod "${url}ping" -TimeoutSec 2) -eq 'sagi-ok' } catch { }
if ($running) { Open-Sagi; Start-Ollama; exit }

$server = New-Object System.Net.HttpListener
$server.Prefixes.Add($url)
$server.Start()
Open-Sagi

Start-Ollama

# Serve the app's own files. Stop after a while with no open window, unless reminders are waiting or Sagi starts with Windows.
function Test-Stay { $Background -or ('SagiSpeak' -as [type]) -and [SagiSpeak]::Busy -or ('SagiPhone' -as [type]) -and [SagiPhone]::Running -or $script:reminders.Count -gt 0 -or (Test-Path (Get-StartupLink)) }
$idle = 0
$next = $server.GetContextAsync()
while ($idle -lt $IdleSeconds -or (Test-Stay)) {
  try { Step-Reminders } catch { }
  if (-not $next.Wait(1000)) { $idle++; continue }
  $idle = 0
  $c = $next.Result
  $next = $server.GetContextAsync()
  try {
    $path = $c.Request.Url.AbsolutePath
    if ($path -eq '/') { $path = '/index.html' }
    $c.Response.Headers['Cache-Control'] = 'no-store'
    $file = Join-Path $www $path.TrimStart('/')
    if ($path -eq '/ping') {
      $bytes = [Text.Encoding]::UTF8.GetBytes('sagi-ok'); $c.Response.ContentType = 'text/plain'
    } elseif ($path -eq '/voice') {
      $c.Response.ContentType = 'text/plain'
      $bytes = [Text.Encoding]::UTF8.GetBytes($(if (Test-Voice) { 'ready' } else { 'missing' }))
    } elseif ($path -eq '/startup' -and $c.Request.HttpMethod -eq 'GET') {
      $c.Response.ContentType = 'text/plain'
      $bytes = [Text.Encoding]::UTF8.GetBytes($(if (Test-Path (Get-StartupLink)) { 'on' } else { 'off' }))
    } elseif (($path -eq '/startup' -or $path -eq '/reminders') -and $c.Request.HttpMethod -eq 'POST') {
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -lt 0 -or $c.Request.ContentLength64 -gt 1MB) { $c.Response.StatusCode = 403; $bytes = [byte[]]@() }
      else {
        $c.Response.ContentType = 'text/plain; charset=utf-8'
        try {
          $body = Read-Body $c.Request 1MB
          if ($path -eq '/startup') { Set-Startup $body } else { $script:reminders = Read-Reminders $body; Save-Reminders }
          $bytes = [Text.Encoding]::UTF8.GetBytes('ok')
        } catch { $c.Response.StatusCode = 500; $bytes = [Text.Encoding]::UTF8.GetBytes("$($_.Exception.Message)") }
      }
    } elseif ($path -eq '/hear' -and $c.Request.HttpMethod -eq 'POST') {
      # Get listening ready before it is needed.
      $bytes = [byte[]]@()
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/')) { $c.Response.StatusCode = 403 }
      elseif ((Test-Voice) -and -not $script:earsBad) { try { Start-Listening $c.Request.QueryString['lang'] } catch { $script:earsBad = $true } }
    } elseif ($path -eq '/speak') {
      $c.Response.ContentType = 'text/plain'
      if ($c.Request.HttpMethod -ne 'GET') { $c.Response.StatusCode = 405; $bytes = [byte[]]@() }
      else { $bytes = [Text.Encoding]::UTF8.GetBytes($(if (Test-Speak) { 'ready' } else { 'missing' })) }
    } elseif ($path -eq '/extra') {
      # Better listening and more voices, downloaded in the background after the owner presses Download.
      $c.Response.ContentType = 'text/plain; charset=utf-8'
      $go = $c.Request.HttpMethod -eq 'POST'
      if ($go -and ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -gt 64KB)) { $c.Response.StatusCode = 403; $bytes = [byte[]]@() }
      else {
        try { if (-not ('SagiSpeak' -as [type])) { Add-Type -Path (Join-Path $speak 'Speak.cs') }; $bytes = [Text.Encoding]::UTF8.GetBytes([SagiSpeak]::Extra($speak, $voice, [string]$c.Request.QueryString['lang'], $go)) }
        catch { $c.Response.StatusCode = 500; $bytes = [Text.Encoding]::UTF8.GetBytes($_.Exception.GetBaseException().Message) }
      }
    } elseif ($path -match '^/phone(/next|/out)?$' -and $c.Request.HttpMethod -eq 'POST') {
      # Sagi on the phone: turn it on or off, fetch a question, give an answer.
      $c.Response.ContentType = 'application/json; charset=utf-8'
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -lt 0 -or $c.Request.ContentLength64 -gt 1MB) { $c.Response.StatusCode = 403; $bytes = [byte[]]@() }
      else {
        try {
          if (-not ('SagiPhone' -as [type])) { Add-Type -Path (Join-Path $PSScriptRoot 'act\Phone.cs') -ReferencedAssemblies System, System.Core, System.Web.Extensions }
          $bytes = [Text.Encoding]::UTF8.GetBytes([SagiPhone]::Local($path, (Read-Body $c.Request 1MB), $www))
        } catch { $c.Response.StatusCode = 500; $bytes = [Text.Encoding]::UTF8.GetBytes($_.Exception.GetBaseException().Message) }
      }
    } elseif ($path -eq '/act' -and $c.Request.HttpMethod -eq 'POST') {
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -le 0 -or $c.Request.ContentLength64 -gt 25MB) { $c.Response.StatusCode = 403; $bytes = [byte[]]@() }
      else {
        try { $bytes = Invoke-Act $c.Request.QueryString['op'] (Read-Body $c.Request 25MB); $c.Response.ContentType = 'application/octet-stream' }
        catch { $c.Response.StatusCode = 400; $c.Response.ContentType = 'text/plain; charset=utf-8'; $bytes = [Text.Encoding]::UTF8.GetBytes($_.Exception.GetBaseException().Message) }
      }
    } elseif ($path -eq '/tts' -and $c.Request.HttpMethod -eq 'POST') {
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -le 0 -or $c.Request.ContentLength64 -gt 4KB) {
        $c.Response.StatusCode = 403; $bytes = [byte[]]@()
      } else {
        try { $bytes = Convert-Text $c.Request; $c.Response.ContentType = 'audio/wav' }
        catch { $c.Response.StatusCode = 500; $c.Response.ContentType = 'text/plain; charset=utf-8'; $bytes = [Text.Encoding]::UTF8.GetBytes("$($_.Exception.Message)") }
      }
    } elseif ($path -eq '/stt' -and $c.Request.HttpMethod -eq 'POST') {
      # Only the Sagi page itself may use this, and only for short recordings.
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -le 44 -or $c.Request.ContentLength64 -gt 2MB) {
        $c.Response.StatusCode = 403; $bytes = [byte[]]@()
      } else {
        $c.Response.ContentType = 'text/plain; charset=utf-8'
        try {
          if ('SagiSpeak' -as [type]) { [SagiSpeak]::Near = [string]$c.Request.QueryString['near'] }
          $bytes = [Text.Encoding]::UTF8.GetBytes((Convert-Speech $c.Request $c.Request.QueryString['lang']))
          if (-not $script:earsBad) { $c.Response.Headers.Add('X-Sagi-Lang', [string][SagiSpeak]::Lang) }
        }
        catch { $c.Response.StatusCode = 500; $bytes = [Text.Encoding]::UTF8.GetBytes("$($_.Exception.Message)") }
      }
    } elseif ($path -eq '/who' -and $c.Request.HttpMethod -eq 'POST') {
      # Whose voice is this? The answer is a list of numbers that only the page compares.
      $c.Response.ContentType = 'text/plain; charset=utf-8'
      if ($c.Request.Headers['Origin'] -ne $url.TrimEnd('/') -or $c.Request.ContentLength64 -le 44 -or $c.Request.ContentLength64 -gt 2MB) { $c.Response.StatusCode = 403; $bytes = [byte[]]@() }
      else {
        try { if (-not ('SagiSpeak' -as [type])) { Add-Type -Path (Join-Path $speak 'Speak.cs') }; $m = New-Object IO.MemoryStream; $c.Request.InputStream.CopyTo($m); $bytes = [Text.Encoding]::UTF8.GetBytes([SagiSpeak]::Who($speak, $voice, $m.ToArray())) }
        catch { $c.Response.StatusCode = 500; $bytes = [Text.Encoding]::UTF8.GetBytes($_.Exception.GetBaseException().Message) }
      }
    } elseif ($path -match '^/[A-Za-z0-9_-]+\.[a-z0-9]+$' -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $t = $types[[IO.Path]::GetExtension($file)]; if (-not $t) { $t = 'text/plain' }
      $c.Response.ContentType = $t
    } else { $c.Response.StatusCode = 404; $bytes = [byte[]]@() }
    $c.Response.ContentLength64 = $bytes.Length
    $c.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $c.Response.Close()
  } catch {
    Write-ErrLog $c.Request.Url.AbsolutePath $_
    try {
      $msg = [Text.Encoding]::UTF8.GetBytes('Sagi could not finish that request.')
      $c.Response.StatusCode = 500
      $c.Response.ContentType = 'text/plain; charset=utf-8'
      $c.Response.ContentLength64 = $msg.Length
      $c.Response.OutputStream.Write($msg, 0, $msg.Length)
      $c.Response.Close()
    } catch { try { $c.Response.Abort() } catch { } }
  }
}
$server.Stop()
