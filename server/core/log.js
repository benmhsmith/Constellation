// Logging that never prints Salesforce tokens.
import fs from 'node:fs';
// Access tokens look like 00D<orgId>!<long string>; we also scrub Bearer headers.
const TOKEN_RE = /00D[A-Za-z0-9]{12,15}![A-Za-z0-9._-]+/g;

export function redact(s) {
  return String(s ?? '')
    .replace(TOKEN_RE, '[redacted-token]')
    .replace(/(Bearer\s+)\S+/gi, '$1[redacted]')
    .replace(/("(?:access_?token|refresh_?token|accessToken|refreshToken)"\s*:\s*")[^"]*/gi, '$1[redacted]');
}

export function errMsg(e) {
  return redact(e?.message ?? e).slice(0, 500);
}

// LOG_FILE (set by the Windows launcher, which has no console): lines also go to that file. It is kept
// small: past 1 MB the old one is renamed to .old and a new one starts.
const LOG_FILE = process.env.LOG_FILE || '';
if (LOG_FILE) {
  try { if (fs.statSync(LOG_FILE).size > 1_000_000) fs.renameSync(LOG_FILE, `${LOG_FILE}.old`); } catch { /* no log yet */ }
}

export function log(...parts) {
  const line = parts
    .map((p) => (p instanceof Error ? errMsg(p) : typeof p === 'object' ? JSON.stringify(p) : p))
    .join(' ');
  const out = `${new Date().toISOString()} ${redact(line)}`;
  console.log(out);
  if (LOG_FILE) { try { fs.appendFileSync(LOG_FILE, `${out}\n`); } catch { /* disk full or folder gone: the app keeps running */ } }
}
