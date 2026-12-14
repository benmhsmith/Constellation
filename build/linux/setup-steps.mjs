// What setup does on Linux, without any questions or messages: save settings, start the app, connect accounts.
// setup.mjs asks in a terminal and calls these. A setup window can call the same ones, so both save the same
// settings and follow the same rules. To add one: give it its own file here, and a `setup --gui` in the
// launcher's run_setup, which decides where your files live and passes that on (fromEnvironment below).
//
// Rules for this file: nothing is printed, nothing is asked, process.exit is never called. A step that fails
// throws an Error whose message can be shown as it is.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DEFAULT_SALESFORCE_URL = 'https://login.salesforce.com';
const ALIAS = 'work-org';
const PORTS = ['8080', '8081', '8090', '8180', '8765'];

// In the order they are asked. `again`: also part of going through setup again on a computer that is set up.
export const STEPS = [
  { id: 'you', title: 'You' },
  { id: 'students', title: 'Your students' },
  { id: 'start', title: 'Start Constellation', again: true },
  { id: 'salesforce', title: 'Sign in to Salesforce', again: true },
  { id: 'calls', title: 'Calls and texts', again: true },
  { id: 'calendar', title: 'Google Calendar', again: true },
];
export const STUDENT_SOURCES = [
  { id: 'team', label: 'A teammate gave me a Constellation setup file' },
  { id: 'own', label: 'I have my own Salesforce report link' },
  { id: 'demo', label: 'Practice students for now (no Salesforce)' },
];

