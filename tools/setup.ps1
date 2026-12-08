# Constellation setup wizard for Windows (Windows PowerShell 5.1 or PowerShell 7).
# Opened by the installer (Constellation-Setup-x.y.z.exe) when it has copied the program, and later from the
# Start menu ("Constellation setup"). One small step per page; safe to run again.
# Everything is set up here: your name, students, Salesforce sign-in, starting Constellation, then calls (Vonage),
# texts (Text Request) and Google Calendar. Each of those three can be skipped and done later in Settings.
# The program is in $CstApp (AppData\Local\Programs\Constellation). Your own files stay in
# C:\Users\<you>\Constellation: config\config.yaml, .env, data\ and secrets\. See tools\server.ps1.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-ASCII in files without a BOM.
# Exit codes: 0 = finished or closed by you, 1 = stopped unexpectedly, 3 = the window could not open.
#   -SelfTest   used by the automated build check: walks every page with practice students, then closes.
param([switch]$SelfTest)

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'server.ps1')
$Dest = $CstData
$Utf8 = New-Object System.Text.UTF8Encoding($false)
$LogFile = Join-Path $env:TEMP 'constellation-setup.log'
$DefaultUrl = 'https://login.salesforce.com'
$Alias = 'work-org'

function Log([string]$m) { try { Add-Content -Path $LogFile -Value ((Get-Date).ToString('HH:mm:ss') + '  ' + $m) -Encoding UTF8 } catch { } }
function ReadText([string]$p) { return [IO.File]::ReadAllText($p, $Utf8) }
function WriteText([string]$p, [string]$t) { [IO.File]::WriteAllText($p, $t, $Utf8) }

try {
  Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml -ErrorAction Stop
} catch {
  # No window toolkit on this computer (very rare). Say so in a plain box, since this runs without a console.
  try { [void](New-Object -ComObject WScript.Shell).Popup('The Constellation setup window could not open on this computer. Ask whoever helps you with Constellation.', 0, 'Constellation setup', 48) } catch { }
  exit 3
}
try { Set-Content -Path $LogFile -Value ('Constellation setup ' + (Get-Date).ToString('s')) -Encoding UTF8 } catch { }

$Xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Set up Constellation" Width="880" Height="640" MinWidth="780" MinHeight="580"
        WindowStartupLocation="CenterScreen" Background="#070B14" Foreground="#E8EEF8"
        FontFamily="Segoe UI" FontSize="15">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Foreground" Value="#E8EEF8"/>
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="BorderBrush" Value="#66FFFFFF"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="18,9"/>
      <Setter Property="FontSize" Value="15"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="HorizontalAlignment" Value="Left"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="4" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="BorderBrush" Value="#FFFFFF"/>
              </Trigger>
              <Trigger Property="IsKeyboardFocused" Value="True">
                <Setter TargetName="Bd" Property="BorderBrush" Value="#FFFFFF"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter Property="Opacity" Value="0.4"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="TextBox">
      <Setter Property="Foreground" Value="#E8EEF8"/>
      <Setter Property="Background" Value="#0D1422"/>
      <Setter Property="BorderBrush" Value="#66FFFFFF"/>
      <Setter Property="CaretBrush" Value="#FFFFFF"/>
      <Setter Property="Padding" Value="8,7"/>
      <Setter Property="FontSize" Value="15"/>
      <Setter Property="Margin" Value="0,6,0,0"/>
    </Style>
    <Style TargetType="RadioButton">
      <Setter Property="Foreground" Value="#E8EEF8"/>
      <Setter Property="FontSize" Value="15"/>
      <Setter Property="Margin" Value="0,14,0,0"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
    </Style>
    <Style TargetType="CheckBox">
      <Setter Property="Foreground" Value="#E8EEF8"/>
      <Setter Property="FontSize" Value="15"/>
      <Setter Property="Margin" Value="0,18,0,0"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
    </Style>
    <Style x:Key="H1" TargetType="TextBlock">
      <Setter Property="FontSize" Value="26"/>
      <Setter Property="Foreground" Value="#FFFFFF"/>
      <Setter Property="Margin" Value="0,0,0,10"/>
      <Setter Property="TextWrapping" Value="Wrap"/>
    </Style>
    <Style x:Key="P" TargetType="TextBlock">
      <Setter Property="TextWrapping" Value="Wrap"/>
      <Setter Property="Margin" Value="0,8,0,0"/>
      <Setter Property="LineHeight" Value="22"/>
    </Style>
    <Style x:Key="Hint" TargetType="TextBlock">
      <Setter Property="TextWrapping" Value="Wrap"/>
      <Setter Property="Foreground" Value="#93A4BF"/>
      <Setter Property="FontSize" Value="13"/>
      <Setter Property="Margin" Value="0,5,0,0"/>
    </Style>
    <Style x:Key="Lbl" TargetType="TextBlock">
      <Setter Property="Foreground" Value="#93A4BF"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="Margin" Value="0,18,0,0"/>
    </Style>
    <Style x:Key="Err" TargetType="TextBlock">
      <Setter Property="TextWrapping" Value="Wrap"/>
      <Setter Property="Foreground" Value="#E58A6E"/>
      <Setter Property="Margin" Value="0,12,0,0"/>
    </Style>
  </Window.Resources>
  <Grid>
    <Grid.ColumnDefinitions>
      <ColumnDefinition Width="220"/>
      <ColumnDefinition Width="*"/>
    </Grid.ColumnDefinitions>
    <Grid.RowDefinitions>
      <RowDefinition Height="*"/>
      <RowDefinition Height="Auto"/>
    </Grid.RowDefinitions>

    <Border Grid.RowSpan="2" Background="#0A101C" BorderBrush="#2EFFFFFF" BorderThickness="0,0,1,0">
      <StackPanel Margin="22,28,16,20">
        <TextBlock Text="C O N S T E L L A T I O N" FontSize="12" Foreground="#FFFFFF"/>
        <TextBlock Text="Setup" FontSize="12" Foreground="#93A4BF" Margin="0,4,0,0"/>
        <StackPanel x:Name="StepList" Margin="0,30,0,0"/>
      </StackPanel>
    </Border>

    <ScrollViewer Grid.Column="1" VerticalScrollBarVisibility="Auto" Padding="38,30,38,12">
      <Grid>
        <StackPanel x:Name="P_Welcome">
          <TextBlock Style="{StaticResource H1}" Text="Let's set up Constellation"/>
          <TextBlock x:Name="W_Lead" Style="{StaticResource P}" Text="About 10 minutes. One small step per page, and everything is set up right here. You can stop at any point: your answers are saved."/>
          <StackPanel x:Name="W_Steps">
            <TextBlock Style="{StaticResource Lbl}" Text="BEFORE YOU START"/>
            <TextBlock Style="{StaticResource P}" Text="Sign in to the ones you use, in Chrome, before you click Start. Setup connects to each of them."/>
            <TextBlock Style="{StaticResource P}" Text="&#x2022;  Salesforce: you can sign in with your work account."/>
            <TextBlock Style="{StaticResource P}" Text="&#x2022;  Gmail: signed in to your work email in Chrome."/>
            <TextBlock Style="{StaticResource P}" Text="&#x2022;  Text Request: signed in on the Text Request website in Chrome. The extension alone is not enough."/>
            <TextBlock Style="{StaticResource P}" Text="&#x2022;  Vonage: the desktop app is installed and you are signed in."/>
            <TextBlock Style="{StaticResource P}" Text="&#x2022;  Google Calendar: the Google OAuth client JSON file from a teammate."/>
            <TextBlock Style="{StaticResource Hint}" Text="Don't use one of them? You can skip its step."/>
          </StackPanel>
          <CheckBox x:Name="C_Redo" Content="Show the calls, texts and calendar steps again" Visibility="Collapsed"/>
          <TextBlock Style="{StaticResource Hint}" Margin="0,22,0,0" Text="Setting up never changes anything in Salesforce. Constellation runs only on this computer."/>
        </StackPanel>

        <StackPanel x:Name="P_You" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="About you"/>
          <TextBlock Style="{StaticResource P}" Text="Your first name signs your texts and emails. Email buttons open Gmail as your work account."/>
          <TextBlock Style="{StaticResource Lbl}" Text="FIRST NAME"/>
          <TextBox x:Name="T_Name" MaxLength="60" Width="320" HorizontalAlignment="Left"/>
          <TextBlock Style="{StaticResource Lbl}" Text="WORK EMAIL"/>
          <TextBox x:Name="T_Email" MaxLength="120" Width="420" HorizontalAlignment="Left"/>
          <TextBlock x:Name="You_Err" Style="{StaticResource Err}" Visibility="Collapsed"/>
        </StackPanel>

        <StackPanel x:Name="P_Students" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Which students should it show?"/>
          <TextBlock Style="{StaticResource P}" Text="Pick one. You can change it later in Settings."/>
          <RadioButton x:Name="R_Team" GroupName="mode" Content="A teammate gave me a setup file (easiest)"/>
          <StackPanel x:Name="Team_Box" Margin="26,4,0,0">
            <TextBlock Style="{StaticResource Hint}" Text="It is called constellation-team-setup.json."/>
            <Button x:Name="B_Browse" Content="Choose the file..." Margin="0,10,0,0"/>
            <TextBlock x:Name="Team_Info" Style="{StaticResource Hint}"/>
          </StackPanel>
          <RadioButton x:Name="R_Own" GroupName="mode" Content="I have a link to my own Salesforce report"/>
          <StackPanel x:Name="Own_Box" Margin="26,4,0,0" Visibility="Collapsed">
            <TextBlock Style="{StaticResource Lbl}" Margin="0,8,0,0" Text="REPORT LINK"/>
            <TextBox x:Name="T_Report"/>
            <TextBlock Style="{StaticResource Hint}" Text="Open the report in Salesforce and copy the whole address bar. Not sure yet? Leave it empty."/>
            <TextBlock Style="{StaticResource Lbl}" Text="SALESFORCE ADDRESS"/>
            <TextBox x:Name="T_Url"/>
            <TextBlock Style="{StaticResource Hint}" Text="Usually already right."/>
          </StackPanel>
          <RadioButton x:Name="R_Demo" GroupName="mode" Content="Just show me practice students for now"/>
          <TextBlock Style="{StaticResource Hint}" Margin="26,4,0,0" Text="Made-up students. Nothing touches Salesforce."/>
          <TextBlock x:Name="Stu_Err" Style="{StaticResource Err}" Visibility="Collapsed"/>
        </StackPanel>

        <StackPanel x:Name="P_Tools" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="One tool for signing in to Salesforce"/>
          <TextBlock Style="{StaticResource P}" Text="This page checks for it and moves on by itself when it is there. If it is missing, click the button."/>
          <Border x:Name="Sf_Row" BorderBrush="#2EFFFFFF" BorderThickness="1" CornerRadius="4" Padding="16,14" Margin="0,18,0,0">
            <StackPanel>
              <TextBlock Text="Salesforce sign-in tool" FontSize="17" Foreground="#FFFFFF"/>
              <TextBlock Style="{StaticResource Hint}" Text="Made by Salesforce. It keeps your sign-in, so Constellation never sees your password."/>
              <TextBlock x:Name="Sf_Status" Style="{StaticResource P}" Text="Checking..."/>
              <Button x:Name="B_Sf" Content="Install the Salesforce tool" Margin="0,10,0,0" Visibility="Collapsed"/>
            </StackPanel>
          </Border>
          <Button x:Name="B_Recheck" Content="Check again" Margin="0,16,0,0"/>
          <TextBlock x:Name="Tools_Note" Style="{StaticResource Err}" Visibility="Collapsed"/>
        </StackPanel>

        <StackPanel x:Name="P_SignIn" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Sign in to Salesforce"/>
          <TextBlock Style="{StaticResource P}" Text="Click the button. Sign in on the page that opens, click Allow, then come back here."/>
          <StackPanel Orientation="Horizontal" Margin="0,20,0,0">
            <Button x:Name="B_SignIn" Content="Sign in to Salesforce" Background="#E8EEF8" Foreground="#070B14" FontWeight="SemiBold"/>
            <Button x:Name="B_SiCancel" Content="Cancel" Margin="10,0,0,0" Visibility="Collapsed"/>
          </StackPanel>
          <TextBlock x:Name="Si_Status" Style="{StaticResource P}" Margin="0,18,0,0"/>
          <TextBlock x:Name="Si_Note" Style="{StaticResource Err}" Visibility="Collapsed"/>
        </StackPanel>

        <StackPanel x:Name="P_Install" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Starting Constellation"/>
          <TextBlock Style="{StaticResource P}" Text="Nothing to do on this page. It takes less than a minute."/>
          <ProgressBar x:Name="In_Bar" Height="6" Margin="0,24,0,0" Minimum="0" Maximum="4" Value="0" Background="#1AFFFFFF" Foreground="#FFFFFF" BorderThickness="0"/>
          <TextBlock x:Name="In_Step" Style="{StaticResource P}" Margin="0,14,0,0" FontSize="17" Foreground="#FFFFFF"/>
          <TextBlock x:Name="In_Log" Style="{StaticResource Hint}" FontFamily="Consolas"/>
          <TextBlock x:Name="In_Err" Style="{StaticResource Err}" Visibility="Collapsed"/>
          <Button x:Name="B_Retry" Content="Try again" Margin="0,14,0,0" Visibility="Collapsed"/>
        </StackPanel>

        <StackPanel x:Name="P_Calls" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Do you call students with Vonage?"/>
          <TextBlock Style="{StaticResource P}" Text="Test it once. Type your own cell number and click Test a call. The Vonage app should open with your number filled in."/>
          <TextBlock Style="{StaticResource Lbl}" Text="YOUR CELL NUMBER"/>
          <StackPanel Orientation="Horizontal">
            <TextBox x:Name="T_VoNum" MaxLength="20" Width="220"/>
            <Button x:Name="B_VoTest" Content="Test a call" Margin="10,6,0,0"/>
          </StackPanel>
          <TextBlock x:Name="Vo_Status" Style="{StaticResource P}" Margin="0,18,0,0"/>
          <TextBlock Style="{StaticResource Hint}" Margin="0,22,0,0" Text="Don't use Vonage, or it didn't open? Click Skip for now. You can set it up later in Settings."/>
        </StackPanel>

        <StackPanel x:Name="P_Texts" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Do you text students with Text Request?"/>
          <TextBlock Style="{StaticResource P}" Text="Two things make the Text button work. Do both in Chrome, then click I have it."/>
          <TextBlock Style="{StaticResource P}" Margin="0,18,0,0" Text="1.  Add the Text Request extension."/>
          <Button x:Name="B_TrStore" Content="Get the Chrome extension" Margin="0,10,0,0"/>
          <TextBlock Style="{StaticResource P}" Margin="0,22,0,0" Text="2.  Sign in on the Text Request website. The extension alone is not enough: without this, Text opens nothing."/>
          <Button x:Name="B_TrSite" Content="Sign in to Text Request" Margin="0,10,0,0"/>
          <TextBlock x:Name="Tr_Status" Style="{StaticResource P}" Margin="0,18,0,0"/>
          <TextBlock Style="{StaticResource Hint}" Margin="0,22,0,0" Text="Don't use Text Request? Click Skip for now. You can set it up later in Settings."/>
        </StackPanel>

        <StackPanel x:Name="P_Calendar" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Do you want your Google Calendar in Constellation?"/>
          <TextBlock Style="{StaticResource P}" Text="Choose the Google OAuth client JSON file, then click Connect. Constellation can only read your events."/>
          <StackPanel Orientation="Horizontal" Margin="0,20,0,0">
            <Button x:Name="B_CalFile" Content="1.  Choose the JSON file..."/>
            <TextBlock x:Name="Cal_File" VerticalAlignment="Center" Margin="14,0,0,0" Foreground="#A9C4E8"/>
          </StackPanel>
          <StackPanel Orientation="Horizontal" Margin="0,12,0,0">
            <Button x:Name="B_CalConnect" Content="2.  Connect Google Calendar" IsEnabled="False"/>
            <Button x:Name="B_CalCancel" Content="Cancel" Margin="10,0,0,0" Visibility="Collapsed"/>
          </StackPanel>
          <TextBlock x:Name="Cal_Status" Style="{StaticResource P}" Margin="0,18,0,0"/>
          <TextBlock x:Name="Cal_Note" Style="{StaticResource Err}" Visibility="Collapsed"/>
          <TextBlock Style="{StaticResource Hint}" Margin="0,22,0,0" Text="Don't have the file? Click Skip for now. You can add it later in Settings."/>
        </StackPanel>

        <StackPanel x:Name="P_Done" Visibility="Collapsed">
          <TextBlock Style="{StaticResource H1}" Text="Constellation is ready"/>
          <TextBlock x:Name="Done_Text" Style="{StaticResource P}"/>
          <TextBlock Style="{StaticResource Lbl}" Text="WHAT IS SET UP"/>
          <StackPanel x:Name="Done_List" Margin="0,4,0,0"/>
          <TextBlock x:Name="Done_Warn" Style="{StaticResource Err}" Visibility="Collapsed"/>
          <TextBlock Style="{StaticResource Hint}" Margin="0,20,0,0" Text="Anything you skipped is under Settings inside Constellation. Open it any time with the Constellation icon on your desktop or in the Start menu."/>
        </StackPanel>
      </Grid>
    </ScrollViewer>

    <Border Grid.Row="1" Grid.Column="1" BorderBrush="#2EFFFFFF" BorderThickness="0,1,0,0" Padding="38,14,38,16">
      <Grid>
        <TextBlock x:Name="Status" VerticalAlignment="Center" Foreground="#93A4BF" FontSize="13" TextTrimming="CharacterEllipsis" Margin="0,0,400,0"/>
        <StackPanel Orientation="Horizontal" HorizontalAlignment="Right">
          <Button x:Name="BtnBack" Content="Back" Margin="0,0,10,0"/>
          <Button x:Name="BtnSkip" Content="Skip for now" Margin="0,0,10,0" Visibility="Collapsed"/>
          <Button x:Name="BtnNext" Content="Next" Background="#E8EEF8" Foreground="#070B14" FontWeight="SemiBold" MinWidth="120"/>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
