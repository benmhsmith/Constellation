# Checks a freshly built installer the way a new user would meet it, on a clean Windows machine (CI):
#   1. installs it silently            2. walks the setup wizard with practice students (setup.ps1 -SelfTest)
#   3. asks the running app for its health and its first page
#   4. stops it and starts it again with the icon's script (as after a restart of the PC)
#   5. runs the wizard a second time (the "already set up" path)
#   6. uninstalls, and checks the program is gone while your own files are kept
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

Step 'Silent install'
$log = Join-Path $env:TEMP 'constellation-inno.log'
$p = Start-Process -FilePath $Installer -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', ('/LOG="' + $log + '"') -PassThru
if (-not $p.WaitForExit(600000)) { try { $p.Kill() } catch { }; Bad 'the installer did not finish in 10 minutes' }
Check ($p.ExitCode -eq 0) ('installer exit code ' + $p.ExitCode)
foreach ($f in @('runtime\constellation.exe', 'app\server\index.js', 'app\package.json', 'app\config\config.example.yaml', 'app\node_modules\express\package.json', 'tools\setup.ps1', 'tools\start.ps1', 'tools\server.ps1', 'tools\constellation.ico', 'unins000.exe')) {
  Check (Test-Path -LiteralPath (Join-Path $App $f)) ('installed: ' + $f)
}
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$startup = [Environment]::GetFolderPath('Startup')
Check (Test-Path -LiteralPath (Join-Path $desktop 'Constellation.lnk')) 'desktop icon'
Check (Test-Path -LiteralPath (Join-Path $programs 'Constellation.lnk')) 'Start menu: Constellation'
Check (Test-Path -LiteralPath (Join-Path $programs 'Constellation setup.lnk')) 'Start menu: Constellation setup'
Check (Test-Path -LiteralPath (Join-Path $startup 'Constellation.lnk')) 'starts when you sign in to Windows'
Check (-not (Test-Path -LiteralPath (Join-Path $Data 'config\config.yaml'))) 'a silent install sets nothing up by itself'
if ($script:Fails) { Show $log; exit 1 }

Step 'Setup wizard, new user, practice students (Windows PowerShell 5.1)'
$code = RunPs (Join-Path $App 'tools\setup.ps1') '-SelfTest' 240
Check ($code -eq 0) ('wizard self-test exit code ' + $code)
Show $SetupLog
Check (Test-Path -LiteralPath (Join-Path $Data 'config\config.yaml')) 'your settings file was written'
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
} catch { Bad ('pages: ' + $_.Exception.Message) }
if ($script:Fails) { Show (Join-Path $Data 'data\server.log'); exit 1 }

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

Step 'Setup wizard again (already set up)'
$code = RunPs (Join-Path $App 'tools\setup.ps1') '-SelfTest' 240
Check ($code -eq 0) ('wizard self-test exit code ' + $code)
Show $SetupLog
$h = Health
Check ([bool]$h -and [string]$h.version -eq $Want) 'still answering afterwards'

Step 'Install over itself (an update) while it is running'
$p = Start-Process -FilePath $Installer -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-' -PassThru
if (-not $p.WaitForExit(600000)) { try { $p.Kill() } catch { }; Bad 'the update did not finish in 10 minutes' }
Check ($p.ExitCode -eq 0) ('installer exit code ' + $p.ExitCode)
$code = RunPs (Join-Path $App 'tools\start.ps1') '-Background' 120
$h = Health
Check ($code -eq 0 -and [bool]$h -and [string]$h.version -eq $Want) 'running after the update'

Step 'Uninstall'
$p = Start-Process -FilePath (Join-Path $App 'unins000.exe') -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -PassThru
if (-not $p.WaitForExit(300000)) { try { $p.Kill() } catch { }; Bad 'the uninstaller did not finish in 5 minutes' }
# The uninstaller hands over to a copy of itself in TEMP: give that a moment to finish.
for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath (Join-Path $App 'runtime\constellation.exe')); $i++) { Start-Sleep -Seconds 1 }
Check (-not (Test-Path -LiteralPath (Join-Path $App 'runtime\constellation.exe'))) 'the program is gone'
Check (-not (Test-Path -LiteralPath (Join-Path $App 'app\server\index.js'))) 'the app files are gone'
Check (-not (Health)) 'nothing is answering any more'
Check (-not (Test-Path -LiteralPath (Join-Path $desktop 'Constellation.lnk'))) 'desktop icon removed'
Check (-not (Test-Path -LiteralPath (Join-Path $startup 'Constellation.lnk'))) 'no longer starts with Windows'
Check (Test-Path -LiteralPath (Join-Path $Data 'config\config.yaml')) 'your own settings are kept'

Write-Host ''
if ($script:Fails) { Write-Host ("$($script:Fails) check(s) failed"); Show (Join-Path $Data 'data\server.log'); exit 1 }
Write-Host 'All checks passed.'
exit 0
