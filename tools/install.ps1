# Constellation installer / updater for Windows (Windows PowerShell 5.1 or PowerShell 7).
# Run it with "Install Constellation.cmd". Safe to run again: it updates the app and keeps
# your config.yaml, .env, data\ and secrets\.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-ASCII in files without a BOM.

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Src  = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $env:USERPROFILE 'Constellation'
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Say([string]$m, [string]$c = 'Gray') { Write-Host $m -ForegroundColor $c }
function Step([string]$m) { Write-Host ''; Write-Host "== $m" -ForegroundColor Cyan }
function Ask([string]$q, [string]$def) { $a = Read-Host "$q [$def]"; if (-not $a) { $a = $def }; return $a }
function Fail([string]$m) { Say $m 'Red'; Write-Host ''; exit 1 }
function ReadText([string]$p) { return [IO.File]::ReadAllText($p, $Utf8) }
function WriteText([string]$p, [string]$t) { [IO.File]::WriteAllText($p, $t, $Utf8) }
function DockerOk { & docker info *> $null; return ($LASTEXITCODE -eq 0) }
function EnvValue([string]$name, [string]$def) {
  $f = Join-Path $Dest '.env'
  if (Test-Path $f) {
    $m = [regex]::Match((ReadText $f), "(?m)^$name=(.*)$")
    if ($m.Success) { return $m.Groups[1].Value.Trim() }
  }
  return $def
}

Write-Host ''
Write-Host '   C O N S T E L L A T I O N   installer' -ForegroundColor White
Say "   Installs to $Dest"

Get-ChildItem -Path $Src -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

# -- 1. Docker Desktop ------------------------------------------------
Step '1/6  Docker Desktop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Say 'Docker Desktop is not installed.' 'Yellow'
  if ((Ask 'Install it now with winget (Docker''s official package; needs admin, may need a restart)? Y/N' 'Y') -match '^[Yy]') {
    & winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements
    Fail 'Finish Docker Desktop setup (restart if asked, open Docker Desktop once), then run this installer again.'
  }
  Start-Process 'https://docs.docker.com/desktop/setup/install/windows-install/'
  Fail 'Install Docker Desktop, then run this installer again.'
}
if (-not (DockerOk)) {
  $dd = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $dd) { Say 'Starting Docker Desktop (up to 3 minutes)...'; Start-Process $dd }
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 3; if (DockerOk) { break } }
  if (-not (DockerOk)) { Fail 'Docker Desktop is not running. Open it, wait for "Engine running", then run this again.' }
}
Say 'Docker is running.' 'Green'

# -- 2. Salesforce CLI ------------------------------------------------
Step '2/6  Salesforce CLI'
# A CLI installed after this window (or Explorer) opened isn't on its PATH yet:
# reload PATH from the registry, then look in the standard install folders.
function FindSf {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  if (Get-Command sf -ErrorAction SilentlyContinue) { return $true }
  $dirs = @("$env:ProgramFiles\sf\bin", "${env:ProgramFiles(x86)}\sf\bin", "$env:LOCALAPPDATA\sf\bin", "$env:LOCALAPPDATA\Programs\sf\bin", "$env:APPDATA\npm")
  foreach ($d in $dirs) {
    if ($d -and (Test-Path (Join-Path $d 'sf.cmd'))) { $env:Path = "$d;$env:Path"; Say "Found Salesforce CLI in $d"; return $true }
  }
  return $false
}
if (-not (FindSf)) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $exe = Join-Path $env:TEMP 'sf-x64.exe'
  Say 'Downloading the official Salesforce CLI installer from developer.salesforce.com...'
  try { Invoke-WebRequest 'https://developer.salesforce.com/media/salesforce-cli/sf/channels/stable/sf-x64.exe' -OutFile $exe -UseBasicParsing }
  catch { Say ("Download error: " + $_.Exception.Message) 'Red'; Start-Process 'https://developer.salesforce.com/tools/salesforcecli'; Fail 'Download failed. Install "Windows x64" from the page that just opened, then run this again.' }
  $sig = Get-AuthenticodeSignature $exe
  if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Salesforce') {
    Remove-Item $exe -Force
    Fail "The downloaded installer is not signed by Salesforce ($($sig.Status)). Not running it."
  }
  Say 'Signature OK (Salesforce). Running the installer: accept the defaults.'
  Start-Process $exe -Wait
  if (-not (FindSf)) { Fail 'sf is installed but this window cannot see it yet. Sign out of Windows and back in, then run the installer again.' }
}
Say ("Salesforce CLI: " + ((& sf --version) | Select-Object -First 1)) 'Green'