'@

try {
  $reader = New-Object System.Xml.XmlNodeReader ([xml]$Xaml)
  $Win = [Windows.Markup.XamlReader]::Load($reader)
} catch {
  Log ('Window failed to load: ' + $_.Exception.Message)
  try { [void](New-Object -ComObject WScript.Shell).Popup(('The Constellation setup window could not open. Details: ' + $LogFile), 0, 'Constellation setup', 48) } catch { }
  exit 3
}
try { $ico = Join-Path $PSScriptRoot 'constellation.ico'; if (Test-Path -LiteralPath $ico) { $Win.Icon = [System.Windows.Media.Imaging.BitmapFrame]::Create((New-Object System.Uri($ico))) } } catch { }
$UI = @{}
foreach ($n in @('StepList', 'BtnBack', 'BtnSkip', 'BtnNext', 'Status', 'P_Welcome', 'W_Lead', 'W_Steps', 'C_Redo', 'P_You', 'T_Name', 'T_Email', 'You_Err', 'P_Students', 'R_Team', 'R_Own', 'R_Demo',
    'Team_Box', 'B_Browse', 'Team_Info', 'Own_Box', 'T_Url', 'T_Report', 'Stu_Err', 'P_Tools', 'Sf_Row', 'Sf_Status', 'B_Sf', 'B_Recheck', 'Tools_Note',
    'P_SignIn', 'B_SignIn', 'B_SiCancel', 'Si_Status', 'Si_Note', 'P_Install', 'In_Bar', 'In_Step', 'In_Log', 'In_Err', 'B_Retry',
    'P_Calls', 'T_VoNum', 'B_VoTest', 'Vo_Status', 'P_Texts', 'B_TrStore', 'B_TrSite', 'Tr_Status',
    'P_Calendar', 'B_CalFile', 'Cal_File', 'B_CalConnect', 'B_CalCancel', 'Cal_Status', 'Cal_Note', 'P_Done', 'Done_Text', 'Done_List', 'Done_Warn')) {
  $UI[$n] = $Win.FindName($n)
}

# -- state ------------------------------------------------------------
$CfgFile = Join-Path $Dest 'config\config.yaml'
$AnswersFile = Join-Path $Dest 'setup-answers.json'
$Existing = Test-Path $CfgFile
$S = @{ Name = ''; Email = ''; Mode = 'team'; TeamFile = ''; LoginUrl = $DefaultUrl; Report = ''; Org = $Alias; Vonage = $false; Text = $false }
$script:Closed = $false
$script:CancelRun = $false
$script:Working = $false
$script:Index = 0
$script:SignedInAs = ''
$script:Base = 'http://localhost'
$script:ToolsOk = $false
$script:AutoTools = $false    # arriving at the Salesforce tool page going forward: if it is there, move straight on
$script:Installed = $false    # the Start page finished: Back no longer goes behind it
$script:PortNote = ''         # set when Constellation had to move to another address
$script:CalOn = $true         # the calendar panel is switched on in config.yaml
$script:CalConnected = $false
$script:VoTested = $false
$script:Had = @{ Vonage = $false; Text = $false; Cal = $false }   # already set up by an earlier run
$script:Skipped = @{}
$script:Report = $null        # what the student report check found (after install)

function Show($el) { $el.Visibility = [System.Windows.Visibility]::Visible }
function Hide($el) { $el.Visibility = [System.Windows.Visibility]::Collapsed }
function SetErr($el, [string]$m) { if ($m) { $el.Text = $m; Show $el } else { $el.Text = ''; Hide $el } }
function SetStatus([string]$m) { $UI.Status.Text = $m }

