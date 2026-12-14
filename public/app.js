// Constellation shell: command rail, sources map, next event, view router.
// Live panels come from the server (/api/panels). Planned views are built here and say so.

import * as studio from '/studio.js';
import * as dash from '/dash.js';
import { state, saveLayout, newId } from '/kit.js';
import { palette, applyTheme } from '/themes.js';

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'X-Dashboard': '1', ...(opts.headers || {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const err = new Error(data?.error || `${res.status} ${res.statusText}`);
    err.data = data;
    throw err;
  }
  return data;
}

function toast(msg, kind = 'info', ms = 4000) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), ms);
  return el;
}

// h('div', {class:'x', onclick: fn}, ...children). Never sets inline style (CSP).
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}
const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const k of kids) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

// ── sources (stars) and views (rail buttons) ─────────────────────
const SOURCES = [
  { id: 'calendar', name: 'CALENDAR', x: 120, y: 44 },
  { id: 'salesforce', name: 'SALESFORCE', x: 330, y: 96 },
  { id: 'gmail', name: 'GMAIL', x: 560, y: 40 },
  { id: 'vonage', name: 'VONAGE', x: 760, y: 104 },
  { id: 'textrequest', name: 'TEXTREQUEST', x: 940, y: 48 },
];
const EDGES = [['calendar', 'salesforce'], ['salesforce', 'gmail'], ['gmail', 'vonage'], ['vonage', 'textrequest']]; // a W
// Gmail, Vonage and TextRequest are hand-offs from Outreach (links), so they're live whenever Salesforce is.
const HANDOFFS = ['gmail', 'vonage', 'textrequest'];

const BASE_VIEWS = [
  { id: 'dashboard', label: 'Dashboard', source: 'salesforce', build: (el) => dash.dashboardView(el) },
  { id: 'outreach', label: 'Outreach', source: 'salesforce', panel: 'salesforce' },
  { id: 'calendar', label: 'Calendar', source: 'calendar', build: calendarView },
  { id: 'docs', label: 'Docs', source: 'docs', build: docsView },
];
// The rail = the built-in views + Settings.
let VIEWS = BASE_VIEWS;
function computeViews() {
  VIEWS = [
    ...BASE_VIEWS,
    // Your own menu items ("+ Add" at the bottom of the menu): each starts blank with an "Add a report" button.
    ...(state.st?.menus || []).map((m) => ({ id: `m-${m.id}`, label: m.name, source: 'salesforce', build: (el) => dash.dashboardView(el, m) })),
    { id: 'settings', label: 'Settings', source: 'setup', group: 'setup', build: (el) => studio.settingsView(el) },
  ];
}
const badgeCounts = {};
let settingsDirty = false; // a saved setting that the open views haven't picked up yet

let live = new Set();
let enabled = new Set();
let cal = null; // /api/calendar/status
let calEvents = null; // events from Google Calendar (when connected)
const navLinks = {};
const badges = {};
const viewEls = {};

