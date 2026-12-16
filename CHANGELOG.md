# Changelog

Full design history lives outside the repo. Each release's notes are on the GitHub Releases page.

## Unreleased
Constellation on Arch Linux.
- New Arch package `constellation-desktop-<version>-1-any.pkg.tar.zst` (`build/linux/PKGBUILD`, built by `build/linux/build.sh`):
  the same app, run by the system's Node.js 24+ as a systemd user service, opened in Chrome as an app window.
  App-menu entry, icon, and a `constellation` command (`setup`, `signin`, `start`, `stop`, `restart`, `status`, `logs`).
- `constellation setup` asks the Windows installer's questions in a terminal and can install Salesforce's `sf` tool for you. Options for a scripted setup: `--yes --students demo|team|own ...`.
- Your files on Linux are in the usual folders: `~/.config/constellation`, `~/.local/share/constellation` and
  `~/.local/state/constellation`. An existing `~/Constellation` keeps working where it is.
- In a terminal, `constellation`, `setup`, `start` and `restart` open with a title drawn for that terminal: full color,
  256 colors, 16 colors, no color or plain ASCII. `CONSTELLATION_HEADER=off` hides it.
- `constellation calendar` connects Google Calendar. Setup finds Google's sign-in file in your Downloads folder; a typed
  path can have quotes, `~` or just the file name, Tab completes it, and a wrong one can be tried again.
- Salesforce: a sign-in made while Constellation is running now works straight away. Before, the app kept saying
  "No authorization information found" until its server was restarted, even after **Find my sign-in**.
- Linux: the background service no longer uses PrivateTmp, which failed to start on kernels without unprivileged user
  namespaces (linux-hardened). `CONSTELLATION_HOME` and `XDG_*_HOME` set in your shell now reach the service.
  `constellation` refuses to run as root (`sudo constellation setup` would have set it up for root). pacman says
  what to run after an update and before removing it.
- The Arch package is named `constellation-desktop`, not `constellation`: the AUR has an unrelated app called
  `constellation` (3.x), and `yay`/`paru` replaced test builds with it during a system update. The new package
  removes an old `constellation` build when you install it, and CI fails if the new name ever turns up in the Arch
  repos or the AUR. The command, service and folders keep the name `constellation`.
- Address on Linux is http://localhost:8080 (port 80 needs root there).
- Settings words its Salesforce sign-in help for Linux (`constellation signin`) when running there. `/api/panels`
  now says which system it runs on.
- CI builds the package in a clean Arch container and installs, sets up, restarts, updates and removes it. Releases
  attach it next to the Windows installer.
- Windows: the Salesforce sign-in fix above, and the Google sign-in page says "setup window" instead of "installer window".
## v0.11.0 (2026-12-09)
Calendars you subscribe to show up in Constellation. Text slides the Text Request panel out, with no new tab.

Calendar
- The Calendar page, Next event and today's list now include every calendar that is ticked in your Google Calendar:
  your own plus the ones you subscribe to. Each calendar has its own colour, and its events say whose they are.
- A switch per calendar under the view hides or shows it here. Nothing changes in Google Calendar.
- The same meeting on your calendar and on a teammate's shows once.
- One more read-only Google permission: the list of your calendars. If you connected before this version, your own
  calendar keeps working as it was; click **Connect again** on the Calendar page once to add the others.
- A calendar that can no longer be read (unshared, removed) is named in a note and does not hide the rest.

Text
- The Text Request extension brings out its green paper airplane only while the mouse is on or near a phone number.
  Each Text button now carries its student's number, see-through, so the pointer on Text counts. The airplane is
  laid under the pointer, out of sight, and the one click on Text is a real click on it.
- Text never opens a web page any more. The "open a web page instead" option is gone (`textRequestUrl` in
  config.yaml is ignored); it opened a new window without the number.
- Working down the list: the panel that is still open from the student before counts as open, so there is no
  false "didn't open" bubble. An airplane floating over a neighbouring row is never used for this row.
- A click before the airplane is out: "Click Text once more", with the same button highlighted.
- Also found: an airplane kept in a closed part of the page (by where it is drawn), one that is only switched on
  and off, and one inside a frame.
- Settings → Text Request → Copy details for support now lists what the extension brought out while the pointer
  was on Text.

## v0.10.0 (2026-12-08)
Setup is part of the Windows installer now. No second window.
- `Constellation-Setup-0.10.0.exe` asks everything on its own pages: About you and Your students before the
  copying; Salesforce sign-in, Calls, Texts and Calendar after it, each with Skip; a last page that lists what is
  set up, with Open Constellation.
- An update is Welcome, Install, Finish. It starts Constellation again by itself. Tick "Go through every connection
  step again" on the first page to redo Salesforce, calls, texts or the calendar.
- The separate setup window (`tools\setup.ps1`) and the "Constellation setup" Start-menu entry are gone. The work
  behind the pages is `tools\setup-engine.ps1`, one hidden action per button.
- Without the pages: `/VERYSILENT /STUDENTS=demo|team|own /NAME= /EMAIL= /TEAMFILE= /REPORT= /SFURL=`.
- CI clicks through the real installer pages on a clean Windows machine and writes each page, with a picture, into
  the build notes (`build/windows/walk.ps1`).

## v0.9.0 (2026-12-08)
Standalone Windows app. Docker is gone.
- One file to run: `Constellation-Setup-0.9.0.exe` (Inno Setup, per-user, no administrator rights). It carries the
  official Node.js runtime as `runtime\constellation.exe`, the app with its production dependencies, and the setup wizard.
- The app still opens in your own Chrome at http://localhost, so the Text Request extension and your Gmail sign-in
  keep working. The server answers this computer only (127.0.0.1 and ::1).
- Setup wizard: the Docker step is gone. "Start" writes your settings and starts the app in under a minute.
  If http://localhost is taken, it moves to a free address by itself.
- Icons on the desktop and in the Start menu, a "Constellation setup" entry, a quiet start when you sign in to
  Windows, and a normal uninstaller that keeps your own files.
- Coming from the Docker version: settings, history and sign-ins are used as they are. Setup removes the old
  container and moves the old program files to `old-docker-version`.
- Removed: Dockerfile, compose.yaml, entrypoint.sh, Install Constellation.cmd, tools/install.ps1. `TZ_NAME` in `.env`
  is no longer used (the app follows the Windows clock).
- CI builds the installer on every pull request and runs it end to end on a clean Windows machine
  (`build/windows/smoke.ps1`).

## v0.8.3 (2026-12-08)
Themes: Polaris Glass, Eclipse Glass, Dusk and Quiet Paper, picked in Settings → Appearance (public/themes.js, public/theme-boot.js).

## v0.8.2 (2026-12-08)
First version in this repository. Same app as the v0.8.2 ZIP, with organization-specific values removed:
the example config has a blank work-org report ID, columns and sign-in address, and the default Salesforce
sign-in address is https://login.salesforce.com. Teams share their own values through a team setup file.