# Lets the window repaint and react while a long step runs (WPF's version of DoEvents).
function Pump {
  if ($script:Closed) { return }
  try {
    $frame = New-Object System.Windows.Threading.DispatcherFrame
    $cb = [System.Windows.Threading.DispatcherOperationCallback] { param($f) $f.Continue = $false; return $null }
    [void][System.Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvoke([System.Windows.Threading.DispatcherPriority]::Background, $cb, $frame)
    [System.Windows.Threading.Dispatcher]::PushFrame($frame)
  } catch { }
}
function Wait([int]$ms) { $t = [Environment]::TickCount; while (([Environment]::TickCount - $t) -lt $ms -and -not $script:Closed) { Pump; Start-Sleep -Milliseconds 60 } }

function TailLine([string]$f) {
  try {
    $fs = New-Object IO.FileStream($f, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    $sr = New-Object IO.StreamReader($fs)
    $t = $sr.ReadToEnd()
    $sr.Close()
    $lines = @(($t -split "`r?`n") | Where-Object { $_.Trim() })
    if ($lines.Count) { $l = [string]$lines[$lines.Count - 1]; $l = $l.Trim(); if ($l.Length -gt 96) { $l = $l.Substring(0, 96) + '...' }; return $l }
  } catch { }
  return ''
}

# Runs a command line without a console window and keeps the wizard responsive while it runs.
# Returns @{ Code; Out }. $tailTo: a TextBlock that shows the command's latest line.
function RunTool([string]$command, [int]$timeoutSec = 0, [string]$workDir = '', $tailTo = $null, [switch]$StdoutOnly, [switch]$Quiet) {
  $out = [IO.Path]::GetTempFileName()
  $redir = ' 2>&1'
  if ($StdoutOnly) { $redir = ' 2>nul' }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $env:ComSpec
  $psi.Arguments = '/d /s /c "' + $command + ' > "' + $out + '"' + $redir + '"'
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  if ($workDir) { $psi.WorkingDirectory = $workDir }
  if (-not $Quiet) { Log ('run: ' + $command) }
  $code = -1
  try {
    $p = [System.Diagnostics.Process]::Start($psi)
    $t0 = Get-Date
    $n = 0
    while (-not $p.HasExited) {
      Pump
      Start-Sleep -Milliseconds 100
      $n++
      if ($tailTo -and ($n % 5 -eq 0)) { $tailTo.Text = (TailLine $out) }
      $late = ($timeoutSec -gt 0 -and ((Get-Date) - $t0).TotalSeconds -gt $timeoutSec)
      if ($script:CancelRun -or $script:Closed -or $late) {
        try { & taskkill /PID $p.Id /T /F *> $null } catch { }
        break
      }
    }
    if ($p.HasExited) { $code = $p.ExitCode }
  } catch {
    Log ('run failed: ' + $_.Exception.Message)
  }
  $text = ''
  try { $text = [IO.File]::ReadAllText($out) } catch { }
  try { Remove-Item $out -Force -ErrorAction SilentlyContinue } catch { }
  if (-not $Quiet) { Log ('exit ' + $code) }
  return @{ Code = $code; Out = $text }
}

function LastLines([string]$t, [int]$n) {
  $lines = @(($t -split "`r?`n") | Where-Object { $_.Trim() })
  if ($lines.Count -gt $n) { $lines = $lines[($lines.Count - $n)..($lines.Count - 1)] }
  return ($lines -join "`r`n")
}

# -- checks -----------------------------------------------------------
# A tool installed after this window opened isn't on its PATH yet: reload PATH, then look in the usual folders.
function FindSf {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  if (Get-Command sf -ErrorAction SilentlyContinue) { return $true }
  $dirs = @("$env:ProgramFiles\sf\bin", "${env:ProgramFiles(x86)}\sf\bin", "$env:LOCALAPPDATA\sf\bin", "$env:LOCALAPPDATA\Programs\sf\bin", "$env:APPDATA\npm")
  foreach ($d in $dirs) {
    if ($d -and (Test-Path (Join-Path $d 'sf.cmd'))) { $env:Path = "$d;$env:Path"; return $true }
  }
  return $false
}
# The username signed in under our alias, or '' if there is none.
function SfLogin {
  $r = RunTool 'sf org list --json' 120 '' $null -StdoutOnly
  $j = $null
  try { $j = $r.Out | ConvertFrom-Json } catch { }
  if ($j -and $j.result) {
    foreach ($prop in $j.result.PSObject.Properties) {
      foreach ($o in @($prop.Value)) {
        if ($o -and ($o.PSObject.Properties.Name -contains 'alias') -and $o.alias -eq $S.Org) { return [string]$o.username }
      }
    }
  }
  if ($r.Out -match ('"alias":\s*"' + [regex]::Escape($S.Org) + '"')) { return $S.Org }
  return ''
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
# Same, for a call that can take a while (reading a Salesforce report): runs outside the window so it stays responsive.
function ApiSlow([string]$method, [string]$path, [int]$timeout = 90) {
  if (-not (Get-Command curl.exe -ErrorAction SilentlyContinue)) { return (Api $method $path $null $timeout) }
  $res = @{ Ok = $false; Data = $null; Error = '' }
  $r = RunTool ('curl.exe -s -m ' + $timeout + ' -X ' + $method + ' -H "X-Dashboard: 1" "' + $script:Base + $path + '"') ($timeout + 10) '' $null -StdoutOnly
  $j = $null
  try { $j = $r.Out | ConvertFrom-Json } catch { }
  if ($j -and $j.error) { $res.Error = [string]$j.error }
  elseif ($j) { $res.Ok = $true; $res.Data = $j }
  else { $res.Error = 'Constellation did not answer in time.' }
  if (-not $res.Ok) { Log ('api ' + $method + ' ' + $path + ': ' + $res.Error) }
  return $res
}
function SaveSetupFlags {
  [void](Api 'Put' '/api/settings/layout' @{ setup = @{ vonage = [bool]$S.Vonage; text = [bool]$S.Text; guided = $true } })
}
# What is already connected, straight from the running app.
function LoadConnected {
  $st = Api 'Get' '/api/settings'
  if ($st.Ok -and $st.Data.setup) {
    if ($st.Data.setup.vonage) { $script:Had.Vonage = $true; $S.Vonage = $true }
    if ($st.Data.setup.text) { $script:Had.Text = $true; $S.Text = $true }
  }
  $pn = Api 'Get' '/api/panels'
  if ($pn.Ok) { $script:CalOn = (@($pn.Data.panels | Where-Object { $_.id -eq 'calendar' }).Count -gt 0) }
  if ($script:CalOn) {
    $cs = Api 'Get' '/api/calendar/status'
    if ($cs.Ok -and $cs.Data.connected) { $script:Had.Cal = $true; $script:CalConnected = $true }
  }
}

# -- answers (so closing the window half way doesn't lose anything) ---
function SaveAnswers {
  try {
    New-Item -ItemType Directory -Force $Dest | Out-Null
    WriteText $AnswersFile (@{ Name = $S.Name; Email = $S.Email; Mode = $S.Mode; TeamFile = $S.TeamFile; LoginUrl = $S.LoginUrl; Report = $S.Report } | ConvertTo-Json)
  } catch { }
}
function LoadAnswers {
  if ($Existing) {
    $text = ReadText $CfgFile
    $org = [regex]::Match($text, '(?m)^    org: *(\S+)').Groups[1].Value
    $sj = Join-Path $Dest 'data\settings.json'
    if (Test-Path $sj) {
      try { $o = (ReadText $sj | ConvertFrom-Json).config.panels.salesforce.org; if ($o) { $org = [string]$o } } catch { }
    }
    if ($org) { $S.Org = $org }
    $S.Mode = 'keep'
    # What an earlier run already connected, so the step list on the left is right from the first page.
    if (Test-Path $sj) {
      try {
        $su = (ReadText $sj | ConvertFrom-Json).setup
        if ($su -and $su.vonage) { $script:Had.Vonage = $true; $S.Vonage = $true }
        if ($su -and $su.text) { $script:Had.Text = $true; $S.Text = $true }
      } catch { }
    }
    if (Test-Path (Join-Path $Dest 'data\calendar\token.json')) { $script:Had.Cal = $true }
    return
  }
  if (Test-Path $AnswersFile) {
    try {
      $a = ReadText $AnswersFile | ConvertFrom-Json
      foreach ($k in @('Name', 'Email', 'Mode', 'TeamFile', 'LoginUrl', 'Report')) { if ($a.$k) { $S[$k] = [string]$a.$k } }
    } catch { }
  }
  if ($S.Mode -eq 'demo') { $S.Org = 'demo' }
}

function ReadTeamFile([string]$path) {
  try {
    $j = [IO.File]::ReadAllText($path) | ConvertFrom-Json
    if ($j.constellationSetup -ne 1) { return $null }
    return $j
  } catch { return $null }
}
function ShowTeamInfo {
  if (-not $S.TeamFile) { $UI.Team_Info.Text = ''; return }
  $j = ReadTeamFile $S.TeamFile
  if (-not $j) { $UI.Team_Info.Text = 'That is not a Constellation setup file. It should be called constellation-team-setup.json.'; $S.TeamFile = ''; return }
  $UI.Team_Info.Text = ('Found: ' + [IO.Path]::GetFileName($S.TeamFile) + '  (' + @($j.components).Count + ' components, ' + @($j.pages).Count + ' pages)')
  if ($j.orgProfile -and $j.orgProfile.loginUrl -and ([string]$j.orgProfile.loginUrl) -match '^https://[A-Za-z0-9.-]+\.salesforce\.com/?$') { $S.LoginUrl = ([string]$j.orgProfile.loginUrl).TrimEnd('/') }
}

# -- pages ------------------------------------------------------------
$Pages = @(
  @{ Id = 'Welcome'; Title = 'Welcome' },
  @{ Id = 'You'; Title = 'About you' },
  @{ Id = 'Students'; Title = 'Your students' },
  @{ Id = 'Tools'; Title = 'Salesforce tool' },
  @{ Id = 'SignIn'; Title = 'Salesforce sign-in' },
  @{ Id = 'Install'; Title = 'Start' },
  @{ Id = 'Calls'; Title = 'Calls' },
  @{ Id = 'Texts'; Title = 'Texts' },
  @{ Id = 'Calendar'; Title = 'Calendar' },
  @{ Id = 'Done'; Title = 'Done' }
)
$InstallIndex = 5
function Redo { return ($UI.C_Redo.IsChecked -eq $true) }
function PageOn([string]$id) {
  if ($id -eq 'You' -or $id -eq 'Students') { return (-not $Existing) }
  if ($id -eq 'Tools' -or $id -eq 'SignIn') { return ($S.Org -ne 'demo') }
  # The three connection pages show until that thing is connected. An update skips the ones already done.
  if ($id -eq 'Calls') { return ((-not $script:Had.Vonage) -or (Redo)) }
  if ($id -eq 'Texts') { return ((-not $script:Had.Text) -or (Redo)) }
  if ($id -eq 'Calendar') { return ($script:CalOn -and ((-not $script:Had.Cal) -or (Redo))) }
  return $true
}
function DrawSteps {
  $UI.StepList.Children.Clear()
  $n = 0
  for ($i = 0; $i -lt $Pages.Count; $i++) {
    if (-not (PageOn $Pages[$i].Id)) { continue }
    $n++
    $tb = New-Object System.Windows.Controls.TextBlock
    $mark = "$n"
    if ($i -lt $script:Index) { $mark = [string][char]0x2713 }
    $tb.Text = ($mark + '   ' + $Pages[$i].Title)
    $tb.Margin = New-Object System.Windows.Thickness(0, 0, 0, 16)
    $tb.FontSize = 14
    if ($i -eq $script:Index) { $tb.Foreground = [System.Windows.Media.Brushes]::White; $tb.FontWeight = [System.Windows.FontWeights]::SemiBold }
    elseif ($i -lt $script:Index) { $tb.Foreground = New-Object System.Windows.Media.SolidColorBrush ([System.Windows.Media.Color]::FromRgb(0xA9, 0xC4, 0xE8)) }
    else { $tb.Foreground = New-Object System.Windows.Media.SolidColorBrush ([System.Windows.Media.Color]::FromRgb(0x93, 0xA4, 0xBF)) }
    [void]$UI.StepList.Children.Add($tb)
  }
}
function SetNav([bool]$back, [bool]$next, [string]$label = 'Next', [bool]$skip = $false) {
  # Once Constellation is started, Back stays within the connection pages (going further back would start over).
  if ($back) { $j = NextIndex $script:Index -1; if ($j -lt 0 -or ($script:Installed -and $j -le $InstallIndex)) { $back = $false } }
  $UI.BtnBack.IsEnabled = $back
  $UI.BtnNext.IsEnabled = $next
  $UI.BtnNext.Content = $label
  if ($skip) { Show $UI.BtnSkip } else { Hide $UI.BtnSkip }
}
function ShowPage([int]$i) {
  $script:Index = $i
  foreach ($p in $Pages) { $panel = $UI[('P_' + $p.Id)]; Hide $panel }
  $id = $Pages[$i].Id
  $panel = $UI[('P_' + $id)]
  Show $panel
  DrawSteps
  SetStatus ''
  SetNav ($i -gt 0) $true 'Next'
  Log ('page: ' + $id)
  switch ($id) {
    'Welcome' {
      if ($Existing) {
        $UI.W_Lead.Text = ('Constellation is already set up on this computer. This starts version ' + (CstVersion) + ' and keeps all your settings, pages and history. It takes less than a minute.')
        Hide $UI.W_Steps; Show $UI.C_Redo
        SetNav $false $true 'Continue'
      } else { SetNav $false $true 'Start' }
    }
    'You' { $UI.T_Name.Text = $S.Name; $UI.T_Email.Text = $S.Email; SetErr $UI.You_Err ''; [void]$UI.T_Name.Focus() }
    'Students' {
      $UI.T_Url.Text = $S.LoginUrl; $UI.T_Report.Text = $S.Report
      if ($S.Mode -eq 'own') { $UI.R_Own.IsChecked = $true } elseif ($S.Mode -eq 'demo') { $UI.R_Demo.IsChecked = $true } else { $UI.R_Team.IsChecked = $true }
      ShowTeamInfo
      SyncMode
      SetErr $UI.Stu_Err ''
    }
    'Tools' { SetErr $UI.Tools_Note ''; CheckTools }
    'SignIn' { CheckSignIn }
    'Install' { SetNav $false $false 'Next'; Pump; RunInstall }
    'Calls' { ShowCalls }
    'Texts' { ShowTexts }
    'Calendar' { ShowCalendar }
    'Done' { ShowDone }
  }
}
function SyncMode {
  if ($UI.R_Team.IsChecked) { Show $UI.Team_Box } else { Hide $UI.Team_Box }
  if ($UI.R_Own.IsChecked) { Show $UI.Own_Box } else { Hide $UI.Own_Box }
}
function NextIndex([int]$from, [int]$dir) {
  $i = $from + $dir
  while ($i -ge 0 -and $i -lt $Pages.Count -and -not (PageOn $Pages[$i].Id)) { $i += $dir }
  return $i
}

# Returns $true when the page's answers are fine and it's OK to move on.
function LeavePage {
  $id = $Pages[$script:Index].Id
  switch ($id) {
    'You' {
      $name = $UI.T_Name.Text.Trim().Replace('"', "'")
      $mail = $UI.T_Email.Text.Trim()
      if (-not $name) { SetErr $UI.You_Err 'Type your first name.'; [void]$UI.T_Name.Focus(); return $false }
      if ($mail -notmatch '^[^@\s"]+@[^@\s"]+\.[^@\s"]+$') { SetErr $UI.You_Err 'That email does not look complete. Example: maria@example.com'; [void]$UI.T_Email.Focus(); return $false }
      $S.Name = $name; $S.Email = $mail
      SaveAnswers
      return $true
    }
    'Students' {
      if ($UI.R_Demo.IsChecked) { $S.Mode = 'demo'; $S.Org = 'demo' }
      elseif ($UI.R_Own.IsChecked) {
        $url = $UI.T_Url.Text.Trim().TrimEnd('/')
        $rep = $UI.T_Report.Text.Trim()
        if ($url -notmatch '^https://[A-Za-z0-9.-]+\.salesforce\.com$') { SetErr $UI.Stu_Err 'The Salesforce address should look like https://yourschool.my.salesforce.com'; return $false }
        if ($rep -and $rep -notmatch '00O[A-Za-z0-9]{12,15}') { SetErr $UI.Stu_Err 'That does not look like a report link. It should contain an ID that starts with 00O. You can also leave it empty for now.'; return $false }
        $S.Mode = 'own'; $S.Org = $Alias; $S.LoginUrl = $url; $S.Report = $rep
      } else {
        if (-not $S.TeamFile -or -not (Test-Path $S.TeamFile)) { SetErr $UI.Stu_Err 'Choose the setup file first, or pick one of the other two options.'; return $false }
        $S.Mode = 'team'; $S.Org = $Alias
      }
      SaveAnswers
      return $true
    }
    'Tools' { return $script:ToolsOk }
    'SignIn' { return [bool]$script:SignedInAs }
    'Calls' { $S.Vonage = $true; SaveSetupFlags; return $true }
    'Texts' { $S.Text = $true; SaveSetupFlags; return $true }
    'Calendar' { return $script:CalConnected }
  }
  return $true
}

# -- page: the Salesforce tool ----------------------------------------
function CheckTools {
  $script:Working = $true
  SetNav $true $false 'Next'
  $UI.B_Recheck.IsEnabled = $false
  Hide $UI.B_Sf
  $UI.Sf_Status.Text = 'Checking...'
  Pump
  if (FindSf) { $script:ToolsOk = $true; $UI.Sf_Status.Text = ([string][char]0x2713 + '  Installed.'); SetErr $UI.Tools_Note '' }
  else { $script:ToolsOk = $false; $UI.Sf_Status.Text = 'Not installed yet.'; Show $UI.B_Sf }
  $UI.B_Recheck.IsEnabled = $true
  $script:Working = $false
  SetNav $true $script:ToolsOk 'Next'
  if ($script:ToolsOk) { SetStatus 'Ready. Click Next.' } else { SetStatus 'Next unlocks when the tool shows a check mark.' }
}
# Nothing to do on this page? Then don't make the person click Next.
function ToolsAutoNext {
  if ($script:AutoTools -and $script:ToolsOk -and -not $script:Closed -and $Pages[$script:Index].Id -eq 'Tools') {
    $script:AutoTools = $false
    ShowPage (NextIndex $script:Index 1)
  }
}
function InstallSf {
  $script:Working = $true
  SetNav $false $false 'Next'; $UI.B_Sf.IsEnabled = $false; SetErr $UI.Tools_Note ''
  $exe = Join-Path $env:TEMP 'sf-x64.exe'
  $url = 'https://developer.salesforce.com/media/salesforce-cli/sf/channels/stable/sf-x64.exe'
  $UI.Sf_Status.Text = 'Downloading from developer.salesforce.com...'
  Pump
  try { Remove-Item $exe -Force -ErrorAction SilentlyContinue } catch { }
  $got = $false
  if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    $r = RunTool ('curl.exe -L -f -s -o "' + $exe + '" ' + $url) 900
    $got = ($r.Code -eq 0 -and (Test-Path $exe))
  }
  if (-not $got) {
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest $url -OutFile $exe -UseBasicParsing
      $got = (Test-Path $exe)
    } catch { Log ('sf download: ' + $_.Exception.Message) }
  }
  if (-not $got) {
    Start-Process 'https://developer.salesforce.com/tools/salesforcecli'
    SetErr $UI.Tools_Note 'The download did not work from here. A Salesforce page opened in your browser: download "Windows x64", run it with the default choices, then click Check again.'
  } else {
    $sig = Get-AuthenticodeSignature $exe
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Salesforce') {
      try { Remove-Item $exe -Force } catch { }
      SetErr $UI.Tools_Note 'The downloaded file is not signed by Salesforce, so it was deleted and not run. Try again on a different network, or ask IT.'
    } else {
      $UI.Sf_Status.Text = 'Signed by Salesforce. Its installer is open: keep the default choices and click through it.'
      $p = $null
      try { $p = Start-Process -FilePath $exe -PassThru } catch { Log $_.Exception.Message }
      while ($p -and -not $p.HasExited -and -not $script:Closed) { Pump; Start-Sleep -Milliseconds 150 }
    }
  }
  $UI.B_Sf.IsEnabled = $true
  CheckTools
  if (-not $script:ToolsOk -and $got -and -not $UI.Tools_Note.Text) { SetErr $UI.Tools_Note 'If you finished the Salesforce installer, Windows has not told this window yet. Close this window and open Constellation setup from the Start menu. Your answers are saved.' }
}

