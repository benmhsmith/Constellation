#!/usr/bin/env node
// Constellation setup for Linux: the same short questions the Windows installer's pages ask, in a terminal.
// Run by `constellation setup` (and `constellation signin` for the Salesforce step alone).
// Every question has a default in [brackets]; press Enter to take it, or type s to skip a step.
//
// Answers can also come as options (no questions asked), for a scripted install or the CI test:
//   --name Ben --email you@school.edu --students demo|team|own [--team-file f.json] [--report <link>]
//   [--sf-url https://yourschool.my.salesforce.com] [--vonage] [--text] [--calendar-client file.json] --yes
// --yes skips every step that needs a person (Salesforce and Google sign-in pages).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = process.env.CONSTELLATION_APP || path.dirname(HERE);
// The launcher (`constellation setup`) decides where your files live, creates those folders and passes them on.
const { CONFIG_FILE: CFG, DATA_DIR: DATA, ENV_FILE } = process.env;
if (!CFG || !DATA || !ENV_FILE) { console.error('Run this through the launcher: constellation setup'); process.exit(1); }
const SETTINGS = path.join(DATA, 'settings.json');
const LAUNCHER = process.env.CONSTELLATION_LAUNCHER || 'constellation';
// Salesforce's own sign-in tool, installed for you here if it is not on this computer yet.
const SF_DIR = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'constellation', 'sf');
const SF_ENV = { ...process.env, SF_USE_GENERIC_UNIX_KEYCHAIN: 'true', SF_DISABLE_TELEMETRY: 'true', SF_DISABLE_AUTOUPDATE: 'true' };
const DOCS = '/usr/share/doc/constellation';
const ALIAS = 'work-org';
const DEFAULT_URL = 'https://login.salesforce.com';

// ── options ─────────────────────────────────────────────────────────
const opt = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2);
  const next = process.argv[i + 1];
  if (next !== undefined && !next.startsWith('--')) { opt[k] = next; i++; } else opt[k] = true;
}
const AUTO = !!opt.yes;
if (opt.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 10).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }

// ── terminal ────────────────────────────────────────────────────────
const tty = process.stdout.isTTY;
const c = (n, t) => (tty ? `\x1b[${n}m${t}\x1b[0m` : t);
const bold = (t) => c(1, t), dim = (t) => c(2, t), good = (t) => c(32, t), bad = (t) => c(31, t), head = (t) => c('1;36', t);
// In a terminal, each question gets its own line editor: what you type shows, Backspace and the arrow keys work,
// and the keyboard is free again for the tools setup starts (npm, sf). Ctrl+C or Ctrl+D stops setup.
function askTerminal(prompt) {
  return new Promise((res) => {
    const r = readline.createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    r.on('SIGINT', () => r.close());
    r.on('close', () => { if (!answered) { console.log('\nSetup stopped. Run it again any time: constellation setup'); process.exit(130); } });
    r.question(prompt, (a) => { answered = true; r.close(); res(a); });
  });
}
// Piped answers are queued as they arrive, so none are lost.
let rl = null;
const lines = [], waiting = [];
let ended = false;
function nextLine() {
  if (!rl) {
    rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
    rl.on('close', () => { ended = true; while (waiting.length) waiting.shift()(''); });
  }
  if (lines.length) return Promise.resolve(lines.shift());
  if (ended) return Promise.resolve('');
  return new Promise((r) => waiting.push(r));
}
async function ask(q, dflt = '') {
  if (AUTO) return dflt;
  const prompt = `${q}${dflt ? dim(` [${dflt}]`) : ''} `;
  if (process.stdin.isTTY && process.stdout.isTTY) return (await askTerminal(prompt)).trim() || dflt;
  process.stdout.write(prompt);
  const a = (await nextLine()).trim();
  process.stdout.write(`${a}\n`);
  return a || dflt;
}
async function yes(q, dflt = true) {
  const a = (await ask(`${q} ${dim(dflt ? '(Y/n)' : '(y/N)')}`)).toLowerCase();
  return a ? a.startsWith('y') : dflt;
}
const step = (n, title) => console.log(`\n${head(`${n} · ${title}`)}`);
const ok = (t) => console.log(good(`  ✓ ${t}`));
const warn = (t) => console.log(bad(`  ! ${t}`));
const note = (t) => console.log(dim(`  ${t}`));
function quit(msg) { console.error(bad(`\n${msg}`)); rl?.close(); process.exit(1); }

// ── the launcher and the running app ────────────────────────────────
function launcher(...args) {
  const r = spawnSync(LAUNCHER, args, { encoding: 'utf8', env: process.env });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}
