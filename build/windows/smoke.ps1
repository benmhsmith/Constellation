# Checks a freshly built installer the way a new user would meet it, on a clean Windows machine (CI):
#   1. clicks through the installer's own pages with practice students (walk.ps1 shows every page)
#   2. asks the running app for its health, its first page and what the pages saved
#   3. runs the actions behind the installer's buttons that need no sign-in (setup-engine.ps1)
#   4. stops it and starts it again with the icon's script (as after a restart of the PC)
#   5. runs the installer again with "Go through every connection step again", then once without its pages (an update)
#   6. uninstalls, and checks the program is gone while your own files are kept
#   7. installs on a clean computer once more without the pages (/VERYSILENT with answers), and uninstalls
#   8. clicks through the pages for someone with their own Salesforce report, which shows the Salesforce page
# Run from the repository root after build.ps1:   ./build/windows/smoke.ps1
# It writes to C:\Users\<you>\Constellation, so do not run it on a PC where you use Constellation.
# ASCII only on purpose, like every .ps1 here.
param([string]$Installer = '')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$App  = Join-Path $env:LOCALAPPDATA 'Programs\Constellation'
$Data = Join-Path $env:USERPROFILE 'Constellation'
$PS51 = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$SetupLog = Join-Path $env:TEMP 'constellation-setup.log'
$script:Fails = 0

function Step([string]$m) { Write-Host ''; Write-Host ('== ' + $m) }
function Ok([string]$m) { Write-Host ('   ok    ' + $m) }
function Bad([string]$m) { Write-Host ('   FAIL  ' + $m); Write-Host ('::error::' + $m); $script:Fails++ }
function Check([bool]$cond, [string]$m) { if ($cond) { Ok $m } else { Bad $m } }
function Show([string]$file) {
  if (Test-Path -LiteralPath $file) { Write-Host ('--- ' + $file); Get-Content -LiteralPath $file | ForEach-Object { Write-Host ('    ' + $_) } }
  else { Write-Host ('--- ' + $file + ' (not there)') }
}
function Port {
  $f = Join-Path $Data '.env'
  if (Test-Path -LiteralPath $f) { $m = [regex]::Match([IO.File]::ReadAllText($f), '(?m)^DASH_PORT=(\d+)'); if ($m.Success) { return $m.Groups[1].Value } }
  return '80'
}
function Health([string]$hostName = '127.0.0.1') {
  try { return (Invoke-RestMethod ('http://' + $hostName + ':' + (Port) + '/api/health') -TimeoutSec 5) } catch { return $null }
}
# Clicks through the installer's pages (walk.ps1). Its notes and pictures go straight into this output.
# $more is one argument without quotes inside, so it survives being handed on twice (TEMP has no spaces on CI).
function Walk([string]$more, [switch]$Again) {
  $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'walk.ps1'), '-Installer', $Installer, '-More', $more)
  if ($Again) { $a += '-Again' }
  & $PS51 @a | ForEach-Object { Write-Host $_ }
  return $LASTEXITCODE
}
# The installer without its pages.
function Silent([string[]]$more) {
  $a = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', ('/LOG="' + $log + '"')) + $more
  $p = Start-Process -FilePath $Installer -ArgumentList $a -PassThru
  if (-not $p.WaitForExit(600000)) { try { $p.Kill() } catch { }; return -999 }
  return $p.ExitCode
}
# One action of the helper behind the installer's buttons. Returns its reply as a table.
function Engine([string]$action, [string]$more = '') {
  $out = Join-Path $env:TEMP 'cst-smoke-reply.ini'
  Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
  [void](RunPs (Join-Path $App 'tools\setup-engine.ps1') ('-Action ' + $action + ' -Out "' + $out + '" ' + $more) 180)
  $r = @{ ok = '0'; msg = 'no reply' }
  if (Test-Path -LiteralPath $out) {
    foreach ($line in [IO.File]::ReadAllLines($out, [Text.Encoding]::Unicode)) {
      $m = [regex]::Match($line, '^(\w+)=(.*)$')
      if ($m.Success) { $r[$m.Groups[1].Value] = $m.Groups[2].Value }
    }
  }
  return $r
}
function Uninstall {
  $p = Start-Process -FilePath (Join-Path $App 'unins000.exe') -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -PassThru
  if (-not $p.WaitForExit(300000)) { try { $p.Kill() } catch { }; Bad 'the uninstaller did not finish in 5 minutes' }
  # The uninstaller hands over to a copy of itself in TEMP: give that a moment to finish.
  for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath (Join-Path $App 'runtime\constellation.exe')); $i++) { Start-Sleep -Seconds 1 }
  Check (-not (Test-Path -LiteralPath (Join-Path $App 'runtime\constellation.exe'))) 'the program is gone'
  Check (-not (Test-Path -LiteralPath (Join-Path $App 'app\server\index.js'))) 'the app files are gone'
  Check (-not (Health)) 'nothing is answering any more'
  Check (-not (Test-Path -LiteralPath (Join-Path $desktop 'Constellation.lnk'))) 'desktop icon removed'
  Check (-not (Test-Path -LiteralPath (Join-Path $startup 'Constellation.lnk'))) 'no longer starts with Windows'
}
function RunPs([string]$file, [string]$more, [int]$timeoutSec) {
  $p = Start-Process -FilePath $PS51 -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -STA -File "' + $file + '" ' + $more) -PassThru
  if (-not $p.WaitForExit($timeoutSec * 1000)) { try { $p.Kill() } catch { }; return -999 }
  return $p.ExitCode
}