# -- page: Salesforce sign-in -----------------------------------------
function CheckSignIn {
  SetNav $true $false 'Next'
  $UI.B_SignIn.IsEnabled = $false; Hide $UI.B_SiCancel; SetErr $UI.Si_Note ''
  $UI.Si_Status.Text = 'Checking whether you are already signed in...'
  Pump
  if (-not (FindSf)) { $UI.Si_Status.Text = ''; SetErr $UI.Si_Note 'The Salesforce tool is missing. Click Back and install it first.'; return }
  $script:SignedInAs = SfLogin
  if ($script:SignedInAs) {
    $UI.Si_Status.Text = ([string][char]0x2713 + '  Signed in as ' + $script:SignedInAs)
    $UI.B_SignIn.Content = 'Sign in as someone else'
    SetStatus 'You are signed in. Click Next.'
  } else {
    $UI.Si_Status.Text = 'Not signed in yet.'
    $UI.B_SignIn.Content = 'Sign in to Salesforce'
  }
  $UI.B_SignIn.IsEnabled = $true
  SetNav $true ([bool]$script:SignedInAs) 'Next'
}
function DoSignIn {
  $script:CancelRun = $false
  SetNav $false $false 'Next'
  $UI.B_SignIn.IsEnabled = $false; Show $UI.B_SiCancel; SetErr $UI.Si_Note ''
  $UI.Si_Status.Text = 'Waiting for you to finish in the browser tab that just opened...'
  $url = ''
  if (-not $Existing) { $url = $S.LoginUrl } else {
    $text = ReadText $CfgFile
    $block = [regex]::Match($text, '(?m)^      ' + [regex]::Escape($S.Org) + ':[^\n]*\n((?:^        .*\n?)*)').Groups[1].Value
    $u = [regex]::Match($block, 'loginUrl:\s*"?([^"\r\n]+)').Groups[1].Value.Trim()
    if ($u -match '^https://[A-Za-z0-9.-]+$') { $url = $u }
  }
  $cmd = 'sf org login web --alias ' + $S.Org
  if ($url -match '^https://[A-Za-z0-9.-]+$') { $cmd += ' --instance-url ' + $url }
  $r = RunTool $cmd 900
  Hide $UI.B_SiCancel
  if ($script:CancelRun) { $script:CancelRun = $false }
  elseif ($r.Code -ne 0) { SetErr $UI.Si_Note ('The sign-in did not finish. Click the button to try again. ' + (LastLines $r.Out 2)) }
  CheckSignIn
}

