# Clicks through the real installer window the way a person would, and shows what each page looked like.
# Used by smoke.ps1 on the build machine; there is nobody there to look, so each page is written to the build
# notes twice: its texts and buttons, and a picture (JPEG as base64 lines that start with SHOT).
#
#   walk.ps1 -Installer dist\Constellation-Setup-x.y.z.exe -More '/STUDENTS=demo /NAME=Test /EMAIL=test@example.com'
#   -Again   on a computer that is already set up: tick "Go through every connection step again" first
#
# What it clicks: "I have it" where that is the question (the Texts page), otherwise Skip, Finish, Install, Next.
# It never types. Answers come from the installer's own parameters (see the top of constellation.iss).
# Run it with Windows PowerShell 5.1. ASCII only on purpose, like every .ps1 here.
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$More = '',
  [switch]$Again,
  [int]$TimeoutSec = 600
)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class CstCtl {
  public IntPtr H;
  public string Cls;
  public string Text;
  public bool Enabled;
  public int L, T, R, B;
}

public static class CstWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, StringBuilder l, uint flags, uint timeout, out IntPtr res);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

  static CstCtl Make(IntPtr h) {
    CstCtl c = new CstCtl();
    c.H = h;
    StringBuilder cls = new StringBuilder(256);
    GetClassName(h, cls, 256);
    c.Cls = cls.ToString();
    StringBuilder txt = new StringBuilder(8192);
    IntPtr res;
    // WM_GETTEXT with a time limit, so a busy window cannot hang this script.
    SendMessageTimeout(h, 0x000D, (IntPtr)8192, txt, 0x0002, 2000, out res);
    c.Text = txt.ToString();
    c.Enabled = IsWindowEnabled(h);
    RECT r;
    GetWindowRect(h, out r);
    c.L = r.L; c.T = r.T; c.R = r.R; c.B = r.B;
    return c;
  }
  // Visible top-level windows. An empty cls lists all of them.
  public static List<CstCtl> Top(string cls) {
    List<CstCtl> list = new List<CstCtl>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (IsWindowVisible(h)) {
        CstCtl c = Make(h);
        if (string.IsNullOrEmpty(cls) || c.Cls == cls) list.Add(c);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
  // Everything visible inside a window, top to bottom.
  public static List<CstCtl> Children(IntPtr parent) {
    List<CstCtl> list = new List<CstCtl>();
    EnumChildWindows(parent, delegate(IntPtr h, IntPtr l) {
      if (IsWindowVisible(h)) list.Add(Make(h));
      return true;
    }, IntPtr.Zero);
    list.Sort(delegate(CstCtl a, CstCtl b) { return a.T != b.T ? a.T.CompareTo(b.T) : a.L.CompareTo(b.L); });
    return list;
  }
}
'@
[void][CstWin]::SetProcessDPIAware()

$script:Shot = 0
function Say([string]$m) { Write-Host $m }
function Label([string]$t) { return (($t -replace '&', '') -replace '\s*>\s*$', '').Trim() }
function IsButton($c) { return ($c.Cls -match 'Button$') }
# A picture of one part of the screen, as lines of base64 in the build notes.
function Picture([int]$l, [int]$t, [int]$r, [int]$b, [string]$what) {
  $script:Shot++
  try {
    $w = $r - $l; $h = $b - $t
    if ($w -lt 10 -or $h -lt 10) { Say ('SHOT ' + $script:Shot + ' skipped: no size'); return }
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($l, $t, 0, 0, (New-Object System.Drawing.Size($w, $h)))
    $g.Dispose()
    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]60)
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, $codec, $ep)
    $bmp.Dispose()
    $b64 = [Convert]::ToBase64String($ms.ToArray())
    Say ('SHOT ' + $script:Shot + ' BEGIN ' + $what)
    for ($i = 0; $i -lt $b64.Length; $i += 1000) { Say ('SHOT ' + $script:Shot + ' ' + $b64.Substring($i, [Math]::Min(1000, $b64.Length - $i))) }
    Say ('SHOT ' + $script:Shot + ' END')
  } catch {
    Say ('SHOT ' + $script:Shot + ' failed: ' + $_.Exception.Message)
  }
}
function Describe($kids) {
  foreach ($k in $kids) {
    $t = ([string]$k.Text).Trim()
    if (-not $t) { continue }
    $t = $t -replace "\r?\n", ' / '
    $kind = 'text  '
    if (IsButton $k) { $kind = 'button' }
    elseif ($k.Cls -match 'Edit$') { $kind = 'box   ' }
    elseif ($k.Cls -match 'Radio|Check') { $kind = 'choice' }
    $off = ''
    if (-not $k.Enabled) { $off = '  (greyed out)' }
    Say ('     ' + $kind + '  ' + $t + $off)
  }
}
# The button a person would click on this page, or nothing while the page is busy.
function Pick($kids) {
  $buttons = @($kids | Where-Object { (IsButton $_) -and $_.Enabled })
  foreach ($want in @('I have it', 'Skip', 'Finish', 'Install', 'Next')) {
    $b = $buttons | Where-Object { (Label $_.Text) -eq $want } | Select-Object -First 1
    if ($b) { return $b }
  }
  return $null
}
function Signature($kids) { return (($kids | ForEach-Object { $_.Cls + '=' + $_.Text + '=' + $_.Enabled }) -join '|') }
function Wizard { return (@([CstWin]::Top('TWizardForm')) | Select-Object -First 1) }
function Fail([string]$why) {
  Say ('WALK FAILED: ' + $why)
  Say 'Windows on the screen right now:'
  foreach ($w in [CstWin]::Top('')) {
    if (-not $w.Text -and $w.Cls -notmatch '^(#32770|TWizardForm|TMessageForm)$') { continue }
    Say ('  [' + $w.Cls + '] ' + $w.Text)
    if ($w.Cls -match '^(#32770|TWizardForm|TMessageForm)$') { Describe ([CstWin]::Children($w.H)) }
  }
  $scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  Picture $scr.Left $scr.Top $scr.Right $scr.Bottom 'the whole screen at the failure'
  exit 1
}

