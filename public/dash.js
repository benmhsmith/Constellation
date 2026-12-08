// Dashboards. The Dashboard view shows them as tabs. Each dashboard reads ONE report:
// up to six visualizations on top (click a slice or a bar to filter) and a list underneath.
// Nothing here acts on a student: no call, text, email or log buttons. Outreach has those.
// "Edit dashboard" on the dashboard itself opens the editor right here (no separate menu).
import { K, state, saveLayout, newId, field, select, input } from '/kit.js';
import { dataset, groupRows, sources, clearData } from '/studio.js';

const MAX_VIZ = 6;
const MAX_ROWS = 500;
const KINDS = [['pie', 'Pie chart'], ['bars', 'Histogram'], ['tile', 'Number']];
const open = new Map(); // menu id ('' = Dashboard) → the dashboard tab that is open there
let editing = null; // the dashboard being edited (the view shows its editor instead)
const lsKey = (mid) => `constellation:dash:${mid}`;
const recall = (mid) => { if (!open.has(mid)) { try { open.set(mid, localStorage.getItem(lsKey(mid))); } catch { open.set(mid, null); } } return open.get(mid); };
const remember = (mid, id) => { open.set(mid, id); try { localStorage.setItem(lsKey(mid), id || ''); } catch { /* fine */ } };

const dashSources = () => sources().filter((s) => s.id !== 'calendar');
const vizTitle = (v, cols) => {
  const col = cols.find((c) => c.key === v.field);
  return v.name || (v.kind === 'tile' ? (col ? (/^average/i.test(col.label) ? col.label : `Average ${col.label}`) : 'Rows') : col?.label || 'Chart');
};
async function refreshSource(source) {
  clearData();
  if (source === 'roster' || source === 'courses') await K.api('/api/salesforce/roster?force=1').catch(() => {});
  else {
    const rep = (state.st.reports || []).find((r) => `report:${r.key}` === source);
    if (rep) await K.api(`/api/salesforce/dataset?report=${encodeURIComponent(rep.reportId)}&force=1`).catch(() => {});
  }
}

