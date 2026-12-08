# The work behind the installer's setup pages (Constellation-Setup-x.y.z.exe, see build\windows\constellation.iss).
# The installer shows the pages and the buttons; each button or page change runs this script once, hidden, with
# one -Action, and reads the reply from the small file named by -Out. Nothing here shows a window of its own.
#
#   -Action status       what is already set up on this computer
#   -Action apply        write your settings (from -Answers), start Constellation, load the team file or report link
#   -Action sf-status    is the Salesforce sign-in tool there, and who is signed in
#   -Action sf-install   download Salesforce's own installer for that tool, check its signature, open it
#   -Action sf-login     open Salesforce's sign-in page and wait until you finish (or -CancelFile appears)
#   -Action students     read your student report once and match its columns
#   -Action flags        remember that calls (-Vonage 1) and texts (-Text 1) are set up
#   -Action cal-status   is Google Calendar connected
#   -Action cal-client   take the Google OAuth client JSON file (-File)
#   -Action cal-connect  open Google's sign-in page and wait until you finish (or -CancelFile appears)
#
# The reply file is a tiny INI file: [r] ok=1 or 0, msg=..., plus a few values per action.
# Your own files stay in C:\Users\<you>\Constellation. See tools\server.ps1.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-ASCII in files without a BOM.
param(
  [Parameter(Mandatory = $true)][string]$Action,
  [string]$Out = '',
  [string]$Answers = '',
  [string]$CancelFile = '',
  [string]$File = '',
  [string]$Vonage = '',
  [string]$Text = ''
)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'server.ps1')
$Utf8 = New-Object System.Text.UTF8Encoding($false)
$LogFile = Join-Path $env:TEMP 'constellation-setup.log'
$DefaultUrl = 'https://login.salesforce.com'
$Alias = 'work-org'
$CfgFile = Join-Path $CstData 'config\config.yaml'
$script:Base = CstBase (CstPort)
$script:R = [ordered]@{ ok = '0'; msg = '' }

function Log([string]$m) { try { Add-Content -Path $LogFile -Value ((Get-Date).ToString('HH:mm:ss') + '  ' + $m) -Encoding UTF8 } catch { } }
function ReadText([string]$p) { return [IO.File]::ReadAllText($p, $Utf8) }
function WriteText([string]$p, [string]$t) { [IO.File]::WriteAllText($p, $t, $Utf8) }
function Set-R([string]$k, $v) { $script:R[$k] = [string]$v }
function Flag($v) { if ($v) { return '1' } else { return '0' } }
# Writes the reply and leaves. One line per value; the installer reads it with the Windows INI functions.
function Reply([bool]$ok, [string]$msg = '') {
  $script:R['ok'] = (Flag $ok)
  if ($msg) { $script:R['msg'] = $msg }
  $lines = @('[r]')
  foreach ($k in $script:R.Keys) {
    $v = ([string]$script:R[$k]) -replace "[`r`n]+", ' '
    $lines += ($k + '=' + $v)
  }
  if ($Out) { try { [IO.File]::WriteAllText($Out, ($lines -join "`r`n") + "`r`n", [Text.Encoding]::Unicode) } catch { Log ('reply: ' + $_.Exception.Message) } }
  Log ('reply ' + $Action + ': ok=' + $script:R['ok'] + ' ' + $script:R['msg'])
  if ($ok) { exit 0 } else { exit 1 }
}
function Cancelled { return ($CancelFile -and (Test-Path -LiteralPath $CancelFile)) }

# Runs a command line without a console window. Returns @{ Code; Out }. Stops early when the installer asks (-CancelFile).
function RunTool([string]$command, [int]$timeoutSec = 0, [switch]$StdoutOnly) {
  $tmp = [IO.Path]::GetTempFileName()
  $redir = ' 2>&1'
  if ($StdoutOnly) { $redir = ' 2>nul' }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $env:ComSpec
  $psi.Arguments = '/d /s /c "' + $command + ' > "' + $tmp + '"' + $redir + '"'
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  Log ('run: ' + $command)
  $code = -1
  try {
    $p = [System.Diagnostics.Process]::Start($psi)
    $t0 = Get-Date
    while (-not $p.HasExited) {
      Start-Sleep -Milliseconds 150
      $late = ($timeoutSec -gt 0 -and ((Get-Date) - $t0).TotalSeconds -gt $timeoutSec)
      if ((Cancelled) -or $late) {
        try { & taskkill /PID $p.Id /T /F *> $null } catch { }
        break
      }
    }
    if ($p.HasExited) { $code = $p.ExitCode }
  } catch {
    Log ('run failed: ' + $_.Exception.Message)
  }
  $text = ''
  try { $text = [IO.File]::ReadAllText($tmp) } catch { }
  try { Remove-Item $tmp -Force -ErrorAction SilentlyContinue } catch { }
  Log ('exit ' + $code)
  return @{ Code = $code; Out = $text }
}
function LastLines([string]$t, [int]$n) {
  $lines = @(($t -split "`r?`n") | Where-Object { $_.Trim() })
  if ($lines.Count -gt $n) { $lines = $lines[($lines.Count - $n)..($lines.Count - 1)] }
  return ($lines -join ' ')
}

