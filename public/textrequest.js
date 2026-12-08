// Text Request's Chrome extension puts its own icon (a green paper airplane) next to phone numbers
// it finds on the page. The Text button uses that icon for you.
//
// We don't control the extension, so we find its icon by elimination: `mine` holds every element
// Constellation drew in a row. Anything else that shows up inside (or on top of) that row was put
// there by an extension. Nothing is sent anywhere by this file; it only works with what is on the page.
//
// How Text becomes one click (v0.8.2): the real extension only reacts to a real mouse click on its own
// icon. So while the pointer is on a Text button, the icon for that row is laid under the pointer,
// invisible. The click you make on "Text" is then a real click on the extension's icon. After the click
// we look for proof that something opened (a panel, a window, focus leaving); if nothing did, the caller
// shows the "Signed in to Text Request?" bubble.
// Pressing the icon from code is kept only as a fallback (keyboard, or the icon showed up late).

const SMALL = 96;
const SKIP = /^(style|script|title|desc|defs|template|link|meta|noscript|br)$/i;
const OURS = '.shell, dialog, #toasts, script, link, style, .tr-bubble';
const TR = /text[\s._-]?request|gimeeobdkmpbhobaoeoknmhknnfpfopp/i; // the extension's name or store ID

function shown(el) {
  const r = el.getBoundingClientRect?.();
  if (!r || r.width <= 0 || r.height <= 0 || r.width > SMALL * 3 || r.height > SMALL) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}
function withShadow(el, out) {
  out.push(el);
  if (el.shadowRoot) for (const c of el.shadowRoot.querySelectorAll('*')) withShadow(c, out);
}
const up = (n) => n.parentElement || n.getRootNode?.()?.host || null;

// Things at the top level of the page that Constellation didn't put there (extension panels, frames).
function foreignTops() {
  return [...document.documentElement.children, ...document.body.children]
    .filter((el) => el !== document.head && el !== document.body && !el.matches(OURS));
}
function inForeignTop(el) {
  let n = el;
  while (n) {
    const p = up(n);
    if (!p || p === document.body || p === document.documentElement) break;
    n = p;
  }
  return !!n && n !== document.body && n !== document.head && n !== document.documentElement && !n.matches(OURS);
}

// Elements in or over `row` that Constellation didn't draw.
export function foreignIn(row, mine) {
  const out = [];
  for (const el of row.querySelectorAll('*')) {
    if (mine.has(el)) { if (el.shadowRoot) for (const c of el.shadowRoot.querySelectorAll('*')) withShadow(c, out); continue; }
    withShadow(el, out);
  }
  // Some extensions float their icon above the page instead of inside the row.
  const rr = row.getBoundingClientRect();
  for (const top of foreignTops()) {
    const all = [];
    withShadow(top, all);
    for (const el of top.querySelectorAll('*')) withShadow(el, all);
    for (const el of all) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (r.width > 0 && cx >= rr.left && cx <= rr.right && cy >= rr.top && cy <= rr.bottom) out.push(el);
    }
  }
  return out;
}

// The innermost visible piece of the icon: a click there bubbles up through every wrapper,
// so it reaches the extension's handler wherever it is attached. When two extensions add icons
// (say a dialer and Text Request), the one that names Text Request wins.
function target(list, includeHidden) {
  const use = list.filter((el) => !SKIP.test(el.localName));
  const set = new Set(use);
  const ok = use.filter((el) => includeHidden || shown(el));
  const leaves = ok.filter((el) => ![...el.children].some((c) => set.has(c) && (includeHidden || shown(c))));
  const named = (el) => {
    for (let n = el; n && set.has(n); n = up(n)) for (const a of n.attributes) if (TR.test(a.value) || TR.test(a.name)) return true;
    return false;
  };
  const rank = (el) => (named(el) ? 0 : 2) + (/^(img|svg|path|use|i|button|a)$/i.test(el.localName) ? 0 : 1);
  return leaves.sort((a, b) => rank(a) - rank(b))[0] || ok[0] || null;
}