function drawSources() {
  const P = palette();
  const svg = s('svg', { viewBox: '0 0 1040 150', preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': `Sources. Live: ${[...live].join(', ') || 'none'}. Others planned.` });
  const by = Object.fromEntries(SOURCES.map((x) => [x.id, x]));
  for (const [a, b] of EDGES) {
    const A = by[a], B = by[b];
    const lit = live.has(a) || live.has(b);
    const attrs = { x1: A.x, y1: A.y, x2: B.x, y2: B.y, stroke: P.line, 'stroke-width': 1, 'stroke-opacity': lit ? 0.55 : 0.25 };
    if (!(live.has(a) && live.has(b))) attrs['stroke-dasharray'] = '3 5';
    svg.append(s('line', attrs));
  }
  for (const src of SOURCES) {
    const on = live.has(src.id);
    if (on) {
      svg.append(s('circle', { cx: src.x, cy: src.y, r: 12, fill: 'none', stroke: P.on, 'stroke-opacity': 0.45 }));
      svg.append(s('circle', { cx: src.x, cy: src.y, r: 4.5, fill: P.on }));
    } else {
      svg.append(s('circle', { cx: src.x, cy: src.y, r: 3.5, fill: P.off, 'fill-opacity': 0.7 }));
    }
    const col = on ? P.on : P.offText;
    svg.append(s('text', { x: src.x, y: src.y + 30, 'text-anchor': 'middle', 'font-family': 'Cascadia Mono, Consolas, monospace', 'font-size': 11, 'letter-spacing': 1.5, fill: col }, src.name));
    svg.append(s('text', { x: src.x, y: src.y + 44, 'text-anchor': 'middle', 'font-family': 'Cascadia Mono, Consolas, monospace', 'font-size': 9, 'letter-spacing': 1.5, fill: col, 'fill-opacity': 0.8 }, on ? 'LIVE' : 'PLANNED'));
  }
  document.getElementById('sources').replaceChildren(svg);
}

// "+ Add" at the bottom of the menu: name a new menu item, press Enter, and it opens blank with "Add a report".
function addMenuControl() {
  const btn = h('button', { type: 'button', class: 'nav-add' }, h('span', { 'aria-hidden': 'true' }, '+ '), 'Add');
  const name = h('input', { type: 'text', class: 'nav-add-in', maxlength: 28, placeholder: 'Name it, then press Enter', 'aria-label': 'Name of the new menu item', hidden: true });
  const close = () => { name.value = ''; name.hidden = true; btn.hidden = false; };
  btn.addEventListener('click', () => { btn.hidden = true; name.hidden = false; name.focus(); });
  name.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') return close();
    if (e.key !== 'Enter' || !name.value.trim()) return;
    const m = { id: newId(), name: name.value.trim() };
    try { await saveLayout({ menus: [...(state.st.menus || []), m] }); location.hash = `#m-${m.id}`; } catch (err) { toast(err.message, 'bad', 8000); }
  });
  name.addEventListener('blur', () => { if (!name.value.trim()) close(); });
  return h('div', { class: 'nav-add-box' }, btn, name);
}
function buildNav() {
  const nav = document.getElementById('nav');
  nav.replaceChildren();
  for (const k of Object.keys(navLinks)) delete navLinks[k];
  let group = '';
  for (const v of VIEWS) {
    if (v.hide) continue;
    if ((v.group || '') !== group) {
      group = v.group || '';
      if (group === 'setup' && state.st && (state.st.menus || []).length < 12) nav.append(addMenuControl());
      nav.append(h('div', { class: 'nav-group mono' }, 'SET UP'));
    }
    const badge = h('span', { class: 'badge', hidden: true });
    badges[v.id] = badge;
    const a = h('a', { href: `#${v.id}` },
      h('span', { class: 'name' }, h('span', { class: `dot ${v.group ? v.group : live.has(v.source) ? 'live' : ''}`, 'aria-hidden': 'true' }), v.label),
      badge);
    navLinks[v.id] = a;
    nav.append(a);
    if (badgeCounts[v.id]) setBadge(v.id, badgeCounts[v.id]);
  }
  const cur = (location.hash || '#dashboard').slice(1);
  navLinks[cur]?.setAttribute('aria-current', 'page');
}

function setBadge(viewId, n) {
  badgeCounts[viewId] = n;
  const b = badges[viewId];
  if (!b) return;
  b.hidden = !n;
  b.textContent = n ? String(n) : '';
  b.setAttribute('aria-label', n ? `${n} waiting` : '');
}

