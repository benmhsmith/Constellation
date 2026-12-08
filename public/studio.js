// The data layer for dashboards (dash.js): each Salesforce report as one plain table, and the
// grouping that turns a column into chart buckets. Read-only: nothing here changes Salesforce.
// (The Data Components builder and custom pages that used to live here were removed in v0.8.0.)
import { K, state } from '/kit.js';
import { settingsView as setupView } from '/setup.js';

export function init(kit, st) {
  Object.assign(K, kit);
  state.st = st || { salesforce: {}, calendar: {}, reports: [], dashboards: [], nav: { hidden: [] }, setup: {}, ui: {} };
}
export const settingsView = (el) => setupView(el);

// ── data sources → one shape: { name, columns:[{key,label,kind}], rows:[{key:{l,v}}], who } ──
// kind: text | number | date | bool.  l = what you read, v = what we count with.
const cache = new Map();
const DAY = 86400000;
export function clearData() { cache.clear(); }

export function sources() {
  const out = [];
  if (K.live().has('salesforce')) {
    out.push({ id: 'roster', name: 'Students (your student report)', hint: 'One row per student, with the numbers Constellation already works out: grades, classes missed, days since activity.' });
    out.push({ id: 'courses', name: 'Course grades (your student report)', hint: 'One row per student per course.' });
    for (const r of state.st.reports || []) out.push({ id: `report:${r.key}`, name: `Report: ${r.name}`, hint: 'Every column of this Salesforce report, as is.' });
  }
  if (K.enabled().has('calendar')) out.push({ id: 'calendar', name: 'Google Calendar (next 7 days)', hint: 'One row per event.' });
  return out;
}

const STATUS = { done: 'Reached', pending: 'To log', todo: 'Not reached' };
const cell = (l, v) => ({ l: l == null ? '' : String(l), v });
const dateCell = (d) => (d?.ts ? cell(d.label, d.ts) : cell('', null));
const num1 = (n) => (n == null ? '' : String(Math.round(n * 10) / 10));