function fire(el, types, extra = {}) {
  const r = el.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, ...extra };
  for (const t of types) el.dispatchEvent(t.startsWith('pointer') ? new PointerEvent(t, o) : new MouseEvent(t, o));
}
const press = (el) => fire(el, ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
const hover = (el) => {
  fire(el, ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove']);
  if (el.parentElement) fire(el.parentElement, ['mouseover']);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// What this page's own safety rules (its Content-Security-Policy) have refused since it loaded. If the
// extension shows up here, that is why nothing opens. "Copy details" lists them.
const refused = [];
document.addEventListener('securitypolicyviolation', (e) => {
  if (refused.length < 40) refused.push(`${e.effectiveDirective || e.violatedDirective} refused ${mask(e.blockedURI || 'inline', 120)}${e.sourceFile ? `, asked by ${mask(e.sourceFile, 100)}` : ''}`);
});

// The icon is usually there already; if not, hover the number first (some versions show it on hover).
async function findIcon(row, mine, hidden, waitMs) {
  const phone = row.querySelector('.sf-phone');
  const t0 = Date.now();
  let hovered = false;
  for (;;) {
    const el = target(foreignIn(row, mine), hidden);
    if (el) return el;
    if (!hovered && phone) { hover(phone); hovered = true; }
    if (Date.now() - t0 > waitMs) return null;
    await wait(100);
  }
}

// ── did anything open? ───────────────────────────────────────────────
// A picture of what extensions are showing right now: how much of the window they cover, how many
// large top-level pieces they have, and how many large things they put in this row.
function picture(row, mine) {
  const pts = [];
  const cols = 12, rows = 9;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) pts.push(inForeignTop(document.elementFromPoint((i + 0.5) * innerWidth / cols, (j + 0.5) * innerHeight / rows)) ? 1 : 0);
  }
  const big = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width >= 150 && r.height >= 90; };
  const inRow = row ? foreignIn(row, mine).filter((el) => !inForeignTop(el)) : [];
  return { pts, bigTops: foreignTops().filter(big).length, bigInRow: inRow.filter(big).length, w: innerWidth, focus: document.hasFocus(), inExt: inForeignTop(document.activeElement) };
}
// Resolves with the list of signs seen within `ms` (empty = nothing visibly happened).
function watchEffect(row, mine, ms, before = picture(row, mine)) {
  return new Promise((resolve) => {
    const seen = new Set();
    const left = () => { if (before.focus) seen.add('focus left the page'); };
    const hid = () => { if (document.hidden) seen.add('another tab or window came to the front'); };
    window.addEventListener('blur', left);
    document.addEventListener('visibilitychange', hid);
    const t0 = performance.now();
    (function tick() {
      const now = picture(row, mine);
      if (now.pts.reduce((n, v, i) => n + (v && !before.pts[i] ? 1 : 0), 0) >= 2) seen.add('a panel appeared over the page');
      if (now.bigTops > before.bigTops) seen.add('a panel appeared on the page');
      if (now.bigInRow > before.bigInRow) seen.add('a box opened next to the number');
      if (Math.abs(now.w - before.w) >= 100) seen.add('a side panel opened');
      if (!now.focus) left();
      if (now.inExt && !before.inExt) seen.add('the cursor moved into the extension');
      if (seen.size || performance.now() - t0 > ms) {
        window.removeEventListener('blur', left);
        document.removeEventListener('visibilitychange', hid);
        return resolve([...seen]);
      }
      setTimeout(tick, 120);
    })();
  });
}

