# Builds the Windows installer: dist\Constellation-Setup-<version>.exe
# Run on Windows from the repository root (CI does this on windows-latest):
#     ./build/windows/build.ps1 -Version 0.9.0
# Needs Node.js with npm (to fetch the dependencies named in package-lock.json) and Inno Setup 6 (ISCC.exe).
#
# What goes into the installer:
#   runtime\constellation.exe   the official Node.js for Windows x64, downloaded from nodejs.org and checked
#                               against the SHA-256 below, under the name Constellation (easy to spot in Task Manager)
#   app\                        server\, panels\, public\, the example config and the production node_modules
#   tools\                      setup-engine.ps1 (behind the installer's pages), start.ps1 (the icon), server.ps1, the icon file
# ASCII only on purpose, like every .ps1 here.
param(
  [Parameter(Mandatory = $true)][string]$Version,
  # The same Node.js release the Docker image was pinned to. To move to a newer one, change both values:
  # the SHA-256 of win-x64/node.exe is listed in https://nodejs.org/dist/v<version>/SHASUMS256.txt
  [string]$NodeVersion = '24.22.3',
  [string]$NodeSha256 = '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root  = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Dist  = Join-Path $Root 'dist'
$Stage = Join-Path ([IO.Path]::GetTempPath()) 'constellation-stage'
$Cache = Join-Path ([IO.Path]::GetTempPath()) 'constellation-build-cache'

function Step([string]$m) { Write-Host ('== ' + $m) }

if ($Version -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$') { throw "Version should look like 0.9.0 or 0.9.0-ci.12, not '$Version'" }
$NumVersion = ($Version -split '-')[0]

Step 'Clean'
foreach ($d in @($Stage)) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
foreach ($d in @($Stage, (Join-Path $Stage 'app'), (Join-Path $Stage 'app\config'), (Join-Path $Stage 'runtime'), (Join-Path $Stage 'tools'), $Dist, $Cache)) {
  New-Item -ItemType Directory -Force $d | Out-Null
}

Step "Node.js $NodeVersion for Windows x64"
$node = Join-Path $Cache "node-$NodeVersion.exe"
if (-not (Test-Path -LiteralPath $node) -or (Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash.ToLower() -ne $NodeSha256) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest "https://nodejs.org/dist/v$NodeVersion/win-x64/node.exe" -OutFile $node -UseBasicParsing
}
$got = (Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash.ToLower()
if ($got -ne $NodeSha256) { Remove-Item -LiteralPath $node -Force; throw "node.exe does not match the pinned SHA-256 (got $got). Not building." }
Copy-Item -LiteralPath $node -Destination (Join-Path $Stage 'runtime\constellation.exe')

Step 'App files'
foreach ($dir in @('server', 'panels', 'public')) { Copy-Item -LiteralPath (Join-Path $Root $dir) -Destination (Join-Path $Stage 'app') -Recurse }
foreach ($f in @('package.json', 'package-lock.json')) { Copy-Item -LiteralPath (Join-Path $Root $f) -Destination (Join-Path $Stage 'app') }
Copy-Item -LiteralPath (Join-Path $Root 'config\config.example.yaml') -Destination (Join-Path $Stage 'app\config')
foreach ($f in @('setup-engine.ps1', 'start.ps1', 'server.ps1', 'constellation.ico')) { Copy-Item -LiteralPath (Join-Path $Root "tools\$f") -Destination (Join-Path $Stage 'tools') }
foreach ($f in @('README.md', 'TEAM-SETUP.md', 'SETUP-GOOGLE.md', 'LICENSE')) {
  if (Test-Path -LiteralPath (Join-Path $Root $f)) { Copy-Item -LiteralPath (Join-Path $Root $f) -Destination $Stage }
}

Step 'Dependencies (exact versions from package-lock.json, no install scripts)'
Push-Location (Join-Path $Stage 'app')
try {
  & npm ci --omit=dev --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed ($LASTEXITCODE)" }
} finally { Pop-Location }
# Nothing native may slip in: the app has to run on any Windows x64 PC without build tools.
$native = @(Get-ChildItem -LiteralPath (Join-Path $Stage 'app\node_modules') -Recurse -File -Filter *.node)
if ($native.Count) { throw ('Native modules found, which this installer does not handle: ' + (($native | ForEach-Object { $_.Name }) -join ', ')) }
# Files only developers read. Leaving them out makes the install about a third smaller and faster.
$before = @(Get-ChildItem -LiteralPath (Join-Path $Stage 'app\node_modules') -Recurse -File).Count
Get-ChildItem -LiteralPath (Join-Path $Stage 'app\node_modules') -Recurse -File |
  Where-Object { $_.Name -match '\.(map|d\.ts|d\.mts|d\.cts|tsbuildinfo)$' } | Remove-Item -Force
$after = @(Get-ChildItem -LiteralPath (Join-Path $Stage 'app\node_modules') -Recurse -File).Count
Write-Host "node_modules: $before files, $after after leaving out source maps and type files"

Step 'The bundled runtime starts the app'
# A quick check on the build machine itself, with practice students, before anything is packaged.
$try = Join-Path ([IO.Path]::GetTempPath()) 'constellation-build-try'
if (Test-Path -LiteralPath $try) { Remove-Item -LiteralPath $try -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $try 'data') | Out-Null
$cfg = [IO.File]::ReadAllText((Join-Path $Stage 'app\config\config.example.yaml'))
$cfg = [regex]::Replace($cfg, '(?m)^    org: .*$', '    org: demo')
[IO.File]::WriteAllText((Join-Path $try 'config.yaml'), $cfg, (New-Object System.Text.UTF8Encoding($false)))
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = (Join-Path $Stage 'runtime\constellation.exe')
$psi.Arguments = 'server/index.js'
$psi.WorkingDirectory = (Join-Path $Stage 'app')
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.RedirectStandardError = $true
$psi.EnvironmentVariables['PORT'] = '8097'
$psi.EnvironmentVariables['CONFIG_FILE'] = (Join-Path $try 'config.yaml')
$psi.EnvironmentVariables['DATA_DIR'] = (Join-Path $try 'data')
$psi.EnvironmentVariables['SECRETS_DIR'] = (Join-Path $try 'secrets')
$psi.EnvironmentVariables['LOG_FILE'] = (Join-Path $try 'server.log')
$p = [System.Diagnostics.Process]::Start($psi)
$up = $null
try {
  for ($i = 0; $i -lt 40 -and -not $up; $i++) {
    Start-Sleep -Milliseconds 500
    try { $up = Invoke-RestMethod 'http://127.0.0.1:8097/api/health' -TimeoutSec 3 } catch { }
    if ($p.HasExited) { break }
  }
} finally { if (-not $p.HasExited) { $p.Kill() } }
if (-not $up -or -not $up.ok) {
  try { $errText = $p.StandardError.ReadToEnd(); if ($errText) { Write-Host $errText } } catch { }
  if (Test-Path -LiteralPath (Join-Path $try 'server.log')) { Get-Content -LiteralPath (Join-Path $try 'server.log') | Write-Host }
  throw 'The staged app did not answer on http://127.0.0.1:8097/api/health'
}
Write-Host ("Answered: version " + $up.version + ", panels " + ($up.panels -join ', '))

Step 'Inno Setup'
$iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $iscc) { $c = Get-Command ISCC.exe -ErrorAction SilentlyContinue; if ($c) { $iscc = $c.Source } }
if (-not $iscc) { throw 'Inno Setup 6 (ISCC.exe) was not found. Install it from https://jrsoftware.org/isdl.php or with: choco install innosetup -y' }
& $iscc /Qp "/DAppVersion=$Version" "/DNumVersion=$NumVersion" "/DStage=$Stage" "/DOutDir=$Dist" (Join-Path $PSScriptRoot 'constellation.iss')
if ($LASTEXITCODE -ne 0) { throw "ISCC failed ($LASTEXITCODE)" }

$out = Join-Path $Dist "Constellation-Setup-$Version.exe"
if (-not (Test-Path -LiteralPath $out)) { throw "Expected $out" }
Write-Host ('Built ' + $out + ' (' + [math]::Round((Get-Item -LiteralPath $out).Length / 1MB, 1) + ' MB)')
