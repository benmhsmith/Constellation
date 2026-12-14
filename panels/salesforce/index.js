// Panel 1: Salesforce student outreach. API mounted at /api/salesforce.
// Same behavior and the same Salesforce records as sf-outreach v4.3 on the phone.
import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { client, forgetLogins, resetConnections } from './sf.js';
import { store, today, nowStamp } from '../../server/core/store.js';
import { log, errMsg } from '../../server/core/log.js';
import { getSettings, saveSettings, merge } from '../../server/core/config.js';

export const meta = { title: 'Student outreach' };

const ID_RE = /^[a-zA-Z0-9]{15,18}$/;
const KINDS = new Set(['Call', 'Text', 'Email', '']);

function httpErr(status, msg) {
  return Object.assign(new Error(msg), { status });
}

export function router(ctx) {
  const r = Router();

  // Shared settings + the profile for the selected org (orgs.<org> in config.yaml).
  const C = () => {
    const c = ctx.config();
    // teamProfile: report + fields from a teammate's setup file, used under whatever your sign-in is called.
    const prof = c.org === 'demo' ? null : c.orgs?.[c.org] || c.teamProfile ? { ...(c.teamProfile || {}), ...(c.orgs?.[c.org] || {}) } : null;
    if (!c.org) throw httpErr(500, 'No Salesforce sign-in picked. Open Settings.');
    if (!prof && c.org !== 'demo') throw httpErr(500, `No report set up for ${c.org} yet. Open Settings → Report links.`);
    return { cacheMinutes: 15, doneRange: 'THIS_WEEK', linkField: 'WhatId', ...c, ...(prof || {}) };
  };
  const S = () => store(path.join(ctx.dataDir, C().org)); // test data never mixes with work data

  // ── helpers ────────────────────────────────────────────────────────
  function subjects(c) {
    return (c.subjects || []).map((s) => {
      const [label, ...rest] = String(s).split('|');
      return { label: label.trim(), text: (rest.length ? rest.join('|') : label).trim() };
    });
  }

  function taskBody(c, id, subject, comments) {
    const b = { Subject: subject, Status: 'Completed', TaskSubtype: 'Call', ActivityDate: today() };
    b[c.linkField === 'WhoId' ? 'WhoId' : 'WhatId'] = id;
    if (comments) b.Description = comments;
    return b;
  }

  function checkLog(body) {
    const subject = String(body.subject ?? '').trim();
    const comments = String(body.comments ?? '').trim();
    if (!subject) throw httpErr(400, 'Subject is required');
    if (subject.length > 255) throw httpErr(400, 'Subject is over 255 characters');
    if (comments.length > 32000) throw httpErr(400, 'Comments are too long');
    return { subject, comments };
  }

  function saved(s, { id, name, body, task }) {
    s.write('pending.json', s.read('pending.json', []).filter((p) => p.id !== id));
    s.append('history.jsonl', {
      time: nowStamp(),
      name,
      id,
      subject: body.Subject,
      comments: body.Description || '',
      task,
    });
    const cache = s.read('cache.json', null);
    if (cache && !cache.done.includes(id)) {
      cache.done.push(id);
      s.write('cache.json', cache);
    }
  }

  function keepFailed(s, { id, name, body, error }) {
    const failed = s.read('failed.json', []);
    failed.push({ key: `${Date.now()}_${id}`, id, name, body, error, at: nowStamp() });
    s.write('failed.json', failed);
    s.write('pending.json', s.read('pending.json', []).filter((p) => p.id !== id)); // it's in the retry queue now
  }

  async function loadRoster(force) {
    const c = C();
    const s = S();
    const cache = s.read('cache.json', null);
    // sig: which report columns feed which field. Changing the mapping in Settings re-reads the report.
    const sig = JSON.stringify([c.nameCol, c.phoneCol, c.emailCol, c.contactCol, c.idCol, c.gradeCol, c.hoursCol, c.lastAttendanceCol, c.lastActivityCol, c.courseCol, c.socCol, c.labsCol, c.gradedCol, c.extraColumns]);
    const sameSource = cache && cache.v === 4 && cache.reportId === c.reportId && cache.org === c.org && cache.sig === sig;
    const fresh = sameSource && Date.now() - cache.fetchedAt < c.cacheMinutes * 60_000;
    if (!force && fresh) return cache;
    try {
      const cl = client(c);
      const { students, fields } = await cl.roster();
      let done = sameSource ? cache.done : [];
      let doneError = null;
      try {
        done = await cl.doneThisWeek();
      } catch (e) {
        doneError = errMsg(e);
        log('done-this-week query failed:', e);
      }
      const next = { v: 4, sig, org: c.org, reportId: c.reportId, fetchedAt: Date.now(), students, fields, done, doneError };
      s.write('cache.json', next);
      return next;
    } catch (e) {
      log('roster load failed:', e);
      if (sameSource) return { ...cache, stale: true, error: errMsg(e) };
      throw httpErr(502, errMsg(e));
    }
  }

  // ── routes ─────────────────────────────────────────────────────────
  r.get('/config', (req, res) => {
    const c = C();
    res.json({
      org: c.org,
      myName: c.myName || '',
      myEmail: c.myEmail || '',
      emailClient: c.emailClient || 'gmail',
      gmailAccount: c.gmailAccount || c.myEmail || '',
      showTextIcon: !!c.showTextIcon, // the extension's own airplane icons stay visible next to the numbers
      textTemplate: c.textTemplate || '',
      emailSubject: c.emailSubject || '',
      emailTemplate: c.emailTemplate || '',
      massEmailSubject: c.massEmailSubject || '',
      massEmailTemplate: c.massEmailTemplate || '',
      subjects: subjects(c),
      gradeThreshold: Number(c.gradeThreshold ?? 70),
      // Class schedule for "missed class" counting (policy: 2 consecutive missed class days = course fail).
      attendance: {
        classDays: c.attendance?.classDays || ['Mon', 'Tue', 'Wed', 'Thu'],
        classStart: c.attendance?.classStart || '18:30',
        classEnd: c.attendance?.classEnd || '23:30',
        timezone: c.attendance?.timezone || 'America/New_York',
        failAfter: Number(c.attendance?.failAfter ?? 2),
        graceHours: Number(c.attendance?.graceHours ?? 0),
      },
      activityAlertDays: Number(c.activityAlertDays ?? 2),
      gradedAlertDays: Number(c.gradedAlertDays ?? 7),
    });
  });

  r.get('/whoami', async (req, res) => {
    res.json({ org: C().org, ...(await client(C()).whoami()) });
  });

  r.get('/roster', async (req, res) => {
    const data = await loadRoster(req.query.force === '1');
    const pending = new Map(S().read('pending.json', []).map((p) => [p.id, p]));
    const done = new Set(data.done);
    const students = data.students.map((st) => ({
      ...st,
      status: done.has(st.id) || (st.contact && done.has(st.contact)) ? 'done' : pending.has(st.id) ? 'pending' : 'todo',
      pendingKind: pending.get(st.id)?.kind || '',
    }));
    // Not reached first (report order), reached last.
    students.sort((a, b) => (a.status === 'done') - (b.status === 'done'));
    res.json({
      org: data.org,
      fetchedAt: data.fetchedAt,
      stale: !!data.stale,
      error: data.error || null,
      doneError: data.doneError || null,
      total: students.length,
      reached: students.filter((s) => s.status === 'done').length,
      fields: data.fields || {},
      students,
    });
  });

  r.get('/state', (req, res) => {
    const s = S();
    const d = today();
    res.json({
      pending: s.read('pending.json', []),
      batch: s.read('batch.json', []),
      failed: s.read('failed.json', []).map(({ key, name, at, error, body }) => ({ key, name, at, error, subject: body.Subject })),
      today: s.lines('history.jsonl').filter((h) => h.time.startsWith(d)).reverse(),
    });
  });

  r.post('/pending', (req, res) => {
    const { id, name, kind = '' } = req.body || {};
    if (!ID_RE.test(id || '') || !KINDS.has(kind)) throw httpErr(400, 'Bad pending entry');
    const s = S();
    const list = s.read('pending.json', []);
    if (!list.some((p) => p.id === id)) list.push({ id, name: String(name || id).slice(0, 120), kind, at: nowStamp() });
    s.write('pending.json', list);
    res.json({ ok: true, pending: list.length });
  });

  r.delete('/pending/:id', (req, res) => {
    const s = S();
    s.write('pending.json', s.read('pending.json', []).filter((p) => p.id !== req.params.id));
    res.json({ ok: true });
  });

  r.post('/log', async (req, res) => {
    const c = C();
    const s = S();
    const { id, name } = req.body || {};
    if (!ID_RE.test(id || '')) throw httpErr(400, 'Bad record ID');
    const { subject, comments } = checkLog(req.body);
    const body = taskBody(c, id, subject, comments);
    try {
      const task = await client(c).createTask(body);
      saved(s, { id, name, body, task });
      log(`logged task ${task} (${c.org})`);
      res.json({ ok: true, task });
    } catch (e) {
      keepFailed(s, { id, name, body, error: errMsg(e) });
      log('log failed, kept for retry:', e);
      res.status(502).json({ ok: false, kept: true, error: errMsg(e) });
    }
  });

  // Mass email: remember who was in it so one "Log mass email" logs them all.
  r.post('/batch', async (req, res) => {
    const ids = new Set((req.body?.ids || []).filter((x) => ID_RE.test(x)));
    const data = await loadRoster(false);
    const picked = data.students.filter((st) => ids.has(st.id));
    const withEmail = picked.filter((st) => st.email);
    const s = S();
    const cur = s.read('batch.json', []);
    for (const st of withEmail) if (!cur.some((b) => b.id === st.id)) cur.push({ id: st.id, name: st.name });
    s.write('batch.json', cur);
    res.json({ students: withEmail.map(({ id, name, email }) => ({ id, name, email })), skipped: picked.length - withEmail.length });
  });

  r.delete('/batch', (req, res) => {
    S().write('batch.json', []);
    res.json({ ok: true });
  });

  r.post('/log-batch', async (req, res) => {
    const c = C();
    const s = S();
    const batch = s.read('batch.json', []);
    if (!batch.length) throw httpErr(400, 'No mass email waiting to log');
    const { subject, comments } = checkLog(req.body);
    const bodies = batch.map((b) => taskBody(c, b.id, subject, comments));
    let results;
    try {
      results = await client(c).createTasks(bodies);
    } catch (e) {
      log('mass log failed (nothing saved, batch kept):', e);
      return res.status(502).json({ ok: false, error: errMsg(e), kept: true });
    }
    let ok = 0;
    let bad = 0;
    batch.forEach((b, i) => {
      const rr = results[i];
      if (rr?.success) {
        saved(s, { id: b.id, name: b.name, body: bodies[i], task: rr.id });
        ok++;
      } else {
        keepFailed(s, { id: b.id, name: b.name, body: bodies[i], error: JSON.stringify(rr?.errors || 'no result') });
        bad++;
      }
    });
    s.write('batch.json', []);
    log(`mass log: ${ok} saved, ${bad} kept for retry (${c.org})`);
    res.json({ ok: bad === 0, saved: ok, failed: bad });
  });

  r.post('/retry', async (req, res) => {
    const c = C();
    const s = S();
    const failed = s.read('failed.json', []);
    const still = [];
    let ok = 0;
    for (const f of failed) {
      try {
        const task = await client(c).createTask(f.body);
        saved(s, { id: f.id, name: f.name, body: f.body, task });
        ok++;
      } catch (e) {
        still.push({ ...f, error: errMsg(e) });
      }
    }
    s.write('failed.json', still);
    res.json({ saved: ok, failed: still.length });
  });

  r.delete('/failed/:key', (req, res) => {
    const s = S();
    s.write('failed.json', s.read('failed.json', []).filter((f) => f.key !== req.params.key));
    res.json({ ok: true });
  });

  // ── reports as data (Settings and Data Components) ───────────────
  const REPORT_RE = /^00O[a-zA-Z0-9]{12,15}$/;
  const reportCache = new Map(); // org|reportId → { at, rep }
  async function getReport(c, reportId, force) {
    const key = `${c.org}|${reportId}`;
    const hit = reportCache.get(key);
    if (!force && hit && Date.now() - hit.at < c.cacheMinutes * 60_000) return hit.rep;
    const rep = await client(c).report(reportId);
    reportCache.set(key, { at: Date.now(), rep });
    return rep;
  }
  const kindOf = (t) => (/^(double|int|percent|currency|long)$/i.test(t) ? 'number' : /^date/i.test(t) ? 'date' : /^boolean$/i.test(t) ? 'bool' : 'text');
  function reportId(c, q) {
    const id = String(q || c.reportId || '');
    if (!REPORT_RE.test(id) || /^00OX+$/.test(id)) throw httpErr(400, 'No report yet. Paste your Salesforce report link in Settings.');
    return id;
  }

  // The report's columns: API name, label, kind and a sample. Settings uses this for the field pickers.
  r.get('/columns', async (req, res) => {
    const c = C();
    if (c.org === 'demo') return res.json(demoColumns());
    const id = reportId(c, req.query.report);
    const rep = await getReport(c, id, req.query.force === '1');
    const info = rep.reportExtendedMetadata?.detailColumnInfo || {};
    const first = rep.factMap?.['T!T']?.rows?.[0]?.dataCells || [];
    res.json({
      reportId: id,
      name: rep.reportMetadata?.name,
      rows: rep.factMap?.['T!T']?.rows?.length ?? 0,
      columns: (rep.reportMetadata?.detailColumns || []).map((api, i) => ({
        api,
        label: info[api]?.label,
        kind: kindOf(info[api]?.dataType),
        sampleLabel: first[i]?.label,
        sampleValue: first[i]?.value,
      })),
    });
  });

  // Matches the report's columns to the fields Constellation needs (student name, phone, email, contact ID)
  // by their labels, and saves any it had wrong or empty. The installer calls this once after sign-in, and
  // Settings calls it when the report link changes. A field that already points at a real column is left alone.
  function guessFields(columns, c) {
    const has = (v) => !!v && columns.some((x) => x.api === v || x.label === v);
    const lab = (x) => String(x.label || '').toLowerCase();
    const find = (...tests) => { for (const t of tests) { const hit = columns.find((x) => t(lab(x), x)); if (hit) return hit.api; } return ''; };
    const out = {};
    const names = String(c.nameCol || '').split(/\s+/).filter(Boolean);
    if (!names.length || !names.every(has)) {
      const one = find((l, x) => x.api === 'CUST_NAME', (l) => /^(student|full) name$/.test(l), (l) => /student/.test(l) && /name/.test(l) && !/first|last|program name/.test(l),
        (l) => /^name$/.test(l), (l) => /contact/.test(l) && /name/.test(l) && !/first|last/.test(l));
      const first = find((l) => /first name/.test(l));
      const last = find((l) => /last name/.test(l));
      if (one) out.nameCol = one; else if (first && last) out.nameCol = `${first} ${last}`;
    }
    if (!has(c.phoneCol)) { const v = find((l) => /mobile|cell/.test(l), (l) => /phone/.test(l) && !/home|work|other|fax/.test(l), (l) => /phone/.test(l)); if (v) out.phoneCol = v; }
    if (!has(c.emailCol)) { const v = find((l) => /email/.test(l) && !/opt|bounce|owner|advisor|instructor/.test(l), (l) => /email/.test(l)); if (v) out.emailCol = v; }
    if (!has(c.contactCol)) { const v = find((l) => /contact/.test(l) && /\bid\b/.test(l)); if (v) out.contactCol = v; }
    return out;
  }
  r.post('/auto-fields', async (req, res) => {
    const c = C();
    if (c.org === 'demo') return res.json({ ok: true, demo: true, report: 'Demo students', rows: 9, name: true, phone: true, email: true, changed: [] });
    const id = reportId(c);
    const rep = await getReport(c, id, true);
    const info = rep.reportExtendedMetadata?.detailColumnInfo || {};
    const columns = (rep.reportMetadata?.detailColumns || []).map((api) => ({ api, label: info[api]?.label }));
    const fix = guessFields(columns, c);
    if (Object.keys(fix).length) {
      saveSettings({ config: merge(getSettings().config || {}, { panels: { salesforce: { orgs: { [c.org]: fix } } } }) });
      log('salesforce: matched report fields:', Object.keys(fix).join(', '));
    }
    const now = { ...c, ...fix };
    const has = (v) => !!v && columns.some((x) => x.api === v || x.label === v);
    res.json({
      ok: true, report: rep.reportMetadata?.name || 'Report', rows: rep.factMap?.['T!T']?.rows?.length ?? 0,
      name: String(now.nameCol || '').split(/\s+/).filter(Boolean).length > 0 && String(now.nameCol).split(/\s+/).filter(Boolean).every(has),
      phone: has(now.phoneCol), email: has(now.emailCol), changed: Object.keys(fix),
    });
  });

  // Any report as a plain table for Data Components: { columns:[{key,label,kind}], rows:[[{l,v}]] }.
  // v is a number, a timestamp (dates), true/false, or the text itself. Read-only.
  r.get('/dataset', async (req, res) => {
    const c = C();
    if (c.org === 'demo') return res.json(await demoDataset());
    const id = reportId(c, req.query.report);
    const rep = await getReport(c, id, req.query.force === '1');
    const info = rep.reportExtendedMetadata?.detailColumnInfo || {};
    const cols = (rep.reportMetadata?.detailColumns || []).map((api) => ({ key: api, label: info[api]?.label || api, kind: kindOf(info[api]?.dataType) }));
    const rows = (rep.factMap?.['T!T']?.rows || []).map(({ dataCells: d }) => cols.map((col, i) => {
      const l = String(d[i]?.label ?? '').trim();
      const raw = d[i]?.value;
      let v = l === '-' ? '' : l;
      if (col.kind === 'number') { const n = parseFloat(String(l).replace(/[%$,\s]/g, '')); v = Number.isFinite(n) ? n : typeof raw === 'number' ? raw : null; }
      else if (col.kind === 'bool') v = raw === true || /^(true|yes|1|✓)$/i.test(l);
      else if (col.kind === 'date') {
        if (!l || l === '-') v = null;
        else if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) { const [y, m, dd] = raw.split('-').map(Number); v = new Date(y, m - 1, dd).getTime(); }
        else { const t = Date.parse(raw ?? l); v = Number.isFinite(t) ? t : null; }
      }
      return { l: l === '-' ? '' : l, v };
    }));
    res.json({ reportId: id, name: rep.reportMetadata?.name || 'Report', columns: cols, rows, allData: rep.allData !== false });
  });

  // Salesforce sign-ins found on this computer (made with `sf org login web`). Names only, never tokens.
  r.get('/logins', async (req, res) => {
    try {
      const { AuthInfo } = await import('@salesforce/core');
      await forgetLogins();
      const list = await AuthInfo.listAllAuthorizations();
      res.json({ logins: list.map((a) => ({ username: a.username, aliases: a.aliases || [], instanceUrl: a.instanceUrl || '' })) });
    } catch (e) {
      res.json({ logins: [], error: errMsg(e) });
    }
  });

  // A sign-in made after Constellation started: drop the cached connections so the next call reads the new
  // sign-in from your user folder (.sfdx). The /host-auth copy only applies to the old container build.
  r.post('/logins/refresh', async (req, res) => {
    const home = process.env.HOME || '';
    let copied = 0;
    for (const dir of ['.sfdx', '.sf']) {
      const from = path.join('/host-auth', dir);
      if (!home || !fs.existsSync(from)) continue;
      fs.mkdirSync(path.join(home, dir), { recursive: true, mode: 0o700 });
      for (const f of fs.readdirSync(from)) {
        if (!f.endsWith('.json')) continue;
        const to = path.join(home, dir, f);
        fs.copyFileSync(path.join(from, f), to);
        fs.chmodSync(to, 0o600);
        copied++;
      }
    }
    await resetConnections();
    res.json({ ok: true, copied });
  });

  // Demo mode: the fake students as a "report", one row per course.
  function demoTable() {
    const cols = [
      { key: 'CUST_NAME', label: 'Student Program: Name', kind: 'text' },
      { key: 'Demo.Phone', label: 'Contact Phone Number', kind: 'text' },
      { key: 'Demo.Email', label: 'Contact Email', kind: 'text' },
      { key: 'Demo.Course', label: 'Course Name', kind: 'text' },
      { key: 'Demo.Grade', label: 'Canvas Course GPA', kind: 'number' },
      { key: 'Demo.Hours', label: 'Total Hours (Canvas/Flex + Attendance)', kind: 'number' },
      { key: 'Demo.Labs', label: 'Canvas Learning Labs Completed', kind: 'number' },
      { key: 'Demo.Attend', label: 'Last Date of Attendance', kind: 'date' },
      { key: 'Demo.Active', label: 'Student Program: Last Activity Date', kind: 'date' },
      { key: 'Demo.Graded', label: 'Canvas Grade Last updated', kind: 'date' },
      { key: 'Demo.Soc', label: 'Student of Concern', kind: 'bool' },
      { key: 'Demo.Advisor', label: 'Advisor', kind: 'text' },
    ];
    return { cols, students: null };
  }
  async function demoRows() {
    const { students } = await client(C()).roster();
    const advisors = ['M. Ortiz', 'K. Daniels', 'M. Ortiz'];
    const dt = (d) => (d ? { l: d.label, v: d.ts } : { l: '', v: null });
    return students.flatMap((st, i) => st.courses.map((co) => [
      { l: st.name, v: st.name }, { l: st.phone, v: st.phone }, { l: st.email, v: st.email }, { l: co.course, v: co.course },
      { l: `${co.grade}%`, v: co.grade }, { l: String(co.hours), v: co.hours }, { l: String(co.labs), v: co.labs },
      dt(st.lastAttendance), dt(st.lastActivity), dt(co.graded), { l: String(st.soc), v: st.soc }, { l: advisors[i % 3], v: advisors[i % 3] },
    ]));
  }
  function demoColumns() {
    return { reportId: 'demo', name: 'Demo students', rows: 9, demo: true, columns: demoTable().cols.map((c) => ({ api: c.key, label: c.label, kind: c.kind, sampleLabel: '' })) };
  }
  function demoDataset() {
    return demoRows().then((rows) => ({ reportId: 'demo', name: 'Demo students', demo: true, columns: demoTable().cols, rows, allData: true }));
  }

  return r;
}