// ── the Dashboard view ───────────────────────────────────────────
// menu: null for the built-in Dashboard page, or { id, name } for one of your own menu items ("+ Add").
export async function dashboardView(el, menu = null) {
  const { h } = K;
  const mid = menu?.id || '';
  const everything = state.st?.dashboards || [];
  const all = everything.filter((d) => (d.menu || '') === mid);
  let current = recall(mid);
  const redraw = () => { el.replaceChildren(); return dashboardView(el, menu); };
  // Your own menu items can be renamed or removed from their own page.
  const menuTools = () => {
    if (!menu) return [];
    const rename = h('button', { type: 'button', class: 'link' }, 'Rename');
    rename.addEventListener('click', async () => {
      const name = (prompt('Name for this menu item:', menu.name) || '').trim();
      if (!name || name === menu.name) return;
      try { await saveLayout({ menus: state.st.menus.map((m) => (m.id === mid ? { ...m, name } : m)) }); location.reload(); } catch (e) { K.toast(e.message, 'bad', 8000); }
    });
    const remove = h('button', { type: 'button', class: 'link' }, 'Remove');
    remove.addEventListener('click', async () => {
      if (!confirm(`Remove "${menu.name}" from the menu? Its charts and list go with it. The Salesforce report is not touched.`)) return;
      try { await saveLayout({ menus: state.st.menus.filter((m) => m.id !== mid), dashboards: everything.filter((d) => (d.menu || '') !== mid) }); location.hash = '#dashboard'; } catch (e) { K.toast(e.message, 'bad', 8000); }
    });
    return [rename, remove];
  };
  const addNew = async () => {
    const srcs = dashSources();
    if (!srcs.length) { K.toast('Connect Salesforce first: Settings, Salesforce sign-in.', 'bad', 7000); return; }
    const d = { id: newId(), name: all.length ? `${menu ? menu.name : 'Dashboard'} ${all.length + 1}` : menu ? menu.name : 'My dashboard', menu: mid, source: srcs[0].id, viz: [], columns: [] };
    try { await saveLayout({ dashboards: [...everything, d] }); remember(mid, d.id); editing = d.id; redraw(); } catch (e) { K.toast(e.message, 'bad', 8000); }
  };
  if (!all.length) {
    const go = h('button', { type: 'button', class: 'primary big' }, menu ? 'Add a report' : 'Add a dashboard');
    go.addEventListener('click', addNew);
    el.append(h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, menu ? menu.name : 'Dashboard')), h('div', { class: 'seg' }, menuTools())),
      h('div', { class: 'box dash-empty' }, h('p', { class: 'dash-empty-t' }, menu ? `${menu.name} is empty.` : 'Your dashboard is empty.'),
        h('p', { class: 'muted' }, menu ? 'Add a Salesforce report to show here: up to six charts on top and a list underneath.' : 'A dashboard shows one Salesforce report: up to six charts on top and a list underneath.'), go));
    return;
  }
  if (editing && all.some((d) => d.id === editing)) return editor(el, editing, redraw, (id) => remember(mid, id));
  if (!all.some((d) => d.id === current)) current = all[0].id;
  const d = all.find((x) => x.id === current);
  const tabs = h('div', { class: 'seg dash-tabs', role: 'group', 'aria-label': 'Dashboards' }, all.map((x) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(x.id === current) }, x.name);
    b.addEventListener('click', () => { remember(mid, x.id); redraw(); });
    return b;
  }));
  const refresh = h('button', { type: 'button', class: 'link' }, 'Refresh data');
  refresh.addEventListener('click', async () => { refresh.disabled = true; await refreshSource(d.source); redraw(); });
  const edit = h('button', { type: 'button' }, 'Edit dashboard');
  edit.addEventListener('click', () => { editing = d.id; redraw(); });
  const plus = h('button', { type: 'button', class: 'link' }, menu ? '+ Another report' : '+ New dashboard');
  plus.addEventListener('click', addNew);
  el.append(h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, menu ? menu.name : all.length > 1 ? 'Dashboard' : d.name)), h('div', { class: 'seg' }, menuTools(), refresh, everything.length < 12 ? plus : null, edit)));
  if (all.length > 1) el.append(tabs);

  let data;
  try { data = await dataset(d.source); } catch (e) {
    el.append(h('div', { class: 'box' }, h('p', { class: 'error' }, `Couldn't load this dashboard's report: ${e.message}`), h('p', { class: 'muted' }, 'Click Edit dashboard to pick another report, or check your Salesforce sign-in in Settings.')));
    return;
  }
  const cols = data.columns;
  const rows = data.rows;
  const picks = new Map(); // viz id → { key, label, title, items:Set }
  const cards = [];
  const listBox = h('section', { class: 'box scroll-x dash-list' });
  let sort = { key: '', dir: 1 };

  function drawList() {
    let shown = rows;
    for (const p of picks.values()) shown = shown.filter((r) => p.items.has(r));
    const show = (d.columns.length ? d.columns : cols.slice(0, 6).map((c) => c.key)).map((k) => cols.find((c) => c.key === k)).filter(Boolean);
    if (sort.key) {
      const val = (r) => { const c = r[sort.key]; return c?.v == null || c.v === '' ? null : c.v; };
      shown = [...shown].sort((a, b) => {
        const x = val(a), y = val(b);
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // blanks last
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
      });
    }
    const chips = [...picks.entries()].map(([id, p]) => {
      const x = h('button', { type: 'button', class: 'dash-chip', title: 'Remove this filter' }, `${p.title}: ${p.label}`, h('span', { 'aria-hidden': 'true' }, ' ×'));
      x.addEventListener('click', () => { picks.delete(id); cards.forEach((c) => c.redraw()); drawList(); });
      return x;
    });
    const clear = picks.size > 1 ? h('button', { type: 'button', class: 'link' }, 'Show everyone') : null;
    if (clear) clear.addEventListener('click', () => { picks.clear(); cards.forEach((c) => c.redraw()); drawList(); });
    const hint = !picks.size && cards.length ? h('span', { class: 'muted small' }, 'Click a slice or a bar above to filter this list.') : null;
    listBox.replaceChildren(...[
      h('div', { class: 'dash-list-head' }, h('h2', { class: 'label' }, picks.size ? `LIST · ${shown.length} OF ${rows.length}` : `LIST · ${rows.length}`), chips, clear, hint),
      !show.length ? h('p', { class: 'muted' }, 'No list columns picked yet. Click Edit dashboard to choose them.')
        : shown.length ? h('table', { class: 't' },
          h('thead', {}, h('tr', {}, show.map((c) => {
            const on = sort.key === c.key;
            const b = h('button', { type: 'button', class: 'th-sort', 'aria-label': `Sort by ${c.label}` }, c.label.toUpperCase(), on ? (sort.dir > 0 ? ' ↑' : ' ↓') : '');
            b.addEventListener('click', () => { sort = on ? (sort.dir > 0 ? { key: c.key, dir: -1 } : { key: '', dir: 1 }) : { key: c.key, dir: 1 }; drawList(); });
            return h('th', { 'aria-sort': on ? (sort.dir > 0 ? 'ascending' : 'descending') : null }, b);
          }))),
          h('tbody', {}, shown.slice(0, MAX_ROWS).map((r) => h('tr', {}, show.map((c) => h('td', { class: c.kind === 'text' ? '' : 'mono small' }, r[c.key]?.l || '—'))))))
          : h('p', { class: 'muted' }, 'No rows match these filters.'),
      shown.length > MAX_ROWS ? h('p', { class: 'muted small' }, `Showing the first ${MAX_ROWS} of ${shown.length}.`) : null].filter(Boolean));
  }

  const grid = h('div', { class: 'dash-grid' });
  for (const v of d.viz.slice(0, MAX_VIZ)) {
    const col = cols.find((c) => c.key === v.field);
    const title = vizTitle(v, cols);
    if (v.kind === 'tile') {
      const nums = col ? rows.map((r) => r[col.key]?.v).filter((n) => typeof n === 'number') : [];
      const value = !col ? String(rows.length) : nums.length ? `${(Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10).toFixed(1)}${/%/.test(col.label) ? '%' : ''}` : '—';
      grid.append(h('div', { class: 'dash-item tile' }, h('div', { class: 'kpi' }, h('div', { class: 'mono kpi-v' }, value), h('div', { class: 'label' }, title.toUpperCase()))));
      continue;
    }
    if (!col) {
      grid.append(h('div', { class: 'dash-item' }, h('section', { class: 'box' }, h('h2', { class: 'label' }, title.toUpperCase()), h('p', { class: 'muted small' }, 'The column this chart used is not in the report any more. Click Edit dashboard to pick another.'))));
      continue;
    }
    const buckets = groupRows(rows, col);
    const card = K.chartCard(title.toUpperCase(), '', buckets, () => ({
      center: String(rows.length), centerLabel: 'ROWS', picked: picks.get(v.id)?.key ?? null, ariaName: title, hideEmptyInPie: true,
      onPick: (key) => {
        const b = buckets.find((x) => x.key === key);
        if (b) picks.set(v.id, { key, label: b.label, title, items: new Set(b.items) }); else picks.delete(v.id);
        card.redraw();
        drawList();
      },
    }), v.kind);
    cards.push(card);
    grid.append(h('div', { class: 'dash-item' }, card.el));
  }
  if (d.viz.length) el.append(grid);
  else el.append(h('div', { class: 'box' }, h('p', { class: 'muted' }, 'No charts on this dashboard yet. Click Edit dashboard to add up to six.')));
  el.append(listBox);
  drawList();
  el.append(h('p', { class: 'muted small' }, `From ${data.name}. This page only shows data. Calls, texts and logs are in Outreach.`));
}