# -- Salesforce sign-in tool ------------------------------------------
# A tool installed a moment ago isn't on this process's PATH yet: reload PATH, then look in the usual folders.
function FindSf {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  if (Get-Command sf -ErrorAction SilentlyContinue) { return $true }
  $dirs = @("$env:ProgramFiles\sf\bin", "${env:ProgramFiles(x86)}\sf\bin", "$env:LOCALAPPDATA\sf\bin", "$env:LOCALAPPDATA\Programs\sf\bin", "$env:APPDATA\npm")
  foreach ($d in $dirs) {
    if ($d -and (Test-Path (Join-Path $d 'sf.cmd'))) { $env:Path = "$d;$env:Path"; return $true }
  }
  return $false
}
# The sign-in name Constellation uses: from your settings, otherwise the standard one.
function OrgName {
  $org = ''
  if (Test-Path -LiteralPath $CfgFile) {
    $org = [regex]::Match((ReadText $CfgFile), '(?m)^    org: *(\S+)').Groups[1].Value
    $sj = Join-Path $CstData 'data\settings.json'
    if (Test-Path -LiteralPath $sj) {
      try { $o = (ReadText $sj | ConvertFrom-Json).config.panels.salesforce.org; if ($o) { $org = [string]$o } } catch { }
    }
  }
  if (-not $org) { $org = $Alias }
  return $org
}
# The username signed in under that name, or '' if there is none.
function SfLogin([string]$org) {
  $r = RunTool 'sf org list --json' 120 -StdoutOnly
  $j = $null
  try { $j = $r.Out | ConvertFrom-Json } catch { }
  if ($j -and $j.result) {
    foreach ($prop in $j.result.PSObject.Properties) {
      foreach ($o in @($prop.Value)) {
        if ($o -and ($o.PSObject.Properties.Name -contains 'alias') -and $o.alias -eq $org) { return [string]$o.username }
      }
    }
  }
  if ($r.Out -match ('"alias":\s*"' + [regex]::Escape($org) + '"')) { return $org }
  return ''
}
# The Salesforce address to sign in at: from your settings (also what Settings saved later), else the standard one.
function LoginUrl([string]$org) {
  $u = ''
  # The running app knows best: it also counts a teammate's setup file and what Settings saved.
  $st = Api 'Get' '/api/settings' $null 10
  if ($st.Ok -and $st.Data.salesforce -and $st.Data.salesforce.loginUrl) { $u = ([string]$st.Data.salesforce.loginUrl).TrimEnd('/') }
  if (-not $u -and (Test-Path -LiteralPath $CfgFile)) {
    $text = ReadText $CfgFile
    $block = [regex]::Match($text, '(?m)^      ' + [regex]::Escape($org) + ':[^\n]*\n((?:^        .*\n?)*)').Groups[1].Value
    $u = [regex]::Match($block, 'loginUrl:\s*"?([^"\r\n]+)').Groups[1].Value.Trim()
  }
  if ($u -notmatch '^https://[A-Za-z0-9.-]+$') { $u = '' }
  return $u
}

# -- talking to Constellation once it is running ----------------------
# Returns @{ Ok; Data; Error }. Error is the app's own message when it sent one.
function Api([string]$method, [string]$path, $body = $null, [int]$timeout = 30) {
  $res = @{ Ok = $false; Data = $null; Error = '' }
  try {
    $a = @{ Method = $method; Uri = ($script:Base + $path); Headers = @{ 'X-Dashboard' = '1' }; TimeoutSec = $timeout; UseBasicParsing = $true }
    if ($null -ne $body) {
      $a.ContentType = 'application/json'
      if ($body -is [byte[]]) { $a.Body = $body } else { $a.Body = $Utf8.GetBytes(($body | ConvertTo-Json -Depth 8)) }
    }
    $res.Data = Invoke-RestMethod @a
    $res.Ok = $true
  } catch {
    $msg = $_.Exception.Message
    try {
      if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $j = $_.ErrorDetails.Message | ConvertFrom-Json; if ($j.error) { $msg = [string]$j.error } }
    } catch { }
    $res.Error = $msg
    Log ('api ' + $method + ' ' + $path + ': ' + $msg)
  }
  return $res
}