# -- page: install ----------------------------------------------------
function InStep([int]$n, [string]$m) { $UI.In_Bar.Value = $n; $UI.In_Step.Text = $m; $UI.In_Log.Text = ''; Log ('step: ' + $m); Pump }
function InFail([string]$m) {
  SetErr $UI.In_Err ($m + "`r`n`r`nDetails for whoever helps you: " + $LogFile)
  Show $UI.B_Retry
  SetNav $true $false 'Next'
  Log ('FAILED: ' + $m)
}
function RunInstall {
  $script:Working = $true
  Hide $UI.B_Retry; SetErr $UI.In_Err ''
  try {
    # 1. your folder
    InStep 1 'Getting your Constellation folder ready'
    if (-not (Test-Path -LiteralPath $CstExe) -or -not (Test-Path -LiteralPath (Join-Path $CstApp 'app\server\index.js'))) {
      InFail 'Constellation is not completely installed. Run the Constellation installer (Constellation-Setup) again.'; return
    }
    foreach ($d in @($Dest, "$Dest\config", "$Dest\data", "$Dest\secrets")) { New-Item -ItemType Directory -Force $d | Out-Null }
    CstStop
    $hasDocker = [bool](Get-Command docker -ErrorAction SilentlyContinue)
    # Coming from the Docker version (0.8 and older): its container goes away and its program files move into
    # old-docker-version\. Your settings, history and sign-ins in config\, data\ and secrets\ stay where they are.
    if (Test-Path -LiteralPath "$Dest\compose.yaml") {
      if ($hasDocker) { $UI.In_Log.Text = 'Switching off the old Docker version...'; [void](RunTool 'docker rm -f constellation' 30) }
      $oldDir = Join-Path $Dest 'old-docker-version'
      New-Item -ItemType Directory -Force $oldDir | Out-Null
      foreach ($n in @('server', 'panels', 'public', 'tools', 'compose.yaml', 'Dockerfile', '.dockerignore', 'entrypoint.sh', 'package.json', 'package-lock.json', 'README.md', 'SETUP-GOOGLE.md', 'TEAM-SETUP.md', 'Install Constellation.cmd')) {
        $from = Join-Path $Dest $n
        if (-not (Test-Path -LiteralPath $from)) { continue }
        try {
          $to = Join-Path $oldDir $n
          if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }
          Move-Item -LiteralPath $from -Destination $to -Force
        } catch { Log ('could not move ' + $n + ': ' + $_.Exception.Message) }
      }
      Log 'moved the Docker version''s program files to old-docker-version'
    }

    # 2. settings
    InStep 2 'Writing your settings'
    if (-not (Test-Path $CfgFile)) {
      $text = ReadText (Join-Path $CstApp 'app\config\config.example.yaml')
      $text = [regex]::Replace($text, '(?m)^    org: .*$', ('    org: ' + $S.Org))
      # '$' is special in a regex replacement, so double it.
      $text = [regex]::Replace($text, '(?m)^    myName: .*$', ('    myName: "' + $S.Name.Replace('$', '$$') + '"'))
      $text = [regex]::Replace($text, '(?m)^    myEmail: .*$', ('    myEmail: "' + $S.Email.Replace('$', '$$') + '"'))
      # Your own report: start without the example report, so Outreach opens blank with "Add a report" until you add yours.
      if ($S.Mode -eq 'own') { $text = [regex]::Replace($text, '(?ms)(^      work-org:.*?^        reportId: )"[^"]*"', '$1""') }
      WriteText $CfgFile $text
    } else {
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

    # 3. start it and wait for it to answer
    InStep 3 'Starting Constellation'
    $port = CstPort
    $first = $port
    if (-not (CstPortFree ([int]$port))) {
      # Something else on this computer has that address. The old Docker version is the usual one.
      if ($hasDocker) { $UI.In_Log.Text = 'Switching off the old Docker version...'; [void](RunTool 'docker rm -f constellation' 30); Wait 800 }
      if (-not (CstPortFree ([int]$port))) {
        $free = CstFreePort '8080'
        if (-not $free) { InFail 'No free address was found on this computer for Constellation. Restart the computer and click Try again.'; return }
        Log ('port ' + $port + ' is taken, using ' + $free)
        CstSetPort $free; $port = $free
      }
    }
    $UI.In_Log.Text = ''
    $why = 'slow'
    $try = 0
    while ($true) {
      $try++
      $p = CstStart $port
      if (-not $p) { InFail 'Constellation could not be started. Run the Constellation installer (Constellation-Setup) again.'; return }
      $why = CstWait $port $p 60 { Wait 400 }
      if ($script:Closed) { return }
      if (-not $why) { break }
      Log ('not answering on port ' + $port + ' (' + $why + ')')
      # It left right away: this computer does not allow that address after all. Try once on another one.
      $free = ''
      if ($try -eq 1 -and $p.HasExited) { $free = CstFreePort '8080' }
      if ($free -and $free -ne $port) { CstSetPort $free; $port = $free } else { break }
    }
    if ($why) { CstStop; InFail ('Constellation started but is not answering yet. Wait a moment and click Try again.' + "`r`n" + 'Its own notes: ' + $CstLog); return }
    $script:Base = CstBase $port
    $script:PortNote = ''
    if ($port -ne '80') { $script:PortNote = ('Constellation is at ' + $script:Base + ' on this computer.') }
    Log ('running at ' + $script:Base)

    # 4. your students
    InStep 4 'Loading your students'
    $warn = ''
    if ($S.Mode -eq 'team' -and $S.TeamFile -and (Test-Path $S.TeamFile)) {
      $a = Api 'Post' '/api/settings/import' ($Utf8.GetBytes([IO.File]::ReadAllText($S.TeamFile)))
      if (-not $a.Ok) { $warn = 'The team setup file could not be loaded. You can load it in Settings, last card.' }
    }
    if ($S.Mode -eq 'own') {
      $sf = @{ org = $Alias; linkField = 'WhatId'; loginUrl = $S.LoginUrl }
      if ($S.Report) { $sf.report = $S.Report }
      $a = Api 'Put' '/api/settings/config' @{ salesforce = $sf }
      if (-not $a.Ok) { $warn = 'Your report link could not be saved. You can paste it in Settings, Report links.' }
    }
    # Read the student report once and match its columns (name, phone, email) so there is nothing to map by hand.
    $script:Report = $null
    if ($S.Org -ne 'demo') {
      $UI.In_Log.Text = 'Reading your student report...'
      $script:Report = ApiSlow 'POST' '/api/salesforce/auto-fields' 90
      $UI.In_Log.Text = ''
    }
    LoadConnected
    try { Remove-Item $AnswersFile -Force -ErrorAction SilentlyContinue } catch { }
    $script:Working = $false
    $script:Installed = $true
    ShowPage (NextIndex $script:Index 1)
    if ($warn) { SetStatus $warn }
  } catch {
    InFail ('Something unexpected stopped setup: ' + $_.Exception.Message)
  } finally {
    $script:Working = $false
  }
}