# -- 3. Files ---------------------------------------------------------
Step "3/6  Files"
foreach ($d in @($Dest, "$Dest\config", "$Dest\data", "$Dest\secrets")) { New-Item -ItemType Directory -Force $d | Out-Null }

$old = Join-Path $env:USERPROFILE 'dashboard'
if ((Test-Path "$old\config\config.yaml") -and -not (Test-Path "$Dest\config\config.yaml")) {
  Say "Found your earlier install in $old. Bringing over its settings and history."
  Copy-Item "$old\config\config.yaml" "$Dest\config\config.yaml"
  if (Test-Path "$old\.env") { Copy-Item "$old\.env" "$Dest\.env" }
  if (Test-Path "$old\data") { Copy-Item "$old\data\*" "$Dest\data" -Recurse -Force }
  & docker rm -f dashboard *> $null
  Say "Stopped the old 'dashboard' container. You can delete $old later." 'Yellow'
}

if ($Src -ne $Dest) {
  foreach ($dir in @('server', 'panels', 'public', 'tools')) {
    & robocopy (Join-Path $Src $dir) (Join-Path $Dest $dir) /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
  }
  foreach ($f in @('compose.yaml', 'Dockerfile', '.dockerignore', 'entrypoint.sh', 'package.json', 'package-lock.json', 'README.md', 'SETUP-GOOGLE.md', 'TEAM-SETUP.md', 'Install Constellation.cmd')) {
    if (Test-Path (Join-Path $Src $f)) { Copy-Item (Join-Path $Src $f) $Dest -Force }
  }
  Copy-Item "$Src\config\config.example.yaml" "$Dest\config\config.example.yaml" -Force
}
Say "App files are in $Dest" 'Green'

# Time zone for Salesforce dates ("today"), from Windows' setting.
$zones = @{ 'Eastern Standard Time' = 'America/New_York'; 'Central Standard Time' = 'America/Chicago'; 'Mountain Standard Time' = 'America/Denver';
  'US Mountain Standard Time' = 'America/Phoenix'; 'Pacific Standard Time' = 'America/Los_Angeles'; 'Alaskan Standard Time' = 'America/Anchorage';
  'Hawaiian Standard Time' = 'Pacific/Honolulu'; 'GMT Standard Time' = 'Europe/London'; 'UTC' = 'UTC' }
$tz = $zones[[TimeZoneInfo]::Local.Id]
$envFile = "$Dest\.env"
if (-not (Test-Path $envFile)) { WriteText $envFile '' }
$envText = ReadText $envFile
if ($tz) {
  if ($envText -match '(?m)^TZ_NAME=') { $envText = [regex]::Replace($envText, '(?m)^TZ_NAME=.*$', "TZ_NAME=$tz") }
  else { $envText = $envText.TrimEnd() + "`r`nTZ_NAME=$tz`r`n" }
  WriteText $envFile $envText.TrimStart()
  Say "Time zone: $tz"
}