# -- your answers from the installer's first pages --------------------
# A small text file written by the installer (UTF-8): [a] Name, Email, Mode (team, own, demo), TeamFile, Report, LoginUrl.
function ReadAnswers {
  $a = @{ Name = ''; Email = ''; Mode = ''; TeamFile = ''; Report = ''; LoginUrl = '' }
  if ($Answers -and (Test-Path -LiteralPath $Answers)) {
    $bytes = [IO.File]::ReadAllBytes($Answers)
    $text = ''
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { $text = [Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2) }
    else { $text = [Text.Encoding]::UTF8.GetString($bytes) }
    $text = $text.TrimStart([char]0xFEFF)
    foreach ($line in ($text -split "`r?`n")) {
      $m = [regex]::Match($line, '^\s*(\w+)\s*=(.*)$')
      if ($m.Success -and $a.ContainsKey($m.Groups[1].Value)) { $a[$m.Groups[1].Value] = $m.Groups[2].Value.Trim() }
    }
  }
  return $a
}
function ReadTeamFile([string]$path) {
  try {
    $j = [IO.File]::ReadAllText($path) | ConvertFrom-Json
    if ($j.constellationSetup -ne 1) { return $null }
    return $j
  } catch { return $null }
}

# -- actions ----------------------------------------------------------
function DoStatus {
  $existing = Test-Path -LiteralPath $CfgFile
  Set-R 'existing' (Flag $existing)
  Set-R 'org' (OrgName)
  Set-R 'version' (CstVersion)
  $vo = $false; $tx = $false; $calOn = $true; $calConnected = $false
  $sj = Join-Path $CstData 'data\settings.json'
  if (Test-Path -LiteralPath $sj) {
    try {
      $su = (ReadText $sj | ConvertFrom-Json).setup
      if ($su -and $su.vonage) { $vo = $true }
      if ($su -and $su.text) { $tx = $true }
    } catch { }
  }
  if (Test-Path -LiteralPath (Join-Path $CstData 'data\calendar\token.json')) { $calConnected = $true }
  $running = [bool](CstHealth (CstPort))
  if ($running) {
    $pn = Api 'Get' '/api/panels'
    if ($pn.Ok) { $calOn = (@($pn.Data.panels | Where-Object { $_.id -eq 'calendar' }).Count -gt 0) }
    if ($calOn) {
      $cs = Api 'Get' '/api/calendar/status'
      if ($cs.Ok) { $calConnected = [bool]$cs.Data.connected; Set-R 'calDemo' (Flag $cs.Data.demo) }
    }
  }
  Set-R 'vonage' (Flag $vo)
  Set-R 'text' (Flag $tx)
  Set-R 'calOn' (Flag $calOn)
  Set-R 'calConnected' (Flag $calConnected)
  Set-R 'running' (Flag $running)
  Set-R 'base' $script:Base
  Reply $true
}

