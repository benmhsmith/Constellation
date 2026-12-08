; Constellation for Windows: the installer (Inno Setup 6). Built by build.ps1, which passes the values below.
;
; This one window does everything, in the standard Windows setup wizard:
;   before the copying   Welcome (what to sign in to first), About you, Your students
;   the copying          the program goes to C:\Users\<you>\AppData\Local\Programs\Constellation (no administrator
;                        rights needed), icons on the desktop and in the Start menu, a quiet start at Windows sign-in,
;                        then your settings are written and Constellation is started
;   after the copying    Salesforce sign-in, Calls (Vonage), Texts (Text Request), Google Calendar, each with Skip
;   the last page        what is set up, and Open Constellation
; The pages are in the Code section at the end. The work behind their buttons is tools\setup-engine.ps1, run hidden,
; one action at a time; its reply comes back in a small INI file.
; Your own files (settings, history, sign-ins) live in C:\Users\<you>\Constellation and are never replaced here,
; not by an update and not by uninstalling.
;
; Without the pages:  Constellation-Setup-x.y.z.exe /VERYSILENT /STUDENTS=demo /NAME=Ana /EMAIL=ana@example.com
;   /STUDENTS=demo | team | own, with /TEAMFILE=<constellation-team-setup.json> or /REPORT=<link> /SFURL=<address>.
;   On a computer that is already set up, /VERYSILENT alone updates it and starts it again.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef NumVersion
  #define NumVersion "0.0.0"
#endif
#ifndef Stage
  #define Stage "stage"
#endif
#ifndef OutDir
  #define OutDir "..\..\dist"
#endif
#define PS "{sys}\WindowsPowerShell\v1.0\powershell.exe"

