#!/usr/bin/env node
// Constellation setup for Linux: the same short questions the Windows installer's pages ask, in a terminal.
// Run by `constellation setup` (`constellation signin` and `constellation calendar` run one step alone).
// This file only asks and prints; the work itself is in setup-steps.mjs.
//
// Answers can also come as options (no questions asked), for a scripted install or the CI test:
//   --name Ben --email you@school.edu --students demo|team|own [--team-file f.json] [--report <link>]
//   [--sf-url https://yourschool.my.salesforce.com] [--vonage] [--text] [--calendar-client file.json] --yes
// --yes skips every step that needs a person (Salesforce and Google sign-in pages).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSetup, findGoogleFiles, findPath, fromEnvironment, readTeamFile, shortPath, STEPS, STUDENT_SOURCES, DEFAULT_SALESFORCE_URL } from './setup-steps.mjs';

const where = fromEnvironment(path.dirname(fileURLToPath(import.meta.url)));
if (!where) { console.error('Run this through the launcher: constellation setup'); process.exit(1); }
const setup = createSetup(where);
const DOCS = '/usr/share/doc/constellation';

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
if (opt.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 9).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }

// ── terminal ────────────────────────────────────────────────────────
const tty = process.stdout.isTTY;
const c = (n, t) => (tty ? `\x1b[${n}m${t}\x1b[0m` : t);
const bold = (t) => c(1, t), dim = (t) => c(2, t), good = (t) => c(32, t), bad = (t) => c(31, t), head = (t) => c('1;36', t);
// In a terminal, each question gets its own line editor: what you type shows, Backspace and the arrow keys work,
// and the keyboard is free again for the tools setup starts (npm, sf). Ctrl+C or Ctrl+D stops setup.
function askTerminal(prompt, completer) {
  return new Promise((res) => {
    const r = readline.createInterface({ input: process.stdin, output: process.stdout, completer });
    let answered = false;
    r.on('SIGINT', () => r.close());
    r.on('close', () => { if (!answered) { console.log('\nSetup stopped. Run it again any time: constellation setup'); process.exit(130); } });
    r.question(prompt, (a) => { answered = true; r.close(); res(a); });
  });
}
// Tab completes folders and .json files, as in a shell.
function completePath(line) {
  const cut = line.lastIndexOf('/') + 1, typed = line.slice(0, cut), start = line.slice(cut);
  let names = [];
  try { names = fs.readdirSync(findPath(typed.replace(/^['"]/, '') || '.'), { withFileTypes: true }); } catch { /* no such folder */ }
  const hits = names.filter((d) => d.name.startsWith(start) && (start.startsWith('.') || !d.name.startsWith('.')) && (d.isDirectory() || /\.json$/i.test(d.name)))
    .map((d) => `${typed}${d.name}${d.isDirectory() ? '/' : ''}`);
  return [line === '~' ? ['~/'] : hits, line];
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
async function ask(q, dflt = '', completer = undefined) {
  if (AUTO) return dflt;
  const prompt = `${q}${dflt ? dim(` [${dflt}]`) : ''} `;
  if (process.stdin.isTTY && process.stdout.isTTY) return (await askTerminal(prompt, completer)).trim() || dflt;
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

function openUrl(url) {
  for (const b of ['xdg-open', 'open']) {
    const r = spawnSync('sh', ['-c', `command -v ${b}`]);
    if (r.status === 0) { spawn(b, [url], { detached: true, stdio: 'ignore' }).unref(); return true; }
  }
  return false;
}

// ── the steps ───────────────────────────────────────────────────────
const titles = Object.fromEntries(STEPS.map((x) => [x.id, x.title]));
let count = 0;
const begin = (id) => step(++count, titles[id]);

async function salesforceStep() {
  begin('salesforce');
  const sf = setup.salesforce;
  if (sf.isPractice()) { ok('Practice students: nothing to sign in to.'); return; }
  if (!sf.hasTool()) {
    note('Salesforce\'s own sign-in tool (sf) is not on this computer yet.');
    if (AUTO || !(await yes('Install it now? It comes from npm, about 300 MB, only for you.'))) { warn('Skipped. Later: constellation signin'); return; }
    if (!sf.canInstallTool()) { warn('npm is missing. Install it with: sudo pacman -S npm   then run: constellation signin'); return; }
    console.log(dim('  Installing @salesforce/cli …'));
    try { ok(`Installed in ${await sf.installTool({ stdio: 'inherit' })}`); } catch (e) { warn(`${e.message} Try again later with: constellation signin`); return; }
  }
  const user = await sf.user();
  if (user && !(await yes(`Signed in as ${user}. Sign in again or as someone else?`, false))) ok(`Signed in as ${user}`);
  else {
    if (AUTO) { warn('Skipped (no one here to sign in). Later: constellation signin'); return; }
    console.log('  Your browser opens Salesforce\'s sign-in page. Sign in there, then come back here.');
    try { ok(`Signed in as ${await sf.signIn({ stdio: 'inherit' })}`); } catch (e) { warn(`${e.message} Try again with: constellation signin`); return; }
  }
  try {
    const x = await sf.readReport();
    ok(`${x.report}: ${x.rows} rows. Found ${x.columns.join(', ') || 'no'} columns.`);
  } catch (e) { warn(`Your students could not be read yet: ${e.message}`); note('Fix the report link in Constellation: Settings → Report links.'); }
}

async function callsStep() {
  begin('calls');
  const now = await setup.calls.current();
  const vonage = opt.vonage ? true : await yes('Do you call students with Vonage? (Call buttons then open it)', now.vonage);
  const text = opt.text ? true : await yes('Do you text students with Text Request? (needs its Chrome extension, signed in)', now.text);
  try { await setup.calls.save({ vonage, text }); ok('Saved'); } catch (e) { warn(e.message); }
}

// Google only lets apps in that bring a small file from Google. Offer the one that is already here; otherwise ask.
async function googleFile() {
  const add = async (f) => {
    try { await setup.calendar.addClientFile(f); ok('Google sign-in file added'); return true; } catch (e) { warn(e.message); return false; }
  };
  if (opt['calendar-client'] !== undefined) { await add(String(opt['calendar-client'])); return; }
  if (AUTO) return;
  const found = findGoogleFiles();
  if (found.length === 1) {
    console.log(`  Found your Google sign-in file:\n  ${shortPath(found[0])}`);
    if (await yes('Use it?') && await add(found[0])) return;
  } else if (found.length) {
    console.log('  Found these Google sign-in files, newest first:');
    found.forEach((f, i) => console.log(`  ${i + 1}  ${shortPath(f)}`));
    const pick = found[Number(await ask(`Which one? (1-${found.length}, or 0 for another file)`, '1')) - 1];
    if (pick && await add(pick)) return;
  } else {
    note('Google Calendar needs a small sign-in file from Google, usually named client_secret_….json.');
    note(`A teammate can send you theirs, or make one: ${DOCS}/SETUP-GOOGLE.md`);
    note('Tip: save it in your Downloads folder and setup finds it by itself.');
  }
  while (!ended) {
    const f = await ask('Path to the file (Tab completes it, Enter skips this step):', '', completePath);
    if (!f || await add(f)) return;
  }
}

async function calendarStep() {
  begin('calendar');
  let cal = await setup.calendar.status();
  if (!cal) { note('The Calendar menu is turned off in config.yaml.'); return; }
  if (cal.connected) { ok(`Connected${cal.account ? ` as ${cal.account}` : ''}`); return; }
  if (!cal.configured) {
    await googleFile();
    cal = (await setup.calendar.status()) || cal;
  }
  if (!cal.configured || AUTO || !(await yes('Connect your Google Calendar now?'))) { note('Skipped. Later: constellation calendar'); return; }
  try {
    const url = await setup.calendar.signInUrl();
    if (!openUrl(url)) console.log(`  Open this address: ${url}`);
    console.log('  Approve on the Google page that opened. Waiting (up to 7 minutes) …');
    if (await setup.calendar.waitUntilConnected()) ok('Google Calendar is connected');
    else warn('The Google sign-in did not finish. Try again with: constellation calendar');
  } catch (e) { warn(e.message); }
}

// You and your students: the questions of a first setup. Returns what to send to the app once it runs.
async function firstQuestions() {
  begin('you');
  const name = opt.name ?? await ask('Your first name (it signs your texts and emails):', os.userInfo().username);
  const email = opt.email ?? await ask('Your work email (Email buttons open Gmail as this account):');

  begin('students');
  STUDENT_SOURCES.forEach((x, i) => console.log(`  ${i + 1}  ${x.label}`));
  let source = String(opt.students ?? ''), team = null, report = '', url = '';
  while (!STUDENT_SOURCES.some((x) => x.id === source)) source = STUDENT_SOURCES[Number(await ask('Pick 1, 2 or 3:', '1')) - 1]?.id || '';
  while (source === 'team' && !team) {
    team = readTeamFile(String(opt['team-file'] ?? await ask('Path to the setup file (Tab completes it):', '', completePath)));
    if (team) break;
    if (AUTO || opt['team-file'] || ended) quit('That is not a Constellation setup file.');
    warn('That is not a Constellation setup file. Try again.');
  }
  if (source === 'own') {
    report = String(opt.report ?? await ask('Paste your Salesforce report\'s address (or Enter to add it later in Settings):'));
    url = String(opt['sf-url'] ?? await ask('Your Salesforce address:', DEFAULT_SALESFORCE_URL));
  }
  setup.createSettings({ name, email, source });
  ok(`Settings saved in ${setup.paths.config}`);
  return { source, team, report, url };
}

async function main() {
  if (!setup.isInstalled()) quit('Constellation is not completely installed. Reinstall the package.');
  const existing = setup.isSetUp();

  if (opt.signin || opt.calendar) {
    if (!existing) quit('Not set up yet. Run: constellation setup');
    await setup.start();
    await (opt.calendar ? calendarStep() : salesforceStep());
    rl?.close(); return;
  }

  console.log(bold('\nSet up Constellation'));
  console.log(dim(`Press Enter to take the answer in [brackets]. Your settings go in ${setup.paths.settingsFolder}`));
  let again = true, first = null;
  if (existing) {
    console.log('\nConstellation is already set up on this computer. Your settings stay as they are.');
    again = await yes('Go through every connection step again?', false);
    setup.updateSettings();
  } else first = await firstQuestions();

  begin('start');
  ok(`Running at ${await setup.start()}`);
  if (await setup.startAtLogin()) note('It starts by itself when you log in.');
  if (first?.source === 'team') {
    try { await setup.importTeam(first.team); ok('Team setup file loaded'); } catch (e) { warn(`The team setup file could not be loaded (${e.message}). Load it in Settings, last card.`); }
  }
  if (first?.source === 'own') {
    try { await setup.saveReport(first); ok('Report link saved'); } catch (e) { warn(`Your report link could not be saved (${e.message}). Paste it in Settings → Report links.`); }
  }

  if (again) { await salesforceStep(); await callsStep(); await calendarStep(); }
  console.log(`\n${good(bold('Constellation is ready.'))} Open it from your app menu, or run: constellation`);
  if (!AUTO && await yes('Open it now?')) await setup.open();
  rl?.close();
}

main().catch((e) => quit(e?.message || String(e)));
