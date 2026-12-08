# Constellation setup wizard for Windows (Windows PowerShell 5.1 or PowerShell 7).
# Started by "Install Constellation.cmd". One small step per page; safe to run again.
# Everything is set up here: your name, students, Salesforce sign-in, the install itself, then calls (Vonage),
# texts (Text Request) and Google Calendar. Each of those three can be skipped and done later in Settings.
# It installs to C:\Users\<you>\Constellation and keeps your config.yaml, .env, data\ and secrets\.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-ASCII in files without a BOM.
# Exit codes: 0 = finished or closed by you, 3 = the window could not open (the .cmd then runs tools\install.ps1).

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Src  = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $env:USERPROFILE 'Constellation'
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
          <TextBlock Style="{StaticResource H1}" Text="Two tools Constellation needs"/>
          <TextBlock Style="{StaticResource P}" Text="This page checks them for you and moves on by itself when both are ready. If one is missing, click its button."/>
          <Border BorderBrush="#2EFFFFFF" BorderThickness="1" CornerRadius="4" Padding="16,14" Margin="0,18,0,0">
            <StackPanel>
              <TextBlock Text="Docker Desktop" FontSize="17" Foreground="#FFFFFF"/>
              <TextBlock Style="{StaticResource Hint}" Text="Runs Constellation on this computer."/>
              <TextBlock x:Name="Dk_Status" Style="{StaticResource P}" Text="Checking..."/>
              <Button x:Name="B_Dk" Content="Install Docker Desktop" Margin="0,10,0,0" Visibility="Collapsed"/>
            </StackPanel>
          </Border>
          <Border x:Name="Sf_Row" BorderBrush="#2EFFFFFF" BorderThickness="1" CornerRadius="4" Padding="16,14" Margin="0,12,0,0">
            <StackPanel>
              <TextBlock Text="Salesforce sign-in tool" FontSize="17" Foreground="#FFFFFF"/>
              <TextBlock Style="{StaticResource Hint}" Text="Keeps your Salesforce sign-in, so Constellation never sees your password."/>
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
          <TextBlock Style="{StaticResource H1}" Text="Installing"/>
          <TextBlock Style="{StaticResource P}" Text="Nothing to do on this page. The first time takes 1 to 3 minutes."/>
          <ProgressBar x:Name="In_Bar" Height="6" Margin="0,24,0,0" Minimum="0" Maximum="5" Value="0" Background="#1AFFFFFF" Foreground="#FFFFFF" BorderThickness="0"/>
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
          <TextBlock Style="{StaticResource Hint}" Margin="0,20,0,0" Text="Anything you skipped is under Settings inside Constellation. Start it any time with the Constellation icon on your desktop."/>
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
  exit 3
}
$UI = @{}
foreach ($n in @('StepList', 'BtnBack', 'BtnSkip', 'BtnNext', 'Status', 'P_Welcome', 'W_Lead', 'W_Steps', 'C_Redo', 'P_You', 'T_Name', 'T_Email', 'You_Err', 'P_Students', 'R_Team', 'R_Own', 'R_Demo',
    'Team_Box', 'B_Browse', 'Team_Info', 'Own_Box', 'T_Url', 'T_Report', 'Stu_Err', 'P_Tools', 'Dk_Status', 'B_Dk', 'Sf_Row', 'Sf_Status', 'B_Sf', 'B_Recheck', 'Tools_Note',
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
$script:AutoTools = $false    # arriving at Two tools going forward: if nothing is missing, move straight on
$script:TriedStart = $false   # Docker Desktop is started for you once; after that the button does it
$script:Quiet = $false        # a background "is Docker running yet?" check is in flight
$script:Installed = $false    # the Install page finished: Back no longer goes behind it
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
function HasDocker { return [bool](Get-Command docker -ErrorAction SilentlyContinue) }
function DockerOk { return ((RunTool 'docker info' 25).Code -eq 0) }
# Where Docker Desktop itself lives. It is not always in Program Files (a per-user install is under AppData),
# so look next to the docker command first, then the registry, the usual folders and the Start menu.
function DockerExe {
  $c = @()
  try {
    $cmd = Get-Command docker -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { $c += (Join-Path (Split-Path (Split-Path (Split-Path $cmd.Source))) 'Docker Desktop.exe') }
  } catch { }
  foreach ($k in @('HKLM:\SOFTWARE\Docker Inc.\Docker\1.0', 'HKCU:\SOFTWARE\Docker Inc.\Docker\1.0')) {
    try { $v = (Get-ItemProperty -Path $k -ErrorAction Stop).AppPath; if ($v) { $c += (Join-Path ([string]$v) 'Docker Desktop.exe') } } catch { }
  }
  foreach ($root in @($env:ProgramFiles, $env:ProgramW6432)) { if ($root) { $c += (Join-Path $root 'Docker\Docker\Docker Desktop.exe') } }
  if ($env:LOCALAPPDATA) {
    $c += (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
    $c += (Join-Path $env:LOCALAPPDATA 'Docker\Docker Desktop.exe')
  }
  foreach ($f in $c) { if ($f -and (Test-Path -LiteralPath $f)) { return $f } }
  foreach ($d in @((Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))) {
    try {
      $l = Get-ChildItem -Path $d -Recurse -Filter 'Docker Desktop.lnk' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($l) { return $l.FullName }
    } catch { }
  }
  return ''
}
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
function EnvValue([string]$name, [string]$def) {
  $f = Join-Path $Dest '.env'
  if (Test-Path $f) {
    $m = [regex]::Match((ReadText $f), "(?m)^$name=(.*)$")
    if ($m.Success) { return $m.Groups[1].Value.Trim() }
  }
  return $def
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

# -- answers (so a restart for Docker doesn't lose anything) ----------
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
  @{ Id = 'Tools'; Title = 'Two tools' },
  @{ Id = 'SignIn'; Title = 'Salesforce sign-in' },
  @{ Id = 'Install'; Title = 'Install' },
  @{ Id = 'Calls'; Title = 'Calls' },
  @{ Id = 'Texts'; Title = 'Texts' },
  @{ Id = 'Calendar'; Title = 'Calendar' },
  @{ Id = 'Done'; Title = 'Done' }
)
$InstallIndex = 5
function Redo { return ($UI.C_Redo.IsChecked -eq $true) }
function PageOn([string]$id) {
  if ($id -eq 'You' -or $id -eq 'Students') { return (-not $Existing) }
  if ($id -eq 'SignIn') { return ($S.Org -ne 'demo') }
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
  # Once Constellation is installed, Back stays within the connection pages (going further back would reinstall).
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
        $UI.W_Lead.Text = 'Constellation is already on this computer. This updates it to the version you just downloaded and keeps all your settings, pages and history. It takes a minute or two.'
        Hide $UI.W_Steps; Show $UI.C_Redo
        SetNav $false $true 'Update'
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

# -- page: two tools --------------------------------------------------
function CheckTools {
  $script:Working = $true
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  SetNav $true $false 'Next'
  $UI.B_Recheck.IsEnabled = $false
  Hide $UI.B_Dk; Hide $UI.B_Sf
  $needSf = ($S.Org -ne 'demo')
  if ($needSf) { Show $UI.Sf_Row } else { Hide $UI.Sf_Row }
  $UI.Dk_Status.Text = 'Checking...'
  Pump
  $sfOk = $true
  if ($needSf) {
    if (FindSf) { $UI.Sf_Status.Text = ([string][char]0x2713 + '  Installed.') }
    else { $sfOk = $false; $UI.Sf_Status.Text = 'Not installed yet.'; Show $UI.B_Sf }
  }
  $dk = $false
  if (-not (HasDocker)) {
    $UI.Dk_Status.Text = 'Not installed yet.'
    $UI.B_Dk.Content = 'Install Docker Desktop'; $UI.B_Dk.Tag = 'install'; Show $UI.B_Dk
  } elseif (DockerOk) {
    $UI.Dk_Status.Text = ([string][char]0x2713 + '  Installed and running.')
    $dk = $true
  } else {
    $UI.Dk_Status.Text = 'Installed, but not running.'
    $UI.B_Dk.Content = 'Start Docker Desktop'; $UI.B_Dk.Tag = 'start'; Show $UI.B_Dk
    # Start it for you the first time. StartDocker comes back to this check when it is done.
    if (-not $script:TriedStart) { $script:TriedStart = $true; StartDocker; return }
  }
  $script:ToolsOk = ($dk -and $sfOk)
  if ($script:ToolsOk) { SetErr $UI.Tools_Note '' }
  $UI.B_Recheck.IsEnabled = $true
  $script:Working = $false
  SetNav $true $script:ToolsOk 'Next'
  if ($script:ToolsOk) { SetStatus 'Ready. Click Next.' } else { SetStatus 'Next unlocks when everything here shows a check mark.' }
}
function InstallDocker {
  $script:Working = $true
  SetNav $false $false 'Next'; $UI.B_Dk.IsEnabled = $false; SetErr $UI.Tools_Note ''
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Start-Process 'https://docs.docker.com/desktop/setup/install/windows-install/'
    SetErr $UI.Tools_Note 'A Docker page opened in your browser. Download "Docker Desktop for Windows", run it with the default choices, restart if it asks, open Docker Desktop once, then come back and click Check again.'
  } else {
    $UI.Dk_Status.Text = 'Installing Docker Desktop. Windows will ask for permission. This can take several minutes...'
    $p = $null
    try { $p = Start-Process -FilePath 'winget' -ArgumentList 'install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements' -PassThru } catch { Log $_.Exception.Message }
    while ($p -and -not $p.HasExited -and -not $script:Closed) { Pump; Start-Sleep -Milliseconds 150 }
    SetErr $UI.Tools_Note 'Docker Desktop was installed. Restart the computer if Windows or Docker asks, then run Install Constellation again. Your answers are saved, so it continues from here.'
  }
  $UI.B_Dk.IsEnabled = $true
  $note = $UI.Tools_Note.Text
  CheckTools
  if ($note -and -not $script:ToolsOk) { SetErr $UI.Tools_Note $note }
}
function StartDocker {
  $script:Working = $true
  SetNav $false $false 'Next'; $UI.B_Dk.IsEnabled = $false; $UI.B_Recheck.IsEnabled = $false; SetErr $UI.Tools_Note ''
  $UI.Dk_Status.Text = 'Starting Docker Desktop...'
  Pump
  $started = $false
  $exe = DockerExe
  Log ('Docker Desktop found at: ' + $exe)
  if ($exe) {
    try { Start-Process -FilePath $exe -ErrorAction Stop; $started = $true } catch { Log ('could not start it: ' + $_.Exception.Message) }
  }
  if (-not $started) {
    # Newer Docker Desktop versions can be started from the docker command itself.
    $r = RunTool 'docker desktop start --detach' 60
    if ($r.Code -eq 0) { $started = $true }
  }
  $ok = $false
  $t0 = Get-Date
  $i = 0
  while (-not $script:Closed -and ((Get-Date) - $t0).TotalSeconds -lt 240) {
    $UI.Dk_Status.Text = ('Starting Docker Desktop. This can take a few minutes' + ('.' * (($i % 3) + 1)))
    if ($i -eq 4) { SetStatus 'If a Docker window asks you something, accept it.' }
    Wait 3000
    if ((RunTool 'docker info' 25 '' $null -Quiet).Code -eq 0) { $ok = $true; break }
    $i++
  }
  Log ('Docker running: ' + $ok)
  $UI.B_Dk.IsEnabled = $true
  $script:Working = $false
  CheckTools
  if (-not $ok) {
    if ($started) { SetErr $UI.Tools_Note 'Docker Desktop is taking longer than usual. Look for a Docker window and accept anything it asks. This page keeps checking and moves on by itself when Docker is running.' }
    else { SetErr $UI.Tools_Note 'Docker Desktop could not be started from here. Open Docker Desktop from the Start menu. This page keeps checking and notices when it is running.' }
  }
}
# Nothing to do on the Two tools page? Then don't make the person click Next.
function ToolsAutoNext {
  if ($script:AutoTools -and $script:ToolsOk -and -not $script:Closed -and $Pages[$script:Index].Id -eq 'Tools') {
    $script:AutoTools = $false
    ShowPage (NextIndex $script:Index 1)
  }
}
# Every few seconds on the Two tools page: has Docker come up (for example because you started it yourself)?
function QuietDockerCheck {
  if ($script:Working -or $script:Quiet -or $script:Closed) { return }
  if ($Pages[$script:Index].Id -ne 'Tools' -or $script:ToolsOk) { return }
  $script:Quiet = $true
  $ok = $false
  try {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    if (HasDocker) { $ok = ((RunTool 'docker info' 25 '' $null -Quiet).Code -eq 0) }
  } finally { $script:Quiet = $false }
  if ($ok -and -not $script:Working -and $Pages[$script:Index].Id -eq 'Tools' -and -not $script:ToolsOk) { Log 'Docker is running now'; CheckTools; ToolsAutoNext }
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
  if (-not $script:ToolsOk -and (HasDocker) -and -not (FindSf) -and $got) { SetErr $UI.Tools_Note 'The Salesforce tool was installed, but Windows has not told this window yet. Close this installer and run Install Constellation again. Your answers are saved.' }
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
    # 1. files
    InStep 1 'Copying Constellation to your computer'
    foreach ($d in @($Dest, "$Dest\config", "$Dest\data", "$Dest\secrets")) { New-Item -ItemType Directory -Force $d | Out-Null }
    Get-ChildItem -Path $Src -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
    $old = Join-Path $env:USERPROFILE 'dashboard'
    if ((Test-Path "$old\config\config.yaml") -and -not (Test-Path $CfgFile)) {
      Copy-Item "$old\config\config.yaml" $CfgFile
      if (Test-Path "$old\.env") { Copy-Item "$old\.env" "$Dest\.env" }
      if (Test-Path "$old\data") { Copy-Item "$old\data\*" "$Dest\data" -Recurse -Force }
      [void](RunTool 'docker rm -f dashboard' 60)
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
    if (-not (Test-Path "$Dest\server\index.js")) { InFail 'The app files could not be copied. Make sure you extracted the whole ZIP (right-click, Extract All) and run Install Constellation from the extracted folder.'; return }

    # 2. settings
    InStep 2 'Writing your settings'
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
    }
    if (-not (Test-Path $CfgFile)) {
      $text = ReadText "$Dest\config\config.example.yaml"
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

    # 3. build and start
    InStep 3 'Building and starting Constellation (the slow part)'
    $r = RunTool 'docker compose up -d --build --remove-orphans' 0 $Dest $UI.In_Log
    if ($script:Closed) { return }
    if ($r.Code -ne 0 -and $r.Out -match 'port is already allocated|address already in use|Ports are not available' -and (EnvValue 'DASH_PORT' '') -eq '') {
      # Something else on this computer uses port 80. Move Constellation to 8080 and try once more.
      WriteText $envFile ((ReadText $envFile).TrimEnd() + "`r`nDASH_PORT=8080`r`n")
      $UI.In_Step.Text = 'Port 80 is taken on this computer, using 8080 instead'
      $r = RunTool 'docker compose up -d --build --remove-orphans' 0 $Dest $UI.In_Log
    }
    if ($r.Code -ne 0) { InFail ('Docker could not start Constellation. Make sure Docker Desktop is open and says "Engine running", then click Try again.' + "`r`n" + (LastLines $r.Out 4)); return }
    $port = EnvValue 'DASH_PORT' '80'
    if ($port -eq '80') { $script:Base = 'http://localhost' } else { $script:Base = "http://localhost:$port" }

    # 4. wait for it to answer
    InStep 4 'Waiting for Constellation to answer'
    $up = $false
    for ($i = 0; $i -lt 40 -and -not $script:Closed; $i++) {
      try { $h = Invoke-WebRequest ($script:Base + '/api/health') -UseBasicParsing -TimeoutSec 3; if ($h.StatusCode -eq 200) { $up = $true; break } } catch { Wait 2000 }
    }
    if (-not $up) { InFail 'Constellation started but is not answering yet. Wait a minute and click Try again.'; return }

    # 5. your students + shortcut
    InStep 5 'Loading your students and adding the desktop icon'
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
    $ws = New-Object -ComObject WScript.Shell
    $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Constellation.lnk'
    $lnk = $ws.CreateShortcut($lnkPath)
    $lnk.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dest\tools\start.ps1`""
    $lnk.WorkingDirectory = $Dest
    $lnk.IconLocation = "$Dest\tools\constellation.ico"
    $lnk.Description = 'Start Constellation and open it'
    $lnk.Save()
    try { Remove-Item $AnswersFile -Force -ErrorAction SilentlyContinue } catch { }
    $script:Working = $false
    $script:Installed = $true
    ShowPage (NextIndex $script:Index 1)
    if ($warn) { SetStatus $warn }
  } catch {
    InFail ('Something unexpected stopped the install: ' + $_.Exception.Message)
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
  $UI.Done_Text.Text = 'It is installed and running on this computer, and there is a Constellation icon on your desktop. Open Constellation takes you to your dashboard.'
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
$UI.B_Dk.Add_Click({ Guard { if ($script:Working) { return }; if ($UI.B_Dk.Tag -eq 'start') { StartDocker } else { InstallDocker } } })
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
$UI.BtnSkip.Add_Click({ Guard {
  if ($script:Working) { return }
  # Skip leaves this one as it is (not set up, or as an earlier run left it) and moves on.
  $i = NextIndex $script:Index 1
  if ($i -lt $Pages.Count) { ShowPage $i }
} })
$UI.BtnBack.Add_Click({ Guard {
  if ($script:Working) { return }
  $i = NextIndex $script:Index -1
  if ($i -ge 0 -and -not ($script:Installed -and $i -le $InstallIndex)) { $script:AutoTools = $false; ShowPage $i }
} })
$UI.BtnNext.Add_Click({ Guard {
  if ($script:Working) { return }
  if ($Pages[$script:Index].Id -eq 'Done') {
    try { Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $Dest + '\tools\start.ps1"') -WindowStyle Hidden } catch { Start-Process $script:Base }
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
} })
$Win.Add_Closing({ $script:Closed = $true; $script:CancelRun = $true; try { $script:Timer.Stop() } catch { } })
$script:Timer = New-Object System.Windows.Threading.DispatcherTimer
$script:Timer.Interval = [TimeSpan]::FromSeconds(6)
$script:Timer.Add_Tick({ Guard { QuietDockerCheck } })

try {
  LoadAnswers
  ShowPage 0
  $script:Timer.Start()
  [void]$Win.ShowDialog()
} catch {
  Log ('fatal: ' + $_.Exception.Message)
  try { [System.Windows.MessageBox]::Show(('Setup stopped unexpectedly: ' + $_.Exception.Message + "`r`n`r`nDetails: " + $LogFile), 'Constellation setup', 'OK', 'Warning') | Out-Null } catch { }
  exit 1
}
exit 0