async function showView() {
  // Data Components, custom pages and Grades are gone (v0.8.0): dashboards replace them. Old links land on the dashboard.
  if (['#components', '#grades'].includes(location.hash) || location.hash.startsWith('#p-')) history.replaceState(null, '', '#dashboard');
  const id = (location.hash || '#dashboard').slice(1);
  const view = VIEWS.find((v) => v.id === id) || VIEWS[0];
  for (const [vid, a] of Object.entries(navLinks)) {
    if (vid === view.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  for (const el of Object.values(viewEls)) el.hidden = true;
  if (view.build && viewEls[view.id]) { viewEls[view.id].remove(); delete viewEls[view.id]; } // built-in views refresh on every visit
  if (!viewEls[view.id]) {
    const el = h('section', { class: 'view', 'aria-label': view.label });
    viewEls[view.id] = el;
    document.getElementById('views').append(el);
    try {
      if (view.panel) {
        if (!live.has(view.source)) el.append(planned(view.label, view.source, ['This panel is turned off in config.yaml.']));
        else if (view.panel === 'salesforce' && state.st?.salesforce && state.st.salesforce.org !== 'demo' && !state.st.salesforce.reportId) outreachEmpty(el);
        else {
          const mod = await import(`/panels/${view.panel}/ui.js`);
          await mod.mount(el, { api: (p, o) => api(`/api/${view.panel}${p}`, o), toast, h, setBadge: (n) => setBadge(view.id, n) });
        }
      } else {
        await view.build(el);
      }
    } catch (e) {
      el.append(h('p', { class: 'error' }, `${view.label} failed to load: ${e.message}`));
    }
  }
  viewEls[view.id].hidden = false;
  document.title = `${view.label} · Constellation`;
}

// ── Google Calendar data (Today column, Next event, Calendar view) ──
const tfmt = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// All-day events arrive as a bare date (2026-12-08). Read those as a local day, not as UTC midnight.
const evDate = (v, allDay) => (allDay && /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(+v.slice(0, 4), v.slice(5, 7) - 1, +v.slice(8, 10)) : new Date(v));
const evStart = (e) => evDate(e.start, e.allDay);
const evEnd = (e) => evDate(e.end, e.allDay);
const dayStart = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
const sameDay = (a, b) => a.toDateString() === b.toDateString();
// Events that touch a day. An all-day or overnight event shows on every day it covers.
function eventsOn(events, day) {
  const a = dayStart(day), b = dayStart(day, 1);
  return events.filter((e) => { const s0 = evStart(e), e0 = evEnd(e); return s0 < b && (e0 > a || (+e0 === +s0 && s0 >= a)); });
}
function evRow(e, now = new Date()) {
  const cls = ['cal-ev'];
  if (evEnd(e) < now) cls.push('past');
  if (e.color) cls.push(`cal-c${e.color}`);
  // An event from a calendar you subscribe to says whose it is.
  return h('div', { class: cls.join(' ') }, h('span', { class: 'when' }, e.allDay ? 'all day' : tfmt(e.start)),
    h('span', { class: 'what' }, e.title, e.own === false && e.cal ? h('span', { class: 'cal-from' }, e.cal) : null));
}
async function refreshCalendar() {
  if (live.has('calendar')) {
    try { calEvents = (await api('/api/calendar/events?days=14')).events; } catch (e) { calEvents = null; if (e.message) toast(`Calendar: ${e.message}`, 'bad', 8000); }
  }
  renderToday();
  renderNext();
}
// The next thing on the calendar: what it is and when. No timer.
function renderNext() {
  const box = document.getElementById('nextBox');
  const head = h('h2', { class: 'label' }, 'NEXT EVENT');
  if (!live.has('calendar') || !calEvents) {
    box.replaceChildren(head, h('p', { class: 'muted small' }, enabled.has('calendar') ? 'Connect Google Calendar in Settings to see it here.' : 'Calendar is turned off.'));
    return;
  }
  const now = new Date();
  const timed = calEvents.filter((e) => !e.allDay).sort((x, y) => evStart(x) - evStart(y));
  const current = timed.find((e) => evStart(e) <= now && evEnd(e) > now);
  const ev = timed.find((e) => evStart(e) > now) || (current ? null : calEvents.find((e) => e.allDay && evEnd(e) > now));
  const kids = [head];
  if (ev) {
    const st0 = evStart(ev);
    const day = st0 <= now || sameDay(st0, now) ? 'Today' : sameDay(st0, dayStart(now, 1)) ? 'Tomorrow' : st0.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    kids.push(h('div', { class: 'next-title' }, ev.title), h('div', { class: 'next-when' }, `${ev.allDay ? `${day} · all day` : `${day} · ${tfmt(ev.start)} to ${tfmt(ev.end)}`}${ev.own === false && ev.cal ? ` · ${ev.cal}` : ''}`));
  } else if (!current) kids.push(h('p', { class: 'muted small' }, 'Nothing coming up in the next two weeks.'));
  if (current) kids.push(h('p', { class: 'muted small next-now' }, `Now: ${current.title}, until ${tfmt(current.end)}`));
  box.replaceChildren(...kids);
}
function renderToday() {
  const box = document.getElementById('todayBox');
  const head = h('h2', { class: 'label' }, 'TODAY · GOOGLE CALENDAR');
  if (!live.has('calendar') || !calEvents) {
    box.replaceChildren(head, h('p', { class: 'muted small' }, enabled.has('calendar') ? 'Not connected. Open Settings, Google Calendar.' : 'Calendar is turned off.'));
    return;
  }
  const list = eventsOn(calEvents, new Date());
  box.replaceChildren(head, list.length ? h('div', { class: 'today-list' }, list.map((e) => evRow(e))) : h('p', { class: 'muted small' }, 'Nothing on the calendar today.'));
}

// ── planned / built-in views ─────────────────────────────────────
function viewHead(title, sourceId, extra) {
  const on = live.has(sourceId);
  const name = sourceId === 'docs' ? 'LOCAL FILES' : SOURCES.find((x) => x.id === sourceId)?.name || sourceId.toUpperCase();
  return h('div', { class: 'view-head' },
    h('div', {}, h('h1', {}, title)),
    h('div', { class: 'seg' }, extra || null, h('span', { class: `status ${on ? 'live' : 'planned'}` }, `${name} · ${on ? 'LIVE' : 'NOT CONNECTED'}`)));
}
function planned(title, sourceId, lines, more) {
  return h('div', { class: 'stack' },
    viewHead(title, sourceId),
    h('div', { class: 'box' }, h('h2', { class: 'label' }, 'WHAT THIS VIEW WILL SHOW'), h('ul', { class: 'plan' }, lines.map((l) => h('li', {}, l)))),
    more || null);
}
function chartToggle(onChange, first = 'pie') {
  let mode = first;
  const pie = h('button', { 'aria-pressed': String(first === 'pie') }, 'Pie');
  const bars = h('button', { 'aria-pressed': String(first === 'bars') }, 'Histogram');
  const set = (m) => { mode = m; pie.setAttribute('aria-pressed', String(m === 'pie')); bars.setAttribute('aria-pressed', String(m === 'bars')); onChange(m); };
  pie.addEventListener('click', () => set('pie'));
  bars.addEventListener('click', () => set('bars'));
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Chart type' }, pie, bars);
}

// ── charts: ring (pie) or histogram over buckets; clicking a bucket picks it ──
// buckets: [{ key, label, color, items: [...] }]
function drawChart(box, allBuckets, mode, { center = '', centerLabel = '', picked = null, onPick = null, ariaName = 'Chart', hideEmptyInPie = false } = {}) {
  const buckets = mode === 'pie' && hideEmptyInPie ? allBuckets.filter((b) => b.items.length) : allBuckets;
  const total = buckets.reduce((a, b) => a + b.items.length, 0);
  const summary = `${ariaName}: ${buckets.map((b) => `${b.label} ${b.items.length}`).join(', ')}`;
  const pickBtn = (b, ...kids) => {
    const btn = h('button', { class: `pick ${picked === b.key ? 'on' : ''}`, 'aria-pressed': String(picked === b.key), disabled: !b.items.length || !onPick, title: `${b.label}: ${b.items.length}` }, ...kids);
    if (onPick) btn.addEventListener('click', () => onPick(picked === b.key ? null : b.key));
    return btn;
  };
  if (mode === 'pie') {
    let at = 0;
    const stops = buckets.filter((b) => b.items.length).map((b) => {
      const from = at; at += (b.items.length / total) * 360;
      const gap = buckets.filter((x) => x.items.length).length > 1 ? 0.8 : 0;
      return `${b.color} ${(from + gap).toFixed(1)}deg ${(at - gap).toFixed(1)}deg, transparent ${(at - gap).toFixed(1)}deg ${at.toFixed(1)}deg`;
    });
    const ring = h('div', { class: 'ring-chart', role: 'img', 'aria-label': summary },
      h('div', { class: 'ring-hole' }, h('span', { class: 'mono big' }, center), h('span', { class: 'label' }, centerLabel)));
    ring.style.background = stops.length ? `conic-gradient(${stops.join(', ')})` : palette().empty;
    const legend = h('div', { class: 'legend' }, buckets.map((b) => {
      const sw = h('span', { class: 'sw' }); sw.style.background = b.color;
      return pickBtn(b, sw, h('span', { class: 'mono small' }, b.label), h('span', { class: 'mono small muted' }, String(b.items.length)));
    }));
    box.replaceChildren(h('div', { class: 'pie-wrap' }, ring, legend));
  } else {
    const max = Math.max(1, ...buckets.map((b) => b.items.length));
    box.replaceChildren(h('div', { class: 'hist', role: 'img', 'aria-label': summary }, buckets.map((b) => {
      const bar = h('div', { class: 'bar' });
      bar.style.height = `${Math.round((b.items.length / max) * 140)}px`;
      bar.style.borderColor = b.color;
      bar.style.background = picked === b.key ? b.color : `${b.color}${palette().barAlpha}`;
      return pickBtn(b, h('span', { class: 'mono small' }, String(b.items.length)), bar, h('span', { class: 'mono small muted' }, b.short ?? b.label));
    })));
  }
}

function chartCard(title, sub, buckets, opts, first = 'pie') {
  const box = h('div', { class: 'chart' });
  let mode = first;
  const redraw = () => drawChart(box, buckets, mode, opts());
  const toggle = chartToggle((m) => { mode = m; redraw(); }, first);
  redraw();
  return { el: h('section', { class: 'box chart-card' }, h('div', { class: 'view-head' }, h('div', {}, h('h2', { class: 'label' }, title), h('div', { class: 'muted small' }, sub)), toggle), box), redraw };
}

// ── shared data helpers (Canvas data arrives through your Salesforce report, ~24 h behind) ──
let sfCfg = null;
async function sfConfig() { if (!sfCfg) sfCfg = await api('/api/salesforce/config'); return sfCfg; }

// Days since a date, by calendar day (today = 0).
const daysSince = (d) => {
  if (!d?.ts) return null;
  const a = new Date(d.ts); const n = new Date();
  return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
};


// Attendance: count class sessions missed since the last attended one, in the class time zone.
// A session counts as missed once it has ended (plus graceHours, for attendance data that syncs late).
const DAYNUM = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const ymdIn = (ts, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
const hmIn = (ts, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
const nextDay = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10); };
const dowOf = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
function missedClasses(d, A) {
  if (!d?.ts) return null;
  const tz = A.timezone;
  const now = Date.now() - A.graceHours * 3600000;
  const today = ymdIn(now, tz);
  const nowHM = hmIn(now, tz);
  const days = A.classDays.map((x) => DAYNUM[String(x).slice(0, 3).toLowerCase()]);
  let day = d.day || ymdIn(d.ts, tz);
  let n = 0;
  for (let i = 0; i < 400 && day < today; i++) {
    day = nextDay(day);
    if (!days.includes(dowOf(day))) continue;
    if (day < today || nowHM >= A.classEnd) n++;
  }
  return n;
}

let calMode = 'week'; // day | week | month
let calAt = null; // the day the view is on
try { const m = localStorage.getItem('constellation:calMode'); if (['day', 'week', 'month'].includes(m)) calMode = m; } catch { /* private window */ }
async function calendarView(el) {
  if (!enabled.has('calendar')) {
    el.append(h('div', { class: 'stack' }, viewHead('Calendar', 'calendar'),
      h('div', { class: 'box' }, h('p', { class: 'muted' }, 'Calendar is turned off. Set panels.calendar.enabled: true in config.yaml, then refresh.'))));
    return;
  }
  try { cal = await api('/api/calendar/status'); } catch (e) { el.append(h('p', { class: 'error' }, e.message)); return; }
  if (!cal.connected) {
    // Blank, with one button. The button opens the two things it needs: the Google file, then Connect.
    const file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Google OAuth client JSON file' });
    const added = h('span', { class: 'status live', hidden: !cal.configured }, 'FILE ADDED');
    const connect = h('button', { type: 'button', class: 'primary', disabled: !cal.configured }, 'Connect Google Calendar');
    file.addEventListener('change', async () => {
      try {
        await api('/api/calendar/client', { method: 'POST', body: JSON.parse(await file.files[0].text()) });
        added.hidden = false; connect.disabled = false; toast('File added. Now click Connect.', 'good');
      } catch (e) { toast(e instanceof SyntaxError ? 'That file isn\'t the JSON file from Google.' : e.message, 'bad', 9000); }
    });
    connect.addEventListener('click', async () => {
      connect.disabled = true;
      try { location.href = (await api('/api/calendar/auth/start')).url; } catch (e) { connect.disabled = false; toast(e.message, 'bad', 8000); }
    });
    const form = h('div', { class: 'add-form', hidden: true },
      h('p', { class: 'muted' }, document.documentElement.dataset.platform === 'linux'
        ? 'Choose your Google sign-in file (client_secret_….json, usually in Downloads), then click Connect. Or run constellation calendar in a terminal: it finds the file for you. Constellation can only read your events.'
        : 'Choose the Google OAuth client JSON file, then click Connect. Constellation can only read your events.'),
      h('div', { class: 'add-row' }, file, added), connect);
    const add = h('button', { type: 'button', class: 'primary big' }, 'Add a calendar');
    add.addEventListener('click', () => { add.hidden = true; form.hidden = false; });
    el.append(viewHead('Calendar', 'calendar'), h('div', { class: 'box dash-empty' }, h('p', { class: 'dash-empty-t' }, 'Calendar is empty.'),
      h('p', { class: 'muted' }, 'Add your Google Calendar to see your events by day, week or month.'), add, form,
      cal.error ? h('p', { class: 'error' }, cal.error) : null));
    return;
  }
  calAt = calAt || dayStart(new Date());
  const title = h('h2', { class: 'cal-title' });
  const body = h('div', { class: 'cal-body' });
  const modes = h('div', { class: 'seg', role: 'group', 'aria-label': 'How much to show' }, ['day', 'week', 'month'].map((m) => {
    const b = h('button', { type: 'button', 'data-mode': m }, m[0].toUpperCase() + m.slice(1));
    b.addEventListener('click', () => { calMode = m; try { localStorage.setItem('constellation:calMode', m); } catch { /* fine */ } draw(); });
    return b;
  }));
  const step = (dir) => { calAt = calMode === 'day' ? dayStart(calAt, dir) : calMode === 'week' ? dayStart(calAt, 7 * dir) : new Date(calAt.getFullYear(), calAt.getMonth() + dir, 1); draw(); };
  const prev = h('button', { type: 'button', 'aria-label': 'Earlier' }, '‹');
  const next = h('button', { type: 'button', 'aria-label': 'Later' }, '›');
  const now = h('button', { type: 'button' }, 'Today');
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  now.addEventListener('click', () => { calAt = dayStart(new Date()); draw(); });
  const disc = h('button', { class: 'link' }, 'Disconnect');
  disc.addEventListener('click', async () => {
    if (!confirm('Disconnect Google Calendar from Constellation?')) return;
    await api('/api/calendar/disconnect', { method: 'POST' });
    location.reload();
  });
  const openDay = (d) => { calMode = 'day'; calAt = dayStart(d); draw(); };
  // Month cells are narrow: 5:30 PM becomes 5:30p there, so more of the title fits.
  const tshort = (d) => tfmt(d).replace(':00', '').replace(/\s?AM/i, 'a').replace(/\s?PM/i, 'p');
  const theirs = (e) => e.own === false && e.cal;
  const chip = (e, t, compact) => h('div', { class: `cal-chip${evEnd(e) < t ? ' past' : ''}${e.color ? ` cal-c${e.color}` : ''}`, title: `${e.allDay ? 'All day' : `${tfmt(e.start)} to ${tfmt(e.end)}`} · ${e.title}${theirs(e) ? ` · ${e.cal}` : ''}` },
    h('span', { class: 'when' }, e.allDay ? 'all day' : compact ? tshort(e.start) : tfmt(e.start)), h('span', { class: 'what' }, e.title),
    theirs(e) && !compact ? h('span', { class: 'from' }, e.cal) : null);
  const dayBtn = (d, text, label) => { const b = h('button', { type: 'button', class: 'cal-daybtn', 'aria-label': label || d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) }, text); b.addEventListener('click', () => openDay(d)); return b; };

  // Your calendars in Google Calendar, yours and the ones you subscribe to: one switch each.
  const note = h('p', { class: 'muted small cal-note', hidden: true });
  const cals = h('div', { class: 'cal-cals' });
  async function drawCals() {
    let got = null;
    try { got = await api('/api/calendar/calendars'); } catch { got = null; }
    if (!got) { cals.replaceChildren(); return; }
    if (!got.lists) {
      const again = h('button', { type: 'button' }, 'Connect again');
      again.addEventListener('click', async () => {
        again.disabled = true;
        try { location.href = (await api('/api/calendar/auth/start')).url; } catch (e) { again.disabled = false; toast(e.message, 'bad', 8000); }
      });
      cals.replaceChildren(h('p', { class: 'muted small' }, 'Want the calendars you subscribe to here too? Click Connect again once. Google asks for one more thing: to see the list of your calendars.'), again);
      return;
    }
    if (got.calendars.length < 2) {
      cals.replaceChildren(h('p', { class: 'muted small' }, 'Calendars you subscribe to in Google Calendar show up here by themselves.'));
      return;
    }
    cals.replaceChildren(h('span', { class: 'label cal-cals-t' }, 'CALENDARS'), ...got.calendars.map((k) => {
      const b = h('button', { type: 'button', class: `cal-switch cal-c${k.color}`, 'aria-pressed': String(k.on), title: k.on ? 'Shown. Click to hide it here.' : 'Hidden. Click to show it here.' },
        h('span', { class: 'dot', 'aria-hidden': 'true' }), k.name);
      b.addEventListener('click', async () => {
        b.disabled = true;
        try { await api('/api/calendar/calendars', { method: 'PUT', body: { id: k.id, on: !k.on } }); } catch (e) { b.disabled = false; toast(e.message, 'bad', 8000); return; }
        await Promise.all([drawCals(), draw()]);
        refreshCalendar();
      });
      return b;
    }));
  }

  let seq = 0;
  async function draw() {
    const mine = ++seq;
    for (const b of modes.children) b.setAttribute('aria-pressed', String(b.dataset.mode === calMode));
    let from, to;
    if (calMode === 'day') { from = dayStart(calAt); to = dayStart(calAt, 1); }
    else if (calMode === 'week') { from = dayStart(calAt, -calAt.getDay()); to = dayStart(from, 7); }
    else {
      const first = new Date(calAt.getFullYear(), calAt.getMonth(), 1), last = new Date(calAt.getFullYear(), calAt.getMonth() + 1, 0);
      from = dayStart(first, -first.getDay()); to = dayStart(last, 7 - last.getDay());
    }
    const t = new Date();
    title.textContent = calMode === 'day' ? `${sameDay(calAt, t) ? 'Today · ' : ''}${calAt.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}`
      : calMode === 'week' ? `${from.toLocaleDateString([], { month: 'short', day: 'numeric' })} to ${dayStart(to, -1).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`
        : calAt.toLocaleDateString([], { month: 'long', year: 'numeric' });
    let events = [];
    let failed = [];
    try { const got = await api(`/api/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`); events = got.events; failed = got.failed || []; } catch (e) { if (mine === seq) body.replaceChildren(h('p', { class: 'error' }, e.message)); return; }
    if (mine !== seq) return;
    note.hidden = !failed.length;
    note.textContent = failed.length ? `Could not read: ${failed.join(', ')}. It may no longer be shared with you. Switch it off below to hide this.` : '';
    const days = [];
    for (let d = new Date(from); d < to; d = dayStart(d, 1)) days.push(d);
    if (calMode === 'day') {
      const list = eventsOn(events, calAt);
      body.replaceChildren(list.length ? h('div', { class: 'cal-day' }, list.map((e) => evRow(e, t))) : h('p', { class: 'muted' }, 'Nothing on the calendar this day.'));
    } else if (calMode === 'week') {
      body.replaceChildren(h('div', { class: 'cal-week' }, days.map((d) => {
        const list = eventsOn(events, d);
        return h('div', { class: `cal-col${sameDay(d, t) ? ' today' : ''}` },
          dayBtn(d, [h('span', { class: 'wd' }, d.toLocaleDateString([], { weekday: 'short' }).toUpperCase()), h('span', { class: 'num' }, String(d.getDate()))]),
          list.length ? list.map((e) => chip(e, t)) : h('div', { class: 'cal-none' }, 'Nothing'));
      })));
    } else {
      body.replaceChildren(
        h('div', { class: 'cal-wds', 'aria-hidden': 'true' }, days.slice(0, 7).map((d) => h('span', {}, d.toLocaleDateString([], { weekday: 'short' }).toUpperCase()))),
        h('div', { class: 'cal-month' }, days.map((d) => {
          const list = eventsOn(events, d);
          const more = list.length > 3 ? list.length - 2 : 0;
          const moreBtn = more ? h('button', { type: 'button', class: 'link cal-more' }, `+${more} more`) : null;
          if (moreBtn) moreBtn.addEventListener('click', () => openDay(d));
          return h('div', { class: `cal-cell${d.getMonth() !== calAt.getMonth() ? ' out' : ''}${sameDay(d, t) ? ' today' : ''}` },
            dayBtn(d, String(d.getDate())), (more ? list.slice(0, 2) : list).map((e) => chip(e, t, true)), moreBtn);
        })));
    }
  }
  el.append(h('div', { class: 'stack' },
    viewHead('Calendar', 'calendar', disc),
    h('div', { class: 'box' },
      h('div', { class: 'cal-bar' }, h('div', { class: 'seg' }, prev, now, next), title, modes),
      body,
      note,
      cals,
      cal.account ? h('p', { class: 'muted small cal-acct' }, cal.demo ? 'Practice events (demo calendar).' : `From ${cal.account}. Read-only.`) : null)));
  await Promise.all([draw(), drawCals()]);
}
// ── Docs: files kept inside Constellation ─────────────────────────
const fsize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
async function docsView(el) {
  el.append(viewHead('Docs', 'docs'));
  if (!enabled.has('docs')) { el.append(h('div', { class: 'box' }, h('p', { class: 'muted' }, 'Set panels.docs.enabled: true in config.yaml, then refresh.'))); return; }
  const input = h('input', { type: 'file', multiple: true, hidden: true });
  const drop = h('div', { class: 'drop', tabindex: '0', role: 'button', 'aria-label': 'Add files' },
    h('span', {}, 'Drop files here, or '), h('span', { class: 'drop-link' }, 'choose files'),
    h('div', { class: 'muted small' }, 'PDFs, images and text open in the browser. Files stay on this computer, with Constellation\'s data.'));
  const list = h('div', { class: 'box scroll-x' });
  el.append(h('div', { class: 'stack' }, drop, input, list));

  async function refresh() {
    const { files } = await api('/api/docs/list');
    list.replaceChildren(h('h2', { class: 'label' }, `FILES · ${files.length}`), files.length
      ? h('table', { class: 't' },
        h('thead', {}, h('tr', {}, ['NAME', 'SIZE', 'ADDED', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, files.map((f) => {
          const url = `/api/docs/file/${encodeURIComponent(f.name)}`;
          const del = h('button', { class: 'link' }, 'delete');
          del.addEventListener('click', async () => {
            if (!confirm(`Delete "${f.name}" from Constellation?`)) return;
            await api(url, { method: 'DELETE' });
            refresh();
            renderSideDocs();
          });
          return h('tr', {},
            h('td', {}, h('a', { href: f.inline ? url : `${url}?download=1`, target: f.inline ? '_blank' : null, rel: 'noopener' }, f.name)),
            h('td', { class: 'mono small' }, fsize(f.size)),
            h('td', { class: 'mono small' }, new Date(f.modified).toLocaleDateString()),
            h('td', {}, h('a', { href: `${url}?download=1`, class: 'small' }, 'download'), ' ', del));
        })))
      : h('p', { class: 'muted' }, 'No files yet.'));
  }
  async function upload(files) {
    for (const file of files) {
      try {
        const res = await fetch('/api/docs/upload', { method: 'POST', headers: { 'X-Dashboard': '1', 'X-Filename': encodeURIComponent(file.name), 'Content-Type': 'application/octet-stream' }, body: file });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `${res.status}`);
        toast(`Added ${data.name}`, 'good');
      } catch (e) { toast(`Couldn't add ${file.name}: ${e.message}`, 'bad', 8000); }
    }
    refresh();
    renderSideDocs();
  }
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => upload([...input.files]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files]); });
  await refresh();
}

