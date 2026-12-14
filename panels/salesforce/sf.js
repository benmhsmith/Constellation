// Salesforce access. Uses @salesforce/core (the library inside the official sf CLI)
// to read the login you made with `sf org login web` on the host. Tokens stay in memory.
import { Org, StateAggregator } from '@salesforce/core';

const conns = new Map();
// The library reads the sign-in files once and keeps that list for as long as the server runs, so a sign-in made
// later is never seen. Forget the list, and the next lookup reads the files again.
export const forgetLogins = () => StateAggregator.clearInstanceAsync();
export async function resetConnections() { conns.clear(); await forgetLogins(); }

async function connection(c) {
  const key = `${c.org}|${c.apiVersion || 'auto'}`;
  if (!conns.has(key)) {
    const p = (async () => {
      await forgetLogins();
      const org = await Org.create({ aliasOrUsername: c.org });
      const cn = org.getConnection();
      const v = !c.apiVersion || c.apiVersion === 'auto' ? await cn.retrieveMaxApiVersion() : String(c.apiVersion);
      cn.setApiVersion(v);
      return cn;
    })();
    conns.set(key, p);
    p.catch(() => conns.delete(key)); // retry login lookup next time
  }
  return conns.get(key);
}

const base = (cn) => `/services/data/v${cn.getApiVersion()}`;
const json = (body) => ({ body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

// Optional columns found by label when not set in config.yaml (default report labels).
// A missing optional column is simply skipped, so other orgs/reports still work.
const OPTIONAL = {
  gradeCol: ['Canvas Course GPA'],
  hoursCol: ['Total Hours (Canvas/Flex + Attendance)'],
  lastAttendanceCol: ['Last Date of Attendance'],
  lastActivityCol: ['Student Program: Last Activity Date'],
  socCol: ['Student of Concern'],
  labsCol: ['Canvas Learning Labs Completed'],
  gradedCol: ['Canvas Grade Last updated'],
  courseCol: ['Course Name', 'Student Course: Course Name', 'Student Course Name', 'Course'],
};

// Column lookup by API name OR by its label as shown in the report.
function columnFinder(rep) {
  const cols = rep.reportMetadata?.detailColumns || [];
  const info = rep.reportExtendedMetadata?.detailColumnInfo || {};
  const byLabel = new Map(cols.map((api, i) => [String(info[api]?.label || '').trim().toLowerCase(), i]));
  return (name) => {
    if (!name) return -1;
    const i = cols.indexOf(name);
    if (i >= 0) return i;
    const j = byLabel.get(String(name).trim().toLowerCase());
    return j === undefined ? -1 : j;
  };
}

// Checkbox cells come back as value true/false (label "true"/"false" or "✓").
const isTrue = (cell) => cell?.value === true || /^(true|yes|1|✓|x)$/i.test(String(cell?.label ?? '').trim());
const numOf = (cell) => {
  const n = parseFloat(String(cell?.label ?? cell?.value ?? '').replace(/[%,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const dateOf = (cell) => {
  const label = String(cell?.label ?? '').trim();
  if (!label || label === '-') return null;
  const v = cell?.value;
  // Date-only fields ("2026-11-23") are calendar days, not midnight UTC.
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return { label, ts: new Date(y, m - 1, d).getTime(), day: v };
  }
  const t = Date.parse(v ?? label);
  return { label, ts: Number.isFinite(t) ? t : 0 };
};
const later = (a, b) => (!a ? b : !b ? a : b.ts > a.ts ? b : a);

function parseReport(rep, c) {
  const find = columnFinder(rep);
  const need = (name) => {
    const i = find(name);
    if (i < 0) throw new Error(`Column not in report: ${name}. Open Settings → Report fields and pick it again.`);
    return i;
  };
  const optional = (key) => {
    for (const name of c[key] ? [c[key]] : OPTIONAL[key]) {
      const i = find(name);
      if (i >= 0) return i;
    }
    return -1;
  };
  const nameCols = String(c.nameCol || '').split(/\s+/).filter(Boolean);
  if (!nameCols.length) throw new Error('No student name column picked yet. Open Settings → Report fields.');
  const iId = need(c.idCol || nameCols[0]);
  const iPhone = c.phoneCol ? need(c.phoneCol) : -1;
  const iEmail = c.emailCol ? need(c.emailCol) : -1;
  const iContact = c.contactCol ? need(c.contactCol) : -1;
  const iNames = nameCols.map(need);
  const iGrade = optional('gradeCol');
  const iHours = optional('hoursCol');
  const iAttend = optional('lastAttendanceCol');
  const iActive = optional('lastActivityCol');
  const iCourse = optional('courseCol');
  const iSoc = optional('socCol');
  const iLabs = optional('labsCol');
  const iGraded = optional('gradedCol');
  // extraColumns: any other report columns to show as-is in the Dashboard table (by label or API name).
  const extras = (Array.isArray(c.extraColumns) ? c.extraColumns : []).map((name) => ({ name: String(name), i: find(name) })).filter((x) => x.i >= 0);

  const rows = rep.factMap?.['T!T']?.rows || [];
  const byId = new Map();
  const out = [];
  for (const { dataCells: d } of rows) {
    const id = d[iId]?.value;
    if (!id) continue;
    let st = byId.get(id);
    if (!st) { // one entry per student, in report order
      st = {
        id,
        name: iNames.map((i) => d[i]?.label ?? '').join(' ').trim(),
        phone: iPhone >= 0 ? String(d[iPhone]?.label ?? '').trim() : '',
        email: iEmail >= 0 ? String(d[iEmail]?.label ?? '').trim() : '',
        contact: iContact >= 0 ? String(d[iContact]?.value ?? '') : '',
        courses: [],
        lastAttendance: null,
        lastActivity: null,
        soc: false,
        lastGraded: null,
        extra: {},
      };
      byId.set(id, st);
      out.push(st);
    }
    // each report row is one course for this student
    if (iGrade >= 0 || iHours >= 0 || iCourse >= 0 || iLabs >= 0 || iGraded >= 0) {
      st.courses.push({
        course: iCourse >= 0 ? String(d[iCourse]?.label ?? '').trim() : '',
        grade: iGrade >= 0 ? numOf(d[iGrade]) : null,
        hours: iHours >= 0 ? numOf(d[iHours]) : null,
        labs: iLabs >= 0 ? numOf(d[iLabs]) : null,
        graded: iGraded >= 0 ? dateOf(d[iGraded]) : null,
      });
    }
    for (const x of extras) {
      const v = String(d[x.i]?.label ?? '').trim();
      if (v && v !== '-' && !st.extra[x.name]) st.extra[x.name] = v; // first non-empty value across the student's rows
    }
    if (iAttend >= 0) st.lastAttendance = later(st.lastAttendance, dateOf(d[iAttend]));
    if (iActive >= 0) st.lastActivity = later(st.lastActivity, dateOf(d[iActive]));
    if (iGraded >= 0) st.lastGraded = later(st.lastGraded, dateOf(d[iGraded]));
    if (iSoc >= 0 && isTrue(d[iSoc])) st.soc = true; // checkbox: true on any of the student's rows
  }
  const fields = { grade: iGrade >= 0, hours: iHours >= 0, lastAttendance: iAttend >= 0, lastActivity: iActive >= 0, course: iCourse >= 0, soc: iSoc >= 0, labs: iLabs >= 0, graded: iGraded >= 0, extra: extras.map((x) => x.name) };
  return { students: out, fields };
}

function realClient(c) {
  return {
    async whoami() {
      const cn = await connection(c);
      return { username: cn.getUsername(), apiVersion: cn.getApiVersion(), instanceUrl: cn.instanceUrl };
    },
    async report(reportId) {
      const cn = await connection(c);
      return cn.request(`${base(cn)}/analytics/reports/${encodeURIComponent(reportId)}?includeDetails=true`);
    },
    async roster() {
      return parseReport(await this.report(c.reportId), c); // { students, fields }
    },
    // Record IDs YOU logged any Task on in doneRange. Other staff's activity doesn't count.
    async doneThisWeek() {
      const cn = await connection(c);
      const range = String(c.doneRange || 'THIS_WEEK');
      if (!/^[A-Z_0-9:]+$/.test(range)) throw new Error(`Bad doneRange: ${range}`);
      const user = cn.getUsername().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const soql = `SELECT WhatId, WhoId FROM Task WHERE CreatedBy.Username = '${user}' AND CreatedDate = ${range} LIMIT 2000`;
      const r = await cn.query(soql);
      return [...new Set(r.records.flatMap((t) => [t.WhatId, t.WhoId]).filter(Boolean))];
    },
    async createTask(body) {
      const cn = await connection(c);
      const r = await cn.request({ method: 'POST', url: `${base(cn)}/sobjects/Task`, ...json(body) });
      if (!r?.success) throw new Error(JSON.stringify(r?.errors || r));
      return r.id;
    },
    // One call for many Tasks; allOrNone=false so one bad record doesn't sink the rest.
    async createTasks(bodies) {
      const cn = await connection(c);
      const results = [];
      for (let i = 0; i < bodies.length; i += 200) {
        const records = bodies.slice(i, i + 200).map((b) => ({ attributes: { type: 'Task' }, ...b }));
        const r = await cn.request({ method: 'POST', url: `${base(cn)}/composite/sobjects`, ...json({ allOrNone: false, records }) });
        if (!Array.isArray(r)) throw new Error(`Unexpected composite response: ${JSON.stringify(r).slice(0, 300)}`);
        results.push(...r);
      }
      return results;
    },
  };
}

// org: demo → fake students, never touches Salesforce. For trying UI changes safely.
const demoDone = new Set(['a0wDEMO000000003']);
let demoN = 0;
function demoClient() {
  const names = ['Alex Rivera', 'Jordan Lee', 'Casey Morgan', 'Taylor Brooks', 'Sam Patel', 'Riley Chen'];
  const grades = [[96.5, 91.0], [88.2], [72.4, 64.9], [81.0], [58.3], [93.7, 99.1]];
  const day = (n) => { const d = new Date(Date.now() - n * 86400000); return { label: d.toLocaleDateString('en-US'), ts: d.getTime() }; };
  const students = names.map((name, i) => ({
    id: `a0wDEMO00000000${i + 1}`,
    name,
    phone: `(555) 010-00${i + 1}0`,
    email: `${name.split(' ')[0].toLowerCase()}@example.com`,
    contact: `003DEMO00000000${i + 1}`,
    courses: grades[i].map((g, k) => ({ course: k ? 'Security+' : 'Network+', grade: g, hours: Math.round((30 + i * 4.3 + k * 7) * 100) / 100, labs: 2 + ((i * 3 + k) % 7), graded: day([1, 3, 6, 2, 12, 0][i] + k) })),
    lastAttendance: day(i === 4 ? 9 : i % 3),
    lastActivity: day(i % 2),
    soc: i === 2 || i === 4,
    lastGraded: day([1, 3, 6, 2, 12, 0][i]),
  }));
  const fakeId = () => `00TDEMO${String(++demoN).padStart(8, '0')}`;
  return {
    async whoami() {
      return { username: 'demo@example.com', apiVersion: 'demo', instanceUrl: 'demo' };
    },
    async report() {
      throw new Error('Demo org has no reports. Switch org: in config.yaml to see real columns.');
    },
    async roster() {
      return { students, fields: { grade: true, hours: true, lastAttendance: true, lastActivity: true, course: true, soc: true, labs: true, graded: true } };
    },
    async doneThisWeek() {
      return [...demoDone];
    },
    async createTask(b) {
      demoDone.add(b.WhatId || b.WhoId);
      return fakeId();
    },
    async createTasks(bodies) {
      return bodies.map((b) => (demoDone.add(b.WhatId || b.WhoId), { success: true, id: fakeId(), errors: [] }));
    },
  };
}

export function client(c) {
  return c.org === 'demo' ? demoClient() : realClient(c);
}