if (-not $Installer) {
  $Installer = (Get-ChildItem -LiteralPath (Join-Path $Root 'dist') -Filter 'Constellation-Setup-*.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (-not $Installer -or -not (Test-Path -LiteralPath $Installer)) { throw 'No installer found in dist\. Run build.ps1 first.' }
$Want = (Get-Content -Raw -LiteralPath (Join-Path $Root 'package.json') | ConvertFrom-Json).version
Write-Host ('Installer: ' + $Installer)
Write-Host ('App version expected: ' + $Want)
if (Test-Path -LiteralPath (Join-Path $Data 'config\config.yaml')) { throw ('There is already a Constellation setup in ' + $Data + '. This check is for a clean machine.') }

$log = Join-Path $env:TEMP 'constellation-inno.log'
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$startup = [Environment]::GetFolderPath('Startup')

Step 'The installer''s pages, new user, practice students'
$code = Walk ('/STUDENTS=demo /NAME=Test /EMAIL=test@example.com /LOG=' + $log)
Check ($code -eq 0) ('the installer was clicked through to Finish, exit code ' + $code)
Show $SetupLog
foreach ($f in @('runtime\constellation.exe', 'app\server\index.js', 'app\package.json', 'app\config\config.example.yaml', 'app\node_modules\express\package.json', 'tools\setup-engine.ps1', 'tools\start.ps1', 'tools\server.ps1', 'tools\constellation.ico', 'unins000.exe')) {
  Check (Test-Path -LiteralPath (Join-Path $App $f)) ('installed: ' + $f)
}
Check (-not (Test-Path -LiteralPath (Join-Path $App 'tools\setup.ps1'))) 'the separate setup window is not installed any more'
Check (Test-Path -LiteralPath (Join-Path $desktop 'Constellation.lnk')) 'desktop icon'
Check (Test-Path -LiteralPath (Join-Path $programs 'Constellation.lnk')) 'Start menu: Constellation'
Check (-not (Test-Path -LiteralPath (Join-Path $programs 'Constellation setup.lnk'))) 'Start menu: no separate "Constellation setup"'
Check (Test-Path -LiteralPath (Join-Path $startup 'Constellation.lnk')) 'starts when you sign in to Windows'
$cfg = Join-Path $Data 'config\config.yaml'
Check (Test-Path -LiteralPath $cfg) 'your settings file was written'
if (Test-Path -LiteralPath $cfg) {
  $text = [IO.File]::ReadAllText($cfg)
  Check ($text -match '(?m)^    myName: "Test"') 'your name from the About you page is in it'
  Check ($text -match '(?m)^    myEmail: "test@example.com"') 'your email is in it'
  Check ($text -match '(?m)^    org: demo') 'practice students were chosen'
}
$h = Health
Check ([bool]$h -and $h.ok -and [string]$h.version -eq $Want) ('the app answers on 127.0.0.1:' + (Port) + ' with version ' + $Want)
$h6 = Health 'localhost'
Check ([bool]$h6 -and $h6.ok) ('the app answers on localhost:' + (Port))
if ($h) { Write-Host ('   panels: ' + ($h.panels -join ', ')) }
try {
  $page = Invoke-WebRequest ('http://127.0.0.1:' + (Port) + '/') -UseBasicParsing -TimeoutSec 10
  Check ($page.StatusCode -eq 200 -and $page.Content -match 'Constellation') 'the first page loads'
  $st = Invoke-RestMethod ('http://127.0.0.1:' + (Port) + '/api/salesforce/roster') -TimeoutSec 20
  $n = @($st.students).Count
  Check ($n -gt 0) ('practice students load (' + $n + ')')
  $se = Invoke-RestMethod ('http://127.0.0.1:' + (Port) + '/api/settings') -TimeoutSec 20
  Check ([bool]$se.setup.text) 'the Texts page saved "I have it"'
  Check (-not [bool]$se.setup.vonage) 'the Calls page was skipped, so calls are not marked as set up'
} catch { Bad ('pages: ' + $_.Exception.Message) }
# The last page's "Open Constellation" box was left ticked: the icon's script opens it in a browser window.
Start-Sleep -Seconds 6
$opened = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match '--app=http://(localhost|127\.0\.0\.1)' }).Count
Write-Host ('   browser windows opened on Constellation by "Open Constellation": ' + $opened)
Get-Process chrome, msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($script:Fails) { Show $log; Show (Join-Path $Data 'data\server.log'); exit 1 }