// ── answers, tidied the same way for everyone ───────────────────────
export const cleanName = (s) => String(s ?? '').replace(/"/g, "'").replace(/[\\\r\n]/g, '').trim().slice(0, 60);
export const cleanEmail = (s) => String(s ?? '').replace(/["\\\s]/g, '').slice(0, 120);
export function cleanSalesforceUrl(s) {
  const url = String(s ?? '').trim().replace(/\/$/, '');
  return /^https:\/\/[A-Za-z0-9.-]+\.salesforce\.com$/.test(url) ? url : DEFAULT_SALESFORCE_URL;
}
const read = (f) => fs.readFileSync(f, 'utf8');
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const isFolder = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

// ── files people point to ───────────────────────────────────────────
export function downloadsFolder() {
  try {
    const dirs = read(path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'user-dirs.dirs'));
    const d = /^XDG_DOWNLOAD_DIR="(.+)"/m.exec(dirs)?.[1].replace(/^\$HOME/, os.homedir());
    if (d && isFolder(d)) return d;
  } catch { /* not set */ }
  return path.join(os.homedir(), 'Downloads');
}
export const shortPath = (f) => (f.startsWith(`${os.homedir()}/`) ? `~${f.slice(os.homedir().length)}` : f);
// What someone typed, pasted or copied from a file manager, as a full path: quotes, backslashes, ~, $HOME and
// file:// are fine, and a bare name is also looked for in the home and Downloads folders.
export function findPath(typed) {
  let f = String(typed ?? '').replace(/[\t\r\n]/g, '').trim();
  const quoted = /^(['"])(.*)\1$/.exec(f);
  if (quoted) f = quoted[2];
  if (/^file:\/\//i.test(f)) { try { f = fileURLToPath(f); } catch { /* as typed */ } }
  f = f.replace(/^(~|\$HOME|\$\{HOME\})(?=$|\/)/, () => os.homedir());
  if (!f) return '';
  for (const name of [f, f.replace(/\\(.)/g, '$1')]) {
    for (const dir of [process.cwd(), os.homedir(), downloadsFolder()]) {
      const full = path.resolve(dir, name);
      if (fs.existsSync(full)) return full;
    }
  }
  return path.resolve(f);
}
// The file that identifies Constellation to Google, as downloaded from Google Cloud or sent by a teammate.
function isGoogleFile(f) {
  try { if (fs.statSync(f).size > 20000) return false; } catch { return false; }
  const j = readJson(f);
  return !!(j?.installed?.client_id && j.installed.client_secret);
}
const googleFilesIn = (dir) => list(dir).filter((n) => /^(client_secret|google-oauth-client).*\.json$/i.test(n))
  .map((n) => path.join(dir, n)).filter((f) => isFile(f) && isGoogleFile(f))
  .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
// Google files in the places they usually are, newest first, each one once.
export function findGoogleFiles() {
  const seen = new Set();
  return [downloadsFolder(), path.join(os.homedir(), 'Desktop'), path.join(os.homedir(), 'Documents'), os.homedir()]
    .flatMap(googleFilesIn).filter((f) => { const id = readJson(f).installed.client_id; return !seen.has(id) && seen.add(id); });
}
function readJson(f) { try { return JSON.parse(read(f)); } catch { return null; } }
// The contents of a teammate's setup file, or null when it is something else.
export function readTeamFile(f) {
  const j = readJson(findPath(f));
  return j && j.constellationSetup === 1 ? j : null;
}

// Runs a program without blocking, so a window stays responsive. stdio 'inherit' lets it talk to the terminal.
function run(cmd, args, { stdio = 'ignore', env = process.env, timeout } = {}) {
  return new Promise((res) => {
    let out = '';
    const p = spawn(cmd, args, { stdio: stdio === 'inherit' ? 'inherit' : ['ignore', 'pipe', 'pipe'], env, timeout });
    p.stdout?.on('data', (d) => { out += d; });
    p.stderr?.on('data', (d) => { if (stdio !== 'stdout') out += d; });
    p.on('error', (e) => res({ ok: false, out: e.message }));
    p.on('close', (code) => res({ ok: code === 0, out: out.trim() }));
  });
}
function findProgram(name, dirs = []) {
  for (const d of [...dirs, ...(process.env.PATH || '').split(':')].filter(Boolean)) {
    const f = path.join(d, name);
    try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* next */ }
  }
  return '';
}
const portFree = (port) => new Promise((res) => {
  const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
  s.listen(Number(port), '127.0.0.1');
});

// Where everything is, as the launcher passes it on. null when not started by the launcher.
export function fromEnvironment(here, env = process.env) {
  const { CONFIG_FILE: config, DATA_DIR: data, ENV_FILE: envFile } = env;
  if (!config || !data || !envFile) return null;
  return { config, data, envFile, app: env.CONSTELLATION_APP || path.dirname(here), launcher: env.CONSTELLATION_LAUNCHER || 'constellation' };
}

export function createSetup({ config, data, envFile, app, launcher }) {
  const example = path.join(app, 'app', 'config', 'config.example.yaml');
  // Salesforce's own sign-in tool is installed here, only for you, if it is not on this computer yet.
  const sfDir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'constellation', 'sf');
  const sfEnv = { ...process.env, SF_USE_GENERIC_UNIX_KEYCHAIN: 'true', SF_DISABLE_TELEMETRY: 'true', SF_DISABLE_AUTOUPDATE: 'true' };
  const findSf = () => findProgram('sf', [path.join(sfDir, 'node_modules', '.bin')]);
  let base = '';

  async function api(method, p, body, timeoutMs = 30000) {
    if (!base) throw new Error('Constellation is not running.');
    const init = { method, headers: { 'X-Dashboard': '1' }, signal: AbortSignal.timeout(timeoutMs) };
    if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await fetch(`http://127.0.0.1:${new URL(base).port || 80}${p}`, init);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `${r.status} ${r.statusText}`);
    return j;
  }
  const settings = () => api('GET', '/api/settings').catch(() => ({}));
  function org() {
    const o = readJson(path.join(data, 'settings.json'))?.config?.panels?.salesforce?.org;
    if (o) return String(o);
    try { return (/^ {4}org: *(\S+)/m.exec(read(config)) || [])[1] || ALIAS; } catch { return ALIAS; }
  }

  return {
    paths: { config, settingsFolder: path.dirname(config), sfDir },
    isInstalled: () => fs.existsSync(path.join(app, 'app', 'server', 'index.js')),
    isSetUp: () => fs.existsSync(config),

    // ── settings file ──
    // First setup: written once from the example, like the Windows installer. source: 'team', 'own' or 'demo'.
    createSettings({ name, email, source }) {
      if (!STUDENT_SOURCES.some((s) => s.id === source)) throw new Error('Pick where your students come from.');
      let text = read(example);
      text = text.replace(/^ {4}org: .*$/m, `    org: ${source === 'demo' ? 'demo' : ALIAS}`)
        .replace(/^ {4}myName: .*$/m, () => `    myName: "${cleanName(name)}"`)
        .replace(/^ {4}myEmail: .*$/m, () => `    myEmail: "${cleanEmail(email)}"`)
        .replace(/^(# No secrets go here\. Salesforce login comes from `sf org login web`) in PowerShell\./m, '$1 (constellation signin).');
      if (source === 'own') text = text.replace(/(^ {6}work-org:[\s\S]*?^ {8}reportId: )"[^"]*"/m, '$1""');
      fs.writeFileSync(config, text);
    },
    // An update keeps your settings; menus added in later versions are switched on.
    updateSettings() {
      let text = read(config);
      if (!/^ {2}calendar:/m.test(text)) text = `${text.trimEnd()}\n\n  # Google Calendar (read-only). demo: true shows fake events.\n  calendar:\n    enabled: true\n    demo: false\n    calendarId: primary\n    daysAhead: 7\n`;
      if (!/^ {2}docs:/m.test(text)) text = `${text.trimEnd()}\n\n  # Docs: your own files kept inside Constellation (data/docs).\n  docs:\n    enabled: true\n    maxUploadMb: 50\n`;
      fs.writeFileSync(config, text);
    },

    // ── start ──
    // Picks a free port the first time. The steps below need the app running. Returns its address.
    async start() {
      let t = ''; try { t = read(envFile); } catch { /* new */ }
      if (!/^DASH_PORT=\d+/m.test(t)) {
        let port = PORTS[0];
        for (const p of PORTS) if (await portFree(p)) { port = p; break; }
        t = /^DASH_PORT=/m.test(t) ? t.replace(/^DASH_PORT=.*$/m, `DASH_PORT=${port}`) : `${t.trimEnd()}\nDASH_PORT=${port}\n`.trimStart();
        fs.writeFileSync(envFile, t, { mode: 0o600 });
      }
      const s = await run(launcher, ['start']);
      if (!s.ok) throw new Error(s.out || 'Constellation did not start. See: constellation logs');
      base = (await run(launcher, ['url'])).out;
      return base;
    },
    // Start with your desktop session from now on, like Windows starts it when you sign in. False if it can't.
    startAtLogin: async () => (await run('systemctl', ['--user', 'enable', 'constellation.service'])).ok,
    open: () => run(launcher, ['open']),

    // ── your students ──
    importTeam: (team) => api('POST', '/api/settings/import', JSON.stringify(team)),
    saveReport: ({ report = '', url = '' }) => api('PUT', '/api/settings/config', {
      salesforce: { org: ALIAS, linkField: 'WhatId', loginUrl: cleanSalesforceUrl(url), ...(report ? { report } : {}) },
    }),

    // ── Salesforce ──
    salesforce: {
      isPractice: () => org() === 'demo',
      hasTool: () => !!findSf(),
      canInstallTool: () => !!findProgram('npm'),
      // About 300 MB, from npm. Returns the folder.
      async installTool({ stdio } = {}) {
        fs.mkdirSync(sfDir, { recursive: true });
        const r = await run('npm', ['install', '--prefix', sfDir, '--no-audit', '--no-fund', '--loglevel=error', '@salesforce/cli'], { stdio });
        if (!r.ok || !findSf()) throw new Error('The install did not finish.');
        return sfDir;
      },
      // The user name that is signed in, or ''.
      async user() {
        const r = await run(findSf(), ['org', 'list', '--json'], { stdio: 'stdout', env: sfEnv, timeout: 120000 });
        try {
          for (const v of Object.values(JSON.parse(r.out).result || {})) for (const o of [].concat(v || [])) if (o?.alias === org()) return String(o.username);
        } catch { /* nothing signed in */ }
        return '';
      },
      // Opens Salesforce's sign-in page in your browser and waits for it. Returns the user name.
      async signIn({ stdio } = {}) {
        let url = String((await settings()).salesforce?.loginUrl || '').replace(/\/$/, '');
        if (!/^https:\/\/[A-Za-z0-9.-]+$/.test(url)) url = DEFAULT_SALESFORCE_URL;
        const r = await run(findSf(), ['org', 'login', 'web', '--alias', org(), '--instance-url', url], { stdio, env: sfEnv });
        const user = r.ok ? await this.user() : '';
        if (!user) throw new Error('The sign-in did not finish.');
        return user;
      },
      // Reads the report once and matches its columns, so there is nothing to map by hand.
      async readReport() {
        await api('POST', '/api/salesforce/logins/refresh', undefined, 20000);
        const x = await api('POST', '/api/salesforce/auto-fields', undefined, 120000);
        return { report: x.report, rows: x.rows, columns: ['name', 'phone', 'email'].filter((k) => x[k]) };
      },
    },

    // ── calls and texts ──
    calls: {
      async current() { const s = (await settings()).setup || {}; return { vonage: !!s.vonage, text: !!s.text }; },
      async save({ vonage, text }) {
        const s = (await settings()).setup || {};
        await api('PUT', '/api/settings/layout', { setup: { ...s, vonage: !!vonage, text: !!text, guided: true } });
      },
    },

    // ── Google Calendar ──
    calendar: {
      // { configured, connected, account }, or null when the Calendar menu is turned off.
      status: () => api('GET', '/api/calendar/status', undefined, 8000).catch(() => null),
      // f: a path as typed, or a folder with the file in it.
      async addClientFile(typed) {
        let f = findPath(typed);
        if (f && isFolder(f)) {
          const [found] = googleFilesIn(f);
          if (!found) throw new Error(`There is no Google sign-in file in ${shortPath(f)}.`);
          f = found;
        }
        if (!f || !isFile(f)) throw new Error(`There is no file at ${shortPath(f || String(typed))}.`);
        const j = readJson(f);
        if (!j) throw new Error(`${path.basename(f)} is not a Google sign-in file.`);
        await api('POST', '/api/calendar/client', j);
        return f;
      },
      // The Google page to open in a browser.
      async signInUrl() {
        const { url } = await api('GET', '/api/calendar/auth/start?return=installer');
        if (!/^https:\/\/accounts\.google\.com\//.test(url)) throw new Error('Could not start the Google sign-in.');
        return url;
      },
      // True once you approved on that page; false after 7 minutes without.
      async waitUntilConnected(timeoutMs = 420000) {
        const end = Date.now() + timeoutMs;
        while (Date.now() < end) {
          await new Promise((r) => setTimeout(r, 1500));
          if ((await this.status())?.connected) return true;
        }
        return false;
      },
    },
  };
}