async function load(source) {
  if (source === 'roster' || source === 'courses') {
    const [r, cfg] = await Promise.all([K.api('/api/salesforce/roster'), K.sfConfig()]);
    const f = r.fields || {};
    if (source === 'courses') {
      const columns = [{ key: 'name', label: 'Student', kind: 'text' }, f.course && { key: 'course', label: 'Course', kind: 'text' }, f.grade && { key: 'grade', label: 'Grade (%)', kind: 'number' },
        f.hours && { key: 'hours', label: 'Hours', kind: 'number' }, f.labs && { key: 'labs', label: 'Labs completed', kind: 'number' }, f.graded && { key: 'graded', label: 'Last graded work', kind: 'date' },
        { key: 'status', label: 'This week', kind: 'text' }].filter(Boolean);
      const rows = r.students.flatMap((st) => st.courses.map((c) => ({ name: cell(st.name, st.name), course: cell(c.course, c.course), grade: cell(c.grade == null ? '' : `${num1(c.grade)}%`, c.grade),
        hours: cell(num1(c.hours), c.hours), labs: cell(c.labs ?? '', c.labs), graded: dateCell(c.graded), status: cell(STATUS[st.status], STATUS[st.status]) })));
      return { name: 'Course grades', columns, rows, who: 'name' };
    }
    const A = cfg.attendance;
    const columns = [{ key: 'name', label: 'Student', kind: 'text' }, { key: 'status', label: 'This week', kind: 'text' },
      f.grade && { key: 'grade', label: 'Average grade (%)', kind: 'number' }, f.grade && { key: 'low', label: 'Lowest grade (%)', kind: 'number' },
      f.hours && { key: 'hours', label: 'Total hours', kind: 'number' }, f.labs && { key: 'labs', label: 'Labs completed', kind: 'number' },
      f.lastAttendance && { key: 'missed', label: 'Classes missed in a row', kind: 'number' }, f.lastAttendance && { key: 'attended', label: 'Last attended', kind: 'date' },
      f.lastActivity && { key: 'active', label: 'Last activity', kind: 'date' }, f.graded && { key: 'graded', label: 'Last graded work', kind: 'date' },
      f.soc && { key: 'soc', label: 'Student of Concern', kind: 'bool' },
      ...(f.extra || []).map((x) => ({ key: `x:${x}`, label: x, kind: 'text' }))].filter(Boolean);
    const sum = (list, k) => list.reduce((a, c) => (c[k] == null ? a : (a ?? 0) + c[k]), null);
    const rows = r.students.map((st) => {
      const gs = st.courses.map((c) => c.grade).filter((g) => g != null);
      const avg = gs.length ? gs.reduce((a, b) => a + b, 0) / gs.length : null;
      const low = gs.length ? Math.min(...gs) : null;
      const missed = K.missedClasses(st.lastAttendance, A);
      const row = { name: cell(st.name, st.name), status: cell(STATUS[st.status], STATUS[st.status]), grade: cell(avg == null ? '' : `${num1(avg)}%`, avg), low: cell(low == null ? '' : `${num1(low)}%`, low),
        hours: cell(num1(sum(st.courses, 'hours')), sum(st.courses, 'hours')), labs: cell(sum(st.courses, 'labs') ?? '', sum(st.courses, 'labs')), missed: cell(missed ?? '', missed),
        attended: dateCell(st.lastAttendance), active: dateCell(st.lastActivity), graded: dateCell(st.lastGraded), soc: cell(st.soc ? 'Yes' : 'No', !!st.soc) };
      for (const x of f.extra || []) row[`x:${x}`] = cell(st.extra?.[x] || '', st.extra?.[x] || '');
      return row;
    });
    return { name: 'Students', columns, rows, who: 'name' };
  }
  if (source === 'calendar') {
    const { events } = await K.api('/api/calendar/events?days=7');
    const columns = [{ key: 'title', label: 'Event', kind: 'text' }, { key: 'day', label: 'Day', kind: 'text' }, { key: 'start', label: 'Start time', kind: 'text' },
      { key: 'minutes', label: 'Length (minutes)', kind: 'number' }];
    // All-day events arrive as a bare date: read it as a local day.
    const at = (v, allDay) => (allDay && /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(+v.slice(0, 4), v.slice(5, 7) - 1, +v.slice(8, 10)) : new Date(v));
    const rows = events.map((e) => {
      const s = at(e.start, e.allDay), en = at(e.end, e.allDay);
      return { title: cell(e.title, e.title), day: cell(s.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), s.toLocaleDateString([], { weekday: 'short' })),
        start: cell(e.allDay ? 'all day' : s.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), e.allDay ? 'all day' : s.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
        minutes: cell(e.allDay ? '' : Math.round((en - s) / 60000), e.allDay ? null : Math.round((en - s) / 60000)), _ev: e };
    });
    return { name: 'Google Calendar', columns, rows, who: 'title' };
  }
  const rep = (state.st.reports || []).find((r) => `report:${r.key}` === source);
  if (!rep) throw new Error('This report was removed in Settings.');
  const d = await K.api(`/api/salesforce/dataset?report=${encodeURIComponent(rep.reportId)}`);
  const rows = d.rows.map((cells) => Object.fromEntries(d.columns.map((c, i) => [c.key, cells[i]])));
  return { name: rep.name, columns: d.columns, rows, who: (d.columns.find((c) => c.kind === 'text') || d.columns[0])?.key };
}
export function dataset(source) {
  if (!cache.has(source)) {
    const p = load(source);
    cache.set(source, p);
    p.catch(() => cache.delete(source));
  }
  return cache.get(source);
}

// ── filter, group, count ─────────────────────────────────────────
const daysAgo = (ts) => (ts == null ? null : K.daysSince({ ts }));
export const OPS = {
  text: [['is', 'is'], ['not', 'is not'], ['has', 'contains']],
  number: [['lt', 'is under'], ['lte', 'is at most'], ['gt', 'is over'], ['gte', 'is at least'], ['is', 'is exactly']],
  bool: [['is', 'is']],
  date: [['older', 'was this many days ago or more'], ['within', 'was within this many days']],
};
function passes(row, flt, cols) {
  if (!flt?.field) return true;
  const col = cols.find((c) => c.key === flt.field);
  const c = row[flt.field];
  if (!col || !c) return true;
  const want = String(flt.value ?? '').trim().toLowerCase();
  if (col.kind === 'bool') return (c.v ? 'yes' : 'no') === (/^(yes|true|1|checked)$/.test(want) ? 'yes' : 'no');
  if (col.kind === 'number') {
    const n = Number(flt.value);
    if (c.v == null || !Number.isFinite(n)) return false;
    return { lt: c.v < n, lte: c.v <= n, gt: c.v > n, gte: c.v >= n, is: c.v === n, not: c.v !== n }[flt.op] ?? true;
  }
  if (col.kind === 'date') {
    const d = daysAgo(c.v), n = Number(flt.value) || 0;
    if (flt.op === 'within') return d != null && d <= n;
    return d == null || d >= n; // "no date at all" counts as overdue
  }
  const have = c.l.toLowerCase();
  return flt.op === 'has' ? have.includes(want) : flt.op === 'not' ? have !== want : have === want;
}

