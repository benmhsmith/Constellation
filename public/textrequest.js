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
//
// The extension shows its icon only while the mouse is on or near a phone number (v0.11). So the Text
// button carries the student's number itself, see-through, right on top of the button (.sf-text-n): the
// pointer resting on Text is a pointer resting on a phone number, the extension brings out its icon, and
// armText() keeps looking for it for as long as the pointer stays there.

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
// The top-level piece `el` belongs to, when Constellation didn't put it there. Otherwise null.
function topOf(el) {
  let n = el;
  while (n) {
    const p = up(n);
    if (!p || p === document.body || p === document.documentElement) break;
    n = p;
  }
  return n && n !== document.body && n !== document.head && n !== document.documentElement && !n.matches(OURS) ? n : null;
}
const inForeignTop = (el) => !!topOf(el);

// Elements in or over `row` that Constellation didn't draw. `pad` widens the area sideways for things that
// float above the page: an icon the extension puts beside a number at the very end of a row hangs over the
// edge. Never up or down: an icon floating over the next row belongs to the next student.
export function foreignIn(row, mine, pad = 0) {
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
      if (r.width > 0 && cx >= rr.left - pad && cx <= rr.right + pad && cy >= rr.top && cy <= rr.bottom) out.push(el);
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
  // Some versions wrap the number itself (to underline it, say). A wrapper that holds a phone number and
  // nothing else is not the icon.
  const justNumber = (el) => !el.children.length && !el.shadowRoot && (el.textContent.match(/\d/g) || []).length >= 7;
  const ok = use.filter((el) => (includeHidden || shown(el)) && !justNumber(el));
  const leaves = ok.filter((el) => ![...el.children].some((c) => set.has(c) && (includeHidden || shown(c)) && !justNumber(c)));
  const named = (el) => {
    for (let n = el; n && set.has(n); n = up(n)) for (const a of n.attributes) if (TR.test(a.value) || TR.test(a.name)) return true;
    return false;
  };
  const rank = (el) => (named(el) ? 0 : 2) + (/^(img|svg|path|use|i|button|a)$/i.test(el.localName) ? 0 : 1);
  return leaves.sort((a, b) => rank(a) - rank(b))[0] || ok[0] || null;
}

// Some extensions keep their icon where the page can't look (a closed shadow root that lays itself out).
// The browser still says what is on top at a point, so ask around the numbers of this row: a small patch
// that belongs to an extension is the icon. Gives the top-level piece and the middle of the patch.
function probe(rects, band) {
  const hits = new Map();
  for (const r of rects) {
    const x0 = r.left - 44, x1 = r.right + 44, y0 = Math.max(band.top, r.top - 12), y1 = Math.min(band.bottom, r.bottom + 12);
    for (let y = y0 + 1; y < y1; y += 5) {
      for (let x = x0; x <= x1; x += 5) {
        const top = topOf(document.elementFromPoint(x, y));
        if (!top) continue;
        const b = hits.get(top) || { l: x, r: x, t: y, b: y, n: 0, edge: false };
        b.l = Math.min(b.l, x); b.r = Math.max(b.r, x); b.t = Math.min(b.t, y); b.b = Math.max(b.b, y); b.n++;
        // Runs off the side of the area looked at: part of something bigger, such as an open panel.
        if (x - x0 < 5 || x1 - x < 5 || (y0 > band.top && y - y0 < 5) || (y1 < band.bottom && y1 - y <= 5)) b.edge = true;
        hits.set(top, b);
      }
    }
  }
  for (const [host, b] of hits) if (b.n >= 2 && !b.edge && b.r - b.l <= SMALL && b.b - b.t <= SMALL) return { host, x: (b.l + b.r) / 2, y: (b.t + b.b) / 2 };
  return null;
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
  const phones = [...row.querySelectorAll('.sf-text-n, .sf-phone')];
  const t0 = Date.now();
  let hovered = false;
  for (;;) {
    const el = target(foreignIn(row, mine, 48), hidden);
    if (el) return el;
    if (!hovered && phones.length) { phones.forEach(hover); hovered = true; }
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
// Resolves with the list of signs seen within `ms` (empty = nothing visibly happened). `icon` is what was
// clicked: focus landing on the icon itself proves nothing.
// `real`: a real mouse click landed on the icon. Only then does a panel that was open already count: Text
// Request is still showing the student before and changes inside, where this page can't look. After a
// press from code that would be a guess, and a wrong guess sends a message to the student before.
function watchEffect(row, mine, ms, before = picture(row, mine), icon = null, real = false) {
  return new Promise((resolve) => {
    const seen = new Set();
    if (real && before.pts.reduce((n, v) => n + v, 0) >= 6) seen.add('a panel was already open');
    const onIcon = () => { const a = document.activeElement; return !!icon && !!a && (a === icon || icon.contains(a)); };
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
      if (now.inExt && !before.inExt && !onIcon()) seen.add('the cursor moved into the extension');
      if (seen.size || performance.now() - t0 > ms) {
        window.removeEventListener('blur', left);
        document.removeEventListener('visibilitychange', hid);
        return resolve([...seen]);
      }
      setTimeout(tick, 120);
    })();
  });
}

