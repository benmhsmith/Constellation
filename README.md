# Constellation

A local "single pane of glass" for student outreach: Salesforce (roster, logging, and Canvas grades/hours
as synced into your Salesforce report), Google Calendar (read-only), Gmail/Vonage/TextRequest hand-offs,
and your own documents.
A normal Windows app with its own installer: no Docker, no administrator rights. Also on Arch Linux as a
package (see [Install on Arch Linux](#install-on-arch-linux)). It runs on your own PC at
http://localhost and opens in your own Chrome, so your Chrome sign-ins and extensions work inside it.
No AI anywhere. No telemetry. It answers this computer only.

## Before you install
Constellation connects to apps you already use. Sign in to the ones you use **first**, in Chrome, on this computer.
Setup goes smoothly when they are ready, and the buttons fail quietly when they are not.

- **Salesforce**: you can sign in with your work account.
- **Gmail**: signed in to your work email in Chrome.
- **Text Request**: signed in on the Text Request **website** (https://app.textrequest.com) in Chrome, and the Text
  Request extension added to Chrome. Being signed in to the extension alone is not enough: without the website
  sign-in the Text button opens nothing.
- **Vonage**: the desktop app is installed and you are signed in.
- **Google Calendar** (optional): the Google OAuth client JSON file from a teammate.

Don't use one of them? Skip its step in setup.

## Install or update (Windows 10 or 11)
1. Download the latest `Constellation-Setup-X.Y.Z.exe` from this repository's **Releases** page.
2. Double-click it. If Windows shows "Windows protected your PC", click **More info**, then **Run anyway**
   (the installer is not code-signed yet).
3. Follow its pages.
The installer is the whole setup: one window, one small step per page, in the standard Windows setup wizard.
1. **Welcome**: a short list of what to sign in to before you start (the list above).
2. **About you**: first name and work email.
3. **Your students**: a teammate's setup file, your own report link, or practice students. Then click **Install**.
4. It copies the program (a few seconds, no administrator password), writes your settings and starts Constellation.
5. **Sign in to Salesforce**: one button opens Salesforce's own page in your browser. If Salesforce's sign-in tool
   is missing, the same page installs it first. When you are signed in, your student report is read and its
   columns (name, phone, email) are matched for you.
6. **Calls**: do you call with Vonage? Test a call and click **It works**, or **Skip**.
7. **Texts**: do you text with Text Request? Add the Chrome extension, sign in on the Text Request website and click
   **I have it**, or **Skip**.
8. **Calendar**: do you want Google Calendar? Choose the Google OAuth client JSON file and click Connect, or **Skip**.
9. The last page lists what is set up. Leave **Open Constellation** ticked and click **Finish**. It opens on your
   dashboard, which starts empty with one button: **Add a dashboard**.

Practice students skip step 5. Anything you skip stays available in the app under **Settings**, and running the
installer again shows the steps again.

**To update**, run the newer `Constellation-Setup` file and click **Install**. It replaces the program, starts it
again and never touches your `config\config.yaml`, `.env`, `data\` or `secrets\`. It asks nothing, unless you are
not signed in to Salesforce. To redo a connection, tick **Go through every connection step again** on the first page.

**Without the pages** (for IT, or many computers): `Constellation-Setup-X.Y.Z.exe /VERYSILENT /STUDENTS=team
/TEAMFILE="C:\path\constellation-team-setup.json" /NAME=Ana /EMAIL=ana@example.com`. `/STUDENTS` is `team`, `own`
(with `/REPORT=<link>` and `/SFURL=<address>`) or `demo`. Each person still signs in to Salesforce as themselves:
they run the installer once more and it goes straight to that page. `/VERYSILENT` alone updates a computer that
is already set up.

**To remove it**: Windows Settings → Apps → Installed apps → Constellation → Uninstall. Your own files in
`C:\Users\<you>\Constellation` are kept; delete that folder yourself if you want them gone too.

A log of the last setup run is in `%TEMP%\constellation-setup.log`.

### Coming from the Docker version (0.8 and older)
Just run `Constellation-Setup`. Your settings, dashboards, history and sign-ins stay where they are and are used as
they are. Setup switches off the old container (have Docker Desktop running that one time, so it can) and moves the
old program files into `C:\Users\<you>\Constellation\old-docker-version`, which you can delete. After that you
no longer need Docker Desktop for Constellation.

## Install on Arch Linux
Constellation is the same app on Linux: same pages, same settings file, same setup questions, asked in a
terminal instead of a Windows wizard. It runs as a small service for your user only and opens in Chrome as an
app window, so your Chrome sign-ins and the Text Request extension work exactly as on Windows.

You need **Node.js 24 or newer** and a Chrome-type browser. Google Chrome (`google-chrome` from the AUR) is the
one to use if you text with Text Request; Chromium, Brave, Edge and Vivaldi also work.

**From a release (easiest)**
1. Download `constellation-desktop-X.Y.Z-1-any.pkg.tar.zst` from this repository's **Releases** page.
2. Install it:
   ```
   sudo pacman -U ~/Downloads/constellation-desktop-*-any.pkg.tar.zst
   ```
   pacman pulls in `nodejs` if you don't have it. Install `npm` too (`sudo pacman -S npm`) so setup can
   fetch Salesforce's sign-in tool for you.
3. Run setup in a terminal (or click **Constellation** in your app menu; the first time it opens a terminal for
   this):
   ```
   constellation setup
   ```
   It asks the same short questions as the Windows installer: your name and email, your students (teammate's
   setup file, your own report link, or practice students), Salesforce sign-in, calls, texts and Google
   Calendar. Press Enter for the answer in [brackets]; every connection step can be skipped.

**Or build it yourself** (on Arch, with `base-devel`, `nodejs`, `npm` and `git`):
```
git clone https://github.com/benmhsmith/constellation.git
cd constellation
./build/linux/build.sh
sudo pacman -U dist/constellation-desktop-*-any.pkg.tar.zst
constellation setup
```

**Update:** install the newer package the same way. Your settings stay; the next time you open Constellation it
restarts itself on the new version.

**The package is called `constellation-desktop`.** The AUR has an unrelated app called `constellation` (a Java
graph tool, version 3.x). Early builds of this package used that name, and AUR helpers such as `yay` and `paru`
then "updated" to the other app during a system update. With the new name that can't happen, and your updates
only ever come from this repository's Releases page. The command is still `constellation`.

If you installed an earlier build, install the new package the same way and answer **y** when pacman asks to remove
`constellation`. Your settings and data stay. If the other app already replaced it, remove that first
(`sudo pacman -R constellation`), then install this package and run `constellation restart`.

**Daily use on Linux:** open **Constellation** from your app menu, or run `constellation`. It starts with your
desktop session (a systemd user service, `constellation.service`), so http://localhost:8080 is there whenever you
want it. Linux keeps port 80 for the system, so the address has `:8080` on the end.

| Command | What it does |
|---|---|
| `constellation` | Start it if needed, then open it |
| `constellation setup` | The setup questions (again: answer yes to "Go through every connection step again?") |
| `constellation signin` | Sign in to Salesforce again, or as someone else |
| `constellation calendar` | Connect Google Calendar. It finds Google's file in your Downloads folder |
| `constellation status` / `stop` / `start` / `restart` | What it says |
| `constellation logs` | The last lines of its log (`journalctl --user -u constellation`) |

Linux notes:
- Your own files are in the usual Linux folders, and only your account can open them: settings in
  `~/.config/constellation` (`config.yaml`, `.env`), data and sign-ins in `~/.local/share/constellation` (`data/`,
  `secrets/`), the log in `~/.local/state/constellation`. The program is in `/usr/lib/constellation`.
  To remove it, first run `systemctl --user disable --now constellation` (as yourself), then
  `sudo pacman -R constellation-desktop`. That removes the program and keeps your files.
- After an update, run `constellation restart` (opening it from the app menu also does that).
- Run `constellation` commands as yourself, never with `sudo`: your settings and sign-ins belong to your account.
- To keep everything in one folder instead, as on Windows, set `CONSTELLATION_HOME` for your whole session (for
  example in `~/.config/environment.d/constellation.conf`). An existing `~/Constellation` keeps working. If you set
  it only in your shell, `constellation start` passes it on to the background service.
- Salesforce sign-in: setup installs Salesforce's own `sf` tool for you in `~/.local/share/constellation/sf` if it
  isn't on your computer yet (about 300 MB, from npm). Sign-ins are kept in `~/.sfdx` with a key file there, not
  in the desktop keyring, so the background service can read them without a password prompt. Sign in through
  `constellation signin` (or set `SF_USE_GENERIC_UNIX_KEYCHAIN=true` before running `sf` yourself).
- Calls: Vonage offers its desktop app for Windows and Mac; I couldn't find a Linux one. The Call button opens a
  `tel:` link, which your desktop hands to whatever app is set for phone links
  (`xdg-mime default <app>.desktop x-scheme-handler/tel`). Without one, dial from the Vonage web app.
- Another port: put `DASH_PORT=8090` in `~/.config/constellation/.env`, then `constellation restart`.
- Another browser than the first one found: `CONSTELLATION_BROWSER=chromium constellation`.

## Daily use
Double-click the **Constellation** icon on your desktop or in the Start menu. Constellation also starts quietly
when you sign in to Windows, so http://localhost is there whenever you want it.

The menu on the left has four pages to start with, and each one starts empty with a single button:
- **Dashboard**: click **Add a dashboard**. A dashboard shows ONE Salesforce report: up to six charts on top (pie,
  histogram or a number) and a list underneath with the columns you pick. Click a slice or a bar to filter the list.
  Make more dashboards with **+ New dashboard**; they show as tabs. To change one, open it and click
  **Edit dashboard**. The dashboard only shows data: no call, text or log buttons.
- **Outreach**: your students from one Salesforce report, with Call / Text / Email and **Log** (pick a subject, keys
  1–9, optional comments, **Save to Salesforce**). If no report is set yet it shows **Add a report**.
  **Email the class** makes a Gmail draft with students in BCC. A red box means a log didn't save: click **Retry now**.
- **Calendar**: your Google Calendar by **Day**, **Week** or **Month**. If it isn't connected yet it shows
  **Add a calendar**. The right column shows **Next event** and today's list. Calendars you subscribe to in Google
  Calendar (a teammate's, a team calendar) show up too, each in its own colour, with a switch per calendar under
  the view.
- **Docs**: drop files in; PDFs, images and text open in the browser. Stored in `data\docs\files`.

**+ Add** at the bottom of the menu makes your own menu item. Name it (for example "Exam results"), click
**Add a report**, and it works like a dashboard for that report. Rename or remove it from its own page.

### Tip: make one Salesforce report per dashboard, ahead of time
Each dashboard and each menu item you add reads exactly one report. Before you build one, make a report in
Salesforce with just the columns you want to see (for example student name, grade, last attendance, exam score),
as a plain list that is not grouped, and click **Save**. Then in Constellation: Edit dashboard → Report →
**A different Salesforce report…** and paste the report's address. Want grades on your dashboard? Add the grade
column to that report.

## Settings
Settings (bottom of the menu) is only for connections and a few general options. Nobody has to edit `config.yaml`.
- One card each for You, Salesforce sign-in, Report links, Report fields, Vonage, Text Request, Google Calendar,
  Messages, Alerts, **Appearance** (theme and text size) and Share. Each card is a short question, the one thing it needs and a test.
- **Share** downloads one setup file (reports, fields, templates, dashboards, menu items; no names, emails, sign-ins
  or student data). A teammate picks it in the installer. See `TEAM-SETUP.md`.

Settings are saved in `data\settings.json` and win over `config\config.yaml`. Delete that file to go back to the yaml.


### Themes

Settings → Appearance → Theme changes the look right away, on this computer only:
**Constellation Night** (the default), **Polaris Glass** (dark glass), **Eclipse Glass** (light glass),
**Dusk** (warm, low blue light, good for evening classes) and **Quiet Paper** (flat and calm, no glow or motion).
Every theme keeps the same layout, so nothing moves when you switch.

## Connected apps: how each one works, and what to try if it doesn't
The installer and Settings keep their wording short on purpose. This is the longer version.

### Your student report
- Constellation reads your students from one Salesforce report. It never edits the report.
- The report needs one row per student (or per student per course) and should be a plain list, not grouped.
- The link is the report's address in your browser. It contains an ID that starts with `00O`.
- The installer matches the columns for student name, phone, email and contact ID by their labels. If it picked a
  wrong one, or your report uses unusual labels, fix it in Settings → Report fields.
- Missing a column (for example phone)? Add it to the report in Salesforce and click **Save** (never Save As, which
  makes a new report with a new ID). Then reopen Settings → Report fields.
- Grades, hours, last attendance and last activity are found by their usual labels and need nothing from you.

### Salesforce sign-in
- You sign in on Salesforce's own page, through Salesforce's own command-line tool. Your password never goes into
  Constellation, and Constellation can only see and do what your own Salesforce account can.
- To sign in again or as someone else: run the installer again and tick **Go through every connection step again**,
  or in PowerShell run
  `sf org login web --alias work-org --instance-url https://yourschool.my.salesforce.com`, then Settings →
  Salesforce sign-in → **Find my sign-in**.
- Practice safely: Settings → Salesforce sign-in → pick **demo**. Made-up students, nothing reaches Salesforce.

### Vonage (calls)
- The Call button hands the number to the Vonage Business Communications app on this computer. Constellation never
  sees your Vonage account, and you still press dial yourself.
- The first time you click Call inside Constellation, the browser asks "Open Vonage Business?". Tick **Always allow**,
  then click **Open**.
- Nothing happened in the test: update or reinstall the Vonage desktop app (older versions ignore numbers sent from
  other apps), sign in, and test again. Close Vonage completely first, also from the tray near the clock.
- Another program opens instead (Teams, Phone Link): pick Vonage when Windows asks which app, and tick Always.
- Vonage does not appear under Windows Settings → Default apps. That is normal and is not the problem.

### Text Request (texts)
- One click on **Text** copies your message and slides the Text Request panel out on this page, for that
  student's number. You paste, read it over and press send yourself. Text never opens a new tab or window.
- Two things must be true, both in Chrome: the Text Request **extension** is added, and you are signed in on the
  Text Request **website** (https://app.textrequest.com). The extension alone is not enough.
- If Text Request doesn't open, a small bubble appears under the Text button and asks "are you signed in?". Click
  **Sign in to Text Request**, sign in on the page that opens, and come back: the same student's Text button is
  highlighted, so click it once more. If it still doesn't open, the bubble offers **Reload Constellation**.
- If the bubble says Text Request isn't on this page, the extension didn't mark the phone number. Click the
  extension's icon in the Chrome toolbar and check it is switched on. Then right-click the icon → **Manage
  extension** → Site access → **On all sites**, and reload Constellation.
- How it works: the extension brings out a small green paper airplane when the mouse is on or near a phone number,
  and only reacts to a real mouse click on that airplane. So every Text button carries its student's number,
  see-through. With the pointer on Text, the extension brings out its airplane for that number, Constellation lays
  it under your pointer, out of sight, and your click on Text is that click. Nothing visible moves.
- The airplane needs a moment after the pointer arrives. If you click sooner than that, Constellation says "Click
  Text once more" and highlights the same button.
- Depending on the extension's version, the airplane may still show when you point at a phone number yourself.
  Clicking it opens Text Request too, but without copying your message or adding the student to the log.
- Constellation can't see inside Text Request, so "did it open" is judged from the screen (a panel or window
  appearing). If the bubble shows up even though Text Request did open, click **It did open** in the bubble and
  Constellation stops checking.
- Test it any time in Settings → Text Request with your own cell number. Options there: show the extension's own
  airplanes again, switch the "did it open" check on or off, and **Copy details for support** (describes what the
  extension put on the page and what came out while the pointer was on Text: tags and sizes, no student data, and
  digits are replaced with #).
- Good to know: to find phone numbers, the extension reads the page you have open, including student names. Use it
  only if your IT team allows the Text Request extension.

### Google Calendar
- Read-only. Constellation can see your events and the list of your calendars, and nothing else. It cannot create,
  change or delete anything.
- It needs one small file, the **Google OAuth client JSON file**. That file identifies the Constellation app to
  Google. It is not anyone's sign-in and gives no access to anyone's calendar.
- If a teammate already uses Constellation, they can send you their file (usually called
  `google-oauth-client.json`). Choose it in the installer's Calendar page or in Settings → Google Calendar, click
  **Connect**, and sign in with your own work Google account.
- Nobody on your team has the file yet: one person creates it once, about 10 minutes. Steps are in `SETUP-GOOGLE.md`.
- No file? Skip it. Everything else works without the calendar.
- **Other people's calendars**: subscribe to the calendar in Google Calendar (Other calendars → **+**). It then
  appears in Constellation by itself, with its events marked by colour and name. The switches under the calendar
  hide or show each one here; nothing changes in Google Calendar. A meeting that is on your calendar and on a
  teammate's shows once. Constellation asks Google for two read-only things: your events, and the list of your
  calendars.
- Connected before version 0.11? You still see your own calendar. Click **Connect again** on the Calendar page
  once to add the calendars you subscribe to.
- To disconnect: Calendar → **Disconnect**, or remove "Constellation" at https://myaccount.google.com/permissions

## Where things are
The program is in `C:\Users\<you>\AppData\Local\Programs\Constellation`. The installer replaces it on every update.
- `runtime\constellation.exe` is the official Node.js for Windows under another name, so it is easy to spot in
  Task Manager. It runs the app in `app\`.
- `tools\` holds what the icon runs (`start.ps1`) and the helper behind the installer's pages (`setup-engine.ps1`).

Your own files are in `C:\Users\<you>\Constellation`. Nothing replaces them.

| Path | What |
|---|---|
| `config\config.yaml` | Starting settings. Edits apply on browser refresh. |
| `data\settings.json` | What you changed in Settings, your dashboards and menu items. Wins over config.yaml. |
| `.env` | Only if needed: `DASH_PORT=8080` when another program already uses http://localhost. |
| `secrets\google-oauth-client.json` | Google sign-in client (Calendar). |
| `data\` | Queues, history, failed logs, caches, Google sign-in token, and `server.log`. |

## Switch Salesforce org
Settings → Salesforce sign-in → pick the sign-in (or demo) → Save.
New org sign-in: `sf org login web --alias <org>` in PowerShell (on Linux: `constellation signin`), then **Find my sign-in** in that card.

## How sign-ins are kept
- Salesforce: by Salesforce's own sign-in tool, in the `.sfdx` folder of your Windows user. Constellation reads it
  from there and never sees your password.
- Google: the refresh token is stored in `data\calendar\token.json` (only on your machine).
Tokens are never logged.

## Troubleshooting
- The icon says Constellation did not start: look at `C:\Users\<you>\Constellation\data\server.log` (no tokens in it).
- http://localhost/api/salesforce/whoami · http://localhost/api/salesforce/columns · http://localhost/api/health
- Another program already uses http://localhost: the installer moves Constellation to http://localhost:8080 by itself and
  tells you on the last page. By hand: put `DASH_PORT=8080` in `.env`, then click the Constellation icon.
- To stop it: end **constellation.exe** in Task Manager. The icon starts it again.
- It should not start with Windows: Task Manager → Startup apps → Constellation → Disable.

## Build the installer yourself
On Windows with Node.js 24 and Inno Setup 6: `./build/windows/build.ps1 -Version 0.11.0` writes
`dist\Constellation-Setup-0.11.0.exe`. Every pull request builds it on GitHub and then installs it on a clean Windows
machine, clicks through the installer's pages with practice students (`build/windows/walk.ps1` writes every page
into the build notes, with a picture), restarts the app, updates it and uninstalls it (`build/windows/smoke.ps1`).
The pages are Pascal code at the end of `build/windows/constellation.iss`.

## Build the Arch Linux package yourself
On Arch with `base-devel`, `nodejs` and `npm`: `./build/linux/build.sh` writes `dist/constellation-desktop-<version>-1-any.pkg.tar.zst`
(the PKGBUILD is `build/linux/PKGBUILD`; build.sh fills in the version from package.json). Every pull request builds it
in a clean Arch container, then installs it, sets it up with practice students, stops, starts, updates and removes it
(`build/linux/smoke.sh`). The Linux launcher is `build/linux/constellation` (a bash script) and the setup questions are
`build/linux/setup.mjs`.

## License
MIT. See [LICENSE](LICENSE). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
