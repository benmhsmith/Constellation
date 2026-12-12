// Calendar panel: read-only Google Calendar via Google's official auth library and Calendar API.
// Sign-in uses the "Desktop app" OAuth flow: PKCE + a loopback redirect back to this app.
// The OAuth client file lives in secrets/ (mounted read-only); the saved sign-in in data/calendar/.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { OAuth2Client, CodeChallengeMethod } from 'google-auth-library';
import { log, errMsg } from '../../server/core/log.js';

export const meta = { title: 'Calendar' };

// Read-only, both: the events on your calendars, and the list of calendars you have in Google Calendar
// (your own plus the ones you subscribe to). A sign-in made before 0.11 has only the first: it keeps working
// and shows your main calendar until you click Connect again.
const SCOPE_EVENTS = 'https://www.googleapis.com/auth/calendar.events.readonly';
const SCOPE_LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const COLORS = 6; // .cal-c0 to .cal-c5 in ui.css; 0 is your own calendar
const SECRETS = process.env.SECRETS_DIR || path.resolve('secrets');
const CLIENT_FILE = path.join(SECRETS, 'google-oauth-client.json');

function httpErr(status, msg) {
  return Object.assign(new Error(msg), { status });
}

export function router(ctx) {
  const r = Router();
  const tokenFile = path.join(ctx.dataDir, 'token.json');
  fs.mkdirSync(ctx.dataDir, { recursive: true });
  const pending = new Map(); // state → { verifier, redirectUri, at }
  const cache = new Map(); // range → { at, data }
  let listCache = null; // { at, items } : your calendars in Google, kept for five minutes
  // Which calendars you switched on or off here: { on: { <calendar id>: true | false } }. Anything not in it
  // follows Google Calendar: shown when it is ticked there.
  const prefsFile = path.join(ctx.dataDir, 'calendars.json');
  const loadPrefs = () => { try { const j = JSON.parse(fs.readFileSync(prefsFile, 'utf8')); return { on: j.on && typeof j.on === 'object' ? j.on : {} }; } catch { return { on: {} }; } };

  const C = () => ({ calendarId: 'primary', daysAhead: 7, demo: false, ...ctx.config() });

  // The Google sign-in client file: secrets/ (placed by hand) or data/calendar/ (added in Settings).
  const UPLOADED = path.join(ctx.dataDir, 'google-oauth-client.json');
  function readClient() {
    const file = fs.existsSync(CLIENT_FILE) ? CLIENT_FILE : fs.existsSync(UPLOADED) ? UPLOADED : null;
    if (!file) return null;
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const c = j.installed || j.web;
    if (!c?.client_id) throw httpErr(500, 'The Google client file has no client_id. Download the JSON for a "Desktop app" client.');
    return c;
  }

  function oauth(redirectUri) {
    const c = readClient();
    if (!c) throw httpErr(400, 'Google sign-in is not set up yet. Add the Google client file in Settings.');
    const client = new OAuth2Client({ clientId: c.client_id, clientSecret: c.client_secret, redirectUri });
    client.on('tokens', (t) => saveTokens(t)); // keep refreshed access tokens; refresh token is kept from first sign-in
    return client;
  }

  function loadTokens() {
    try { return JSON.parse(fs.readFileSync(tokenFile, 'utf8')); } catch { return null; }
  }
  function saveTokens(t) {
    const merged = { ...(loadTokens() || {}), ...t };
    fs.writeFileSync(tokenFile, JSON.stringify(merged), { mode: 0o600 });
  }

  function signedInClient() {
    const t = loadTokens();
    if (!t?.refresh_token) throw httpErr(401, 'Not connected to Google Calendar.');
    const client = oauth(undefined);
    client.setCredentials(t);
    return client;
  }

  // Loopback address Google sends you back to, on the same port you opened Constellation on.
  function loopback(req) {
    const port = (req.headers.host || '').split(':')[1] || '80';
    return { redirectUri: `http://127.0.0.1:${port}/api/calendar/auth/callback`, home: `http://localhost${port === '80' ? '' : `:${port}`}/#calendar` };
  }

  const hasListScope = () => String(loadTokens()?.scope || '').split(/\s+/).includes(SCOPE_LIST);

  // Your calendars as Google Calendar lists them, or null when this sign-in may not read the list.
  async function googleCalendars(client) {
    if (listCache && Date.now() - listCache.at < 300_000) return listCache.items;
    if (!hasListScope()) return null;
    try {
      const { data } = await client.request({ url: 'https://www.googleapis.com/calendar/v3/users/me/calendarList', params: { minAccessRole: 'reader', maxResults: 250 } });
      const items = (data.items || []).filter((x) => x && x.id && !x.deleted).map((x) => ({
        id: String(x.id), name: String(x.summaryOverride || x.summary || x.id), primary: !!x.primary, selected: !!x.selected,
      }));
      listCache = { at: Date.now(), items };
      return items;
    } catch (e) {
      if (e?.response?.status === 403) { log('calendar: this sign-in may not read the list of calendars; showing the main calendar only'); return null; }
      throw e;
    }
  }
  // The calendars to offer, in a steady order with a steady colour: yours first, then the others by name.
  // on = shown here. An extra calendar typed in Settings ("Calendar to show") is added when it is not in the list.
  function arrange(items, c) {
    const prefs = loadPrefs().on;
    const list = [...items].sort((a, b) => (b.primary - a.primary) || a.name.localeCompare(b.name));
    if (c.calendarId && c.calendarId !== 'primary' && !list.some((x) => x.id === c.calendarId)) list.push({ id: c.calendarId, name: c.calendarId, primary: false, selected: true });
    let others = 0;
    return list.map((x) => ({
      id: x.id, name: x.name, primary: x.primary, color: x.primary ? 0 : 1 + (others++ % (COLORS - 1)),
      on: typeof prefs[x.id] === 'boolean' ? prefs[x.id] : (x.primary || x.selected),
    }));
  }

  // ── demo data (panels.calendar.demo: true) ───────────────────────
  const DEMO_CALENDARS = [
    { id: 'demo-mine', name: 'My calendar', primary: true, selected: true },
    { id: 'demo-team', name: 'Team calendar', primary: false, selected: true },
  ];
  function demoTeamEvents(days, from = new Date()) {
    const out = [];
    for (let d = 0; d < days; d++) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + d);
      const wd = day.getDay();
      const k = `${day.getMonth() + 1}-${day.getDate()}`;
      const at = (h, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).toISOString();
      if (wd === 1) out.push({ id: `t${k}a`, title: 'Staff meeting', start: at(10, 0), end: at(10, 45), allDay: false });
      if (wd === 3) out.push({ id: `t${k}b`, title: 'Campus open house', start: at(14, 0), end: at(16, 0), allDay: false });
      if (wd === 5) out.push({ id: `t${k}c`, title: 'Grades due', start: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, end: (() => { const n = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })(), allDay: true });
    }
    return out;
  }
  function demoEvents(days, from = new Date()) {
    const out = [];
    for (let d = 0; d < days; d++) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + d);
      const wd = day.getDay();
      const k = `${day.getMonth() + 1}-${day.getDate()}`;
      const at = (h, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).toISOString();
      if (wd >= 1 && wd <= 4) {
        out.push({ id: `d${k}a`, title: 'Pre-class check-in', start: at(17, 30), end: at(17, 50), allDay: false });
        out.push({ id: `d${k}b`, title: 'Network+ evening session', start: at(18, 0), end: at(21, 0), allDay: false });
      }
      if (wd === 2) out.push({ id: `d${k}c`, title: 'Office hours', start: at(21, 0), end: at(21, 30), allDay: false });
      if (wd === 5) out.push({ id: `d${k}d`, title: 'Cohort sync', start: at(12, 0), end: at(12, 30), allDay: false });
    }
    return out;
  }

  // ── routes ───────────────────────────────────────────────────────
  r.get('/status', (req, res) => {
    const c = C();
    if (c.demo) return res.json({ demo: true, configured: true, connected: true, lists: true, account: 'demo calendar' });
    let configured = false;
    let error = null;
    try { configured = !!readClient(); } catch (e) { error = errMsg(e); }
    const connected = !!loadTokens()?.refresh_token;
    // lists: this sign-in may read your list of calendars, so the ones you subscribe to show up too.
    res.json({ demo: false, configured, connected, lists: connected && hasListScope(), account: loadTokens()?.account || null, error });
  });

  // Your calendars and which ones are shown here. lists: false = an older sign-in, your main calendar only.
  r.get('/calendars', async (req, res) => {
    const c = C();
    if (c.demo) return res.json({ demo: true, lists: true, calendars: arrange(DEMO_CALENDARS, { calendarId: 'primary' }) });
    const items = await googleCalendars(signedInClient());
    if (!items) return res.json({ demo: false, lists: false, calendars: [] });
    res.json({ demo: false, lists: true, calendars: arrange(items, c) });
  });
  // Switch one calendar on or off here. Nothing changes in Google Calendar.
  r.put('/calendars', (req, res) => {
    const id = String(req.body?.id || '').slice(0, 300);
    if (!id || typeof req.body?.on !== 'boolean') throw httpErr(400, 'Which calendar, and on or off?');
    const prefs = loadPrefs();
    prefs.on[id] = req.body.on;
    const keys = Object.keys(prefs.on);
    if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete prefs.on[k];
    fs.writeFileSync(prefsFile, JSON.stringify(prefs), { mode: 0o600 });
    cache.clear();
    res.json({ ok: true });
  });

  // Settings: add the Google client file from the browser (the JSON downloaded from Google Cloud).
  r.post('/client', (req, res) => {
    const j = req.body || {};
    const c = j.installed || j.web;
    if (!c?.client_id || !c?.client_secret) throw httpErr(400, 'That isn\'t a Google client file. In Google Cloud: Clients → your Desktop app client → Download JSON.');
    if (!j.installed) throw httpErr(400, 'That client is a "Web application". Create one of type "Desktop app" instead.');
    fs.writeFileSync(UPLOADED, JSON.stringify({ installed: { client_id: String(c.client_id), client_secret: String(c.client_secret), project_id: String(c.project_id || '') } }), { mode: 0o600 });
    cache.clear();
    log('calendar: Google client file added');
    res.json({ ok: true, project: String(c.project_id || '') });
  });
  r.delete('/client', (req, res) => {
    fs.rmSync(UPLOADED, { force: true });
    res.json({ ok: true, stillConfigured: fs.existsSync(CLIENT_FILE) });
  });

  r.get('/auth/start', async (req, res) => {
    const { redirectUri } = loopback(req);
    const client = oauth(redirectUri);
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
    const state = crypto.randomBytes(16).toString('hex');
    for (const [k, v] of pending) if (Date.now() - v.at > 600_000) pending.delete(k);
    // ?return=installer: the installer's Calendar page started this, so finish on a plain "go back to the installer" page.
    pending.set(state, { verifier: codeVerifier, redirectUri, at: Date.now(), installer: req.query.return === 'installer' });
    const url = client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [SCOPE_EVENTS, SCOPE_LIST],
      state,
      code_challenge_method: CodeChallengeMethod.S256,
      code_challenge: codeChallenge,
    });
    res.json({ url });
  });

  // A plain page for the installer's sign-in (no script, no inline style: the app's own stylesheet).
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const page = (title, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/app.css"></head><body><main class="plain-page"><h1>${esc(title)}</h1><p>${esc(text)}</p></main></body></html>`;

  // Google redirects the browser here after you approve. GET, so it passes the local-only guard.
  r.get('/auth/callback', async (req, res) => {
    const { home } = loopback(req);
    const { code, state, error } = req.query;
    const p = pending.get(String(state || ''));
    if (error) {
      if (p?.installer) { pending.delete(String(state)); return res.status(200).send(page('Google sign-in was cancelled', 'Nothing was connected. Go back to the Constellation installer window. You can try again there, or skip this step.')); }
      return res.redirect(`${home}?calendar=denied`);
    }
    if (!p || !code) return res.status(400).send('Sign-in link expired or invalid. Go back to Constellation and click Connect again.');
    pending.delete(String(state));
    try {
      const client = oauth(p.redirectUri);
      const { tokens } = await client.getToken({ code: String(code), codeVerifier: p.verifier, redirect_uri: p.redirectUri });
      if (!tokens.refresh_token) throw new Error('Google did not return a refresh token. Remove Constellation at myaccount.google.com/permissions and connect again.');
      // Google lets you untick a permission on its page. Without the first one there is nothing to show.
      if (tokens.scope && !String(tokens.scope).split(/\s+/).includes(SCOPE_EVENTS)) throw new Error('Google was not allowed to show your events. Click Connect again and leave the boxes on Google\'s page ticked.');
      saveTokens(tokens);
      cache.clear();
      listCache = null;
      log('calendar: connected');
      if (p.installer) return res.send(page('Google Calendar is connected', 'You can close this tab and go back to the Constellation installer window.'));
      res.redirect(home);
    } catch (e) {
      log('calendar: sign-in failed:', e);
      res.status(502).send(`Google sign-in failed: ${errMsg(e)}`);
    }
  });

  r.post('/disconnect', async (req, res) => {
    const t = loadTokens();
    if (t?.refresh_token) {
      try { await signedInClient().revokeToken(t.refresh_token); } catch (e) { log('calendar: revoke failed (removing local sign-in anyway):', e); }
    }
    fs.rmSync(tokenFile, { force: true });
    cache.clear();
    listCache = null;
    res.json({ ok: true });
  });

  // ?days=N: today and the N-1 days after it. ?from=&to= (ISO times from the browser): any window up to 45 days,
  // which is what the Day / Week / Month views ask for.
  r.get('/events', async (req, res) => {
    const c = C();
    const now = new Date();
    let from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let days = Math.min(Math.max(Number(req.query.days) || c.daysAhead, 1), 31);
    let to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
    if (req.query.from || req.query.to) {
      from = new Date(String(req.query.from)); to = new Date(String(req.query.to));
      if (Number.isNaN(+from) || Number.isNaN(+to) || to <= from || to - from > 45 * 86_400_000) throw httpErr(400, 'Bad calendar range.');
      days = Math.ceil((to - from) / 86_400_000);
    }
    const inRange = (e) => new Date(e.end) > from && new Date(e.start) < to;
    // By start time; an all-day event (a plain date) counts from the start of that day here, so it comes first.
    const startMs = (e) => (e.allDay && /^\d{4}-\d\d-\d\d$/.test(e.start) ? +new Date(+e.start.slice(0, 4), e.start.slice(5, 7) - 1, +e.start.slice(8, 10)) : Date.parse(e.start));
    const byStart = (x, y) => (startMs(x) - startMs(y)) || (y.allDay - x.allDay) || x.title.localeCompare(y.title);
    // Each event says which calendar it is from: cal (its name), color (0 = yours) and own.
    const tag = (e, k) => ({ ...e, cal: k.name, color: k.color, own: k.primary });
    if (c.demo) {
      const shown = arrange(DEMO_CALENDARS, { calendarId: 'primary' }).filter((k) => k.on);
      const events = shown.flatMap((k) => (k.id === 'demo-mine' ? demoEvents(days, from) : demoTeamEvents(days, from)).filter(inRange).map((e) => tag(e, k)));
      return res.json({ demo: true, events: events.sort(byStart) });
    }
    const client = signedInClient();
    const timeMin = from.toISOString();
    const timeMax = to.toISOString();
    try {
      const items = await googleCalendars(client);
      // An older sign-in cannot read the list: your main calendar only, as before.
      const shown = items ? arrange(items, c).filter((k) => k.on) : [{ id: c.calendarId, name: '', primary: true, color: 0, on: true }];
      const key = `${shown.map((k) => k.id).join(',')}|${timeMin}|${timeMax}`;
      if (cache.has(key) && Date.now() - cache.get(key).at < 120_000) return res.json(cache.get(key).data);
      const got = await Promise.allSettled(shown.map((k) => client.request({
        url: `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(k.id)}/events`,
        params: { timeMin, timeMax, singleEvents: true, orderBy: 'startTime', maxResults: 250 },
      })));
      // One calendar that cannot be read (removed, or no longer shared) does not hide the others.
      const failed = [];
      let first = null;
      const seen = new Set();
      const events = [];
      got.forEach((g, i) => {
        const k = shown[i];
        if (g.status !== 'fulfilled') { failed.push(k.name || k.id); first = first || g.reason; log(`calendar: "${k.name || k.id}" could not be read:`, g.reason); return; }
        if (k.primary && g.value.data.summary) saveTokens({ account: g.value.data.summary });
        for (const e of g.value.data.items || []) {
          if (e.status === 'cancelled') continue;
          const start = e.start?.dateTime || e.start?.date;
          // The same meeting on two calendars (yours and a teammate's) shows once. Yours comes first in the list.
          const same = `${e.iCalUID || e.id}|${start}`;
          if (seen.has(same)) continue;
          seen.add(same);
          events.push(tag({ id: e.id, title: e.summary || '(no title)', start, end: e.end?.dateTime || e.end?.date, allDay: !e.start?.dateTime }, k));
        }
      });
      if (failed.length === shown.length && first) throw first;
      const out = { demo: false, events: events.sort(byStart), failed };
      if (cache.size > 24) cache.clear();
      cache.set(key, { at: Date.now(), data: out });
      res.json(out);
    } catch (e) {
      const status = e?.response?.status;
      log('calendar: events failed:', e);
      if (status === 401 || /invalid_grant/.test(String(e?.message))) {
        throw httpErr(401, 'Google sign-in expired or was removed. Click Connect again.');
      }
      throw httpErr(502, errMsg(e));
    }
  });

  return r;
}
