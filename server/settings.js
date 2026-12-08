// Settings API (/api/settings). Everything the Settings and Data Components views save goes
// through here into data/settings.json. Nothing in that file is a secret: sign-ins stay where
// they always were (Salesforce CLI login, data/calendar/token.json).
import { Router } from 'express';
import { getConfig, getSettings, saveSettings, merge } from './core/config.js';

const err = (status, msg) => Object.assign(new Error(msg), { status });
const str = (v, max = 400) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);
const line = (v, max = 400) => str(v, max).replace(/[\r\n]+/g, ' ').trim();
const num = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const ORG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._@+-]{0,79}$/;
const REPORT_RE = /^00O[a-zA-Z0-9]{12,15}$/;
const ID_RE = /^[a-z0-9]{1,24}$/;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// A pasted report link or a bare ID → the 15/18-character ID that starts with 00O.
export function reportIdFrom(text) {
  const m = /(00O[a-zA-Z0-9]{15}|00O[a-zA-Z0-9]{12})(?![a-zA-Z0-9])/.exec(String(text || ''));
  return m ? m[1] : '';
}

const PROFILE_COLS = ['nameCol', 'phoneCol', 'emailCol', 'contactCol', 'idCol', 'gradeCol', 'hoursCol', 'lastAttendanceCol', 'lastActivityCol', 'courseCol', 'socCol', 'labsCol', 'gradedCol'];
const TEXT_KEYS = ['textTemplate', 'emailSubject', 'emailTemplate', 'massEmailSubject', 'massEmailTemplate'];

