# Shared by start.ps1 (the Constellation icon) and setup-engine.ps1 (behind the installer's pages): where things live and how
# the local Constellation server is started and stopped. Dot-source it:  . "$PSScriptRoot\server.ps1"
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-ASCII in files without a BOM.
#
#   $CstApp   the installed program (C:\Users\<you>\AppData\Local\Programs\Constellation): app\, runtime\, tools\
#   $CstData  your own files (C:\Users\<you>\Constellation): config\config.yaml, data\, secrets\, .env
# The server is runtime\constellation.exe (the Node.js runtime under that name, so it is easy to tell apart
# in Task Manager) running app\server\index.js. It listens on this computer only (127.0.0.1).

$CstApp  = Split-Path -Parent $PSScriptRoot
$CstData = Join-Path $env:USERPROFILE 'Constellation'
$CstExe  = Join-Path $CstApp 'runtime\constellation.exe'
$CstLog  = Join-Path $CstData 'data\server.log'

# The version of the installed program, from app\package.json.
function CstVersion {
  try { return [string]((Get-Content -Raw -LiteralPath (Join-Path $CstApp 'app\package.json') | ConvertFrom-Json).version) } catch { return '' }
}
# The port Constellation uses: DASH_PORT in your .env, otherwise 80 (so the address is just http://localhost).
function CstPort {
  $f = Join-Path $CstData '.env'
  if (Test-Path -LiteralPath $f) {
    $m = [regex]::Match([IO.File]::ReadAllText($f), '(?m)^DASH_PORT=(\d+)')
    if ($m.Success) { return $m.Groups[1].Value }
  }
  return '80'
}
function CstSetPort([string]$port) {
  $f = Join-Path $CstData '.env'
  $t = ''
  if (Test-Path -LiteralPath $f) { $t = [IO.File]::ReadAllText($f) }
  if ($t -match '(?m)^DASH_PORT=') { $t = [regex]::Replace($t, '(?m)^DASH_PORT=.*$', "DASH_PORT=$port") }
  else { $t = ($t.TrimEnd() + "`r`nDASH_PORT=$port`r`n").TrimStart() }
  [IO.File]::WriteAllText($f, $t, (New-Object System.Text.UTF8Encoding($false)))
}
function CstBase([string]$port) { if ($port -eq '80') { return 'http://localhost' } else { return "http://localhost:$port" } }
# What is answering on that port of this computer: the health reply (it has .version) or $null.
# Asks 127.0.0.1 and not "localhost": Windows PowerShell tries ::1 first and waits when nothing is there.
function CstHealth([string]$port) {
  try {
    $r = Invoke-WebRequest ("http://127.0.0.1:$port/api/health") -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -eq 200) {
      $j = $r.Content | ConvertFrom-Json
      if ($j.ok -and $j.version) { return $j }
    }
  } catch { }
  return $null
}
# True when nothing on this computer is listening on that port.
function CstPortFree([int]$port) {
  foreach ($ip in @([System.Net.IPAddress]::Loopback, [System.Net.IPAddress]::Any)) {
    try { $l = New-Object System.Net.Sockets.TcpListener($ip, $port); $l.Start(); $l.Stop() } catch { return $false }
  }
  return $true
}
# Stops the Constellation server that belongs to this install (and nothing else).
function CstStop {
  foreach ($p in @(Get-Process -Name 'constellation' -ErrorAction SilentlyContinue)) {
    $path = ''
    try { $path = [string]$p.Path } catch { }
    if (-not $path -or $path -eq $CstExe) { try { Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { } }
  }
}
# Starts the server without a window. Returns the process, or $null if it could not be started.
function CstStart([string]$port) {
  foreach ($d in @($CstData, (Join-Path $CstData 'config'), (Join-Path $CstData 'data'), (Join-Path $CstData 'secrets'))) {
    if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force $d | Out-Null }
  }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $CstExe
  $psi.Arguments = 'server/index.js'
  $psi.WorkingDirectory = (Join-Path $CstApp 'app')
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $e = $psi.EnvironmentVariables
  $e['NODE_ENV'] = 'production'
  $e['HOST'] = '127.0.0.1'
  $e['PORT'] = $port
  $e['CONFIG_FILE'] = (Join-Path $CstData 'config\config.yaml')
  $e['DATA_DIR'] = (Join-Path $CstData 'data')
  $e['SECRETS_DIR'] = (Join-Path $CstData 'secrets')
  $e['LOG_FILE'] = $CstLog
  $e['SF_DISABLE_LOG_FILE'] = 'true'
  $e['SF_DISABLE_TELEMETRY'] = 'true'
  $e['SF_DISABLE_AUTOUPDATE'] = 'true'
  try { return [System.Diagnostics.Process]::Start($psi) } catch { return $null }
}
# The Docker version of Constellation (0.8 and older) ran in a container named "constellation" and can still
# hold the address. Removes that container if Docker is there and running. Your settings are not in it.
# Returns $true when the docker command ran and reported success.
function CstRemoveOld {
  $d = Get-Command docker -ErrorAction SilentlyContinue
  if (-not $d) { return $false }
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    $psi.Arguments = '/d /c docker rm -f constellation >nul 2>&1'
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    if (-not $p.WaitForExit(25000)) { try { $p.Kill() } catch { }; return $false }
    return ($p.ExitCode -eq 0)
  } catch { return $false }
}
# A port nothing else uses: the one asked for if it is free, otherwise the first free one of a short list.
function CstFreePort([string]$port) {
  foreach ($c in @($port, '8080', '8081', '8090', '8180', '8765')) {
    if (CstPortFree ([int]$c)) { return $c }
  }
  return ''
}
# Waits until our server answers on that port. $tick (optional) runs between tries, to keep a window alive.
function CstWait([string]$port, $proc, [int]$waitSec = 40, [scriptblock]$tick = $null) {
  $want = CstVersion
  $t0 = Get-Date
  while (((Get-Date) - $t0).TotalSeconds -lt $waitSec) {
    $h = CstHealth $port
    if ($h -and [string]$h.version -eq $want) { return '' }
    if ($proc -and $proc.HasExited) { if ($proc.ExitCode -eq 3) { return 'port' } else { return 'slow' } }
    if ($tick) { & $tick | Out-Null } else { Start-Sleep -Milliseconds 400 }
  }
  return 'slow'
}
# Makes sure this install's server is running and answering. Returns @{ Ok; Base; Why }.
#   Why: '' | 'missing' (program files are not there) | 'other' (something else answers at that address,
#        for example the old Docker version) | 'port' (the port is taken) | 'slow' (started, not answering yet)
function CstEnsure([int]$waitSec = 40) {
  $port = CstPort
  $base = CstBase $port
  if (-not (Test-Path -LiteralPath $CstExe)) { return @{ Ok = $false; Base = $base; Why = 'missing' } }
  $want = CstVersion
  $h = CstHealth $port
  if ($h -and [string]$h.version -eq $want) { return @{ Ok = $true; Base = $base; Why = '' } }
  if ($h) {
    # Another version answers: our own older copy right after an update, or the old Docker container.
    CstStop
    Start-Sleep -Milliseconds 800
    if (CstHealth $port) {
      [void](CstRemoveOld)
      Start-Sleep -Milliseconds 800
      if (CstHealth $port) { return @{ Ok = $false; Base = $base; Why = 'other' } }
    }
  }
  if (-not (CstPortFree ([int]$port))) {
    CstStop
    Start-Sleep -Milliseconds 800
    if (-not (CstPortFree ([int]$port))) { return @{ Ok = $false; Base = $base; Why = 'port' } }
  }
  $p = CstStart $port
  if (-not $p) { return @{ Ok = $false; Base = $base; Why = 'missing' } }
  $why = CstWait $port $p $waitSec
  return @{ Ok = ($why -eq ''); Base = $base; Why = $why }
}