Step 'What the installer''s buttons do behind the pages (setup-engine.ps1, Windows PowerShell 5.1)'
$r = Engine 'status'
Check ($r.ok -eq '1' -and $r.existing -eq '1' -and $r.running -eq '1' -and $r.org -eq 'demo') ('status: set up, running, practice students (' + $r.base + ')')
Check ($r.text -eq '1' -and $r.vonage -eq '0') 'status: texts set up, calls not yet'
$r = Engine 'flags' '-Vonage 1'
Check ($r.ok -eq '1' -and $r.vonage -eq '1' -and $r.text -eq '1') 'flags: calls are remembered, texts are kept'
$r = Engine 'sf-status'
Check ($r.ok -eq '1' -and $r.org -eq 'demo') 'sf-status: practice students need no Salesforce sign-in'
$r = Engine 'students'
Check ($r.ok -eq '1' -and $r.demo -eq '1') 'students: practice students'
$r = Engine 'cal-status'
Check ($r.ok -eq '1' -and $r.connected -eq '0') ('cal-status: answered, not connected (configured=' + $r.configured + ', demo=' + $r.demo + ')')
$notJson = Join-Path $env:TEMP 'cst-not-google.json'
Set-Content -LiteralPath $notJson -Value 'this is not json'
$r = Engine 'cal-client' ('-File "' + $notJson + '"')
Check ($r.ok -eq '0' -and [bool]$r.msg) ('cal-client: a wrong file is refused with a message (' + $r.msg + ')')
$r = Engine 'nonsense'
Check ($r.ok -eq '0') 'an unknown action is refused'
if ($script:Fails) { Show $SetupLog; exit 1 }

