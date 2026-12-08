# Constellation

A local "single pane of glass" for student outreach: Salesforce (roster, logging, and Canvas grades/hours
as synced into your Salesforce report), Google Calendar (read-only), Gmail/Vonage/TextRequest hand-offs,
and your own documents.
Runs in Docker Desktop on your own machine at http://localhost. No AI anywhere. No telemetry.
Listens on 127.0.0.1 only.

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

Don't use one of them? Skip its step in the installer.

## Install or update (Windows)
1. Download the latest `Constellation-vX.Y.Z.zip` from this repository's **Releases** page, then extract it
   (right-click → Extract All).
2. Double-click **Install Constellation.cmd**. If Windows shows "Windows protected your PC", click **More info**,
   then **Run anyway** (the file is a plain script you can open in Notepad).

A setup window opens. It is one small step per page, and everything is set up right there:
1. **Welcome**: a short list of what to sign in to before you start (the list above).
2. **About you**: first name and work email.
3. **Your students**: a teammate's setup file, your own report link, or practice students.
4. **Two tools**: checks Docker Desktop and the Salesforce sign-in tool. It installs what is missing and starts
   Docker Desktop for you.
5. **Salesforce sign-in**: opens Salesforce's own page in your browser.
6. **Install**: copies the app to `C:\Users\<you>\Constellation`, builds and starts it, reads your student report and
   matches its columns (name, phone, email), adds the desktop icon.
7. **Calls**: do you call with Vonage? Test a call, or Skip.
8. **Texts**: do you text with Text Request? Add the Chrome extension and sign in on the Text Request website, or Skip.
9. **Calendar**: do you want Google Calendar? Choose the Google OAuth client JSON file and click Connect, or Skip.
10. **Done**: a short list of what is set up. Click **Open Constellation**. It opens on your dashboard, which
    starts empty with one button: **Add a dashboard**.

Anything you skip stays available in the app under **Settings**. Answers are saved as you go, so if Docker needs a
restart you just run the installer again.

Run it again any time to update. An update shows Welcome, the tool check, a sign-in check and Install, plus any of
Calls, Texts and Calendar that are not connected yet (tick the box on the first page to see all three again). It never
replaces your `config\config.yaml`, `.env`, `data\` or `secrets\`.

If the setup window can't open, a text version runs instead (`tools\install.ps1`).
A log of the last run is in `%TEMP%\constellation-setup.log`.

## Daily use
Double-click the **Constellation** desktop icon (starts Docker Desktop and the app if needed).

The menu on the left has four pages to start with, and each one starts empty with a single button:
- **Dashboard**: click **Add a dashboard**. A dashboard shows ONE Salesforce report: up to six charts on top (pie,
  histogram or a number) and a list underneath with the columns you pick. Click a slice or a bar to filter the list.
  Make more dashboards with **+ New dashboard**; they show as tabs. To change one, open it and click
  **Edit dashboard**. The dashboard only shows data: no call, text or log buttons.
- **Outreach**: your students from one Salesforce report, with Call / Text / Email and **Log** (pick a subject, keys
  1–9, optional comments, **Save to Salesforce**). If no report is set yet it shows **Add a report**.
  **Email the class** makes a Gmail draft with students in BCC. A red box means a log didn't save: click **Retry now**.
- **Calendar**: your Google Calendar by **Day**, **Week** or **Month**. If it isn't connected yet it shows
  **Add a calendar**. The right column shows **Next event** and today's list.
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
- To sign in again or as someone else: run **Install Constellation** again, or in PowerShell run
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
- One click on **Text** copies your message and opens Text Request for that student's number. You paste, read it
  over and press send yourself.
- Two things must be true, both in Chrome: the Text Request **extension** is added, and you are signed in on the
  Text Request **website** (https://app.textrequest.com). The extension alone is not enough.
- If Text Request doesn't open, a small bubble appears under the Text button and asks "are you signed in?". Click
  **Sign in to Text Request**, sign in on the page that opens, and come back: the same student's Text button is
  highlighted, so click it once more. If it still doesn't open, the bubble offers **Reload Constellation**.
- If the bubble says Text Request isn't on this page, the extension didn't mark the phone number. Click the
  extension's icon in the Chrome toolbar and check it is switched on. Then right-click the icon → **Manage
  extension** → Site access → **On all sites**, and reload Constellation.
- How it works: the extension puts a small green paper airplane next to each phone number and only reacts to a real
  mouse click on it. Constellation keeps those airplanes out of sight and puts the right one under your pointer
  while you are on the Text button, so your click on Text is that click. Nothing visible moves.
- Constellation can't see inside Text Request, so "did it open" is judged from the screen (a panel or window
  appearing). If the bubble shows up even though Text Request did open, click **It did open** in the bubble and
  Constellation stops checking.
- Test it any time in Settings → Text Request with your own cell number. Options there: show the extension's own
  airplanes again, switch the "did it open" check on or off, open a web page instead of using the extension, and
  **Copy details for support** (describes what the extension put on the page: tags and sizes, no student data, and
  digits are replaced with #).
- Good to know: to find phone numbers, the extension reads the page you have open, including student names. Use it
  only if your IT team allows the Text Request extension.

### Google Calendar
- Read-only. Constellation can see your events and nothing else. It cannot create, change or delete anything.
- It needs one small file, the **Google OAuth client JSON file**. That file identifies the Constellation app to
  Google. It is not anyone's sign-in and gives no access to anyone's calendar.
- If a teammate already uses Constellation, they can send you their file (usually called
  `google-oauth-client.json`). Choose it in the installer's Calendar page or in Settings → Google Calendar, click
  **Connect**, and sign in with your own work Google account.
- Nobody on your team has the file yet: one person creates it once, about 10 minutes. Steps are in `SETUP-GOOGLE.md`.
- No file? Skip it. Everything else works without the calendar.
- To disconnect: Calendar → **Disconnect**, or remove "Constellation" at https://myaccount.google.com/permissions

## Files (in C:\Users\<you>\Constellation)
| Path | What |
|---|---|
| `config\config.yaml` | Starting settings. Edits apply on browser refresh. |
| `data\settings.json` | What you changed in Settings, your dashboards and menu items. Wins over config.yaml. |
| `.env` | Machine settings: `TZ_NAME` (set by the installer), optional `DASH_PORT=8080`. |
| `secrets\google-oauth-client.json` | Google sign-in client (Calendar). Never in the image. |
| `data\` | Queues, history, failed logs, caches, Google sign-in token. |

## Switch Salesforce org
Settings → Salesforce sign-in → pick the sign-in (or demo) → Save.
New org sign-in: `sf org login web --alias <org>` in PowerShell, then **Find my sign-in** in that card.

## How sign-ins are kept
- Salesforce: your `.sfdx` folder is mounted read-only; the container copies the login into memory at start.
- Google: the refresh token is stored in `data\calendar\token.json` (only on your machine).
Tokens are never logged.

## Troubleshooting (PowerShell, in the Constellation folder)
- `docker compose logs --tail 30`: server log (no tokens).
- http://localhost/api/salesforce/whoami · http://localhost/api/salesforce/columns · http://localhost/api/health
- Port 80 busy: the installer switches to 8080 by itself. By hand: add `DASH_PORT=8080` to `.env`, run the installer again.
- Docker Desktop won't start from the installer: open Docker Desktop from the Start menu. The installer's Two tools
  page keeps checking and moves on by itself once Docker is running.

## License
MIT. See [LICENSE](LICENSE). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