// ── the editor (opened by "Edit dashboard") ──────────────────────
async function editor(el, id, back, setCurrent) {
  const { h, toast } = K;
  const st = state.st;
  const all = st.dashboards || [];
  const srcs = dashSources();
  const redraw = () => { el.replaceChildren(); return editor(el, id, back, setCurrent); };
  const leave = () => { editing = null; setCurrent(id); back(); };
  const save = (list) => saveLayout({ dashboards: list });
  const draft = structuredClone(all.find((d) => d.id === id));
  let data = null, loadErr = '';
  try { data = await dataset(draft.source); } catch (e) { loadErr = e.message; }
  const cols = data?.columns || [];
  const numeric = cols.filter((c) => c.kind === 'number');
  if (!draft.viz.length && !draft.columns.length && cols.length) draft.columns = cols.slice(0, 6).map((c) => c.key);

  // 1 · name and report (one report per dashboard)
  const name = input(draft.name, { maxlength: 40 });
  name.addEventListener('input', () => { draft.name = name.value; });
  const src = select([...srcs.map((s) => [s.id, s.name]), ['+', 'A different Salesforce report…']], draft.source);
  const useSource = async (source) => {
    // A different report has different columns: its charts and list start again.
    try { await save(all.map((d) => (d.id === id ? { ...draft, source, viz: [], columns: [] } : d))); redraw(); } catch (e) { toast(e.message, 'bad', 8000); }
  };
  const repName = input('', { maxlength: 60, placeholder: 'A name, for example Dashboard report' });
  const repLink = input('', { placeholder: 'Paste the report address from Salesforce', inputmode: 'url' });
  const repAdd = h('button', { type: 'button', class: 'primary' }, 'Add this report');
  const repBox = h('div', { class: 'add-form', hidden: true }, h('div', { class: 'f-row' }, field('Report name', repName), field('Report address', repLink, 'Open the report in Salesforce and copy the whole address bar.')), h('div', { class: 'dc-actions' }, repAdd));
  repAdd.addEventListener('click', async () => {
    repAdd.disabled = true;
    const key = newId();
    try {
      await saveLayout({ reports: [...(st.reports || []), { key, name: repName.value.trim() || 'Report', reportId: repLink.value }] });
      clearData();
      await useSource(`report:${key}`);
    } catch (e) { toast(e.message, 'bad', 9000); repAdd.disabled = false; }
  });
  src.addEventListener('change', () => { if (src.value === '+') { repBox.hidden = false; repLink.focus(); } else useSource(src.value); });

  // 2 · charts
  const vizBox = h('div', { class: 'stack-s' });
  const colOpts = (kind) => (kind === 'tile' ? [['', 'Count the rows'], ...numeric.map((c) => [c.key, /^average/i.test(c.label) ? c.label : `Average of ${c.label}`])] : cols.map((c) => [c.key, c.label]));
  const addViz = h('button', { type: 'button' }, '+ Add a chart');
  function drawViz() {
    vizBox.replaceChildren(...draft.viz.map((v, i) => {
      const opts = colOpts(v.kind);
      const kind = select(KINDS, v.kind, { 'aria-label': 'Kind of chart' });
      const col = select(opts, opts.some((o) => o[0] === v.field) ? v.field : opts[0]?.[0] || '', { 'aria-label': 'Column' });
      v.field = col.value;
      const title = input(v.name, { maxlength: 60, placeholder: 'Title (optional)', 'aria-label': 'Title' });
      kind.addEventListener('change', () => { v.kind = kind.value; drawViz(); });
      col.addEventListener('change', () => { v.field = col.value; });
      title.addEventListener('input', () => { v.name = title.value; });
      const btn = (label, tip, fn, off) => { const b = h('button', { type: 'button', class: 'link', title: tip, 'aria-label': tip, disabled: off }, label); b.addEventListener('click', fn); return b; };
      const move = (to) => { const [x] = draft.viz.splice(i, 1); draft.viz.splice(to, 0, x); drawViz(); };
      return h('div', { class: 'dash-viz-row' }, h('span', { class: 'set-n mono' }, String(i + 1)), kind, col, title,
        h('span', { class: 'dc-row-actions' }, btn('↑', 'Move up', () => move(i - 1), i === 0), btn('↓', 'Move down', () => move(i + 1), i === draft.viz.length - 1), btn('remove', 'Remove this chart', () => { draft.viz.splice(i, 1); drawViz(); })));
    }), draft.viz.length ? '' : h('p', { class: 'muted small' }, 'No charts yet.'));
    addViz.disabled = draft.viz.length >= MAX_VIZ || !cols.length;
    addViz.textContent = draft.viz.length >= MAX_VIZ ? 'Six charts is the most' : '+ Add a chart';
  }
  addViz.addEventListener('click', () => {
    const used = new Set(draft.viz.map((v) => v.field));
    const next = cols.find((c) => !used.has(c.key) && c.kind !== 'text') || cols.find((c) => !used.has(c.key)) || cols[0];
    draft.viz.push({ id: newId(), kind: draft.viz.length % 2 ? 'bars' : 'pie', field: next?.key || '', name: '' });
    drawViz();
  });
  drawViz();

  // 3 · list columns
  const picked = new Set(draft.columns);
  const checks = h('div', { class: 'dc-checks' }, cols.map((c) => {
    const cb = h('input', { type: 'checkbox', checked: picked.has(c.key) });
    cb.addEventListener('change', () => { if (cb.checked) picked.add(c.key); else picked.delete(c.key); });
    return h('label', { class: 'f-check' }, cb, c.label);
  }));

  const saveBtn = h('button', { type: 'button', class: 'primary big' }, 'Save dashboard');
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    draft.columns = cols.map((c) => c.key).filter((k) => picked.has(k));
    try { await save(all.map((d) => (d.id === id ? draft : d))); toast('Dashboard saved', 'good', 2500); leave(); } catch (e) { toast(e.message, 'bad', 8000); saveBtn.disabled = false; }
  });
  const cancel = h('button', { type: 'button' }, 'Cancel');
  cancel.addEventListener('click', leave);
  const del = h('button', { type: 'button', class: 'link' }, 'Delete this dashboard');
  del.addEventListener('click', async () => {
    if (!confirm(`Delete the dashboard "${draft.name}"? The report itself is not touched.`)) return;
    try { await save(all.filter((d) => d.id !== id)); editing = null; setCurrent(null); back(); } catch (e) { toast(e.message, 'bad', 8000); }
  });

  el.append(h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, 'Edit dashboard'))),
    h('section', { class: 'box dash-edit' },
      h('h2', { class: 'label' }, '1 · NAME AND REPORT'),
      h('div', { class: 'f-row' }, field('Dashboard name', name), field('Report', src, 'One report per dashboard.')),
      repBox,
      loadErr ? h('p', { class: 'error' }, `Couldn't read this report: ${loadErr}`) : null,
      h('h2', { class: 'label dash-step' }, `2 · CHARTS (UP TO ${MAX_VIZ})`),
      h('p', { class: 'muted small' }, 'Clicking a slice or a bar on the dashboard filters the list underneath.'),
      vizBox, h('div', { class: 'dc-actions' }, addViz),
      h('h2', { class: 'label dash-step' }, '3 · LIST COLUMNS'),
      cols.length ? checks : h('p', { class: 'muted small' }, 'The report\'s columns appear here once it can be read.'),
      h('div', { class: 'dc-actions dash-save' }, saveBtn, cancel, del)));
}
