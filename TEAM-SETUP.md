# Set up Constellation (for teammates, about 10 minutes)

You need the Constellation installer, `Constellation-Setup-X.Y.Z.exe`. If a teammate already uses Constellation, also ask them for two small files:
`constellation-team-setup.json` (their report, fields and pages) and the Google OAuth client JSON file (for Calendar).
Neither file contains a password, a sign-in or student data. You sign in to everything as yourself.

## Before you start
In Chrome, sign in to Salesforce, your work Gmail and the Text Request **website** (https://app.textrequest.com, not
only the extension). Have the Vonage desktop app installed and signed in. Skip whichever you don't use.

## Run the installer
1. Double-click `Constellation-Setup-X.Y.Z.exe`. If Windows shows "Windows protected your PC", click
   **More info**, then **Run anyway**. Then click **Install**. It needs no administrator password and no Docker.
2. Follow the setup window that opens. It is one small step per page:
   - your first name and work email
   - which students to show: choose **A teammate gave me a setup file** and pick `constellation-team-setup.json`
   - the Salesforce sign-in tool, which it checks and installs for you
   - the Salesforce sign-in, in your browser
   - starting Constellation (less than a minute, nothing to do)
   - **Calls**: test a call with Vonage, or Skip
   - **Texts**: add the Text Request Chrome extension and sign in on the Text Request website, or Skip
   - **Calendar**: choose the Google OAuth client JSON file and click Connect, or Skip
3. On the last page click **Open Constellation**. There is now a **Constellation** icon on your desktop and in
   the Start menu.

Closed the window half way? Open **Constellation setup** from the Start menu. Your answers are remembered.

## First look
Constellation opens on your **Dashboard**. It starts empty with one button, **Add a dashboard**: pick a report, add up
to six charts, choose the list columns, Save. If you loaded a teammate's setup file, their dashboards are already there.

## Later
- To change a dashboard: open it and click **Edit dashboard**.
- **+ Add** at the bottom of the menu makes your own menu item for another report (for example "Exam results").
- Anything you skipped in setup: **Outreach** shows **Add a report**, **Calendar** shows **Add a calendar**,
  and Vonage and Text Request are under **Settings**.
- More about each connected app, and what to try when one doesn't work: `README.md`, "Connected apps".

## Good to know
- Practice safely: Settings → Salesforce sign-in → pick **demo**. Made-up students, nothing reaches Salesforce.
- Constellation only shows what your own Salesforce and Google accounts can already see.
- Your settings live in `C:\Users\<you>\Constellation\data\settings.json`. Updates never replace them.
