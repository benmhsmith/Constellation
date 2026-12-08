// Logging that never prints Salesforce tokens.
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

export function log(...parts) {
  const line = parts
    .map((p) => (p instanceof Error ? errMsg(p) : typeof p === 'object' ? JSON.stringify(p) : p))
    .join(' ');
  console.log(new Date().toISOString(), redact(line));
}