function DoApply {
  $a = ReadAnswers
  $existing = Test-Path -LiteralPath $CfgFile
  if (-not (Test-Path -LiteralPath $CstExe) -or -not (Test-Path -LiteralPath (Join-Path $CstApp 'app\server\index.js'))) {
    Reply $false 'Constellation is not completely installed. Run the Constellation installer again.'
  }
  foreach ($d in @($CstData, "$CstData\config", "$CstData\data", "$CstData\secrets")) { New-Item -ItemType Directory -Force $d | Out-Null }
  CstStop
  $hasDocker = [bool](Get-Command docker -ErrorAction SilentlyContinue)
  # Coming from the Docker version (0.8 and older): its container goes away and its program files move into
  # old-docker-version\. Your settings, history and sign-ins in config\, data\ and secrets\ stay where they are.
  if (Test-Path -LiteralPath "$CstData\compose.yaml") {
    if ($hasDocker) { [void](RunTool 'docker rm -f constellation' 30) }
    $oldDir = Join-Path $CstData 'old-docker-version'
    New-Item -ItemType Directory -Force $oldDir | Out-Null
    foreach ($n in @('server', 'panels', 'public', 'tools', 'compose.yaml', 'Dockerfile', '.dockerignore', 'entrypoint.sh', 'package.json', 'package-lock.json', 'README.md', 'SETUP-GOOGLE.md', 'TEAM-SETUP.md', 'Install Constellation.cmd')) {
      $from = Join-Path $CstData $n
      if (-not (Test-Path -LiteralPath $from)) { continue }
      try {
        $to = Join-Path $oldDir $n
        if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
        Move-Item -LiteralPath $from -Destination $to -Force
      } catch { Log ('could not move ' + $n + ': ' + $_.Exception.Message) }
    }
    Log 'moved the Docker version''s program files to old-docker-version'
  }

  # Settings. A first install writes config.yaml from your answers; an update keeps yours.
  $org = $Alias
  if (-not $existing) {
    if ($a.Mode -ne 'team' -and $a.Mode -ne 'own' -and $a.Mode -ne 'demo') { Reply $false 'Setup has no answers yet for this computer. Run the Constellation installer and follow its pages.' }
    if ($a.Mode -eq 'demo') { $org = 'demo' }
    $name = $a.Name.Replace('"', "'")
    $mail = $a.Email.Replace('"', '')
    $text = ReadText (Join-Path $CstApp 'app\config\config.example.yaml')
    $text = [regex]::Replace($text, '(?m)^    org: .*$', ('    org: ' + $org))
    # '$' is special in a regex replacement, so double it.
    $text = [regex]::Replace($text, '(?m)^    myName: .*$', ('    myName: "' + $name.Replace('$', '$$') + '"'))
    $text = [regex]::Replace($text, '(?m)^    myEmail: .*$', ('    myEmail: "' + $mail.Replace('$', '$$') + '"'))
    # Your own report: start without the example report, so Outreach opens blank with "Add a report" until you add yours.
    if ($a.Mode -eq 'own') { $text = [regex]::Replace($text, '(?ms)(^      work-org:.*?^        reportId: )"[^"]*"', '$1""') }
    WriteText $CfgFile $text
    Log ('settings written, students: ' + $a.Mode)
  } else {
    $org = OrgName
    $text = ReadText $CfgFile
    if ($text -notmatch '(?m)^  calendar:') {
      $text = $text.TrimEnd() + "`r`n`r`n  # Google Calendar (read-only). demo: true shows fake events.`r`n  calendar:`r`n    enabled: true`r`n    demo: false`r`n    calendarId: primary`r`n    daysAhead: 7`r`n"
      WriteText $CfgFile $text
    }
    if ($text -notmatch '(?m)^  docs:') {
      $text = $text.TrimEnd() + "`r`n`r`n  # Docs: your own files kept inside Constellation (data\docs).`r`n  docs:`r`n    enabled: true`r`n    maxUploadMb: 50`r`n"
      WriteText $CfgFile $text
    }
  }

  # Start it and wait for it to answer.
  $port = CstPort
  if (-not (CstPortFree ([int]$port))) {
    # Something else on this computer has that address. The old Docker version is the usual one.
    if ($hasDocker) { [void](RunTool 'docker rm -f constellation' 30); Start-Sleep -Milliseconds 800 }
    if (-not (CstPortFree ([int]$port))) {
      $free = CstFreePort '8080'
      if (-not $free) { Reply $false 'No free address was found on this computer for Constellation. Restart the computer and run the installer again.' }
      Log ('port ' + $port + ' is taken, using ' + $free)
      CstSetPort $free; $port = $free
    }
  }
  $why = 'slow'
  $try = 0
  while ($true) {
    $try++
    $p = CstStart $port
    if (-not $p) { Reply $false 'Constellation could not be started. Run the Constellation installer again.' }
    $why = CstWait $port $p 60
    if (-not $why) { break }
    Log ('not answering on port ' + $port + ' (' + $why + ')')
    # It left right away: this computer does not allow that address after all. Try once on another one.
    $free = ''
    if ($try -eq 1 -and $p.HasExited) { $free = CstFreePort '8080' }
    if ($free -and $free -ne $port) { CstSetPort $free; $port = $free } else { break }
  }
  if ($why) { CstStop; Reply $false ('Constellation was installed but did not start. Its own notes are in ' + $CstLog) }
  $script:Base = CstBase $port
  Log ('running at ' + $script:Base)
  Set-R 'base' $script:Base
  Set-R 'moved' (Flag ($port -ne '80'))
  Set-R 'org' $org
  Set-R 'existing' (Flag $existing)

  # Your students: the teammate's setup file, or your own report link.
  $warn = ''
  if (-not $existing -and $a.Mode -eq 'team') {
    if ($a.TeamFile -and (Test-Path -LiteralPath $a.TeamFile) -and (ReadTeamFile $a.TeamFile)) {
      $x = Api 'Post' '/api/settings/import' ($Utf8.GetBytes([IO.File]::ReadAllText($a.TeamFile)))
      if (-not $x.Ok) { $warn = 'The team setup file could not be loaded. You can load it in Settings, last card.' }
    } else { $warn = 'The team setup file was not found. You can load it in Settings, last card.' }
  }
  if (-not $existing -and $a.Mode -eq 'own') {
    $url = $a.LoginUrl.TrimEnd('/')
    if ($url -notmatch '^https://[A-Za-z0-9.-]+\.salesforce\.com$') { $url = $DefaultUrl }
    $sf = @{ org = $Alias; linkField = 'WhatId'; loginUrl = $url }
    if ($a.Report) { $sf.report = $a.Report }
    $x = Api 'Put' '/api/settings/config' @{ salesforce = $sf }
    if (-not $x.Ok) { $warn = 'Your report link could not be saved. You can paste it in Settings, Report links.' }
  }
  Set-R 'warn' $warn
  Reply $true
}