$argList = @('/SP-', '/NORESTART')
if ($More) { $argList += $More }
Say ('Starting ' + $Installer + ' ' + ($argList -join ' '))
$proc = Start-Process -FilePath $Installer -ArgumentList $argList -PassThru
$t0 = Get-Date
$seen = $false
$ticked = $false
$clicks = 0
$page = 0
$quiet = Get-Date
$blocked = $null

while ($true) {
  $elapsed = ((Get-Date) - $t0).TotalSeconds
  if ($elapsed -gt $TimeoutSec) { Fail ('not finished after ' + $TimeoutSec + ' seconds') }
  if ($clicks -gt 30) { Fail 'more than 30 clicks: a page is not moving on' }
  $w = Wizard
  if (-not $w) {
    if ($seen) { break }
    if ($proc.HasExited -and $elapsed -gt 20) { Fail ('the installer left without showing its window, exit code ' + $proc.ExitCode) }
    Start-Sleep -Milliseconds 500
    continue
  }
  $seen = $true
  $kids = @([CstWin]::Children($w.H))

  if ($Again -and -not $ticked) {
    $box = $kids | Where-Object { $_.Cls -match 'Check' -and $_.Text -match 'connection step' -and $_.Enabled } | Select-Object -First 1
    if ($box) {
      [void][CstWin]::SetForegroundWindow($w.H)
      [void][CstWin]::PostMessage($box.H, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
      $ticked = $true
      Say 'Ticked: Go through every connection step again'
      Start-Sleep -Milliseconds 600
      continue
    }
  }

  # A message box in front of the installer greys the whole window out.
  if (-not $w.Enabled) {
    if (-not $blocked) { $blocked = Get-Date }
    if (((Get-Date) - $blocked).TotalSeconds -gt 15) { Fail 'a message box is in front of the installer' }
    Start-Sleep -Milliseconds 500
    continue
  }
  $blocked = $null

  $pick = Pick $kids
  if (-not $pick) {
    # Copying, starting, or a page that is busy. Say so now and then, and wait.
    if (((Get-Date) - $quiet).TotalSeconds -gt 20) {
      $quiet = Get-Date
      $head = ($kids | Where-Object { $_.Text.Trim() -and -not (IsButton $_) } | Select-Object -First 3 | ForEach-Object { $_.Text.Trim() }) -join ' / '
      Say ('  ... waiting (' + [int]$elapsed + ' s): ' + $head)
    }
    Start-Sleep -Milliseconds 500
    continue
  }

  # Let the page settle, then read it again and write it down before clicking.
  Start-Sleep -Milliseconds 500
  $w = Wizard
  if (-not $w) { continue }
  $kids = @([CstWin]::Children($w.H))
  $now = Pick $kids
  if (-not $now -or $now.H -ne $pick.H -or $now.Text -ne $pick.Text) { continue }
  $page++
  Say ''
  Say ('---- page ' + $page + ', window "' + $w.Text + '", clicking: ' + (Label $pick.Text))
  Describe $kids
  [void][CstWin]::SetForegroundWindow($w.H)
  Start-Sleep -Milliseconds 200
  Picture $w.L $w.T $w.R $w.B ('page ' + $page)
  $before = Signature $kids
  [void][CstWin]::PostMessage($pick.H, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
  $clicks++
  $quiet = Get-Date
  # Wait until the window shows something else (or is gone).
  $c0 = Get-Date
  while (((Get-Date) - $c0).TotalSeconds -lt 180) {
    Start-Sleep -Milliseconds 300
    $w2 = Wizard
    if (-not $w2) { break }
    if ((Signature @([CstWin]::Children($w2.H))) -ne $before) { break }
  }
}

Say ''
if (-not $proc.WaitForExit(60000)) { Fail 'the window closed but the installer is still running after a minute' }
Say ('WALK DONE: ' + $page + ' pages, installer exit code ' + $proc.ExitCode)
exit $proc.ExitCode