// Text size (Settings → Appearance). Everything is sized in rem, so the root size scales the whole app.
const FONT = { small: '14px', standard: '', large: '18px', xlarge: '20px' };
function applyUi(ui) {
  document.documentElement.style.fontSize = FONT[ui?.fontSize] || '';
  const before = document.documentElement.dataset.theme || 'night';
  applyTheme(ui?.theme);
  if ((document.documentElement.dataset.theme || 'night') !== before && document.getElementById('sources')?.firstChild) drawSources(); // the map draws its own colors
}

// Outreach with no student report yet: one button, then one box to paste the report's address into.
function outreachEmpty(el) {
  const link = h('input', { type: 'url', placeholder: 'Paste the report address from Salesforce', 'aria-label': 'Report address' });
  const save = h('button', { type: 'button', class: 'primary' }, 'Save');
  const form = h('div', { class: 'add-form', hidden: true },
    h('p', { class: 'muted' }, 'Open the Salesforce report that lists your students and copy the whole address bar.'), h('div', { class: 'add-row' }, link, save));
  const add = h('button', { type: 'button', class: 'primary big' }, 'Add a report');
  add.addEventListener('click', () => { add.hidden = true; form.hidden = false; link.focus(); });
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await api('/api/settings/config', { method: 'PUT', body: { salesforce: { report: link.value } } });
      await api('/api/salesforce/auto-fields', { method: 'POST' }).catch(() => {}); // matches name, phone and email columns
      location.reload();
    } catch (e) { save.disabled = false; toast(e.message, 'bad', 9000); }
  });
  el.append(viewHead('Outreach', 'salesforce'), h('div', { class: 'box dash-empty' }, h('p', { class: 'dash-empty-t' }, 'Outreach is empty.'),
    h('p', { class: 'muted' }, 'Outreach lists your students from one Salesforce report, with Call, Text, Email and Log.'), add, form));
}