Step 'Stop it, then start it again the way the icon does'
& taskkill.exe /F /IM constellation.exe | Out-Null
Start-Sleep -Seconds 2
Check (-not (Health)) 'stopped'
$code = RunPs (Join-Path $App 'tools\start.ps1') '-Background' 120
Check ($code -eq 0) ('start.ps1 -Background exit code ' + $code)
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'running again'
$code = RunPs (Join-Path $App 'tools\start.ps1') '-Background' 60
Check ($code -eq 0) 'starting it twice is harmless'
Check (@(Get-Process -Name constellation -ErrorAction SilentlyContinue).Count -eq 1) 'exactly one server process'

Step 'The installer again on this set-up computer, every connection step again'
$code = Walk ('/LOG=' + $log) -Again
Check ($code -eq 0) ('the installer was clicked through to Finish, exit code ' + $code)
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'running afterwards'
$text = [IO.File]::ReadAllText($cfg)
Check ($text -match '(?m)^    myName: "Test"') 'your settings were kept'
Start-Sleep -Seconds 6
Get-Process chrome, msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($script:Fails) { Show $log; Show $SetupLog; exit 1 }

Step 'An update without the pages, while it is running'
$code = Silent @()
Check ($code -eq 0) ('installer exit code ' + $code)
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'the update started it again by itself'
Check (@(Get-Process -Name constellation -ErrorAction SilentlyContinue).Count -eq 1) 'exactly one server process'
$se = $null
try { $se = Invoke-RestMethod ('http://127.0.0.1:' + (Port) + '/api/settings') -TimeoutSec 20 } catch { }
Check ([bool]$se -and [bool]$se.setup.text -and [bool]$se.setup.vonage) 'calls and texts are still marked as set up'

Step 'Uninstall'
Uninstall
Check (Test-Path -LiteralPath $cfg) 'your own settings are kept'

Step 'A clean computer again, installed without the pages'
Remove-Item -LiteralPath $Data -Recurse -Force
$code = Silent @('/STUDENTS=demo', '/NAME="Ana Maria"', '/EMAIL=ana@example.com')
Check ($code -eq 0) ('installer exit code ' + $code)
Check (Test-Path -LiteralPath $cfg) 'your settings file was written'
if (Test-Path -LiteralPath $cfg) { Check ([IO.File]::ReadAllText($cfg) -match '(?m)^    myName: "Ana Maria"') 'the name given on the command line is in it' }
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'running'
try {
  $st = Invoke-RestMethod ('http://127.0.0.1:' + (Port) + '/api/salesforce/roster') -TimeoutSec 20
  Check (@($st.students).Count -gt 0) 'practice students load'
} catch { Bad ('roster: ' + $_.Exception.Message) }
if ($script:Fails) { Show $log; Show $SetupLog }
Uninstall

Step 'The installer''s pages, new user with their own Salesforce report (the Salesforce page, skipped: no account here)'
Remove-Item -LiteralPath $Data -Recurse -Force
$code = Walk ('/STUDENTS=own /NAME=Test /EMAIL=test@example.com /LOG=' + $log)
Check ($code -eq 0) ('the installer was clicked through to Finish, exit code ' + $code)
if (Test-Path -LiteralPath $cfg) {
  $text = [IO.File]::ReadAllText($cfg)
  Check ($text -match '(?m)^    org: work-org') 'your own Salesforce sign-in was chosen'
  Check ($text -match '(?m)^        reportId: ""') 'no report yet: Outreach starts with Add a report'
} else { Bad 'your settings file was not written' }
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'running'
Start-Sleep -Seconds 6
Get-Process chrome, msedge -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($script:Fails) { Show $log; Show $SetupLog }
Uninstall

Write-Host ''
if ($script:Fails) { Write-Host ("$($script:Fails) check(s) failed"); Show (Join-Path $Data 'data\server.log'); exit 1 }
Write-Host 'All checks passed.'
exit 0
