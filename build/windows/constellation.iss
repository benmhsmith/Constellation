; Constellation for Windows: the installer (Inno Setup 6). Built by build.ps1, which passes the values below.
;
; What it does on a PC:
;   - copies the program to C:\Users\<you>\AppData\Local\Programs\Constellation (no administrator rights needed)
;   - adds Constellation to the Start menu and the desktop, and starts it quietly when you sign in to Windows
;   - opens the setup wizard (tools\setup.ps1), where everything else is set up
; Your own files (settings, history, sign-ins) live in C:\Users\<you>\Constellation and are never touched here,
; not by an update and not by uninstalling.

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
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=no
DisableFinishedPage=yes
UsePreviousAppDir=yes
CloseApplications=no
OutputDir={#OutDir}
OutputBaseFilename=Constellation-Setup-{#AppVersion}
SetupIconFile=..\..\tools\constellation.ico
UninstallDisplayIcon={app}\tools\constellation.ico
UninstallDisplayName=Constellation
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
ReadyLabel1=Setup will copy Constellation to this computer. It needs no administrator rights and does not use Docker.
ReadyLabel2b=Click Install. When the copying is done, the Constellation setup window opens and walks you through the rest.

[InstallDelete]
; An update replaces the program completely, so files that a newer version no longer has do not linger.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\tools"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation and open it"; Flags: runminimized
Name: "{autodesktop}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation and open it"; Flags: runminimized
Name: "{autoprograms}\Constellation setup"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File ""{app}\tools\setup.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Set up Constellation, or connect something you skipped"
; Starts the local server quietly when you sign in to Windows, so http://localhost is there when you want it.
Name: "{userstartup}\Constellation"; Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\tools\start.ps1"" -Background"; WorkingDir: "{app}"; IconFilename: "{app}\tools\constellation.ico"; Comment: "Start Constellation in the background"; Flags: runminimized

[Run]
; The setup wizard takes over from here. Not opened by a silent install (/VERYSILENT), which only copies files.
Filename: "{#PS}"; Parameters: "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File ""{app}\tools\setup.ps1"""; WorkingDir: "{app}"; Flags: nowait skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM constellation.exe"; Flags: runhidden; RunOnceId: "StopConstellation"

[Code]
// The running server keeps its own program file open. Stop it before files are replaced.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  rc: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM constellation.exe', '', SW_HIDE, ewWaitUntilTerminated, rc);
  Sleep(500);
  Result := '';
end;
