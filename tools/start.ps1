# The Constellation icon: make sure Constellation is running on this computer, then open it.
# Runs hidden; shows a message box only if something goes wrong. ASCII only (see server.ps1).
#   -Background   start it quietly and open nothing (used when you sign in to Windows)
param([switch]$Background)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'server.ps1')

function Oops([string]$m) {
  if ($Background) { exit 1 }
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show($m, 'Constellation', 'OK', 'Warning') | Out-Null
  exit 1
}

# Not set up yet (the installer was stopped half way, or your Constellation folder was removed): the installer does that.
if (-not (Test-Path -LiteralPath (Join-Path $CstData 'config\config.yaml'))) {
  if ($Background) { exit 0 }
  Oops 'Constellation is not set up on this computer yet. Run the Constellation installer (Constellation-Setup) again: it asks a few short questions and starts it.'
}

$r = CstEnsure 40
if (-not $r.Ok) {
  switch ($r.Why) {
    'missing' { Oops 'Constellation is not completely installed. Run the Constellation installer again.' }
    'other'   { Oops ('An older Constellation is still running at ' + $r.Base + ' (the Docker version). Open Docker Desktop, wait until it is running, then run the Constellation installer again: it switches the old one off.') }
    'port'    { Oops ('Another program on this computer is using the address ' + $r.Base + '. Run the Constellation installer again: it picks a free one.') }
    default   { Oops ('Constellation did not start. Try the icon again in a moment. Details for whoever helps you: ' + $CstLog) }
  }
}
if ($Background) { exit 0 }

# Open as an app window (no tabs or address bar) in Chrome, so your Chrome extensions and sign-ins are there.
$browsers = @(
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
)
$exe = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($exe) { Start-Process $exe -ArgumentList ('--app=' + $r.Base + '/'), '--window-size=1440,960' } else { Start-Process $r.Base }
exit 0