# -- page: calls (Vonage) ---------------------------------------------
function ShowCalls {
  $script:VoTested = $false
  $UI.Vo_Status.Text = ''
  if ($script:Had.Vonage) { $UI.Vo_Status.Text = ([string][char]0x2713 + '  Already set up on this computer.') }
  SetNav $true ([bool]$script:Had.Vonage) 'It works' $true
  [void]$UI.T_VoNum.Focus()
}
function TestCall {
  $d = ($UI.T_VoNum.Text -replace '[^0-9]', '')
  if ($d.Length -eq 11 -and $d.StartsWith('1')) { $d = $d.Substring(1) }
  if ($d.Length -ne 10) { $UI.Vo_Status.Text = 'Type a 10-digit number first, for example your own cell.'; [void]$UI.T_VoNum.Focus(); return }
  try {
    Start-Process ('tel:' + $d) -ErrorAction Stop
    $script:VoTested = $true
    $UI.Vo_Status.Text = 'Did Vonage open with your number? Click It works. If Windows asks which app to use, pick Vonage and tick Always.'
    SetNav $true $true 'It works' $true
  } catch {
    Log ('tel: ' + $_.Exception.Message)
    $UI.Vo_Status.Text = 'Nothing on this computer answered the call. Install the Vonage Business Communications app and sign in, then test again. Or click Skip for now.'
  }
}

# -- page: texts (Text Request) ---------------------------------------
function ShowTexts {
  $UI.Tr_Status.Text = ''
  if ($script:Had.Text) { $UI.Tr_Status.Text = ([string][char]0x2713 + '  Already set up on this computer.') }
  SetNav $true $true 'I have it' $true
}
function OpenStore {
  $u = 'https://chromewebstore.google.com/search/Text%20Request'
  try { Start-Process -FilePath 'chrome.exe' -ArgumentList $u -ErrorAction Stop } catch { try { Start-Process $u } catch { Log ('store: ' + $_.Exception.Message) } }
  $UI.Tr_Status.Text = 'The Chrome Web Store opened. Add the Text Request extension, then come back for step 2.'
}
function OpenTrSite {
  $u = 'https://app.textrequest.com/'
  try { Start-Process -FilePath 'chrome.exe' -ArgumentList $u -ErrorAction Stop } catch { try { Start-Process $u } catch { Log ('text request site: ' + $_.Exception.Message) } }
  $UI.Tr_Status.Text = 'Text Request opened in Chrome. Sign in there, then come back and click I have it.'
}

# -- page: Google Calendar --------------------------------------------
function ShowCalendar {
  SetErr $UI.Cal_Note ''
  Hide $UI.B_CalCancel
  $UI.Cal_File.Text = ''; $UI.Cal_Status.Text = 'Checking...'
  $UI.B_CalFile.IsEnabled = $false; $UI.B_CalConnect.IsEnabled = $false
  SetNav $true $false 'Next' $true
  Pump
  $cs = Api 'Get' '/api/calendar/status'
  $UI.Cal_Status.Text = ''
  if (-not $cs.Ok) { SetErr $UI.Cal_Note ('The calendar could not be checked: ' + $cs.Error + ' Click Skip for now and set it up later in Settings.'); return }
  $script:CalConnected = [bool]$cs.Data.connected
  if ($cs.Data.demo) {
    $UI.Cal_Status.Text = ([string][char]0x2713 + '  Showing practice events for now. Connect your own calendar later in Settings.')
    SetNav $true $true 'Next' $false
    return
  }
  $UI.B_CalFile.IsEnabled = $true
  if ($cs.Data.configured) { $UI.Cal_File.Text = ([string][char]0x2713 + '  File added'); $UI.B_CalConnect.IsEnabled = $true }
  if ($script:CalConnected) {
    $who = ''
    if ($cs.Data.account) { $who = ' as ' + [string]$cs.Data.account }
    $UI.Cal_Status.Text = ([string][char]0x2713 + '  Connected' + $who + '. Click Next.')
    $UI.B_CalConnect.IsEnabled = $false
    SetNav $true $true 'Next' $false
  }
}
function ChooseCalFile {
  $d = New-Object Microsoft.Win32.OpenFileDialog
  $d.Title = 'Choose the Google OAuth client JSON file'
  $d.Filter = 'JSON file (*.json)|*.json|All files (*.*)|*.*'
  $dl = Join-Path $env:USERPROFILE 'Downloads'
  if (Test-Path $dl) { $d.InitialDirectory = $dl }
  if ($d.ShowDialog($Win) -ne $true) { return }
  SetErr $UI.Cal_Note ''
  $text = ''
  try { $text = [IO.File]::ReadAllText($d.FileName) } catch { SetErr $UI.Cal_Note 'That file could not be read.'; return }
  $j = $null
  try { $j = $text | ConvertFrom-Json } catch { }
  if (-not $j) { SetErr $UI.Cal_Note 'That is not a JSON file from Google. It is usually called client_secret_....json or google-oauth-client.json.'; return }
  $a = Api 'Post' '/api/calendar/client' ($Utf8.GetBytes($text))
  if (-not $a.Ok) { SetErr $UI.Cal_Note $a.Error; return }
  $UI.Cal_File.Text = ([string][char]0x2713 + '  File added')
  $UI.B_CalConnect.IsEnabled = $true
  $UI.Cal_Status.Text = 'Now click Connect Google Calendar.'
}
function ConnectCalendar {
  SetErr $UI.Cal_Note ''
  $a = Api 'Get' '/api/calendar/auth/start?return=installer'
  if (-not $a.Ok -or -not $a.Data.url) { SetErr $UI.Cal_Note ('Could not start the Google sign-in: ' + $a.Error); return }
  $url = [string]$a.Data.url
  if ($url -notmatch '^https://accounts\.google\.com/') { SetErr $UI.Cal_Note 'Could not start the Google sign-in.'; return }
  $script:Working = $true
  $script:CancelRun = $false
  $UI.B_CalConnect.IsEnabled = $false; $UI.B_CalFile.IsEnabled = $false; Show $UI.B_CalCancel
  $UI.BtnSkip.IsEnabled = $false
  SetNav $false $false 'Next' $true
  try {
    Start-Process $url
    $UI.Cal_Status.Text = 'Waiting for you to finish in the browser. Sign in with your work Google account and click Allow.'
    $t0 = Get-Date
    $ok = $false
    while (-not $script:Closed -and -not $script:CancelRun -and ((Get-Date) - $t0).TotalSeconds -lt 420) {
      Wait 2000
      $cs = Api 'Get' '/api/calendar/status' $null 8
      if ($cs.Ok -and $cs.Data.connected) { $ok = $true; break }
    }
    if (-not $ok -and -not $script:CancelRun -and -not $script:Closed) { SetErr $UI.Cal_Note 'The Google sign-in did not finish. Click Connect to try again, or Skip for now.' }
  } catch {
    Log ('calendar: ' + $_.Exception.Message)
    SetErr $UI.Cal_Note ('The browser could not be opened: ' + $_.Exception.Message)
  } finally {
    $script:Working = $false
    $script:CancelRun = $false
    $UI.BtnSkip.IsEnabled = $true
  }
  $note = $UI.Cal_Note.Text
  ShowCalendar
  if ($note -and -not $script:CalConnected) { SetErr $UI.Cal_Note $note }
  try { $Win.Activate() | Out-Null } catch { }
}

