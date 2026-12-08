// Shared between studio.js (Data Components, pages) and setup.js (Settings).
// K = helpers handed over by app.js. state.st = the saved settings (/api/settings).
export const K = {};
export const state = { st: null };

export async function reloadSettings() {
  state.st = await K.api('/api/settings');
  return state.st;
}
// Saves reports / components / pages / rail and redraws the rail.
export async function saveLayout(patch) {
  const next = await K.api('/api/settings/layout', { method: 'PUT', body: patch });
  Object.assign(state.st, next);
  K.relayout(state.st);
  return state.st;
}
export const newId = () => Math.random().toString(36).slice(2, 10);

// Small form helpers. Labels sit above their field; hints are one short line.
export function field(label, input, hint) {
  const { h } = K;
  return h('label', { class: 'f' }, h('span', { class: 'f-l' }, label), input, hint ? h('span', { class: 'f-h muted small' }, hint) : null);
}
export function select(options, value, attrs = {}) {
  const { h } = K;
  const el = h('select', attrs, options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v, selected: String(v) === String(value ?? '') }, l);
  }));
  return el;
}
export const input = (value, attrs = {}) => { const el = K.h('input', { type: 'text', ...attrs }); el.value = value ?? ''; return el; };
export const area = (value, attrs = {}) => { const el = K.h('textarea', { rows: 4, ...attrs }); el.value = value ?? ''; return el; };
export function copyBtn(text, label = 'Copy') {
  const b = K.h('button', { type: 'button', class: 'mini' }, label);
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); K.toast('Copied', 'good', 1500); } catch { K.toast('Couldn\'t copy. Select the text and press Ctrl+C.', 'bad'); }
  });
  return b;
}