function DoSfStatus {
  $org = OrgName
  Set-R 'org' $org
  if ($org -eq 'demo') { Set-R 'found' '1'; Set-R 'user' ''; Reply $true }
  if (-not (FindSf)) { Set-R 'found' '0'; Set-R 'user' ''; Reply $true }
  Set-R 'found' '1'
  Set-R 'user' (SfLogin $org)
  Reply $true
}

function DoSfInstall {
  $exe = Join-Path $env:TEMP 'sf-x64.exe'
  $url = 'https://developer.salesforce.com/media/salesforce-cli/sf/channels/stable/sf-x64.exe'
  try { Remove-Item $exe -Force -ErrorAction SilentlyContinue } catch { }
  $got = $false
  if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    $r = RunTool ('curl.exe -L -f -s -o "' + $exe + '" ' + $url) 900
    $got = ($r.Code -eq 0 -and (Test-Path $exe))
  }
  if (-not $got -and -not (Cancelled)) {
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest $url -OutFile $exe -UseBasicParsing
      $got = (Test-Path $exe)
    } catch { Log ('sf download: ' + $_.Exception.Message) }
  }
  if (Cancelled) { Reply $false 'Stopped.' }
  if (-not $got) {
    try { Start-Process 'https://developer.salesforce.com/tools/salesforcecli' } catch { }
    Reply $false 'The download did not work from here. A Salesforce page opened in your browser: download "Windows x64", run it with the default choices, then click Check again.'
  }
  $sig = Get-AuthenticodeSignature $exe
  if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Salesforce') {
    try { Remove-Item $exe -Force } catch { }
    Reply $false 'The downloaded file is not signed by Salesforce, so it was deleted and not run. Try again on a different network, or ask IT.'
  }
  Log 'sf installer is signed by Salesforce; opening it'
  $p = $null
  try { $p = Start-Process -FilePath $exe -PassThru } catch { Log $_.Exception.Message }
  while ($p -and -not $p.HasExited -and -not (Cancelled)) { Start-Sleep -Milliseconds 300 }
  if (FindSf) { Set-R 'found' '1'; Reply $true }
  Set-R 'found' '0'
  Reply $false 'The Salesforce tool is not there yet. If you finished its installer, click Check again in a moment.'
}

function DoSfLogin {
  $org = OrgName
  if (-not (FindSf)) { Reply $false 'The Salesforce tool is missing. Install it first.' }
  $url = LoginUrl $org
  $cmd = 'sf org login web --alias ' + $org
  if ($url) { $cmd += ' --instance-url ' + $url }
  $r = RunTool $cmd 900
  if (Cancelled) { Set-R 'user' ''; Reply $false 'Stopped.' }
  $user = SfLogin $org
  Set-R 'user' $user
  if ($user) { Reply $true }
  Reply $false ('The sign-in did not finish. Click the button to try again. ' + (LastLines $r.Out 2))
}