let BASE = '';
async function api(method, p, body, timeoutMs = 30000) {
  const init = { method, headers: { 'X-Dashboard': '1' }, signal: AbortSignal.timeout(timeoutMs) };
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = typeof body === 'string' ? body : JSON.stringify(body); }
  const r = await fetch(`http://127.0.0.1:${new URL(BASE).port || 80}${p}`, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `${r.status} ${r.statusText}`);
  return j;
}
function openUrl(url) {
  for (const b of ['xdg-open', 'open']) {
    const r = spawnSync('sh', ['-c', `command -v ${b}`]);
    if (r.status === 0) { spawn(b, [url], { detached: true, stdio: 'ignore' }).unref(); return true; }
  }
  return false;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── files ───────────────────────────────────────────────────────────
const read = (f) => fs.readFileSync(f, 'utf8');
function readJson(f) { try { return JSON.parse(read(f)); } catch { return null; } }
function envPort() {
  try { return (/^DASH_PORT=(\d+)/m.exec(read(ENV_FILE)) || [])[1] || ''; } catch { return ''; }
}
function setEnvPort(port) {
  const f = ENV_FILE;
  let t = ''; try { t = read(f); } catch { /* new */ }
  t = /^DASH_PORT=/m.test(t) ? t.replace(/^DASH_PORT=.*$/m, `DASH_PORT=${port}`) : `${t.trimEnd()}\nDASH_PORT=${port}\n`.trimStart();
  fs.writeFileSync(f, t, { mode: 0o600 });
}
async function portFree(port) {
  const net = await import('node:net');
  return new Promise((res) => {
    const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
    s.listen(Number(port), '127.0.0.1');
  });
}
function orgName() {
  const o = readJson(SETTINGS)?.config?.panels?.salesforce?.org;
  if (o) return String(o);
  try { return (/^ {4}org: *(\S+)/m.exec(read(CFG)) || [])[1] || ALIAS; } catch { return ALIAS; }
}
function teamFile(f) {
  const j = readJson(f);
  return j && j.constellationSetup === 1 ? j : null;
}
const expand = (f) => path.resolve(String(f).replace(/^~(?=$|\/)/, os.homedir()));

// ── Salesforce sign-in tool ─────────────────────────────────────────
function findSf() {
  for (const d of [path.join(SF_DIR, 'node_modules', '.bin'), ...(process.env.PATH || '').split(':')]) {
    const f = path.join(d, 'sf');
    try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* next */ }
  }
  return '';
}
function sfLogin(sf, org) {
  const r = spawnSync(sf, ['org', 'list', '--json'], { encoding: 'utf8', env: SF_ENV, timeout: 120000 });
  try {
    const j = JSON.parse(r.stdout);
    for (const v of Object.values(j.result || {})) for (const o of [].concat(v || [])) if (o?.alias === org) return String(o.username);
  } catch { /* nothing signed in */ }
  return '';
}

async function salesforceStep(n) {
  const org = orgName();
  step(n, 'Sign in to Salesforce');
  if (org === 'demo') { ok('Practice students: nothing to sign in to.'); return; }
  let sf = findSf();
  if (!sf) {
    note('Salesforce\'s own sign-in tool (sf) is not on this computer yet.');
    if (AUTO || !(await yes('Install it now? It comes from npm, about 300 MB, only for you.'))) {
      warn('Skipped. Later: constellation signin'); return;
    }
    const npm = spawnSync('sh', ['-c', 'command -v npm']);
    if (npm.status !== 0) { warn('npm is missing. Install it with: sudo pacman -S npm   then run: constellation signin'); return; }
    fs.mkdirSync(SF_DIR, { recursive: true });
    console.log(dim('  Installing @salesforce/cli …'));
    const r = spawnSync('npm', ['install', '--prefix', SF_DIR, '--no-audit', '--no-fund', '--loglevel=error', '@salesforce/cli'], { stdio: 'inherit' });
    sf = findSf();
    if (r.status !== 0 || !sf) { warn('The install did not finish. Try again later with: constellation signin'); return; }
    ok(`Installed in ${SF_DIR}`);
  }
  const user = sfLogin(sf, org);
  if (user && !(await yes(`Signed in as ${user}. Sign in again or as someone else?`, false))) { ok(`Signed in as ${user}`); }
  else {
    if (AUTO) { warn('Skipped (no one here to sign in). Later: constellation signin'); return; }
    let url = '';
    try { url = String((await api('GET', '/api/settings')).salesforce?.loginUrl || '').replace(/\/$/, ''); } catch { /* not running */ }
    if (!/^https:\/\/[A-Za-z0-9.-]+$/.test(url)) url = DEFAULT_URL;
    console.log(`  Your browser opens Salesforce's sign-in page. Sign in there, then come back here.`);
    const r = spawnSync(sf, ['org', 'login', 'web', '--alias', org, '--instance-url', url], { stdio: 'inherit', env: SF_ENV });
    const now = sfLogin(sf, org);
    if (r.status !== 0 || !now) { warn('The sign-in did not finish. Try again with: constellation signin'); return; }
    ok(`Signed in as ${now}`);
  }
  // Read the report once and match its columns, so there is nothing to map by hand.
  try {
    await api('POST', '/api/salesforce/logins/refresh', undefined, 20000);
    const x = await api('POST', '/api/salesforce/auto-fields', undefined, 120000);
    ok(`${x.report}: ${x.rows} rows. Found ${['name', 'phone', 'email'].filter((k) => x[k]).join(', ') || 'no'} columns.`);
  } catch (e) { warn(`Your students could not be read yet: ${e.message}`); note('Fix the report link in Constellation: Settings → Report links.'); }
}

