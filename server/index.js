// Dashboard server. Loads each enabled panel from panels/<id>/ and mounts:
//   /api/<id>/...   the panel's JSON API (panels/<id>/index.js → router(ctx))
//   /panels/<id>/   the panel's browser files (panels/<id>/ui/)
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { getConfig, CONFIG_FILE } from './core/config.js';
import { log, errMsg } from './core/log.js';
import { settingsRouter } from './settings.js';

const ROOT = path.resolve('.');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 8080);
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

// Nothing here has a console on Windows (or under the Linux user service), so whatever goes wrong ends up in the log file.
process.on('uncaughtException', (e) => { log('uncaught:', e); });
process.on('unhandledRejection', (e) => { log('unhandled:', e); });

const app = express();
app.disable('x-powered-by');

// Local-only guard. The server listens on this computer only (see HOST below); this also blocks
// DNS-rebinding (a web page pointing its own hostname at 127.0.0.1) and cross-site POSTs.
app.use((req, res, next) => {
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (!['localhost', '127.0.0.1'].includes(host)) return res.status(403).send('Forbidden host');
  if (req.method !== 'GET' && req.get('X-Dashboard') !== '1') {
    return res.status(403).json({ error: 'Missing X-Dashboard header' });
  }
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  });
  next();
});
// Optional access key (env ACCESS_KEY). On a phone, any installed app can reach localhost; the key keeps
// them out. Open http://localhost:PORT/?key=<ACCESS_KEY> once: it sets an HttpOnly cookie for this browser.
const ACCESS_KEY = process.env.ACCESS_KEY || '';
const OPEN_PATHS = new Set(['/manifest.webmanifest', '/favicon.ico', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/api/health', '/api/calendar/auth/callback']);
if (ACCESS_KEY) {
  const crypto = await import('node:crypto');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  app.use((req, res, next) => {
      // Lax, not Strict: Android Chrome treats links opened from Termux/Tasker as cross-site and would drop a Strict cookie. Non-GET still needs X-Dashboard.
    if (typeof req.query.key === 'string' && same(req.query.key, ACCESS_KEY)) {
      res.setHeader('Set-Cookie', `ck=${encodeURIComponent(ACCESS_KEY)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
      return res.redirect('/#dashboard');
    }
    if (OPEN_PATHS.has(req.path)) return next();
    const m = /(?:^|;\s*)ck=([^;]+)/.exec(req.headers.cookie || '');
    if (m && same(decodeURIComponent(m[1]), ACCESS_KEY)) return next();
    res.status(401).type('text').send('Constellation is locked. Open it once with ?key=<your access key>.');
  });
}
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html' }));

const panels = [];
const cfg = getConfig();
for (const [id, pcfg] of Object.entries(cfg.panels || {})) {
  if (!pcfg?.enabled) continue;
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Bad panel id: ${id}`);
  // A file URL, not a bare path: on Windows "C:\..." is not something import() accepts.
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(ROOT, 'panels', id, 'index.js')).href);
  } catch (e) {
    log(`panel ${id} could not be loaded:`, e);
    throw e;
  }
  const ctx = {
    id,
    config: () => getConfig().panels?.[id] ?? {},
    dataDir: path.join(DATA, id),
  };
  app.use(`/api/${id}`, mod.router(ctx));
  app.use(`/panels/${id}`, express.static(path.join(ROOT, 'panels', id, 'ui'), { index: false }));
  panels.push({ id, title: mod.meta?.title || id });
  log(`panel loaded: ${id}`);
}

app.use('/api/settings', settingsRouter());

app.get('/api/panels', (req, res) => {
  const d = getConfig().dashboard || {};
  res.json({ title: d.title || 'Constellation', version: VERSION, platform: process.platform, panels });
});
app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, panels: panels.map((p) => p.id) }));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
// Express 5 passes async errors here.
app.use((err, req, res, _next) => {
  log(`error ${req.method} ${req.path}:`, err);
  res.status(err.status || 500).json({ error: errMsg(err) });
});

// This computer only, unless HOST says otherwise.
const HOST = process.env.HOST || '127.0.0.1';
const server = app.listen(PORT, HOST, () => log(`constellation v${VERSION} on ${HOST}:${PORT} (config: ${CONFIG_FILE})${ACCESS_KEY ? ' · access key on' : ''}`));
// Port already taken (another copy, or another program): say so in the log and leave with a code the launcher knows.
server.on('error', (e) => { log(`cannot listen on ${HOST}:${PORT}:`, e); process.exit(e.code === 'EADDRINUSE' ? 3 : 1); });
// "localhost" is tried as ::1 first by browsers on Windows. Answer there too, so pages don't wait for the
// fallback to 127.0.0.1. Still this computer only. No IPv6 on this computer, or ::1 busy: carry on without it.
if (HOST === '127.0.0.1') {
  const six = app.listen(PORT, '::1');
  six.on('error', (e) => log(`not listening on [::1]:${PORT} (${e.code || e.message}); 127.0.0.1 still works`));
}