[Setup]
AppId={{6F0C1B52-4E0A-4C57-9D55-3B7E2C9A41D8}
AppName=Constellation
AppVersion={#AppVersion}
AppVerName=Constellation {#AppVersion}
AppPublisher=Constellation
VersionInfoVersion={#NumVersion}
DefaultDirName={localappdata}\Programs\Constellation
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableWelcomePage=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
UsePreviousAppDir=yes
CloseApplications=no
OutputDir={#OutDir}
OutputBaseFilename=Constellation-Setup-{#AppVersion}
SetupIconFile=..\..\tools\constellation.ico
UninstallDisplayIcon={app}\tools\constellation.ico
UninstallDisplayName=Constellation
WizardStyle=modern
WizardSizePercent=120
WizardResizable=no
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
SetupWindowTitle=Set up Constellation

[InstallDelete]
; An update replaces the program completely, so files that a newer version no longer has do not linger.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\tools"
; The separate "Constellation setup" window of 0.9.0 is gone: its steps are pages of this installer now.
Type: files; Name: "{autoprograms}\Constellation setup.lnk"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation and open it"; Flags: runminimized
Name: "{autodesktop}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation and open it"; Flags: runminimized
; Starts the local server quietly when you sign in to Windows, so http://localhost is there when you want it.
Name: "{userstartup}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"" -Background"; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation in the background"; Flags: runminimized

[Run]
; The check box on the last page.
Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"""; WorkingDir: "{app}"; Description: "Open Constellation"; Flags: postinstall nowait skipifsilent runminimized; Check: SetupWorked

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM constellation.exe"; Flags: runhidden; RunOnceId: "StopConstellation"

[Code]
// The setup pages. Each button runs tools\setup-engine.ps1 once, hidden, and reads its reply (see the top of this file).
const
  TR_SITE = 'https://app.textrequest.com/';
  TR_STORE = 'https://chromewebstore.google.com/search/Text%20Request';
  SF_DEFAULT = 'https://login.salesforce.com';

var
  AnswersFile, ResFile, CancelFile: String;
  Existing, Again: Boolean;
  AMode, AName, AEmail, ATeamFile, AReport, AUrl: String;
  ApplyOk, Moved, DidSignIn: Boolean;
  ApplyMsg, BaseUrl, Org, WarnText: String;
  SfFound: Boolean;
  SfUser: String;
  StudentsLine, StudentsWarn: String;
  HadVonage, HadText, CalOn, CalConnected, CalDemo, CalConfigured: Boolean;
  CalAccount: String;
  DidVonage, DidText, VoTested: Boolean;
  Working, Skipping: Boolean;
  Y: Integer;
  YouPage: TInputQueryWizardPage;
  StuPage, SfPage, CallsPage, TextsPage, CalPage: TWizardPage;
  AgainCheck: TNewCheckBox;
  RbTeam, RbOwn, RbDemo: TNewRadioButton;
  TeamBtn, SfInstallBtn, SfSignBtn, SfCheckBtn, SfStopBtn, VoBtn, TrStoreBtn, TrSiteBtn: TNewButton;
  CalFileBtn, CalConnectBtn, CalStopBtn, SkipBtn: TNewButton;
  TeamInfo, ReportLbl, UrlLbl, SfStatus, VoStatus, CalStatus: TNewStaticText;
  ReportEdit, UrlEdit, VoEdit: TNewEdit;

// -- small helpers ------------------------------------------------------
// A wrapped line of text at the running top (Y). Lines = 0 fits the text; otherwise room for that many lines,
// for text that changes later.
function AddText(Page: TWizardPage; const S: String; Left, Lines: Integer): TNewStaticText;
begin
  Result := TNewStaticText.Create(Page);
  Result.Parent := Page.Surface;
  Result.AutoSize := False;
  Result.WordWrap := True;
  Result.Left := Left;
  Result.Top := Y;
  Result.Width := Page.SurfaceWidth - Left;
  Result.Caption := S;
  if Lines = 0 then
    Result.AdjustHeight
  else
    Result.Height := ScaleY(15) * Lines;
  Y := Y + Result.Height + ScaleY(8);
end;

function AddButton(Page: TWizardPage; const S: String; Left, Width: Integer): TNewButton;
begin
  Result := TNewButton.Create(Page);
  Result.Parent := Page.Surface;
  Result.Left := Left;
  Result.Top := Y;
  Result.Width := Width;
  Result.Height := ScaleY(25);
  Result.Caption := S;
end;

function AddEdit(Page: TWizardPage; Left, Width: Integer): TNewEdit;
begin
  Result := TNewEdit.Create(Page);
  Result.Parent := Page.Surface;
  Result.Left := Left;
  Result.Top := Y;
  Result.Width := Width;
end;

function AddRadio(Page: TWizardPage; const S: String): TNewRadioButton;
begin
  Result := TNewRadioButton.Create(Page);
  Result.Parent := Page.Surface;
  Result.Left := 0;
  Result.Top := Y;
  Result.Width := Page.SurfaceWidth;
  Result.Height := ScaleY(19);
  Result.Caption := S;
  Y := Y + Result.Height + ScaleY(4);
end;

function Digits(const S: String): String;
var
  i: Integer;
begin
  Result := '';
  for i := 1 to Length(S) do
    if (S[i] >= '0') and (S[i] <= '9') then
      Result := Result + S[i];
end;

// Chrome when it is there (the Text Request extension lives in Chrome), otherwise the default browser.
procedure OpenInChrome(const Url: String);
var
  rc: Integer;
  Exe: String;
begin
  Exe := ExpandConstant('{commonpf}\Google\Chrome\Application\chrome.exe');
  if not FileExists(Exe) then
    Exe := ExpandConstant('{commonpf32}\Google\Chrome\Application\chrome.exe');
  if not FileExists(Exe) then
    Exe := ExpandConstant('{localappdata}\Google\Chrome\Application\chrome.exe');
  if FileExists(Exe) then
    Exec(Exe, Url, '', SW_SHOWNORMAL, ewNoWait, rc)
  else
    ShellExec('open', Url, '', '', SW_SHOWNORMAL, ewNoWait, rc);
end;

// One value from the engine's last reply.
function R(const Key: String): String;
begin
  Result := GetIniString('r', Key, '', ResFile);
end;

// Runs one engine action and waits. The window keeps answering clicks while it waits, so callers set Working first.
function Engine(const Action, More: String): Boolean;
var
  rc: Integer;
  Params: String;
begin
  DeleteFile(ResFile);
  DeleteFile(CancelFile);
  Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\tools\setup-engine.ps1') + '"' +
    ' -Action ' + Action + ' -Out "' + ResFile + '" -CancelFile "' + CancelFile + '"' + More;
  Log('engine: ' + Action);
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, rc) then
  begin
    Result := False;
    exit;
  end;
  Result := (GetIniString('r', 'ok', '0', ResFile) = '1');
  Log('engine: ' + Action + ' ok=' + GetIniString('r', 'ok', '0', ResFile) + ' ' + R('msg'));
end;

// "Stop waiting": the engine sees this file and returns.
procedure StopWaiting(Sender: TObject);
begin
  SaveStringToFile(CancelFile, '1', False);
end;

procedure SetBusy(B: Boolean);
begin
  Working := B;
  WizardForm.NextButton.Enabled := not B;
  WizardForm.BackButton.Enabled := not B;
  SkipBtn.Enabled := not B;
  SfInstallBtn.Enabled := not B;
  SfSignBtn.Enabled := not B;
  SfCheckBtn.Enabled := not B;
  VoBtn.Enabled := not B;
  TrStoreBtn.Enabled := not B;
  TrSiteBtn.Enabled := not B;
  CalFileBtn.Enabled := not B;
  CalConnectBtn.Enabled := not B;
end;

// The "Open Constellation" check box on the last page is only there when it started.
function SetupWorked: Boolean;
begin
  Result := ApplyOk;
end;

// -- your students ------------------------------------------------------
// Reads the student report once and matches its columns, for the last page.
procedure ReadStudents;
var
  Miss: String;
begin
  StudentsLine := '';
  StudentsWarn := '';
  if Org = 'demo' then exit;
  if (not Existing) and (AMode = 'own') and (AReport = '') then
  begin
    StudentsLine := 'Students: no report yet. In Constellation, open Outreach and click Add a report.';
    exit;
  end;
  if Engine('students', '') then
  begin
    if R('demo') = '1' then exit;
    if R('name') = '1' then
    begin
      StudentsLine := 'Students: ' + R('rows') + ' rows in "' + R('report') + '"';
      Miss := '';
      if R('phone') <> '1' then Miss := 'phone';
      if R('email') <> '1' then
      begin
        if Miss <> '' then Miss := Miss + ' or ';
        Miss := Miss + 'email';
      end;
      if Miss <> '' then
        StudentsWarn := 'Your report has no ' + Miss + ' column that Constellation could find. Add it to the report in Salesforce, or pick it in Settings, Report fields.';
    end
    else
    begin
      StudentsLine := 'Students: the report was read, but the student name column was not found';
      StudentsWarn := 'Open Settings, Report fields, and pick the column that holds the student name.';
    end;
  end
  else
  begin
    StudentsLine := 'Students: no report loaded yet';
    StudentsWarn := 'Your student report could not be read';
    if R('msg') <> '' then StudentsWarn := StudentsWarn + ' (' + R('msg') + ')';
    StudentsWarn := StudentsWarn + '. Open Settings, Report links, and paste the report address.';
  end;
end;

procedure SyncStudents(Sender: TObject);
begin
  TeamBtn.Enabled := RbTeam.Checked;
  TeamInfo.Enabled := RbTeam.Checked;
  ReportLbl.Enabled := RbOwn.Checked;
  ReportEdit.Enabled := RbOwn.Checked;
  UrlLbl.Enabled := RbOwn.Checked;
  UrlEdit.Enabled := RbOwn.Checked;
end;

function LooksLikeTeamFile(const F: String): Boolean;
var
  S: AnsiString;
begin
  Result := False;
  if not FileExists(F) then exit;
  if not LoadStringFromFile(F, S) then exit;
  Result := Pos('constellationSetup', String(S)) > 0;
end;

procedure ShowTeamFile;
begin
  if ATeamFile = '' then
    TeamInfo.Caption := 'It is called constellation-team-setup.json.'
  else
    TeamInfo.Caption := 'Chosen: ' + ExtractFileName(ATeamFile);
end;

procedure ChooseTeamFile(Sender: TObject);
var
  F: String;
begin
  F := ATeamFile;
  if not GetOpenFileName('Choose the setup file from your teammate', F, ExpandConstant('{userdocs}'), 'Setup file (*.json)|*.json|All files (*.*)|*.*', 'json') then exit;
  if LooksLikeTeamFile(F) then
  begin
    ATeamFile := F;
    ShowTeamFile;
  end
  else
    MsgBox('That is not a Constellation team setup file. Ask your teammate for constellation-team-setup.json (they make it in Settings, last card).', mbError, MB_OK);
end;

function CheckYou: Boolean;
begin
  Result := False;
  AName := Trim(YouPage.Values[0]);
  AEmail := Trim(YouPage.Values[1]);
  if AName = '' then
  begin
    MsgBox('Type your first name. It signs your texts and emails.', mbError, MB_OK);
    exit;
  end;
  if (Pos('@', AEmail) < 2) or (Pos('.', AEmail) = 0) or (Pos(' ', AEmail) > 0) then
  begin
    MsgBox('Type your work email address, for example ana@example.com.', mbError, MB_OK);
    exit;
  end;
  Result := True;
end;

function CheckStudents: Boolean;
var
  U: String;
begin
  Result := False;
  if RbTeam.Checked then
  begin
    AMode := 'team';
    if not LooksLikeTeamFile(ATeamFile) then
    begin
      MsgBox('Click "Choose the file..." and pick the setup file from your teammate, or pick one of the other two choices.', mbError, MB_OK);
      exit;
    end;
  end
  else if RbOwn.Checked then
  begin
    AMode := 'own';
    AReport := Trim(ReportEdit.Text);
    U := Trim(UrlEdit.Text);
    while Copy(U, Length(U), 1) = '/' do
      Delete(U, Length(U), 1);
    if U = '' then U := SF_DEFAULT;
    if (Pos('https://', Lowercase(U)) <> 1) or (Pos('.salesforce.com', Lowercase(U)) = 0) or (Pos(' ', U) > 0) then
    begin
      MsgBox('The Salesforce address should look like https://yourschool.my.salesforce.com. If you are not sure, use ' + SF_DEFAULT + '.', mbError, MB_OK);
      exit;
    end;
    AUrl := U;
  end
  else
    AMode := 'demo';
  Result := True;
end;

// -- Salesforce sign-in -------------------------------------------------
procedure SfShow(const Msg: String);
var
  S: String;
begin
  SfInstallBtn.Visible := not SfFound;
  SfCheckBtn.Visible := not SfFound;
  SfSignBtn.Visible := SfFound;
  SfStopBtn.Visible := False;
  if not SfFound then
    S := 'The Salesforce sign-in tool is not on this computer yet. Click Install the Salesforce tool and go through its installer with the default choices.'
  else if SfUser <> '' then
  begin
    S := 'Signed in as ' + SfUser + '. Click Next.';
    SfSignBtn.Caption := 'Sign in as someone else';
  end
  else
  begin
    S := 'Click the button. Sign in on the page that opens, click Allow, then come back here.';
    SfSignBtn.Caption := 'Sign in to Salesforce';
  end;
  if Msg <> '' then S := Msg;
  SfStatus.Caption := S;
end;

procedure SfRead;
begin
  SfFound := (R('found') = '1');
  SfUser := R('user');
end;

procedure SfCheck(Sender: TObject);
var
  Ok: Boolean;
begin
  if Working then exit;
  SetBusy(True);
  SfStatus.Caption := 'Checking...';
  try
    Ok := Engine('sf-status', '');
    if Ok then SfRead;
  finally
    SetBusy(False);
  end;
  if SfFound then SfShow('') else SfShow('It is not there yet. If its installer is still open, finish it, then click Check again.');
end;

procedure SfInstall(Sender: TObject);
var
  Ok: Boolean;
  Msg: String;
begin
  if Working then exit;
  SetBusy(True);
  SfStopBtn.Visible := True;
  SfStatus.Caption := 'Downloading the tool from Salesforce. Its own installer opens next: click through it with the default choices. This can take a few minutes.';
  Msg := '';
  try
    Ok := Engine('sf-install', '');
    if Ok then SfFound := True else Msg := R('msg');
  finally
    SetBusy(False);
  end;
  if Msg = 'Stopped.' then Msg := '';
  SfShow(Msg);
end;

procedure SfSignIn(Sender: TObject);
var
  Ok: Boolean;
  Msg: String;
begin
  if Working then exit;
  SetBusy(True);
  SfStopBtn.Visible := True;
  SfStatus.Caption := 'A Salesforce page opened in your browser. Sign in there, click Allow, then come back here. This page moves on by itself.';
  Msg := '';
  try
    Ok := Engine('sf-login', '');
    if Ok then
    begin
      SfUser := R('user');
      DidSignIn := True;
    end
    else
      Msg := R('msg');
  finally
    SetBusy(False);
  end;
  if Msg = 'Stopped.' then Msg := '';
  SfShow(Msg);
  // Signed in: move on without another click.
  if Ok then WizardForm.NextButton.OnClick(WizardForm.NextButton);
end;

// -- calls and texts ----------------------------------------------------
procedure VoShow;
begin
  VoTested := False;
  if HadVonage or DidVonage then
    VoStatus.Caption := 'Already set up on this computer. Click It works.'
  else
    VoStatus.Caption := '';
end;

procedure TestCall(Sender: TObject);
var
  D: String;
  rc: Integer;
begin
  if Working then exit;
  D := Digits(VoEdit.Text);
  if Length(D) = 11 then
    if D[1] = '1' then Delete(D, 1, 1);
  if Length(D) <> 10 then
  begin
    VoStatus.Caption := 'Type a 10-digit number first, for example your own cell.';
    exit;
  end;
  if ShellExec('open', 'tel:' + D, '', '', SW_SHOWNORMAL, ewNoWait, rc) then
  begin
    VoTested := True;
    VoStatus.Caption := 'Did the Vonage app open with your number filled in? Click It works. If Windows asked which app to use, pick Vonage and tick Always.';
  end
  else
    VoStatus.Caption := 'Windows has no app for phone numbers yet. Open the Vonage app once and sign in, then test again. Or click Skip.';
end;

procedure OpenStore(Sender: TObject);
begin
  OpenInChrome(TR_STORE);
end;

procedure OpenTrSite(Sender: TObject);
begin
  OpenInChrome(TR_SITE);
end;

// -- Google Calendar ----------------------------------------------------
procedure CalRead;
begin
  CalConnected := (R('connected') = '1');
  CalDemo := (R('demo') = '1');
  CalConfigured := (R('configured') = '1');
  CalAccount := R('account');
end;

procedure CalShow(const Msg: String);
var
  S: String;
begin
  CalStopBtn.Visible := False;
  CalFileBtn.Enabled := not CalDemo;
  CalConnectBtn.Enabled := CalConfigured and not CalDemo;
  if CalDemo then
    S := 'Showing practice events for now. Click Next. Connect your own calendar later in Settings.'
  else if CalConnected then
  begin
    S := 'Google Calendar is connected';
    if CalAccount <> '' then S := S + ' as ' + CalAccount;
    S := S + '. Click Next.';
  end
  else if CalConfigured then
    S := 'The Google file is in place. Click 2, Connect Google Calendar.'
  else
    S := '';
  if Msg <> '' then S := Msg;
  CalStatus.Caption := S;
end;

procedure CalRefresh;
var
  Ok: Boolean;
begin
  if Working then exit;
  SetBusy(True);
  try
    Ok := Engine('cal-status', '');
    if Ok then CalRead;
  finally
    SetBusy(False);
  end;
  CalShow('');
end;

procedure CalChoose(Sender: TObject);
var
  F, Msg: String;
  Ok: Boolean;
begin
  if Working then exit;
  F := '';
  if not GetOpenFileName('Choose the Google OAuth client JSON file', F, ExpandConstant('{userdocs}'), 'Google file (*.json)|*.json|All files (*.*)|*.*', 'json') then exit;
  SetBusy(True);
  Msg := '';
  try
    Ok := Engine('cal-client', ' -File "' + F + '"');
    if Ok then CalRead else Msg := R('msg');
  finally
    SetBusy(False);
  end;
  CalShow(Msg);
end;

procedure CalConnect(Sender: TObject);
var
  Msg: String;
  Ok: Boolean;
begin
  if Working then exit;
  SetBusy(True);
  CalStopBtn.Visible := True;
  CalStatus.Caption := 'A Google page opened in your browser. Pick your account and click Allow, then come back here. This page notices by itself.';
  Msg := '';
  try
    Ok := Engine('cal-connect', '');
    if not Ok then Msg := R('msg');
    if R('configured') <> '' then CalRead;
  finally
    SetBusy(False);
  end;
  if Msg = 'Stopped.' then Msg := '';
  CalShow(Msg);
end;

// -- the last page ------------------------------------------------------
procedure FinishText;
var
  S, B: String;
  Bottom: Integer;
begin
  B := '  ' + #$2022 + '  ';
  if not ApplyOk then
  begin
    WizardForm.FinishedHeadingLabel.Caption := 'Constellation is installed, but it did not start';
    S := ApplyMsg + #13#10#13#10 + 'Restart the computer and run this installer again. If it still does not start, send whoever helps you this file:' + #13#10 +
      ExpandConstant('{%TEMP}\constellation-setup.log');
  end
  else
  begin
    if Existing then
      WizardForm.FinishedHeadingLabel.Caption := 'Constellation is up to date'
    else
      WizardForm.FinishedHeadingLabel.Caption := 'Constellation is ready';
    S := 'It is running on this computer. The Constellation icon is on your desktop and in the Start menu, and it starts by itself when you sign in to Windows.';
    if Moved then S := S + ' Its address here is ' + BaseUrl + '.';
    S := S + #13#10#13#10 + 'What is set up:' + #13#10;
    if Org = 'demo' then
      S := S + B + 'Practice students. Switch to your own in Settings.' + #13#10
    else
    begin
      if SfUser <> '' then
        S := S + B + 'Salesforce: signed in as ' + SfUser + #13#10
      else
        S := S + B + 'Salesforce: not signed in yet. Run this installer again to sign in.' + #13#10;
      if StudentsLine <> '' then S := S + B + StudentsLine + #13#10;
    end;
    if HadVonage or DidVonage then S := S + B + 'Calls: Vonage' + #13#10 else S := S + B + 'Calls: skipped' + #13#10;
    if HadText or DidText then S := S + B + 'Texts: Text Request' + #13#10 else S := S + B + 'Texts: skipped' + #13#10;
    if CalOn then
    begin
      if CalConnected then S := S + B + 'Calendar: Google Calendar' + #13#10
      else if CalDemo then S := S + B + 'Calendar: practice events' + #13#10
      else S := S + B + 'Calendar: skipped' + #13#10;
    end;
    S := S + #13#10 + 'Anything you skipped is under Settings inside Constellation.';
    if StudentsWarn <> '' then S := S + #13#10#13#10 + StudentsWarn;
    if WarnText <> '' then S := S + #13#10#13#10 + WarnText;
  end;
  Bottom := WizardForm.RunList.Top + WizardForm.RunList.Height;
  WizardForm.FinishedLabel.Caption := S;
  WizardForm.FinishedLabel.AdjustHeight;
  WizardForm.RunList.Top := WizardForm.FinishedLabel.Top + WizardForm.FinishedLabel.Height + ScaleY(10);
  if Bottom - WizardForm.RunList.Top >= ScaleY(22) then
    WizardForm.RunList.Height := Bottom - WizardForm.RunList.Top
  else
    WizardForm.RunList.Height := ScaleY(22);
end;

// -- writing your answers and starting Constellation --------------------
procedure WriteAnswers;
var
  L: TArrayOfString;
begin
  if WizardSilent and (AMode = '') then AMode := 'demo';
  SetArrayLength(L, 7);
  L[0] := '[a]';
  L[1] := 'Name=' + AName;
  L[2] := 'Email=' + AEmail;
  L[3] := 'Mode=' + AMode;
  L[4] := 'TeamFile=' + ATeamFile;
  L[5] := 'Report=' + AReport;
  L[6] := 'LoginUrl=' + AUrl;
  SaveStringsToUTF8File(AnswersFile, L, False);
end;

// After the copying: write the settings, start Constellation, and look at what is already connected.
procedure RunApply;
begin
  WizardForm.StatusLabel.Caption := 'Starting Constellation. This takes less than a minute.';
  WizardForm.FilenameLabel.Caption := '';
  WizardForm.CancelButton.Enabled := False;
  Working := True;
  try
    ApplyOk := Engine('apply', ' -Answers "' + AnswersFile + '"');
    if ApplyOk then
    begin
      BaseUrl := R('base');
      Moved := (R('moved') = '1');
      Org := R('org');
      WarnText := R('warn');
      CalOn := True;
      if Engine('status', '') then
      begin
        HadVonage := (R('vonage') = '1');
        HadText := (R('text') = '1');
        CalOn := (R('calOn') = '1');
        CalConnected := (R('calConnected') = '1');
        CalDemo := (R('calDemo') = '1');
      end;
      if Engine('sf-status', '') then SfRead;
      // Remembers that setup ran here, so the app does not offer its own first-run steps.
      Engine('flags', '');
      if (not Existing) and (SfUser <> '') then
      begin
        WizardForm.StatusLabel.Caption := 'Reading your student report...';
        ReadStudents;
      end;
    end
    else
    begin
      ApplyMsg := R('msg');
      if ApplyMsg = '' then ApplyMsg := 'Constellation was installed, but its setup helper could not run.';
      Log('apply failed: ' + ApplyMsg);
    end;
  finally
    Working := False;
  end;
  DeleteFile(AnswersFile);
end;

procedure SkipClick(Sender: TObject);
begin
  if Working then exit;
  Skipping := True;
  try
    WizardForm.NextButton.OnClick(WizardForm.NextButton);
  finally
    Skipping := False;
  end;
end;

// -- the wizard ---------------------------------------------------------
function InitializeSetup: Boolean;
begin
  Existing := FileExists(ExpandConstant('{%USERPROFILE}\Constellation\config\config.yaml'));
  AMode := Lowercase(ExpandConstant('{param:STUDENTS|}'));
  if (AMode <> 'team') and (AMode <> 'own') and (AMode <> 'demo') then AMode := '';
  AName := ExpandConstant('{param:NAME|}');
  AEmail := ExpandConstant('{param:EMAIL|}');
  ATeamFile := ExpandConstant('{param:TEAMFILE|}');
  AReport := ExpandConstant('{param:REPORT|}');
  AUrl := ExpandConstant('{param:SFURL|}');
  Result := True;
end;

procedure InitializeWizard;
var
  B: String;
  W: Integer;
begin
  AnswersFile := ExpandConstant('{tmp}\cst-answers.ini');
  ResFile := ExpandConstant('{tmp}\cst-reply.ini');
  CancelFile := ExpandConstant('{tmp}\cst-stop.flag');
  B := '  ' + #$2022 + '  ';

  // Welcome
  if Existing then
  begin
    WizardForm.WelcomeLabel1.Caption := 'Update Constellation';
    WizardForm.WelcomeLabel2.Caption := 'This puts version {#AppVersion} on this computer and starts Constellation again. Your settings, history and sign-ins stay exactly as they are.' + #13#10#13#10 +
      'Want to redo a connection (Salesforce, calls, texts, calendar)? Tick the box and each step is shown again, with Skip.';
    WizardForm.WelcomeLabel2.AdjustHeight;
    AgainCheck := TNewCheckBox.Create(WizardForm);
    AgainCheck.Parent := WizardForm.WelcomePage;
    AgainCheck.Left := WizardForm.WelcomeLabel2.Left;
    AgainCheck.Top := WizardForm.WelcomeLabel2.Top + WizardForm.WelcomeLabel2.Height + ScaleY(14);
    AgainCheck.Width := WizardForm.WelcomeLabel2.Width;
    AgainCheck.Height := ScaleY(19);
    AgainCheck.Caption := 'Go through every connection step again';
  end
  else
  begin
    WizardForm.WelcomeLabel1.Caption := 'Set up Constellation';
    WizardForm.WelcomeLabel2.Caption := 'About 10 minutes, one small step per page, all in this window.' + #13#10#13#10 +
      'Before you click Next, sign in to the ones you use, in Chrome:' + #13#10 +
      B + 'Salesforce, with your work account' + #13#10 +
      B + 'Gmail, your work email' + #13#10 +
      B + 'Text Request: the website, not only the extension' + #13#10 +
      B + 'Vonage: the desktop app, signed in' + #13#10 +
      B + 'Google Calendar: have the Google OAuth client JSON file from a teammate' + #13#10#13#10 +
      'Don''t use one of them? You can skip its step.' + #13#10#13#10 +
      'Setting up never changes anything in Salesforce. Constellation runs only on this computer.';
  end;

  // About you
  YouPage := CreateInputQueryPage(wpWelcome, 'About you', 'Your first name signs your texts and emails.',
    'Email buttons open Gmail as your work account.');
  YouPage.Add('First name:', False);
  YouPage.Add('Work email:', False);
  YouPage.Values[0] := AName;
  YouPage.Values[1] := AEmail;

  // Your students
  StuPage := CreateCustomPage(YouPage.ID, 'Your students', 'Which students should Constellation show? You can change it later in Settings.');
  W := ScaleX(18);
  Y := 0;
  RbTeam := AddRadio(StuPage, 'A teammate gave me a setup file (easiest)');
  TeamBtn := AddButton(StuPage, 'Choose the file...', W, ScaleX(130));
  Y := Y + ScaleY(5);
  TeamInfo := AddText(StuPage, '', W + ScaleX(140), 1);
  Y := Y + ScaleY(8);
  RbOwn := AddRadio(StuPage, 'I have a link to my own Salesforce report');
  ReportLbl := AddText(StuPage, 'Report link. Open the report in Salesforce and copy the whole address bar. Not sure yet? Leave it empty.', W, 0);
  Y := Y - ScaleY(4);
  ReportEdit := AddEdit(StuPage, W, StuPage.SurfaceWidth - W);
  Y := Y + ReportEdit.Height + ScaleY(8);
  UrlLbl := AddText(StuPage, 'Salesforce address. Usually already right.', W, 0);
  Y := Y - ScaleY(4);
  UrlEdit := AddEdit(StuPage, W, StuPage.SurfaceWidth - W);
  Y := Y + UrlEdit.Height + ScaleY(14);
  RbDemo := AddRadio(StuPage, 'Just show me practice students for now');
  AddText(StuPage, 'Made-up students. Nothing touches Salesforce.', W, 0);
  ReportEdit.Text := AReport;
  if AUrl <> '' then UrlEdit.Text := AUrl else UrlEdit.Text := SF_DEFAULT;
  if AMode = 'own' then RbOwn.Checked := True
  else if AMode = 'demo' then RbDemo.Checked := True
  else RbTeam.Checked := True;
  if not LooksLikeTeamFile(ATeamFile) then ATeamFile := '';
  ShowTeamFile;
  RbTeam.OnClick := @SyncStudents;
  RbOwn.OnClick := @SyncStudents;
  RbDemo.OnClick := @SyncStudents;
  TeamBtn.OnClick := @ChooseTeamFile;
  SyncStudents(nil);

  // Salesforce sign-in (after the copying)
  SfPage := CreateCustomPage(wpInfoAfter, 'Sign in to Salesforce', 'Constellation uses your own Salesforce sign-in. It never sees your password.');
  Y := 0;
  SfStatus := AddText(SfPage, '', 0, 4);
  SfSignBtn := AddButton(SfPage, 'Sign in to Salesforce', 0, ScaleX(190));
  SfInstallBtn := AddButton(SfPage, 'Install the Salesforce tool', 0, ScaleX(190));
  SfCheckBtn := AddButton(SfPage, 'Check again', ScaleX(200), ScaleX(110));
  SfStopBtn := AddButton(SfPage, 'Stop waiting', ScaleX(320), ScaleX(110));
  Y := Y + ScaleY(25) + ScaleY(16);
  AddText(SfPage, 'The sign-in tool is made by Salesforce. It keeps your sign-in on this computer. Not ready to sign in? Click Skip and run this installer again later.', 0, 0);
  SfSignBtn.OnClick := @SfSignIn;
  SfInstallBtn.OnClick := @SfInstall;
  SfCheckBtn.OnClick := @SfCheck;
  SfStopBtn.OnClick := @StopWaiting;

  // Calls
  CallsPage := CreateCustomPage(SfPage.ID, 'Calls', 'Do you call students with Vonage?');
  Y := 0;
  AddText(CallsPage, 'Test it once. Type your own cell number and click Test a call. The Vonage app should open with your number filled in.', 0, 0);
  Y := Y + ScaleY(4);
  AddText(CallsPage, 'Your cell number:', 0, 0);
  Y := Y - ScaleY(4);
  VoEdit := AddEdit(CallsPage, 0, ScaleX(170));
  Y := Y - ScaleY(1);
  VoBtn := AddButton(CallsPage, 'Test a call', ScaleX(180), ScaleX(110));
  Y := Y + ScaleY(25) + ScaleY(12);
  VoStatus := AddText(CallsPage, '', 0, 3);
  AddText(CallsPage, 'Don''t use Vonage, or it didn''t open? Click Skip. You can set it up later in Settings.', 0, 0);
  VoBtn.OnClick := @TestCall;

  // Texts
  TextsPage := CreateCustomPage(CallsPage.ID, 'Texts', 'Do you text students with Text Request?');
  Y := 0;
  AddText(TextsPage, 'Two things make the Text button work. Do both in Chrome, then click I have it.', 0, 0);
  Y := Y + ScaleY(4);
  AddText(TextsPage, '1.  Add the Text Request extension.', 0, 0);
  TrStoreBtn := AddButton(TextsPage, 'Get the Chrome extension', W, ScaleX(190));
  Y := Y + ScaleY(25) + ScaleY(14);
  AddText(TextsPage, '2.  Sign in on the Text Request website. The extension alone is not enough: without this, Text opens nothing.', 0, 0);
  TrSiteBtn := AddButton(TextsPage, 'Sign in to Text Request', W, ScaleX(190));
  Y := Y + ScaleY(25) + ScaleY(16);
  AddText(TextsPage, 'Don''t use Text Request? Click Skip. You can set it up later in Settings.', 0, 0);
  TrStoreBtn.OnClick := @OpenStore;
  TrSiteBtn.OnClick := @OpenTrSite;

  // Calendar
  CalPage := CreateCustomPage(TextsPage.ID, 'Calendar', 'Do you want your Google Calendar in Constellation?');
  Y := 0;
  AddText(CalPage, 'Choose the Google OAuth client JSON file, then click Connect. Constellation can only read your events.', 0, 0);
  Y := Y + ScaleY(4);
  CalFileBtn := AddButton(CalPage, '1.  Choose the JSON file...', 0, ScaleX(210));
  Y := Y + ScaleY(25) + ScaleY(8);
  CalConnectBtn := AddButton(CalPage, '2.  Connect Google Calendar', 0, ScaleX(210));
  CalStopBtn := AddButton(CalPage, 'Stop waiting', ScaleX(220), ScaleX(110));
  Y := Y + ScaleY(25) + ScaleY(12);
  CalStatus := AddText(CalPage, '', 0, 3);
  AddText(CalPage, 'Don''t have the file? Click Skip. You can add it later in Settings.', 0, 0);
  CalFileBtn.OnClick := @CalChoose;
  CalConnectBtn.OnClick := @CalConnect;
  CalStopBtn.OnClick := @StopWaiting;
  CalStopBtn.Visible := False;

  // Skip sits where Cancel was: after the copying there is nothing left to cancel.
  SkipBtn := TNewButton.Create(WizardForm);
  SkipBtn.Parent := WizardForm.CancelButton.Parent;
  SkipBtn.Left := WizardForm.CancelButton.Left;
  SkipBtn.Top := WizardForm.CancelButton.Top;
  SkipBtn.Width := WizardForm.CancelButton.Width;
  SkipBtn.Height := WizardForm.CancelButton.Height;
  SkipBtn.Caption := 'Skip';
  SkipBtn.Visible := False;
  SkipBtn.OnClick := @SkipClick;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := False;
  if (PageID = YouPage.ID) or (PageID = StuPage.ID) then
    Result := Existing or WizardSilent
  else if PageID = SfPage.ID then
    Result := WizardSilent or (not ApplyOk) or (Org = 'demo') or ((SfUser <> '') and not Again)
  else if PageID = CallsPage.ID then
    Result := WizardSilent or (not ApplyOk) or ((Existing or HadVonage) and not Again)
  else if PageID = TextsPage.ID then
    Result := WizardSilent or (not ApplyOk) or ((Existing or HadText) and not Again)
  else if PageID = CalPage.ID then
    Result := WizardSilent or (not ApplyOk) or (not CalOn) or ((Existing or CalConnected or CalDemo) and not Again);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Ok: Boolean;
begin
  Result := True;
  if WizardSilent then exit;
  if Working then
  begin
    Result := False;
    exit;
  end;
  if CurPageID = wpWelcome then
  begin
    if Existing then Again := AgainCheck.Checked;
  end
  else if CurPageID = YouPage.ID then
    Result := CheckYou
  else if CurPageID = StuPage.ID then
    Result := CheckStudents
  else if CurPageID = SfPage.ID then
  begin
    if Skipping then exit;
    if SfUser = '' then
    begin
      SfShow('Sign in first, or click Skip to do it later.');
      Result := False;
      exit;
    end;
    if (not Existing) or DidSignIn then
    begin
      SetBusy(True);
      SfStatus.Caption := 'Signed in as ' + SfUser + '. Reading your student report...';
      try
        ReadStudents;
      finally
        SetBusy(False);
      end;
    end;
  end
  else if CurPageID = CallsPage.ID then
  begin
    if Skipping then exit;
    if not (VoTested or HadVonage or DidVonage) then
    begin
      VoStatus.Caption := 'Click Test a call first. Or click Skip if you don''t use Vonage.';
      Result := False;
      exit;
    end;
    SetBusy(True);
    try
      Ok := Engine('flags', ' -Vonage 1');
    finally
      SetBusy(False);
    end;
    DidVonage := True;
  end
  else if CurPageID = TextsPage.ID then
  begin
    if Skipping then exit;
    SetBusy(True);
    try
      Ok := Engine('flags', ' -Text 1');
    finally
      SetBusy(False);
    end;
    DidText := True;
  end
  else if CurPageID = CalPage.ID then
  begin
    if Skipping then exit;
    if not (CalConnected or CalDemo) then
    begin
      CalShow('Connect first. Or click Skip to add your calendar later.');
      Result := False;
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  SkipBtn.Visible := (CurPageID = SfPage.ID) or (CurPageID = CallsPage.ID) or (CurPageID = TextsPage.ID) or (CurPageID = CalPage.ID);
  if SkipBtn.Visible then WizardForm.CancelButton.Visible := False;
  // The last page before the copying: say what the button does.
  if (CurPageID = StuPage.ID) or ((CurPageID = wpWelcome) and Existing) then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
  if CurPageID = SfPage.ID then
    SfShow('')
  else if CurPageID = CallsPage.ID then
  begin
    WizardForm.NextButton.Caption := 'It works';
    VoShow;
  end
  else if CurPageID = TextsPage.ID then
    WizardForm.NextButton.Caption := 'I have it'
  else if CurPageID = CalPage.ID then
    CalRefresh
  else if CurPageID = wpFinished then
    FinishText;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssInstall then WriteAnswers;
  if CurStep = ssPostInstall then RunApply;
end;

// The running server keeps its own program file open. Stop it before files are replaced.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  rc: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM constellation.exe', '', SW_HIDE, ewWaitUntilTerminated, rc);
  Sleep(500);
  Result := '';
end;