// ── what the extension did while the pointer was on Text ─────────────
// Kept in memory for "Copy details" only: which elements appeared (tag, classes, size; digits masked) and
// how the last try went. It is how whoever supports Constellation can see what this version of the
// extension puts on the page without having the extension themselves.
const appeared = [];
const lastTry = { at: 0, armedAfter: -1, clicked: '', icon: '' };
let recUntil = 0;
let recStart = 0;
let recorder = null;
function noted(list) {
  const add = (text) => { const what = (t) => t.split(': ').slice(1).join(': '); if (appeared.length < 30 && !appeared.some((t) => what(t) === what(text))) appeared.push(text); };
  for (const m of list) {
    // An icon that was on the page all along and is only switched on.
    if (m.type === 'attributes') { if (topOf(m.target)) add(`+${Date.now() - recStart} ms, changed at the top of the page: ${line(m.target)}`); continue; }
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || SKIP.test(n.localName) || n.closest?.('#toasts, .tr-bubble, dialog')) continue;
      const where = n.closest?.('.sf-text-wrap') ? 'on the Text button' : n.closest?.('.sf-row') ? 'in the student row' : inForeignTop(n) || n.parentElement === document.body || n.parentElement === document.documentElement ? 'at the top of the page' : `inside ${tagOf(n.parentElement || n)}`;
      add(`+${Date.now() - recStart} ms, ${where}: ${line(n)}${n.children?.length ? `  (${n.querySelectorAll('*').length} inside)` : ''}`);
    }
  }
}
function record(ms = 4000) {
  recUntil = Date.now() + ms;
  if (recorder) return;
  recStart = Date.now();
  recorder = new MutationObserver((list) => {
    if (Date.now() > recUntil) { recorder.disconnect(); recorder = null; return; }
    noted(list);
  });
  recorder.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
}
// Before this code touches an icon: write down what the extension did up to now.
const noteNow = () => { if (recorder) noted(recorder.takeRecords()); };