// The form the Settings view sends → a safe overlay for config.yaml's structure.
function configOverlay(body, cur) {
  const out = { panels: {} };
  const sfIn = body.salesforce;
  if (sfIn && typeof sfIn === 'object') {
    const sf = {};
    const curSf = cur.panels?.salesforce || {};
    const org = sfIn.org === undefined ? curSf.org : line(sfIn.org, 80);
    if (sfIn.org !== undefined) {
      if (!ORG_RE.test(org)) throw err(400, 'Pick a Salesforce sign-in (or demo).');
      sf.org = org;
    }
    const prof = {};
    if (sfIn.report !== undefined) {
      const id = reportIdFrom(sfIn.report);
      if (!id) throw err(400, 'That doesn\'t look like a Salesforce report link. It should contain an ID that starts with 00O.');
      prof.reportId = id;
    }
    for (const k of PROFILE_COLS) if (sfIn[k] !== undefined) prof[k] = line(sfIn[k], 200);
    if (sfIn.linkField !== undefined) prof.linkField = sfIn.linkField === 'WhoId' ? 'WhoId' : 'WhatId';
    if (sfIn.loginUrl !== undefined) {
      const u = line(sfIn.loginUrl, 200);
      if (u && !/^https:\/\/[a-z0-9.-]+\.salesforce\.com\/?$/i.test(u)) throw err(400, 'The Salesforce address should look like https://yourcompany.my.salesforce.com');
      prof.loginUrl = u;
    }
    if (Object.keys(prof).length) {
      if (org === 'demo') throw err(400, 'Demo mode has no report. Pick your Salesforce sign-in first.');
      sf.orgs = { [org]: prof };
    }
    if (sfIn.extraColumns !== undefined) sf.extraColumns = (Array.isArray(sfIn.extraColumns) ? sfIn.extraColumns : []).map((x) => line(x, 200)).filter(Boolean).slice(0, 20);
    for (const k of ['myName', 'myEmail', 'gmailAccount']) if (sfIn[k] !== undefined) sf[k] = line(sfIn[k], 120);
    if (sfIn.emailClient !== undefined) sf.emailClient = sfIn.emailClient === 'mailto' ? 'mailto' : 'gmail';
    if (sfIn.textRequestUrl !== undefined) {
      const u = line(sfIn.textRequestUrl, 500);
      if (u && !/^https:\/\//i.test(u)) throw err(400, 'The Text Request address must start with https://');
      sf.textRequestUrl = u;
    }
    if (sfIn.showTextIcon !== undefined) sf.showTextIcon = !!sfIn.showTextIcon;
    for (const k of TEXT_KEYS) if (sfIn[k] !== undefined) sf[k] = str(sfIn[k], 4000);
    if (sfIn.subjects !== undefined) {
      sf.subjects = (Array.isArray(sfIn.subjects) ? sfIn.subjects : []).map((x) => line(x, 300)).filter(Boolean).slice(0, 30);
      if (!sf.subjects.length) throw err(400, 'Keep at least one log subject.');
    }
    if (sfIn.gradeThreshold !== undefined) sf.gradeThreshold = num(sfIn.gradeThreshold, 0, 100, 70);
    if (sfIn.activityAlertDays !== undefined) sf.activityAlertDays = num(sfIn.activityAlertDays, 1, 60, 2);
    if (sfIn.gradedAlertDays !== undefined) sf.gradedAlertDays = num(sfIn.gradedAlertDays, 1, 90, 7);
    if (sfIn.attendance && typeof sfIn.attendance === 'object') {
      const a = sfIn.attendance;
      const at = {};
      if (a.classDays !== undefined) {
        at.classDays = DAYS.filter((d) => (Array.isArray(a.classDays) ? a.classDays : []).includes(d));
        if (!at.classDays.length) throw err(400, 'Pick at least one class day.');
      }
      for (const k of ['classStart', 'classEnd']) {
        if (a[k] === undefined) continue;
        if (!TIME_RE.test(a[k])) throw err(400, 'Class times look like 18:30 (24-hour).');
        at[k] = a[k];
      }
      if (a.timezone !== undefined) {
        try { new Intl.DateTimeFormat('en-US', { timeZone: line(a.timezone, 60) }); } catch { throw err(400, `Unknown time zone: ${line(a.timezone, 60)}`); }
        at.timezone = line(a.timezone, 60);
      }
      if (a.failAfter !== undefined) at.failAfter = Math.round(num(a.failAfter, 1, 20, 2));
      if (a.graceHours !== undefined) at.graceHours = num(a.graceHours, 0, 72, 0);
      sf.attendance = at;
    }
    out.panels.salesforce = sf;
  }
  const calIn = body.calendar;
  if (calIn && typeof calIn === 'object') {
    const cal = {};
    if (calIn.calendarId !== undefined) cal.calendarId = line(calIn.calendarId, 200) || 'primary';
    if (calIn.demo !== undefined) cal.demo = !!calIn.demo;
    out.panels.calendar = cal;
  }
  return out;
}

// ── layout: extra reports, data components, pages, rail ──────────
const VIZ = new Set(['tile', 'pie', 'bars', 'table', 'agenda']);
const AGG = new Set(['count', 'sum', 'avg', 'min', 'max']);
const OPS = new Set(['is', 'not', 'lt', 'lte', 'gt', 'gte', 'has', 'older', 'within']);
const TONE = new Set(['plain', 'warn', 'bad']);
const srcOk = (s) => /^(roster|courses|calendar|report:[a-z0-9]{1,24})$/.test(s);

function cleanReports(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 20).map((r) => {
    const key = ID_RE.test(r?.key || '') ? r.key : '';
    const reportId = reportIdFrom(r?.reportId || r?.link);
    if (!key || seen.has(key)) throw err(400, 'Bad report entry.');
    if (!reportId) throw err(400, `"${line(r?.name, 60) || 'A report'}" doesn't have a Salesforce report link (the ID starts with 00O).`);
    seen.add(key);
    return { key, name: line(r.name, 60) || 'Report', reportId };
  });
}
function cleanComponents(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 80).map((c) => {
    if (!ID_RE.test(c?.id || '') || seen.has(c.id)) throw err(400, 'Bad component id.');
    if (!srcOk(c.source) || !VIZ.has(c.viz)) throw err(400, `"${line(c.name, 60)}" has no source or chart type.`);
    seen.add(c.id);
    const out = { id: c.id, name: line(c.name, 60) || 'Untitled', source: c.source, viz: c.viz, field: line(c.field, 200), agg: AGG.has(c.agg) ? c.agg : 'count' };
    if (c.note) out.note = line(c.note, 140);
    if (Array.isArray(c.edges)) out.edges = c.edges.map(Number).filter(Number.isFinite).slice(0, 12).sort((a, b) => a - b);
    if (Array.isArray(c.columns)) out.columns = c.columns.map((x) => line(x, 200)).filter(Boolean).slice(0, 12);
    if (c.filter && typeof c.filter === 'object' && c.filter.field) out.filter = { field: line(c.filter.field, 200), op: OPS.has(c.filter.op) ? c.filter.op : 'is', value: line(c.filter.value, 200) };
    if (c.sort && typeof c.sort === 'object' && c.sort.field) out.sort = { field: line(c.sort.field, 200), dir: c.sort.dir === 'desc' ? 'desc' : 'asc' };
    if (c.tone && TONE.has(c.tone)) out.tone = c.tone;
    if (c.ofTotal) out.ofTotal = true;
    if (c.limit) out.limit = Math.round(num(c.limit, 1, 500, 50));
    return out;
  });
}
function cleanPages(list, components) {
  const ids = new Set(components.map((c) => c.id));
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 12).map((p) => {
    if (!ID_RE.test(p?.id || '') || seen.has(p.id)) throw err(400, 'Bad page id.');
    seen.add(p.id);
    return {
      id: p.id,
      name: line(p.name, 28) || 'My page',
      items: (Array.isArray(p.items) ? p.items : []).filter((i) => ids.has(i?.c)).slice(0, 40).map((i) => ({ c: i.c, wide: !!i.wide })),
    };
  });
}
// Dashboards: tabs on the Dashboard view. Each one reads ONE report: up to six visualizations on top
// (click a slice or bar to filter) and a list of the columns you pick underneath.
const DASH_KIND = new Set(['pie', 'bars', 'tile']);
function cleanDashboards(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 12).map((d) => {
    if (!ID_RE.test(d?.id || '') || seen.has(d.id)) throw err(400, 'Bad dashboard id.');
    if (!/^(roster|courses|report:[a-z0-9]{1,24})$/.test(d.source)) throw err(400, `Pick a report for "${line(d.name, 40) || 'this dashboard'}".`);
    seen.add(d.id);
    const vseen = new Set();
    return {
      id: d.id,
      name: line(d.name, 40) || 'Dashboard',
      menu: ID_RE.test(d.menu || '') ? d.menu : '', // '' = the Dashboard page; otherwise one of your own menu items
      source: d.source,
      viz: (Array.isArray(d.viz) ? d.viz : []).filter((v) => ID_RE.test(v?.id || '') && !vseen.has(v.id) && vseen.add(v.id) && DASH_KIND.has(v.kind) && (v.kind === 'tile' || line(v.field, 200)))
        .slice(0, 6).map((v) => ({ id: v.id, kind: v.kind, field: line(v.field, 200), name: line(v.name, 60) })),
      columns: (Array.isArray(d.columns) ? d.columns : []).map((x) => line(x, 200)).filter(Boolean).slice(0, 30),
    };
  });
}
// Your own menu items (the "+ Add" button at the bottom of the menu). Each holds dashboards, like the Dashboard page.
function cleanMenus(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 12).map((m) => {
    if (!ID_RE.test(m?.id || '') || seen.has(m.id)) throw err(400, 'Bad menu id.');
    seen.add(m.id);
    return { id: m.id, name: line(m.name, 28) || 'My page' };
  });
}
const FONT_SIZES = ['small', 'standard', 'large', 'xlarge'];
const THEMES = ['night', 'polaris', 'eclipse', 'dusk', 'paper']; // keep in step with public/themes.js
// Appearance. A save that names only one of the two keeps the other as it was.
const cleanUi = (ui, prev = {}) => ({
  fontSize: FONT_SIZES.includes(ui?.fontSize) ? ui.fontSize : FONT_SIZES.includes(prev?.fontSize) ? prev.fontSize : 'standard',
  theme: THEMES.includes(ui?.theme) ? ui.theme : THEMES.includes(prev?.theme) ? prev.theme : 'night',
});
const BUILT_IN = ['dashboard', 'outreach', 'grades', 'calendar', 'docs'];
const cleanNav = (nav) => ({ hidden: BUILT_IN.filter((v) => (Array.isArray(nav?.hidden) ? nav.hidden : []).includes(v)) });