# -- page: done -------------------------------------------------------
function DoneLine([string]$text, [bool]$ok) {
  $tb = New-Object System.Windows.Controls.TextBlock
  $mark = '-'
  if ($ok) { $mark = [string][char]0x2713 }
  $tb.Text = ($mark + '   ' + $text)
  $tb.TextWrapping = [System.Windows.TextWrapping]::Wrap
  $tb.Margin = New-Object System.Windows.Thickness(0, 8, 0, 0)
  if (-not $ok) { $tb.Foreground = New-Object System.Windows.Media.SolidColorBrush ([System.Windows.Media.Color]::FromRgb(0x93, 0xA4, 0xBF)) }
  [void]$UI.Done_List.Children.Add($tb)
}
function ShowDone {
  SaveSetupFlags
  $UI.Done_Text.Text = 'It is installed and running on this computer. There is a Constellation icon on your desktop and in the Start menu, and it starts by itself when you sign in to Windows. Open Constellation takes you to your dashboard.'
  if ($script:PortNote) { $UI.Done_Text.Text += (' ' + $script:PortNote) }
  if (-not $Existing) { $UI.Done_Text.Text += ' It starts empty, with one button to set it up.' }
  $UI.Done_List.Children.Clear()
  SetErr $UI.Done_Warn ''
  if ($S.Org -eq 'demo') { DoneLine 'Practice students. Switch to your own in Settings.' $true }
  else {
    $who = 'Salesforce sign-in'
    if ($script:SignedInAs) { $who = 'Salesforce: signed in as ' + $script:SignedInAs }
    DoneLine $who $true
    $rp = $script:Report
    if ($rp -and $rp.Ok -and $rp.Data.name) {
      DoneLine ('Students: ' + [string]$rp.Data.rows + ' rows in "' + [string]$rp.Data.report + '"') $true
      $miss = @()
      if (-not $rp.Data.phone) { $miss += 'phone' }
      if (-not $rp.Data.email) { $miss += 'email' }
      if ($miss.Count) { SetErr $UI.Done_Warn ('Your report has no ' + ($miss -join ' or ') + ' column that Constellation could find. Add it to the report in Salesforce, or pick it in Settings, Report fields.') }
    } elseif ($rp -and $rp.Ok) {
      DoneLine 'Students: the report was read, but the student name column was not found' $false
      SetErr $UI.Done_Warn 'Open Settings, Report fields, and pick the column that holds the student name.'
    } else {
      DoneLine 'Students: no report loaded yet' $false
      $why = ''
      if ($rp -and $rp.Error) { $why = ' (' + $rp.Error + ')' }
      SetErr $UI.Done_Warn ('Your student report could not be read' + $why + '. Open Settings, Report links, and paste the report address.')
    }
  }
  if ($S.Vonage) { DoneLine 'Calls: Vonage' $true } else { DoneLine 'Calls: skipped' $false }
  if ($S.Text) { DoneLine 'Texts: Text Request' $true } else { DoneLine 'Texts: skipped' $false }
  if ($script:CalOn) { if ($script:CalConnected) { DoneLine 'Calendar: Google Calendar' $true } else { DoneLine 'Calendar: skipped' $false } }
  SetNav $true $true 'Open Constellation' $false
}

# -- wiring -----------------------------------------------------------
function Guard([scriptblock]$do) {
  try { & $do } catch { Log ('error: ' + $_.Exception.Message); SetStatus ('Something went wrong: ' + $_.Exception.Message) }
}
$UI.R_Team.Add_Checked({ Guard { SyncMode } })
$UI.R_Own.Add_Checked({ Guard { SyncMode } })
$UI.R_Demo.Add_Checked({ Guard { SyncMode } })
$UI.B_Browse.Add_Click({ Guard {
  $d = New-Object Microsoft.Win32.OpenFileDialog
  $d.Title = 'Choose constellation-team-setup.json'
  $d.Filter = 'Constellation setup file (*.json)|*.json|All files (*.*)|*.*'
  $dl = Join-Path $env:USERPROFILE 'Downloads'
  if (Test-Path $dl) { $d.InitialDirectory = $dl }
  if ($d.ShowDialog($Win) -eq $true) { $S.TeamFile = $d.FileName; ShowTeamInfo; SetErr $UI.Stu_Err '' }
} })
$UI.B_Recheck.Add_Click({ Guard { if (-not $script:Working) { SetErr $UI.Tools_Note ''; CheckTools } } })
$UI.B_Sf.Add_Click({ Guard { if (-not $script:Working) { InstallSf } } })
$UI.B_SignIn.Add_Click({ Guard { DoSignIn } })
$UI.B_SiCancel.Add_Click({ $script:CancelRun = $true })
$UI.B_Retry.Add_Click({ Guard { SetNav $false $false 'Next'; RunInstall } })
$UI.B_VoTest.Add_Click({ Guard { TestCall } })
$UI.B_TrStore.Add_Click({ Guard { OpenStore } })
$UI.B_TrSite.Add_Click({ Guard { OpenTrSite } })
$UI.B_CalFile.Add_Click({ Guard { if (-not $script:Working) { ChooseCalFile } } })
$UI.B_CalConnect.Add_Click({ Guard { if (-not $script:Working) { ConnectCalendar } } })
$UI.B_CalCancel.Add_Click({ $script:CancelRun = $true })
$UI.C_Redo.Add_Click({ Guard { DrawSteps } })
# Skip leaves this one as it is (not set up, or as an earlier run left it) and moves on.
function GoSkip {
  if ($script:Working) { return }
  $i = NextIndex $script:Index 1
  if ($i -lt $Pages.Count) { ShowPage $i }
}
function GoBack {
  if ($script:Working) { return }
  $i = NextIndex $script:Index -1
  if ($i -ge 0 -and -not ($script:Installed -and $i -le $InstallIndex)) { $script:AutoTools = $false; ShowPage $i }
}
function OpenApp {
  $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  try { Start-Process -FilePath $ps -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $CstApp 'tools\start.ps1') + '"') -WindowStyle Hidden } catch { Start-Process $script:Base }
}
function GoNext {
  if ($script:Working) { return }
  if ($Pages[$script:Index].Id -eq 'Done') {
    if (-not $SelfTest) { OpenApp }
    $Win.Close()
    return
  }
  if (-not (LeavePage)) { return }
  $i = NextIndex $script:Index 1
  if ($i -lt $Pages.Count) {
    $script:AutoTools = ($Pages[$i].Id -eq 'Tools')
    ShowPage $i
    ToolsAutoNext
  }
}
$UI.BtnSkip.Add_Click({ Guard { GoSkip } })
$UI.BtnBack.Add_Click({ Guard { GoBack } })
$UI.BtnNext.Add_Click({ Guard { GoNext } })
$Win.Add_Closing({ $script:Closed = $true; $script:CancelRun = $true })
# The installer opens this window from a hidden helper, so Windows may put it behind other windows: bring it up once.
$Win.Add_ContentRendered({ try { $Win.Topmost = $true; [void]$Win.Activate(); $Win.Topmost = $false } catch { } })

# -- the automated build check ----------------------------------------
# Walks the pages the way a person would, with practice students, and reports through the exit code.
# 0 = reached the last page and Constellation answers; 1 = it did not (the reason is in the log file).
function RunSelfTest {
  $trail = @()
  LoadAnswers
  $Win.Show()
  ShowPage 0
  for ($n = 0; $n -lt 14; $n++) {
    $id = $Pages[$script:Index].Id
    $trail += $id
    if ($id -eq 'Done') { break }
    if ($id -eq 'Install') { Log ('selftest: the start step failed | ' + $UI.In_Err.Text); break }
    if ($id -eq 'You') { $UI.T_Name.Text = 'Test'; $UI.T_Email.Text = 'test@example.com'; GoNext }
    elseif ($id -eq 'Students') { $UI.R_Demo.IsChecked = $true; GoNext }
    elseif ($id -eq 'Calls' -or $id -eq 'Texts' -or $id -eq 'Calendar') { GoSkip }
    else { GoNext }
    Pump
    if ($Pages[$script:Index].Id -eq $id) { Log ('selftest: stuck on ' + $id + ' | ' + $UI.In_Err.Text + ' | ' + $UI.Status.Text); break }
  }
  $h = CstHealth (CstPort)
  $ver = ''
  if ($h) { $ver = [string]$h.version }
  Log ('selftest pages: ' + ($trail -join ' > ') + ' | answering: ' + $ver + ' | wanted: ' + (CstVersion) + ' | at: ' + (CstBase (CstPort)))
  $script:SelfOk = ($Pages[$script:Index].Id -eq 'Done' -and $ver -and $ver -eq (CstVersion))
  try { $Win.Close() } catch { }
}
if ($SelfTest) {
  $script:SelfOk = $false
  try { RunSelfTest | Out-Null } catch { Log ('selftest failed: ' + $_.Exception.Message + ' ' + $_.ScriptStackTrace) }
  if ($script:SelfOk) { exit 0 } else { exit 1 }
}

try {
  LoadAnswers
  ShowPage 0
  [void]$Win.ShowDialog()
} catch {
  Log ('fatal: ' + $_.Exception.Message)
  try { [System.Windows.MessageBox]::Show(('Setup stopped unexpectedly: ' + $_.Exception.Message + "`r`n`r`nDetails: " + $LogFile), 'Constellation setup', 'OK', 'Warning') | Out-Null } catch { }
  exit 1
}
exit 0
