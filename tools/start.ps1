# Desktop shortcut target: make sure Docker Desktop and Constellation are running, then open it.
# Runs hidden; shows a message box only if something goes wrong. ASCII only (see install.ps1).

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Dest = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName PresentationFramework

function Oops([string]$m) { [System.Windows.MessageBox]::Show($m, 'Constellation', 'OK', 'Warning') | Out-Null; exit 1 }
function DockerOk { & docker info *> $null; return ($LASTEXITCODE -eq 0) }

$port = '80'
$envFile = Join-Path $Dest '.env'
if (Test-Path $envFile) {
  $m = [regex]::Match([IO.File]::ReadAllText($envFile), '(?m)^DASH_PORT=(\d+)')
  if ($m.Success) { $port = $m.Groups[1].Value }
}
$base = if ($port -eq '80') { 'http://localhost' } else { "http://localhost:$port" }

if (-not (DockerOk)) {
  $dd = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $dd) { Start-Process $dd }
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 3; if (DockerOk) { break } }
  if (-not (DockerOk)) { Oops 'Docker Desktop is not running. Open Docker Desktop, wait for "Engine running", then try again.' }
}

Push-Location $Dest
& docker compose up -d *> $null
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { Oops "Constellation could not start. In PowerShell run:  cd `"$Dest`"; docker compose up -d   to see why." }

for ($i = 0; $i -lt 30; $i++) {
  try { $r = Invoke-WebRequest "$base/api/health" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { break } } catch { Start-Sleep 2 }
}
# Open as an app window (no tabs or address bar) when Chrome or Edge is installed.
$browsers = @(
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
)
$exe = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($exe) { Start-Process $exe -ArgumentList "--app=$base/", '--window-size=1440,960' } else { Start-Process $base }