// What a teammate needs to get the same setup. No names, emails, sign-ins or student data.
function exportSetup() {
  const s = getSettings();
  const cfg = getConfig();
  const sf = cfg.panels?.salesforce || {};
  const org = sf.org && sf.org !== 'demo' ? sf.org : Object.keys(sf.orgs || {}).find((k) => k === 'work-org') || '';
  const shared = {};
  for (const k of [...TEXT_KEYS, 'subjects', 'gradeThreshold', 'activityAlertDays', 'gradedAlertDays', 'attendance', 'extraColumns', 'textRequestUrl', 'showTextIcon', 'emailClient']) if (sf[k] !== undefined) shared[k] = sf[k];
  return {
    constellationSetup: 1,
    exportedAt: new Date().toISOString(),
    org,
    orgProfile: org ? { ...(sf.teamProfile || {}), ...(sf.orgs?.[org] || {}) } : {},
    salesforce: shared,
    reports: s.reports || [],
    components: s.components || [],
    pages: s.pages || [],
    dashboards: s.dashboards || [],
    menus: s.menus || [],
    nav: s.nav || { hidden: [] },
  };
}

function importSetup(j) {
  if (!j || j.constellationSetup !== 1) throw err(400, 'That isn\'t a Constellation setup file.');
  const cur = getConfig();
  let overlay = getSettings().config || {};
  const body = { salesforce: { ...(j.salesforce && typeof j.salesforce === 'object' ? j.salesforce : {}) } };
  delete body.salesforce.org; delete body.salesforce.myName; delete body.salesforce.myEmail; delete body.salesforce.gmailAccount;
  overlay = merge(overlay, configOverlay(body, cur));
  const org = line(j.org, 80);
  if (org && ORG_RE.test(org) && org !== 'demo' && j.orgProfile && typeof j.orgProfile === 'object') {
    const p = j.orgProfile;
    const prof = { ...(p.reportId ? { report: p.reportId } : {}), linkField: p.linkField, ...(p.loginUrl ? { loginUrl: p.loginUrl } : {}) };
    for (const k of PROFILE_COLS) if (p[k] !== undefined) prof[k] = p[k];
    const clean = configOverlay({ salesforce: { org, ...prof } }, cur).panels.salesforce.orgs[org];
    // Kept under the sender's sign-in name, and as teamProfile: the fallback for whatever name your own sign-in has.
    overlay = merge(overlay, { panels: { salesforce: { orgs: { [org]: clean }, teamProfile: clean } } });
  }
  const reports = cleanReports(j.reports);
  const components = cleanComponents(j.components);
  const repKeys = new Set(reports.map((r) => `report:${r.key}`));
  const dashboards = cleanDashboards(j.dashboards).filter((d) => !d.source.startsWith('report:') || repKeys.has(d.source));
  const menus = cleanMenus(j.menus);
  saveSettings({ config: overlay, reports, components, pages: cleanPages(j.pages, components), dashboards: dashboards.filter((d) => !d.menu || menus.some((m) => m.id === d.menu)), menus, nav: cleanNav(j.nav) });
  return { org, reports: reports.length, components: components.length, pages: (j.pages || []).length };
}