// ── the steps ───────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(path.join(APP, 'app', 'server', 'index.js'))) quit(`Constellation is not completely installed (${APP}/app is missing). Reinstall the package.`);
  const existing = fs.existsSync(CFG);

  if (opt.signin) {
    if (!existing) quit('Not set up yet. Run: constellation setup');
    const s = launcher('start'); if (!s.ok) quit(s.out);
    BASE = launcher('url').out;
    await salesforceStep(1);
    rl?.close(); return;
  }

  console.log(bold('\nSet up Constellation'));
  console.log(dim('Press Enter to take the answer in [brackets]. Your settings go in ' + path.dirname(CFG)));
  let again = !existing;
  if (existing) {
    console.log(`\nConstellation is already set up on this computer. Your settings stay as they are.`);
    again = await yes('Go through every connection step again?', false);
  }

  let mode = '', team = null, report = '', sfUrl = '';
  if (!existing) {
    step(1, 'You');
    const name = String(opt.name ?? await ask('Your first name (it signs your texts and emails):', os.userInfo().username)).replace(/"/g, "'").slice(0, 60);
    const email = String(opt.email ?? await ask('Your work email (Email buttons open Gmail as this account):')).replace(/["\s]/g, '').slice(0, 120);

    step(2, 'Your students');
    console.log('  1  A teammate gave me a Constellation setup file');
    console.log('  2  I have my own Salesforce report link');
    console.log('  3  Practice students for now (no Salesforce)');
    mode = String(opt.students ?? '');
    while (!['team', 'own', 'demo'].includes(mode)) {
      const a = await ask('Pick 1, 2 or 3:', '1');
      mode = { 1: 'team', 2: 'own', 3: 'demo' }[a] || '';
    }
    if (mode === 'team') {
      while (!team) {
        const f = String(opt['team-file'] ?? await ask('Where is the setup file? (drag it here, or type its path)'));
        team = teamFile(expand(f.replace(/^'(.*)'$/, '$1')));
        if (!team) { if (AUTO) quit('That is not a Constellation setup file.'); warn('That is not a Constellation setup file. Try again.'); }
      }
    }
    if (mode === 'own') {
      report = String(opt.report ?? await ask('Paste your Salesforce report\'s address (or Enter to add it later in Settings):'));
      sfUrl = String(opt['sf-url'] ?? await ask('Your Salesforce address:', DEFAULT_URL)).replace(/\/$/, '');
      if (!/^https:\/\/[A-Za-z0-9.-]+\.salesforce\.com$/.test(sfUrl)) sfUrl = DEFAULT_URL;
    }

    // Settings: written once from the example, like the Windows installer.
    let text = read(path.join(APP, 'app', 'config', 'config.example.yaml'));
    text = text.replace(/^ {4}org: .*$/m, `    org: ${mode === 'demo' ? 'demo' : ALIAS}`)
      .replace(/^ {4}myName: .*$/m, () => `    myName: "${name}"`)
      .replace(/^ {4}myEmail: .*$/m, () => `    myEmail: "${email}"`)
      .replace(/^(# No secrets go here\. Salesforce login comes from `sf org login web`) in PowerShell\./m, '$1 (constellation signin).');
    if (mode === 'own') text = text.replace(/(^ {6}work-org:[\s\S]*?^ {8}reportId: )"[^"]*"/m, '$1""');
    fs.writeFileSync(CFG, text);
    ok(`Settings saved in ${CFG}`);
  } else {
    // An update keeps your settings; menus added in later versions are switched on.
    let text = read(CFG);
    if (!/^ {2}calendar:/m.test(text)) text = `${text.trimEnd()}\n\n  # Google Calendar (read-only). demo: true shows fake events.\n  calendar:\n    enabled: true\n    demo: false\n    calendarId: primary\n    daysAhead: 7\n`;
    if (!/^ {2}docs:/m.test(text)) text = `${text.trimEnd()}\n\n  # Docs: your own files kept inside Constellation (data/docs).\n  docs:\n    enabled: true\n    maxUploadMb: 50\n`;
    fs.writeFileSync(CFG, text);
  }

  // Start it. Port 8080 unless that is taken (or you already picked one in .env).
  step(existing ? 1 : 3, 'Start Constellation');
  let port = envPort();
  if (!port) {
    port = '8080';
    if (!(await portFree(port))) for (const p of ['8081', '8090', '8180', '8765']) if (await portFree(p)) { port = p; break; }
    setEnvPort(port);
  }
  const s = launcher('start');
  if (!s.ok) quit(s.out || 'Constellation did not start. See: constellation logs');
  BASE = launcher('url').out;
  ok(`Running at ${BASE}`);
  // Start with your desktop session from now on (like Windows starts it when you sign in).
  if (spawnSync('systemctl', ['--user', 'enable', 'constellation.service'], { stdio: 'ignore' }).status === 0) note('It starts by itself when you log in.');

  if (!existing && mode === 'team') {
    try { await api('POST', '/api/settings/import', JSON.stringify(team)); ok('Team setup file loaded'); } catch (e) { warn(`The team setup file could not be loaded (${e.message}). Load it in Settings, last card.`); }
  }
  if (!existing && mode === 'own') {
    try { await api('PUT', '/api/settings/config', { salesforce: { org: ALIAS, linkField: 'WhatId', loginUrl: sfUrl, ...(report ? { report } : {}) } }); ok('Report link saved'); } catch (e) { warn(`Your report link could not be saved (${e.message}). Paste it in Settings → Report links.`); }
  }

  if (!again) return finish();
  let n = existing ? 2 : 4;
  await salesforceStep(n++);

  step(n++, 'Calls and texts');
  const st = await api('GET', '/api/settings').catch(() => ({}));
  const vonage = opt.vonage ? true : await yes('Do you call students with Vonage? (Call buttons then open it)', !!st.setup?.vonage);
  const textOn = opt.text ? true : await yes('Do you text students with Text Request? (needs its Chrome extension, signed in)', !!st.setup?.text);
  try { await api('PUT', '/api/settings/layout', { setup: { ...(st.setup || {}), vonage, text: textOn, guided: true } }); ok('Saved'); } catch (e) { warn(e.message); }

  step(n++, 'Google Calendar');
  let cal = await api('GET', '/api/calendar/status').catch(() => null);
  if (!cal) note('The Calendar menu is turned off in config.yaml.');
  else if (cal.connected) ok(`Connected${cal.account ? ` as ${cal.account}` : ''}`);
  else {
    if (!cal.configured) {
      note('Constellation needs a Google OAuth client file (Desktop app). A teammate can give you theirs. See ' + DOCS + '/SETUP-GOOGLE.md.');
      const f = String(opt['calendar-client'] ?? await ask('Where is that JSON file? (Enter to skip)'));
      if (f) {
        try { await api('POST', '/api/calendar/client', read(expand(f.replace(/^'(.*)'$/, '$1')))); ok('Google client file added'); }
        catch (e) { warn(e.message); }
        cal = await api('GET', '/api/calendar/status').catch(() => cal);
      }
    }
    if (cal.configured && !AUTO && await yes('Connect your Google Calendar now?')) {
      const { url } = await api('GET', '/api/calendar/auth/start?return=installer');
      if (!/^https:\/\/accounts\.google\.com\//.test(url)) warn('Could not start the Google sign-in.');
      else {
        if (!openUrl(url)) console.log(`  Open this address: ${url}`);
        console.log('  Approve on the Google page that opened. Waiting (up to 7 minutes) …');
        const t0 = Date.now();
        while (Date.now() - t0 < 420000) {
          await sleep(1500);
          cal = await api('GET', '/api/calendar/status', undefined, 8000).catch(() => cal);
          if (cal?.connected) break;
        }
        if (cal?.connected) ok('Google Calendar is connected'); else warn('The Google sign-in did not finish. Later: Calendar → Add a calendar.');
      }
    } else if (!cal.connected) note('Skipped. Later: Calendar → Add a calendar.');
  }
  return finish();
}

async function finish() {
  console.log(`\n${good(bold('Constellation is ready.'))} Open it from your app menu, or run: constellation`);
  if (!AUTO && await yes('Open it now?')) launcher('open');
  rl?.close();
}

main().catch((e) => quit(e?.message || String(e)));