// ── one real click ───────────────────────────────────────────────────
// Watches `root` for the pointer reaching a Text button (.sf-text inside a .sf-row). While it is there, the
// extension's icon for that row sits under the pointer, invisible, and follows it. Returns a stop function.
//   getMine()  the current set of elements Constellation drew
//   isOn()     false switches this off (for example when Text opens a web page instead)
//   onDown(btn)          the mouse button went down on the icon: a good moment to copy the message
//   onClick(btn, opened) the click happened; `opened` resolves with the signs seen (empty = nothing opened)
export function armText(root, getMine, { isOn = () => true, onDown = null, onClick = null, waitMs = 4000 } = {}) {
  let cur = null;
  let quiet = { btn: null, until: 0 }; // right after a click, leave that button alone (double-click habit)
  const inside = (r, e, pad = 2) => e.clientX >= r.left - pad && e.clientX <= r.right + pad && e.clientY >= r.top - pad && e.clientY <= r.bottom + pad;
  const onIt = (e) => !!cur && (e.target === cur.el || e.composedPath().includes(cur.el));
  function disarm() {
    if (!cur) return;
    const c = cur;
    cur = null;
    for (const [t, f] of wins) window.removeEventListener(t, f, true);
    window.removeEventListener('blur', disarm);
    c.btn.classList.remove('armed');
    for (const f of c.undo.reverse()) { try { f(); } catch { /* the extension removed it */ } }
  }
  function follow(x, y) {
    if (!cur) return;
    cur.el.style.setProperty('left', `${x - cur.w / 2 - cur.left}px`, 'important');
    cur.el.style.setProperty('top', `${y - cur.h / 2 - cur.top}px`, 'important');
  }
  function arm(btn) {
    if (cur?.btn === btn) return true;
    disarm();
    if (!isOn() || btn.disabled || (quiet.btn === btn && Date.now() < quiet.until)) return false;
    const row = btn.closest('.sf-row');
    const icon = row && target(foreignIn(row, getMine()), false);
    if (!icon) return false;
    const el = icon.ownerSVGElement || icon;
    const undo = [];
    // Saved and restored through node.style: this page's safety rules refuse setAttribute('style', …).
    const keep = (node) => { const had = node.hasAttribute('style'); const old = node.style.cssText; undo.push(() => { node.style.cssText = old; if (!had) node.removeAttribute('style'); }); };
    keep(el);
    for (const [k, v] of [['position', 'fixed'], ['left', '0px'], ['top', '0px'], ['right', 'auto'], ['bottom', 'auto'], ['margin', '0'], ['float', 'none'],
      ['z-index', '2147483646'], ['display', el.localName === 'svg' ? 'block' : 'inline-block'], ['visibility', 'visible'], ['opacity', '0'], ['pointer-events', 'auto'],
      ['transform', 'none'], ['cursor', 'pointer']]) el.style.setProperty(k, v, 'important');
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) { for (const f of undo.reverse()) f(); return false; }
    // Bigger under the pointer, so a slightly shaky hand still lands in the middle of it.
    const scale = Math.min(3, Math.max(1, 34 / Math.max(r.height, r.width)));
    if (scale > 1) el.style.setProperty('transform', `scale(${scale.toFixed(2)})`, 'important');
    cur = { btn, el, row, undo, left: r.left, top: r.top, w: r.width, h: r.height, before: null };
    btn.classList.add('armed');
    for (const [t, f] of wins) window.addEventListener(t, f, true);
    window.addEventListener('blur', disarm);
    return true;
  }
  const wins = [
    ['pointermove', (e) => { if (!cur || !e.isTrusted) return; if (!cur.el.isConnected || !cur.btn.isConnected) return disarm(); if (inside(cur.btn.getBoundingClientRect(), e)) follow(e.clientX, e.clientY); else disarm(); }],
    ['pointerdown', (e) => { if (!cur || !e.isTrusted) return; if (!onIt(e)) return disarm(); cur.before = picture(cur.row, getMine()); onDown?.(cur.btn); }],
    ['click', (e) => {
      if (!cur || !e.isTrusted || !onIt(e)) return;
      const c = cur;
      quiet = { btn: c.btn, until: Date.now() + 1500 };
      const opened = watchEffect(c.row, getMine(), waitMs, c.before || picture(c.row, getMine()));
      setTimeout(() => { if (cur === c) disarm(); onClick?.(c.btn, opened); }, 0); // after the extension's own handlers
    }],
    ['scroll', () => disarm()],
    ['wheel', () => disarm()],
  ];
  const over = (e) => {
    if (!e.isTrusted || e.pointerType === 'touch') return;
    const btn = e.target.closest?.('.sf-text');
    if (btn && root.contains(btn) && arm(btn)) follow(e.clientX, e.clientY);
  };
  root.addEventListener('pointerover', over);
  root.addEventListener('pointermove', over);
  return () => { disarm(); root.removeEventListener('pointerover', over); root.removeEventListener('pointermove', over); };
}

// Fallback for when the click reached the Text button itself (keyboard, or the icon wasn't there yet):
// find the icon, press it from code and look for proof that something opened. Resolves with
//   found   an extension icon was found for this number
//   opened  Text Request opened (as far as the page can tell);  signs  what was seen
//   refused what this page's safety rules blocked meanwhile (normally nothing)
export async function openTextRequest(row, mine, { waitMs = 1500 } = {}) {
  const out = { found: false, opened: false, signs: [], icon: null, refused: [] };
  const refusedBefore = refused.length;
  const done = () => { out.refused = refused.slice(refusedBefore); return out; };
  if (!row) return done();
  row.scrollIntoView({ block: 'nearest' });
  const icon = await findIcon(row, mine, false, waitMs);
  if (!icon) return done();
  out.found = true;
  out.icon = icon;
  const watching = watchEffect(row, mine, 1500);
  press(icon);
  out.signs = await watching;
  out.opened = out.signs.length > 0;
  return done();
}
// True when an extension icon is next to the number in `row` right now.
export const hasIcon = (row, mine) => !!(row && target(foreignIn(row, mine), false));