# -- 4. Settings + Salesforce sign-in ---------------------------------
Step '4/6  Settings'
$cfg = "$Dest\config\config.yaml"
if (-not (Test-Path $cfg)) {
  $text = ReadText "$Dest\config\config.example.yaml"
  Say 'Which Salesforce org should Constellation use?'
  Say '  1  demo      fake students, no Salesforce'
  Say '  2  test-org  your Developer Edition'
  Say '  3  work-org  your real students'
  $pick = Ask 'Pick 1, 2 or 3' '3'
  $org = @{ '1' = 'demo'; '2' = 'test-org'; '3' = 'work-org' }[$pick]
  if (-not $org) { $org = 'work-org' }
  $text = [regex]::Replace($text, '(?m)^    org: .*$', "    org: $org")
  Say 'Your name signs texts and emails (example: Maria).'
  $me = ''
  while (-not $me) { $me = (Read-Host 'Your first name').Trim() }
  $mail = ''
  while ($mail -notmatch '^[^@\s"]+@[^@\s"]+\.[^@\s"]+$') { $mail = (Read-Host 'Your work email (Gmail account)').Trim() }
  $meSafe = $me.Replace('"', "'")
  $text = [regex]::Replace($text, '(?m)^    myName: .*$', ('    myName: "' + $meSafe + '"'))
  $text = [regex]::Replace($text, '(?m)^    myEmail: .*$', ('    myEmail: "' + $mail + '"'))
  WriteText $cfg $text
  Say "Created config.yaml (org: $org, name: $me)." 'Green'
} else {
  $text = ReadText $cfg
  if ($text -notmatch '(?m)^  calendar:') {
    $text = $text.TrimEnd() + "`r`n`r`n  # Google Calendar (read-only). Setup: SETUP-GOOGLE.md. demo: true shows fake events.`r`n  calendar:`r`n    enabled: true`r`n    demo: false`r`n    calendarId: primary`r`n    daysAhead: 7`r`n"
    WriteText $cfg $text
    Say 'Kept your config.yaml and added the new calendar section.' 'Green'
  } else { Say 'Kept your config.yaml.' 'Green' }
  if ($text -notmatch '(?m)^  docs:') {
    $text = $text.TrimEnd() + "`r`n`r`n  # Docs: your own files kept inside Constellation (data\docs).`r`n  docs:`r`n    enabled: true`r`n    maxUploadMb: 50`r`n"
    WriteText $cfg $text
    Say 'Added the new Docs section to config.yaml.' 'Green'
  }
}

$org = [regex]::Match($text, '(?m)^    org: *(\S+)').Groups[1].Value
if ($org -and $org -ne 'demo') {
  $list = (& sf org list --json 2>$null) | Out-String
  if ($list -match ('"alias":\s*"' + [regex]::Escape($org) + '"')) {
    Say "Salesforce sign-in for $org found." 'Green'
  } else {
    $block = [regex]::Match($text, '(?m)^      ' + [regex]::Escape($org) + ':[^\n]*\n((?:^        .*\n?)*)').Groups[1].Value
    $url = [regex]::Match($block, 'loginUrl:\s*"?([^"\r\n]+)').Groups[1].Value
    Say "Signing in to $org. Your browser opens; approve MFA as usual." 'Yellow'
    if ($url) { & sf org login web --alias $org --instance-url $url } else { & sf org login web --alias $org }
    if ($LASTEXITCODE -ne 0) { Fail "Salesforce sign-in didn't finish. Run this installer again to retry." }
  }
}

# -- 5. Build and start -----------------------------------------------
Step '5/6  Build and start (first time: 1-3 minutes)'
Push-Location $Dest
& docker compose up -d --build --remove-orphans
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { Fail "Docker couldn't start Constellation. If it mentions port 80, add the line DASH_PORT=8080 to $envFile and run this again." }
$port = EnvValue 'DASH_PORT' '80'
$base = if ($port -eq '80') { 'http://localhost' } else { "http://localhost:$port" }
$up = $false
for ($i = 0; $i -lt 30; $i++) {
  try { $r = Invoke-WebRequest "$base/api/health" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $up = $true; break } } catch { Start-Sleep 2 }
}
if (-not $up) { Fail "Constellation started but isn't answering yet. Check: docker compose logs (in $Dest)." }
Say "Running at $base" 'Green'

# -- 6. Desktop shortcut ----------------------------------------------
Step '6/6  Desktop shortcut'
$ws = New-Object -ComObject WScript.Shell
$lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Constellation.lnk'
$lnk = $ws.CreateShortcut($lnkPath)
$lnk.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dest\tools\start.ps1`""
$lnk.WorkingDirectory = $Dest
$lnk.IconLocation = "$Dest\tools\constellation.ico"
$lnk.Description = 'Start Constellation and open it'
$lnk.Save()
Say "Shortcut: $lnkPath" 'Green'

& powershell -NoProfile -ExecutionPolicy Bypass -File "$Dest\tools\start.ps1"
Write-Host ''
Say 'Done. Constellation is open in your browser.' 'Green'
Say 'Next time, just double-click the Constellation icon on your desktop.'
Say 'To update later: run "Install Constellation.cmd" from the new download.'
Write-Host ''
