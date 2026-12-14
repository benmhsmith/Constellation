# Create the Google OAuth client file (one person, one time, about 10 minutes)

Only needed if nobody on your team has the Google OAuth client JSON file yet. If a teammate has it, ask for
their file and choose it in the installer's Calendar page. You can skip everything below.

Constellation reads your calendar **read-only** through Google's official Calendar API.
You create a small sign-in "client" in Google Cloud that belongs to you. No AI, no third party.

Sign in to everything below with your **work Google account**.

## 1. Create a project
1. Open https://console.cloud.google.com
2. Top bar → project picker → **New project**. Name: `Constellation`.
   - If it shows **Organization:** followed by your company's domain, good: you can use **Internal** in step 3.
   - If you can't create a project at all, your Workspace admin has blocked it. Ask IT, or use the
     private iCal address option instead.

## 2. Turn on the Calendar API
**APIs & Services → Library** → search **Google Calendar API** → **Enable**.

## 3. Set up the sign-in screen
**Google Auth Platform** (older menus: APIs & Services → OAuth consent screen) → **Get started**:
- App name: `Constellation` · Support email: you
- Audience: **Internal**. Internal apps need no Google review and your sign-in does not expire.
- Contact email: you → **Create**

If only **External** is offered (project not under your company's organization): pick External, then under
**Audience** add yourself as a **Test user**. Downside: Google makes you reconnect every 7 days.

## 4. Create the client and download it
**Google Auth Platform → Clients → Create client**:
- Application type: **Desktop app** · Name: `Constellation` → **Create**
- In the dialog, click **Download JSON**. (Google may not show the secret again later. If you missed it,
  delete the client and create a new one.)

## 5. Connect
Installing now? On the installer's **Calendar** page choose the downloaded JSON file, then click **Connect**.
On Linux: leave the file in your Downloads folder and run `constellation calendar`. It finds the file and opens Google's page.
Already installed? Open Constellation → **Settings → Google Calendar**, choose the file there, then **Connect**.

By hand instead: save the file as `C:\Users\<you>\Constellation\secrets\google-oauth-client.json`
(Linux: `~/.local/share/constellation/secrets/google-oauth-client.json`).

To disconnect: Calendar → **Disconnect**, or remove "Constellation" at https://myaccount.google.com/permissions

Google's page lists two things Constellation may do, both read-only: see your events, and see the list of your
calendars (so the ones you subscribe to show up too). Leave both ticked.

## Teammates
The file from step 4 identifies the Constellation app, not you. With Audience **Internal**, anyone in your Google
organization can use the same file: send it to them and they choose it in the installer's Calendar page, then
Connect with their own account. Each person's sign-in stays on their own computer.