const RAMP = ['#5D86BF', '#7FA3D6', '#A9C4E8', '#D4E2F4', '#FFFFFF'];
const AGE = ['#FFFFFF', '#E8C27A', '#E58A6E', '#B5523C', '#8E3B2A', '#6E2C1F'];
const CATS = ['#FFFFFF', '#A9C4E8', '#E8C27A', '#5D86BF', '#E58A6E', '#D4E2F4', '#B5523C', '#7FA3D6'];
const GREY = '#4A5668';
const rampAt = (i, n) => RAMP[n <= 1 ? RAMP.length - 1 : Math.round((i / (n - 1)) * (RAMP.length - 1))];
const tidy = (n) => String(Math.round(n * 100) / 100);

function autoEdges(vals) {
  const lo = Math.min(...vals), hi = Math.max(...vals);
  if (!vals.length || lo === hi) return [];
  const raw = (hi - lo) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let e = Math.ceil((lo + 1e-9) / step) * step; e <= hi && out.length < 8; e += step) out.push(Math.round(e * 1e6) / 1e6);
  return out;
}
// Buckets for a chart. Each is { key, label, color, items:[rows] }.
export function groupRows(rows, col, edgesIn) {
  if (!col) return [];
  const get = (r) => r[col.key];
  if (col.kind === 'bool') {
    return [{ key: 'y', label: 'Yes', color: '#E8C27A', items: rows.filter((r) => get(r)?.v) }, { key: 'n', label: 'No', color: '#5D86BF', items: rows.filter((r) => !get(r)?.v) }];
  }
  if (col.kind === 'number' || col.kind === 'date') {
    const isDate = col.kind === 'date';
    const val = (r) => (isDate ? daysAgo(get(r)?.v) : get(r)?.v);
    const vals = rows.map(val).filter((v) => v != null);
    const edges = edgesIn?.length ? edgesIn : isDate ? [1, 3, 7] : autoEdges(vals);
    const ints = edges.every(Number.isInteger) && vals.every(Number.isInteger);
    const out = [];
    if (isDate) {
      // edges 1,3,7 → 0–1 d, 2–3 d, 4–7 d, 8+ d
      let from = 0;
      edges.forEach((e, i) => { out.push({ key: `b${i}`, label: from === e ? `${e} d` : `${from}–${e} d`, color: AGE[Math.min(i, AGE.length - 1)], lo: from, hi: e }); from = e + 1; });
      out.push({ key: 'bmax', label: `${from}+ d`, color: AGE[Math.min(edges.length, AGE.length - 1)], lo: from, hi: Infinity });
      for (const b of out) b.items = rows.filter((r) => { const v = val(r); return v != null && v >= b.lo && v <= b.hi; });
    } else {
      // edges 60,70,80 → under 60, 60–69, 70–79, 80+
      const n = edges.length + 1;
      const name = (lo, hi) => (lo == null ? (ints && hi === 1 ? '0' : `under ${tidy(hi)}`) : hi == null ? `${tidy(lo)}+` : ints ? (hi - lo === 1 ? tidy(lo) : `${tidy(lo)}–${tidy(hi - 1)}`) : `${tidy(lo)}–${tidy(hi)}`);
      for (let i = 0; i < n; i++) {
        const lo = i === 0 ? null : edges[i - 1], hi = i === n - 1 ? null : edges[i];
        out.push({ key: `b${i}`, label: name(lo, hi), color: rampAt(i, n), items: rows.filter((r) => { const v = val(r); return v != null && (lo == null || v >= lo) && (hi == null || v < hi); }) });
      }
    }
    const none = rows.filter((r) => val(r) == null);
    if (none.length) out.push({ key: 'none', label: 'none', color: GREY, items: none });
    return out;
  }
  const by = new Map();
  for (const r of rows) { const k = get(r)?.l || '(blank)'; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const sorted = [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  const top = sorted.slice(0, 7).map(([label, items], i) => ({ key: `c${i}`, label, color: CATS[i % CATS.length], items }));
  const rest = sorted.slice(7).flatMap(([, items]) => items);
  if (rest.length) top.push({ key: 'other', label: `other (${sorted.length - 7})`, color: GREY, items: rest });
  return top;
}