// ── one real click ───────────────────────────────────────────────────
// Watches `root` for the pointer reaching a Text button (.sf-text inside a .sf-row). While it is there, the
// extension's icon for that row sits under the pointer, invisible, and follows it. Returns a stop function.
//   getMine()  the current set of elements Constellation drew
//   isOn()     false switches this off (for example before the settings have loaded)
//   onDown(btn)          the mouse button went down on the icon: a good moment to copy the message
//   onClick(btn, opened) the click happened; `opened` resolves with the signs seen (empty = nothing opened)
export function armText(root, getMine, { isOn = () => true, onDown = null, onClick = null, waitMs = 4000 } = {}) {
  let cur = null; // the icon lying under the pointer: { btn, row, el, undo, … }
  let hot = null; // the Text button the pointer is resting on: { btn, x, y, since, timer, mo, woke, fixes, n, k }
  let quiet = { btn: null, until: 0 }; // right after a click, leave that button alone (double-click habit)
  const inside = (r, e, pad = 2) => e.clientX >= r.left - pad && e.clientX <= r.right + pad && e.clientY >= r.top - pad && e.clientY <= r.bottom + pad;
  const onIt = (e) => !!cur && (e.target === cur.el || e.composedPath().includes(cur.el));
  const LAID = [['position', 'fixed'], ['left', '0px'], ['top', '0px'], ['right', 'auto'], ['bottom', 'auto'], ['margin', '0'], ['float', 'none'],
    ['z-index', '2147483646'], ['visibility', 'visible'], ['opacity', '0'], ['pointer-events', 'auto'], ['transform', 'none'], ['cursor', 'pointer']];
  // Forget the changes this code just made to the icon: they are not news about the extension.
  const hush = () => { hot?.mo.takeRecords(); recorder?.takeRecords(); };
  function disarm() {
    if (!cur) return;
    noteNow();
    const c = cur;
    cur = null;
    for (const [t, f] of wins) window.removeEventListener(t, f, true);
    window.removeEventListener('blur', blurred);
    c.btn.classList.remove('armed');
    for (const f of c.undo.reverse()) { try { f(); } catch { /* the extension removed it */ } }
    hush();
  }
  // Puts the icon in the window's corner, see-through, and measures it there. From then on follow() only
  // has to add the pointer's position.
  function lay(c) {
    const el = c.el;
    for (const [k, v] of LAID) el.style.setProperty(k, v, 'important');
    el.style.setProperty('display', el.localName === 'svg' ? 'block' : 'inline-block', 'important');
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    // Bigger under the pointer, so a slightly shaky hand still lands in the middle of it.
    const scale = Math.min(3, Math.max(1, 34 / Math.max(r.height, r.width)));
    if (scale > 1) el.style.setProperty('transform', `scale(${scale.toFixed(2)})`, 'important');
    Object.assign(c, { left: r.left, top: r.top, w: r.width, h: r.height });
    return true;
  }
  function follow(x, y) {
    if (!cur) return;
    // An icon the page can't look into is moved as a whole, from where it was seen (cur.at).
    if (cur.at) return cur.el.style.setProperty('transform', `translate(${Math.round(x - cur.at.x - cur.base.x)}px, ${Math.round(y - cur.at.y - cur.base.y)}px)`, 'important');
    cur.el.style.setProperty('left', `${x - cur.w / 2 - cur.left}px`, 'important');
    cur.el.style.setProperty('top', `${y - cur.h / 2 - cur.top}px`, 'important');
  }
  // True while the icon really is under the pointer and out of sight (the extension may move it back).
  function under(c, x, y) {
    if (c.at) return topOf(document.elementFromPoint(x, y)) === c.el;
    return c.el.style.getPropertyValue('opacity') === '0' && inside(c.el.getBoundingClientRect(), { clientX: x, clientY: y }, 0);
  }
  function arm(btn, look = false) {
    if (cur?.btn === btn) return true;
    disarm();
    if (!isOn() || btn.disabled || (quiet.btn === btn && Date.now() < quiet.until)) return false;
    const row = btn.closest('.sf-row');
    if (!row) return false;
    const x = hot?.btn === btn ? hot.x : 0, y = hot?.btn === btn ? hot.y : 0;
    const undo = [];
    // Saved and restored through node.style: this page's safety rules refuse setAttribute('style', …).
    const keep = (node) => { const had = node.hasAttribute('style'); const old = node.style.cssText; undo.push(() => { node.style.cssText = old; if (!had) node.removeAttribute('style'); }); };
    const icon = target(foreignIn(row, getMine(), 48), false);
    const was = icon ? line(icon) : '';
    let c = null;
    if (icon) {
      c = { btn, row, el: icon.ownerSVGElement || icon, undo, before: null };
      keep(c.el);
      if (!lay(c)) c = null;
    } else if (look && hot?.btn === btn) {
      const band = row.getBoundingClientRect();
      const seen = probe([btn, row.querySelector('.sf-phone')].filter(Boolean).map((el) => el.getBoundingClientRect()), band);
      if (seen) {
        c = { btn, row, el: seen.host, undo, before: null, at: { x: seen.x, y: seen.y }, base: null };
        keep(c.el);
        c.el.style.setProperty('opacity', '0', 'important');
        const hr = c.el.getBoundingClientRect();
        // Moving the whole piece can change what its insides measure from: the page, the window, or the
        // piece itself. Try each and keep the one that really puts the icon under the pointer.
        const bases = [{ x: 0, y: 0 }, { x: hr.left + scrollX, y: hr.top + scrollY }, { x: hr.left, y: hr.top }];
        cur = c;
        if (!bases.some((b) => { c.base = b; follow(x, y); return under(c, x, y); })) c = null;
        cur = null;
      }
    }
    if (!c) { for (const f of undo.reverse()) f(); return false; }
    cur = c;
    // Focus is still in the icon from the click before (an icon that is a frame): take it back, or the next
    // click inside it can't be told from no click at all.
    const act = document.activeElement;
    if (act && act !== document.body && (act === c.el || c.el.contains(act))) { act.blur(); window.focus(); }
    if (hot?.btn === btn) { lastTry.armedAfter = Date.now() - hot.since; lastTry.icon = c.at ? `${line(c.el)}, found by position` : was; }
    btn.classList.add('armed');
    for (const [t, f] of wins) window.addEventListener(t, f, true);
    window.addEventListener('blur', blurred);
    return true;
  }
  function clicked(c, how) {
    lastTry.clicked = how;
    quiet = { btn: c.btn, until: Date.now() + 1500 };
    const opened = watchEffect(c.row, getMine(), waitMs, c.before || picture(c.row, getMine()), c.el, true);
    setTimeout(() => { if (cur === c) disarm(); onClick?.(c.btn, opened); }, 0); // after the extension's own handlers
  }
  // The window lost focus while the icon was under the pointer. If focus went into the icon, the icon is a
  // frame and the click landed inside it, where this page hears nothing: that was the click.
  function blurred() {
    const c = cur, a = document.activeElement;
    if (c && a && a !== document.body && (a === c.el || c.el.contains(a))) return clicked(c, 'a real click inside the extension\'s frame');
    disarm();
  }
  const wins = [
    ['pointermove', (e) => { if (!cur || !e.isTrusted) return; if (!cur.el.isConnected || !cur.btn.isConnected) return disarm(); if (inside(cur.btn.getBoundingClientRect(), e)) { if (hot) { hot.x = e.clientX; hot.y = e.clientY; } noteNow(); follow(e.clientX, e.clientY); hush(); } else disarm(); }],
    ['pointerdown', (e) => { if (!cur || !e.isTrusted) return; if (!onIt(e)) return disarm(); cur.before = picture(cur.row, getMine()); onDown?.(cur.btn); }],
    ['click', (e) => { if (cur && e.isTrusted && onIt(e)) clicked(cur, 'a real click on the extension\'s icon'); }],
    ['scroll', () => disarm()],
    ['wheel', () => disarm()],
  ];
  // The Text button under an element: the button itself, or the see-through number lying on top of it.
  const btnOf = (el) => { const w = el?.closest?.('.sf-text-wrap, .sf-text'); return !w ? null : w.matches('.sf-text') ? w : w.querySelector('.sf-text'); };
  function cool() {
    if (!hot) return;
    clearInterval(hot.timer);
    hot.mo.disconnect();
    hot = null;
  }
  // The extension brings its icon out a moment after the pointer reaches a number, and the pointer may be
  // resting by then. So for as long as it stays on Text, keep looking, and lay the icon under it once it is
  // there. Runs on a timer and whenever the page changes (so the icon is out of sight before it is drawn).
  function tick(timed) {
    if (!hot) return;
    // Changes this code makes to the icon come back here as "the page changed". Never let that run away.
    if (timed) hot.n = 0; else if (++hot.n > 20) return;
    noteNow();
    try { step(timed); } finally { hush(); }
  }
  function step(timed) {
    if (!hot.btn.isConnected || !isOn() || Date.now() - hot.since > 20000) return cool();
    if (cur?.btn === hot.btn) {
      if (cur.el.isConnected && under(cur, hot.x, hot.y)) return;
      // The extension put it back where it was. Lay it under the pointer again, a few times at most.
      if (cur.el.isConnected && !cur.at && hot.fixes++ < 12 && lay(cur)) return follow(hot.x, hot.y);
      disarm();
    }
    // Looking by position asks the browser a few hundred questions, so only every third time.
    if (arm(hot.btn, timed && hot.k++ % 3 === 0)) return follow(hot.x, hot.y);
    // Nothing yet after a third of a second: some versions only look when the mouse moves across the number.
    if (timed && !hot.woke && Date.now() - hot.since > 350) {
      hot.woke = true;
      const row = hot.btn.closest('.sf-row');
      for (const el of [hot.btn.parentElement?.querySelector('.sf-text-n'), row?.querySelector('.sf-phone')]) if (el) hover(el);
    }
  }
  const over = (e) => {
    if (!e.isTrusted || e.pointerType === 'touch') return;
    // On the extension's icon, which is lying on the button: still on Text.
    if (onIt(e)) return;
    const btn = btnOf(e.target);
    if (!btn || !root.contains(btn) || btn.disabled) return cool();
    if (hot?.btn !== btn) {
      cool();
      const mo = new MutationObserver(() => tick(false));
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
      hot = { btn, x: e.clientX, y: e.clientY, since: Date.now(), woke: false, fixes: 0, n: 0, k: 0, mo, timer: setInterval(() => tick(true), 70) };
      lastTry.at = Date.now(); lastTry.armedAfter = -1; lastTry.clicked = ''; lastTry.icon = '';
      record();
    }
    hot.x = e.clientX; hot.y = e.clientY;
    noteNow();
    if (arm(btn)) follow(e.clientX, e.clientY);
    hush();
  };
  const out = (e) => { if (hot && e.isTrusted && !inside(hot.btn.getBoundingClientRect(), e, 2)) cool(); };
  root.addEventListener('pointerover', over);
  root.addEventListener('pointermove', over);
  window.addEventListener('pointermove', out, true);
  return () => { disarm(); cool(); root.removeEventListener('pointerover', over); root.removeEventListener('pointermove', over); window.removeEventListener('pointermove', out, true); };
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
  record();
  const icon = await findIcon(row, mine, false, waitMs);
  lastTry.clicked = icon ? 'the click reached the Text button; the icon was pressed from code' : 'the click reached the Text button; no icon was on the page';
  if (!icon) return done();
  out.found = true;
  out.icon = icon;
  const watching = watchEffect(row, mine, 1500, undefined, icon);
  press(icon);
  out.signs = await watching;
  out.opened = out.signs.length > 0;
  return done();
}
// True when an extension icon is next to the number in `row` right now.
export const hasIcon = (row, mine) => !!(row && target(foreignIn(row, mine, 48), false));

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
  L.push(lastTry.at ? `Last time the pointer was on Text: ${lastTry.armedAfter >= 0 ? `the extension's icon was found after ${lastTry.armedAfter} ms (${lastTry.icon})` : 'no extension icon was found'}; ${lastTry.clicked || 'no click yet'}` : 'The pointer has not been on a Text button yet.');
  L.push('', `Appeared while the pointer was on Text (${appeared.length}):`);
  appeared.forEach((t, i) => L.push(`${i + 1}. ${t}`));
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