// Keeps the extension's own icons out of sight, so Text is the only button (the default; Settings can show
// them again). An icon stays on the page and keeps its size, because the Text button still uses it: it is
// only made see-through and taken out of the line of text. If the extension wrapped the phone number
// itself, the number stays and only the pieces inside the wrapper that hold no text are hidden.
export function hideForeign(root, mine) {
  const out = (el) => { for (const [k, v] of [['position', 'absolute'], ['opacity', '0'], ['pointer-events', 'none']]) el.style.setProperty(k, v, 'important'); };
  const hide = () => {
    for (const row of root.querySelectorAll('.sf-row')) {
      for (const el of row.querySelectorAll('*')) {
        if (mine.has(el) || !mine.has(el.parentElement) || !el.style || el.style.position === 'fixed') continue;
        if (el.textContent.trim()) { for (const c of el.querySelectorAll('*')) if (!c.textContent.trim() && !c.closest('svg svg, svg > *')) out(c.closest('svg') || c); } else out(el);
      }
    }
  };
  const mo = new MutationObserver(hide);
  mo.observe(root, { childList: true, subtree: true });
  hide();
  return () => mo.disconnect();
}

// ── details for support ──────────────────────────────────────────────
// A plain-text description of what extensions added around `row`: tags, classes, sizes. No names, and
// every run of 3 or more digits is replaced with #. Made only when "Copy details" is clicked; it goes
// to the clipboard and nowhere else.
const mask = (s, n = 140) => { const t = String(s ?? '').replace(/\d{3,}/g, '#').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
function tagOf(el) {
  const cls = (el.getAttribute?.('class') || '').trim();
  return `${el.localName}${el.id ? `#${mask(el.id, 40)}` : ''}${cls ? `.${mask(cls, 80).split(' ').join('.')}` : ''}`;
}
function line(el) {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const attrs = [...el.attributes].filter((a) => !/^(class|id)$/.test(a.name)).map((a) => `${a.name}="${mask(a.value, 90)}"`).join(' ');
  const root = el.getRootNode();
  const bits = [`${Math.round(r.width)}x${Math.round(r.height)}`, cs.display, cs.position];
  if (cs.visibility !== 'visible') bits.push(`visibility ${cs.visibility}`);
  if (cs.opacity !== '1') bits.push(`opacity ${cs.opacity}`);
  if (cs.pointerEvents !== 'auto') bits.push(`pointer-events ${cs.pointerEvents}`);
  if (el.shadowRoot) bits.push(`open shadow root with ${el.shadowRoot.querySelectorAll('*').length} elements`);
  else if (el.localName.includes('-') || (!el.childNodes.length && r.width > 0 && !/^(img|svg|path|use|i|input|iframe|canvas|br|hr|circle|rect|g|polygon|line)$/.test(el.localName))) bits.push('no visible children, maybe a closed shadow root');
  if (el.localName === 'iframe') bits.push('FRAME, clicks from code cannot reach inside');
  if (root !== document && root.host) bits.push(`inside the shadow root of ${tagOf(root.host)}`);
  return `${tagOf(el)}  [${bits.join(', ')}]${attrs ? `  ${attrs}` : ''}`;
}
export function describe(row, mine, result, version = '') {
  const L = [];
  const mm = (q) => window.matchMedia(`(display-mode: ${q})`).matches;
  L.push(`Constellation ${version} · Text Request details`.replace(/\s+/g, ' '));
  L.push(`Browser: ${navigator.userAgent}`);
  L.push(`Window: ${mm('standalone') ? 'app window' : mm('browser') ? 'normal browser tab' : 'other'}, ${innerWidth}x${innerHeight}`);
  if (result) L.push(`Test: ${result.how}; icon ${result.found ? 'found' : 'NOT found'}; opened: ${result.opened ? 'yes' : 'no'}; signs: ${result.signs.join(', ') || 'none'}`);
  else L.push('Test: not run yet');
  const no = [...new Set(refused)];
  L.push('', `Refused by Constellation's safety rules since this page loaded (${no.length}):`);
  no.slice(0, 20).forEach((t, i) => L.push(`${i + 1}. ${t}`));
  const inRow = row ? foreignIn(row, mine).filter((el) => !SKIP.test(el.localName)) : [];
  L.push('', `Added by extensions in the test row (${inRow.length}):`);
  inRow.slice(0, 30).forEach((el, i) => L.push(`${i + 1}. ${line(el)}`));
  inRow.filter((el) => el.parentElement && mine.has(el.parentElement)).slice(0, 3).forEach((el, i) => L.push(`HTML ${i + 1}: ${mask(el.outerHTML, 1200)}`));
  const tops = foreignTops();
  L.push('', `Added by extensions at the top of the page (${tops.length}):`);
  tops.slice(0, 15).forEach((el, i) => {
    L.push(`${i + 1}. ${line(el)}`);
    const inner = el.shadowRoot ? [...el.shadowRoot.querySelectorAll('iframe, [class], [id]')].slice(0, 6) : [...el.querySelectorAll('iframe')].slice(0, 4);
    inner.forEach((c) => L.push(`   - ${line(c)}`));
  });
  return L.join('\n');
}