export function settingsRouter() {
  const r = Router();

  r.get('/', (req, res) => {
    const s = getSettings();
    const cfg = getConfig();
    const sf = cfg.panels?.salesforce || {};
    const prof = sf.org === 'demo' ? {} : { ...(sf.teamProfile || {}), ...(sf.orgs?.[sf.org] || {}) };
    res.json({
      salesforce: {
        enabled: !!sf.enabled,
        org: sf.org || 'demo',
        orgs: Object.keys(sf.orgs || {}),
        loginUrl: prof.loginUrl || '',
        reportId: prof.reportId && REPORT_RE.test(prof.reportId) && !/^00OX+$/.test(prof.reportId) ? prof.reportId : '',
        linkField: prof.linkField || sf.linkField || 'WhatId',
        ...Object.fromEntries(PROFILE_COLS.map((k) => [k, prof[k] ?? sf[k] ?? ''])),
        extraColumns: Array.isArray(sf.extraColumns) ? sf.extraColumns : [],
        myName: sf.myName || '', myEmail: sf.myEmail || '', gmailAccount: sf.gmailAccount || '', emailClient: sf.emailClient || 'gmail',
        textRequestUrl: sf.textRequestUrl || '', showTextIcon: !!sf.showTextIcon,
        ...Object.fromEntries(TEXT_KEYS.map((k) => [k, sf[k] || ''])),
        subjects: Array.isArray(sf.subjects) ? sf.subjects : [],
        gradeThreshold: Number(sf.gradeThreshold ?? 70), activityAlertDays: Number(sf.activityAlertDays ?? 2), gradedAlertDays: Number(sf.gradedAlertDays ?? 7),
        attendance: { classDays: ['Mon', 'Tue', 'Wed', 'Thu'], classStart: '18:30', classEnd: '23:30', timezone: 'America/New_York', failAfter: 2, graceHours: 0, ...(sf.attendance || {}) },
      },
      calendar: { enabled: !!cfg.panels?.calendar?.enabled, calendarId: cfg.panels?.calendar?.calendarId || 'primary', demo: !!cfg.panels?.calendar?.demo },
      reports: s.reports || [],
      components: s.components || [],
      pages: s.pages || [],
      dashboards: s.dashboards || [],
      menus: s.menus || [],
      nav: cleanNav(s.nav),
      setup: s.setup || {},
      ui: cleanUi(s.ui),
    });
  });

  r.put('/config', (req, res) => {
    const overlay = merge(getSettings().config || {}, configOverlay(req.body || {}, getConfig()));
    saveSettings({ config: overlay });
    res.json({ ok: true });
  });

  r.put('/layout', (req, res) => {
    const b = req.body || {};
    const s = getSettings();
    const patch = {};
    if (b.reports !== undefined) patch.reports = cleanReports(b.reports);
    const components = b.components !== undefined ? cleanComponents(b.components) : s.components || [];
    if (b.components !== undefined) patch.components = components;
    if (b.pages !== undefined || b.components !== undefined) patch.pages = cleanPages(b.pages !== undefined ? b.pages : s.pages, components);
    if (b.menus !== undefined) patch.menus = cleanMenus(b.menus);
    if (b.dashboards !== undefined) patch.dashboards = cleanDashboards(b.dashboards);
    if (b.nav !== undefined) patch.nav = cleanNav(b.nav);
    if (b.ui !== undefined) patch.ui = cleanUi(b.ui, s.ui);
    if (b.setup !== undefined) patch.setup = { vonage: !!b.setup?.vonage, text: !!b.setup?.text, guided: !!b.setup?.guided };
    const next = saveSettings(patch);
    res.json({ ok: true, reports: next.reports || [], components: next.components || [], pages: next.pages || [], dashboards: next.dashboards || [], menus: next.menus || [], nav: cleanNav(next.nav), setup: next.setup || {}, ui: cleanUi(next.ui) });
  });

  r.get('/export', (req, res) => {
    res.set('Content-Disposition', 'attachment; filename="constellation-team-setup.json"');
    res.json(exportSetup());
  });
  r.post('/import', (req, res) => res.json({ ok: true, ...importSetup(req.body) }));

  return r;
}