# Reads the student report once and matches its columns (name, phone, email), so there is nothing to map by hand.
function DoStudents {
  $org = OrgName
  if ($org -eq 'demo') { Set-R 'demo' '1'; Reply $true }
  # A sign-in made after Constellation started: have it look again before it reads the report.
  [void](Api 'Post' '/api/salesforce/logins/refresh' $null 20)
  $x = Api 'Post' '/api/salesforce/auto-fields' $null 120
  if (-not $x.Ok) { Reply $false $x.Error }
  Set-R 'report' $x.Data.report
  Set-R 'rows' $x.Data.rows
  Set-R 'name' (Flag $x.Data.name)
  Set-R 'phone' (Flag $x.Data.phone)
  Set-R 'email' (Flag $x.Data.email)
  Reply $true
}

function DoFlags {
  $st = Api 'Get' '/api/settings'
  $vo = $false; $tx = $false
  if ($st.Ok -and $st.Data.setup) { $vo = [bool]$st.Data.setup.vonage; $tx = [bool]$st.Data.setup.text }
  if ($Vonage -eq '1') { $vo = $true }
  if ($Text -eq '1') { $tx = $true }
  $x = Api 'Put' '/api/settings/layout' @{ setup = @{ vonage = $vo; text = $tx; guided = $true } }
  Set-R 'vonage' (Flag $vo)
  Set-R 'text' (Flag $tx)
  if ($x.Ok) { Reply $true } else { Reply $false $x.Error }
}

function CalStatus {
  $cs = Api 'Get' '/api/calendar/status' $null 10
  if (-not $cs.Ok) { return $null }
  Set-R 'connected' (Flag $cs.Data.connected)
  Set-R 'demo' (Flag $cs.Data.demo)
  Set-R 'configured' (Flag $cs.Data.configured)
  $who = ''
  if ($cs.Data.account) { $who = [string]$cs.Data.account }
  Set-R 'account' $who
  return $cs.Data
}
function DoCalStatus {
  $d = CalStatus
  if ($null -eq $d) { Reply $false 'The calendar could not be checked. Click Skip for now and set it up later in Settings.' }
  Reply $true
}
function DoCalClient {
  if (-not $File -or -not (Test-Path -LiteralPath $File)) { Reply $false 'That file could not be read.' }
  $text = ''
  try { $text = [IO.File]::ReadAllText($File) } catch { Reply $false 'That file could not be read.' }
  $j = $null
  try { $j = $text | ConvertFrom-Json } catch { }
  if (-not $j) { Reply $false 'That is not a JSON file from Google. It is usually called client_secret_....json or google-oauth-client.json.' }
  $x = Api 'Post' '/api/calendar/client' ($Utf8.GetBytes($text))
  if (-not $x.Ok) { Reply $false $x.Error }
  [void](CalStatus)
  Reply $true
}
function DoCalConnect {
  $x = Api 'Get' '/api/calendar/auth/start?return=installer'
  if (-not $x.Ok -or -not $x.Data.url) { Reply $false ('Could not start the Google sign-in: ' + $x.Error) }
  $url = [string]$x.Data.url
  if ($url -notmatch '^https://accounts\.google\.com/') { Reply $false 'Could not start the Google sign-in.' }
  try { Start-Process $url } catch { Reply $false ('The browser could not be opened: ' + $_.Exception.Message) }
  $t0 = Get-Date
  $ok = $false
  while (-not (Cancelled) -and ((Get-Date) - $t0).TotalSeconds -lt 420) {
    Start-Sleep -Milliseconds 1500
    $cs = Api 'Get' '/api/calendar/status' $null 8
    if ($cs.Ok -and $cs.Data.connected) { $ok = $true; break }
  }
  [void](CalStatus)
  if ($ok) { Reply $true }
  if (Cancelled) { Reply $false 'Stopped.' }
  Reply $false 'The Google sign-in did not finish. Click Connect to try again, or Skip for now.'
}

Log ('engine: ' + $Action)
try {
  switch ($Action) {
    'status'      { DoStatus }
    'apply'       { DoApply }
    'sf-status'   { DoSfStatus }
    'sf-install'  { DoSfInstall }
    'sf-login'    { DoSfLogin }
    'students'    { DoStudents }
    'flags'       { DoFlags }
    'cal-status'  { DoCalStatus }
    'cal-client'  { DoCalClient }
    'cal-connect' { DoCalConnect }
    default       { Reply $false ('Unknown action: ' + $Action) }
  }
} catch {
  Log ('engine failed: ' + $_.Exception.Message + ' ' + $_.ScriptStackTrace)
  Reply $false ('Something unexpected happened: ' + $_.Exception.Message)
}
Reply $false 'Nothing was done.'