// ── start ────────────────────────────────────────────────────────
async function renderSideDocs() {
  const box = document.getElementById('sideDocs');
  const head = h('h2', { class: 'label' }, 'RECENT DOCS');
  if (!enabled.has('docs')) { box.replaceChildren(head, h('p', { class: 'muted small' }, 'Docs panel is off.')); return; }
  try {
    const { files } = await api('/api/docs/list');
    box.replaceChildren(head, files.length
      ? h('div', { class: 'side-docs' }, files.slice(0, 5).map((f) => h('a', { href: `/api/docs/file/${encodeURIComponent(f.name)}${f.inline ? '' : '?download=1'}`, target: f.inline ? '_blank' : null, rel: 'noopener' }, f.name)))
      : h('p', { class: 'muted small' }, 'Drop files in Docs to keep them handy here.'));
  } catch { box.replaceChildren(head, h('p', { class: 'muted small' }, 'Unavailable.')); }
}

async function start() {
  const info = await api('/api/panels');
  // Settings words its help for this computer: Windows (installer, PowerShell) or Linux (terminal commands).
  document.documentElement.dataset.platform = info.platform || 'win32';
  live = new Set(info.panels.map((p) => p.id));
  enabled = new Set(live);
  if (enabled.has('calendar')) {
    try { cal = await api('/api/calendar/status'); } catch { cal = null; }
    if (!cal?.connected) live.delete('calendar');
  }
  if (live.has('salesforce')) HANDOFFS.forEach((x) => live.add(x));
  if (new URLSearchParams(location.search).get('calendar') === 'denied') toast('Google sign-in was cancelled.', 'bad', 6000);
  document.getElementById('railFoot').textContent = `v${info.version} · local · 127.0.0.1`;
  for (const p of info.panels) document.head.append(h('link', { rel: 'stylesheet', href: `/panels/${p.id}/ui.css` }));
  let st = null;
  try { st = await api('/api/settings'); } catch { /* older data folder: the rail still works */ }
  studio.init({
    api, toast, h, s, drawChart, chartCard, daysSince, missedClasses, evRow, evStart, sfConfig,
    applyUi,
    live: () => live, enabled: () => enabled,
    setCal: (c) => { cal = c; },
    // Call after a layout change (pages, rail): redraws the rail without a reload.
    relayout: () => { computeViews(); buildNav(); },
    // Call after saving a setting other views read at load: they reload when you leave Settings.
    dirty: () => { settingsDirty = true; sfCfg = null; },
  }, st);
  computeViews();
  applyUi(st?.ui);
  // Coming back from Google's sign-in page: return to the page you started from (Settings).
  const back = sessionStorage.getItem('constellation:return');
  if (back) { sessionStorage.removeItem('constellation:return'); if (location.hash === '#calendar') history.replaceState(null, '', back); }
  if (location.hash === '#setup') history.replaceState(null, '', '#settings'); // the old guided setup now lives in the installer
  drawSources();
  buildNav();
  await refreshCalendar();
  renderSideDocs();
  window.addEventListener('hashchange', () => { if (location.hash === '#docs' || location.hash === '#outreach') renderSideDocs(); });
  setInterval(() => { renderToday(); renderNext(); }, 60_000);
  setInterval(() => refreshCalendar(), 5 * 60_000);
  window.addEventListener('hashchange', () => {
    if (settingsDirty && !['#settings', '#components'].includes(location.hash)) return location.reload();
    showView();
  });
  await showView();
}

start().catch((e) => {
  document.getElementById('views').textContent = `Constellation failed to start: ${e.message}`;
});
