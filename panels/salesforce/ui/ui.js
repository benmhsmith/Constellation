// Panel 1 UI: Salesforce student outreach.
// Layout (top to bottom): progress header → red "didn't save" banner → "Waiting to log"
// → student cards (not reached first) → "Logged today".

import { openTextRequest, hideForeign, armText } from '/textrequest.js';

export async function mount(root, { api, toast, h, setBadge = () => {} }) {
  let mine = new WeakSet(); // every element Constellation drew; anything else in a row came from an extension
  let cfg = null;
  let roster = null;
  let state = { pending: [], batch: [], failed: [], today: [] };
  let who = null;
  let filter = '';
  let busy = false;
  let stopHiding = null;
  let texting = null; // student whose Text Request hand-off is running

  const dialog = h('dialog', { class: 'sf-dialog' });
  document.body.append(dialog);

  // ── helpers ──────────────────────────────────────────────────────
  const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
  const fill = (tpl, name) => String(tpl || '').replaceAll('{first}', first(name)).replaceAll('{me}', (cfg && cfg.myName) || '');
  const digits = (p) => String(p || '').replace(/[^0-9+]/g, '');
  const encAddr = (a) => encodeURIComponent(a).replace(/%40/g, '@');
  const ago = (t) => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'just now' : m === 1 ? '1 min ago' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
  };

  function mailto(to, { bcc = [], subject = '', body = '' } = {}) {
    const q = [];
    if (bcc.length) q.push(`bcc=${bcc.map(encAddr).join(',')}`);
    if (subject) q.push(`subject=${encodeURIComponent(subject)}`);
    if (body) q.push(`body=${encodeURIComponent(body)}`);
    return `mailto:${encAddr(to)}${q.length ? `?${q.join('&')}` : ''}`;
  }

  // Gmail compose in Chrome (default), signed in as your work account. Doesn't depend on
  // Windows' mailto: setting. emailClient: mailto in config.yaml uses the OS default instead.
  function compose(to, { bcc = [], subject = '', body = '' } = {}) {
    if (cfg.emailClient === 'mailto') return { url: mailto(to, { bcc, subject, body }) };
    const e = encodeURIComponent;
    const q = [`authuser=${e(cfg.gmailAccount || cfg.myEmail || '')}`, 'view=cm', 'fs=1', `to=${e(to)}`];
    if (bcc.length) q.push(`bcc=${e(bcc.join(','))}`);
    if (subject) q.push(`su=${e(subject)}`);
    if (body) q.push(`body=${e(body)}`);
    return { url: `https://mail.google.com/mail/?${q.join('&')}`, target: 'gmail-compose' };
  }

  function openExternal(url, target) {
    const a = h('a', { href: url, target: target || null, rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function load(force = false) {
    if (busy) return;
    busy = true;
    try {
      const [r, s] = await Promise.all([api(`/roster${force ? '?force=1' : ''}`), api('/state')]);
      roster = r;
      state = s;
      if (force) toast(r.stale ? 'Salesforce unreachable. Showing the saved list.' : 'Roster refreshed', r.stale ? 'bad' : 'info');
    } catch (e) {
      roster = roster || { error: e.message, students: [], total: 0, reached: 0 };
      toast(`Couldn't load roster: ${e.message}`, 'bad', 8000);
    } finally {
      busy = false;
      render();
    }
  }

  async function reloadState() {
    [roster, state] = await Promise.all([api('/roster'), api('/state')]);
    render();
  }

  async function addPending(st, kind) {
    await api('/pending', { method: 'POST', body: { id: st.id, name: st.name, kind } });
    await reloadState();
  }

  // ── actions on a student ─────────────────────────────────────────
  async function doCall(st) {
    openExternal(`tel:${digits(st.phone)}`);
    await addPending(st, 'Call');
  }
  // ── Text ─────────────────────────────────────────────────────────
  // One click, and never a new tab: Text always goes through the Text Request extension, whose panel slides
  // out on this page. The extension shows its icon when the mouse is on a phone number, so each Text button
  // has the student's number lying on it, see-through (.sf-text-n). While the pointer is on Text, the icon
  // the extension brings out sits under it, invisible (armText, set up at the bottom). So the click is a
  // real click on the extension, which is the only kind it answers. textClicked() runs for that click.
  // doText() is what is left for clicks that reach the button itself: the keyboard, or an icon that wasn't
  // on the page yet.
  const byId = (id) => (roster?.students || []).find((s) => s.id === id);
  const BLIND = 'constellation:trBlind'; // '1' = don't check whether Text Request opened (the check was wrong here)
  const blind = () => { try { return localStorage.getItem(BLIND) === '1'; } catch { return false; } };
  const asked = new Set(); // students whose bubble already asked about signing in
  let copying = null; // the copy started when the mouse button went down
  let lastReal = 0;
  function textDown(btn) {
    const st = byId(btn.dataset.sfid);
    if (st) copying = { id: st.id, ok: copy(fill(cfg.textTemplate, st.name)) };
  }
  async function textClicked(btn, opened) {
    const st = byId(btn.dataset.sfid);
    if (!st) return;
    lastReal = Date.now();
    closeBubble();
    btn.classList.remove('nudge');
    const ok = copying?.id === st.id ? await copying.ok : await copy(fill(cfg.textTemplate, st.name));
    copying = null;
    if (blind()) return textDone(st, ok);
    const t = toast(`${ok ? 'Message copied. ' : ''}Opening Text Request for ${first(st.name)}…`, 'info', 6000);
    const signs = await opened;
    t?.remove();
    if (!signs.length) return trBubble(st, asked.has(st.id) ? 'still' : 'ask');
    await textDone(st, ok);
  }
  async function textDone(st, ok) {
    asked.clear();
    closeBubble();
    await addPending(st, 'Text'); // re-renders the list, so only after the extension step
    if (!ok) return toast('Couldn\'t copy. Type the message.', 'bad', 7000);
    toast(`Message copied. Paste it (Ctrl+V) in Text Request for ${first(st.name)}, send, then Log.`, 'info', 10000);
  }
  async function doText(st, btn, ev) {
    if (Date.now() - lastReal < 1500 || texting === st.id) return; // the second half of a double-click
    btn?.classList.remove('nudge');
    const ok = await copy(fill(cfg.textTemplate, st.name));
    closeBubble();
    texting = st.id;
    const res = await openTextRequest(btn?.closest('.sf-row'), mine).finally(() => { texting = null; });
    if (res.opened) return textDone(st, ok);
    // `armed`: the icon is under the pointer after all, found by where it is drawn.
    if (!res.found && !btn?.classList.contains('armed')) return trBubble(st, 'noext');
    // The icon is there now, but it only answers a real mouse click and this one went to the button.
    // It is under the pointer by now, so point at the same button: one more click does it.
    if (ev?.detail > 0) { btn?.classList.add('nudge'); return toast(`Text Request was still getting ready. Click Text for ${first(st.name)} once more.`, 'info', 7000); }
    trBubble(st, asked.has(st.id) ? 'still' : 'ask');
  }

  // ── "Signed in to Text Request?" ─────────────────────────────────
  // A small bubble under the Text button when the click went through and nothing opened. Constellation
  // can't see whether you are signed in to Text Request, so "nothing opened" stands in for it.
  const TR_APP = 'https://app.textrequest.com/';
  let bubble = null;
  function closeBubble() { bubble?.(); bubble = null; }
  const textBtnFor = (st) => [...root.querySelectorAll('.sf-text')].find((el) => el.dataset.sfid === st.id) || null;
  function trBubble(st, kind) {
    closeBubble();
    const name = first(st.name);
    const btn = textBtnFor(st);
    if (!btn) return;
    if (kind === 'ask') asked.add(st.id);
    const box = h('div', { class: 'tr-bubble', role: 'dialog', 'aria-label': 'Text Request' });
    const x = h('button', { type: 'button', class: 'link tr-bubble-x', 'aria-label': 'Close', onclick: () => closeBubble() }, '×');
    const reload = () => h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Reload Constellation');
    // For the rare case the check is wrong: Text Request did open and Constellation didn't notice.
    const itDid = () => h('button', { type: 'button', class: 'link', onclick: () => { try { localStorage.setItem(BLIND, '1'); } catch { /* private mode */ } toast('OK. Constellation will stop checking whether Text Request opened.', 'info', 6000); textDone(st, true); } }, 'It did open');
    let away = false, waiting = false;
    function draw(state) {
      btn.classList.toggle('nudge', state === 'back');
      const parts = {
        ask: ['Text Request didn\'t open',
          'Are you signed in to Text Request? The extension only works when you are also signed in on the Text Request website.',
          [h('button', { type: 'button', class: 'primary', onclick: () => { openExternal(TR_APP, '_blank'); waiting = true; away = false; draw('wait'); } }, 'Sign in to Text Request'), itDid()]],
        wait: ['Sign in, then come back',
          `Text Request opened in a new tab. Sign in there, then come back to this window and click Text for ${name} again.`, []],
        back: ['Signed in?', `Click Text for ${name} again. It is highlighted.`, []],
        still: ['Still not opening',
          'Reload Constellation so the extension notices that you are signed in. Then click Text again.',
          [reload(), itDid()]],
        noext: ['Text Request isn\'t on this page',
          'Its Chrome extension didn\'t mark this number, so there is nothing for Text to open. Check that the extension is added to Chrome and switched on, then reload.',
          [reload(), h('a', { class: 'tr-bubble-link', href: '#settings', onclick: () => closeBubble() }, 'Set-up help')]],
      }[state];
      box.replaceChildren(x, h('b', { class: 'tr-bubble-title' }, parts[0]), h('p', {}, parts[1]),
        parts[2].length ? h('div', { class: 'tr-bubble-actions' }, parts[2]) : '',
        state === 'noext' ? '' : h('p', { class: 'muted small' }, `Your message for ${name} is still copied.`));
      place();
    }
    function place() {
      if (!btn.isConnected) return closeBubble();
      const r = btn.getBoundingClientRect();
      const w = box.offsetWidth, hgt = box.offsetHeight;
      const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      const below = r.bottom + 12 + hgt < innerHeight || r.top - 12 - hgt < 0;
      box.style.left = `${left}px`;
      box.style.top = `${below ? r.bottom + 12 : r.top - 12 - hgt}px`;
      box.style.setProperty('--arrow', `${Math.round(r.left + r.width / 2 - left)}px`);
      box.classList.toggle('above', !below);
    }
    // Coming back from the sign-in tab: point at the same student's Text button, so there is nothing to
    // remember. A press from code is tried too, in case this version of the extension accepts one.
    const gone = () => { if (waiting && (document.hidden || !document.hasFocus())) away = true; };
    const back = () => {
      if (!waiting || !away || document.hidden) return;
      waiting = false;
      draw('back');
      openTextRequest(btn.closest('.sf-row'), mine).then((res) => { if (res.opened && bubble === close) textDone(st, true); });
    };
    const outside = (e) => { if (e.isTrusted && !box.contains(e.target)) closeBubble(); };
    const esc = (e) => { if (e.key === 'Escape') closeBubble(); };
    document.body.append(box);
    draw(kind);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.addEventListener('blur', gone);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', gone);
    document.addEventListener('visibilitychange', back);
    document.addEventListener('keydown', esc);
    const t = setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    box.querySelector('.tr-bubble-actions button')?.focus({ preventScroll: true });
    function close() {
      clearTimeout(t);
      btn.classList.remove('nudge');
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('blur', gone);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', gone);
      document.removeEventListener('visibilitychange', back);
      document.removeEventListener('keydown', esc);
      document.removeEventListener('pointerdown', outside, true);
      box.remove();
    }
    bubble = close;
  }
  async function doEmail(st) {
    const m = compose(st.email, { subject: fill(cfg.emailSubject, st.name), body: fill(cfg.emailTemplate, st.name) });
    openExternal(m.url, m.target);
    await addPending(st, 'Email');
    toast('Send it, then Log.');
  }
  async function doCopyNumber(st) {
    toast((await copy(digits(st.phone))) ? `Copied ${st.phone}` : 'Couldn\'t copy', 'info');
  }

  // ── log dialog (one student, or the whole mass-email batch) ──────
  function openLog(target) {
    const isBatch = target.mode === 'batch';
    const title = isBatch ? `Log mass email on ${target.count} students` : `Log: ${target.name}`;
    const subjectIn = h('input', { type: 'text', class: 'sf-subject', maxlength: 255, placeholder: 'Pick a button above, or type a subject', 'aria-label': 'Subject' });
    const comments = h('textarea', { rows: 7, placeholder: 'Comments (optional)', 'aria-label': 'Comments' });
    const save = h('button', { class: 'primary big', disabled: true }, isBatch ? `Save on all ${target.count} students` : 'Save to Salesforce');
    const presets = cfg.subjects.map((s, i) =>
      h('button', {
        class: 'sf-preset',
        title: s.text,
        onclick: () => {
          subjectIn.value = s.text;
          presetEls.forEach((b) => b.classList.remove('on'));
          presetEls[i].classList.add('on');
          save.disabled = false;
          comments.focus();
        },
      }, i < 9 ? h('kbd', {}, String(i + 1)) : null, s.label),
    );
    const presetEls = presets;
    subjectIn.addEventListener('input', () => {
      save.disabled = !subjectIn.value.trim();
      presetEls.forEach((b) => b.classList.toggle('on', b.title === subjectIn.value));
    });

    save.addEventListener('click', async () => {
      save.disabled = true;
      save.textContent = 'Saving…';
      const body = { subject: subjectIn.value.trim(), comments: comments.value.trim() };
      try {
        if (isBatch) {
          const r = await api('/log-batch', { method: 'POST', body });
          toast(r.failed ? `Logged ${r.saved}. ${r.failed} kept for retry.` : `Logged ✓ on all ${r.saved} students`, r.failed ? 'bad' : 'good', 6000);
        } else {
          await api('/log', { method: 'POST', body: { id: target.id, name: target.name, ...body } });
          toast(`Logged ✓ ${target.name}`, 'good');
        }
        dialog.close();
      } catch (e) {
        toast(e.data?.kept ? `Didn't save, but it's kept. Use Retry in the red box. (${e.message})` : `Didn't save: ${e.message}`, 'bad', 10000);
        dialog.close();
      }
      await reloadState();
    });

    const onKey = (ev) => {
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !save.disabled) save.click();
      const inField = ev.target === subjectIn || ev.target === comments;
      if (!inField && /^[1-9]$/.test(ev.key) && presetEls[ev.key - 1]) presetEls[ev.key - 1].click();
    };

    dialog.replaceChildren(
      h('div', { class: 'sf-dlg' },
        h('h2', {}, title, target.kind ? h('span', { class: 'chip' }, target.kind) : null),
        h('div', { class: 'sf-presets' }, presets),
        h('label', { class: 'sf-label' }, 'Subject saved in Salesforce'),
        subjectIn,
        comments,
        h('p', { class: 'muted' }, isBatch ? 'One Task on each student\'s Student Program page.' : 'Saves a completed "Log a Call" Task on the Student Program page.', ' Ctrl+Enter saves. Keys 1–9 pick a subject.'),
        h('div', { class: 'sf-dlg-foot' }, h('button', { onclick: () => dialog.close() }, 'Cancel'), save),
      ),
    );
    dialog.onkeydown = onKey;
    dialog.showModal();
    presetEls[0]?.focus();
  }

  // ── mass email dialog ────────────────────────────────────────────
  function openMassEmail() {
    const all = roster.students;
    const notReached = all.filter((s) => s.status !== 'done');
    const choose = (list, label) => () => {
      const withEmail = list.filter((s) => s.email);
      const skipped = list.length - withEmail.length;
      if (!withEmail.length) {
        toast('None of them have an email on the report', 'bad');
        return;
      }
      const bcc = withEmail.map((s) => s.email);
      const go = h('button', { class: 'primary big' }, `Open Gmail draft (${bcc.length} in BCC)`);
      go.addEventListener('click', async () => {
        go.disabled = true;
        await api('/batch', { method: 'POST', body: { ids: withEmail.map((s) => s.id) } }); // remember who to log
        await copy(bcc.join(', '));
        const m = compose(cfg.myEmail, { bcc, subject: fill(cfg.massEmailSubject, ''), body: fill(cfg.massEmailTemplate, '') });
        openExternal(m.url, m.target);
        dialog.close();
        toast('BCC list also copied (backup). Send it, then click Log mass email.', 'info', 9000);
        await reloadState();
      });
      dialog.replaceChildren(
        h('div', { class: 'sf-dlg' },
          h('h2', {}, `Email ${label}`),
          h('p', {}, h('b', {}, `${bcc.length} students in BCC`), ', hidden from each other. To: ', cfg.myEmail || '(blank)'),
          skipped ? h('p', { class: 'warn' }, `${skipped} skipped: no email on the report.`) : null,
          h('p', { class: 'muted' }, 'After you send it, come back and click "Log mass email" at the top.'),
          h('div', { class: 'sf-dlg-foot' }, h('button', { onclick: () => dialog.close() }, 'Cancel'), go),
        ),
      );
    };
    dialog.replaceChildren(
      h('div', { class: 'sf-dlg' },
        h('h2', {}, 'Email the class'),
        h('p', { class: 'muted' }, 'Students go in BCC so they never see each other\'s addresses.'),
        h('div', { class: 'sf-choice' },
          h('button', { class: 'big', onclick: choose(all, 'everyone') }, `Everyone (${all.length})`),
          h('button', { class: 'big primary', onclick: choose(notReached, 'not reached this week'), disabled: !notReached.length }, `Not reached this week (${notReached.length})`),
        ),
        h('div', { class: 'sf-dlg-foot' }, h('button', { onclick: () => dialog.close() }, 'Cancel')),
      ),
    );
    dialog.onkeydown = null;
    dialog.showModal();
  }

  // ── render ───────────────────────────────────────────────────────
  function header() {
    const { reached = 0, total = 0 } = roster || {};
    const allDone = total > 0 && reached === total;
    const bar = h('div', { class: 'sf-bar', 'aria-hidden': 'true' }, h('i'));
    bar.firstChild.style.width = `${total ? Math.round((reached / total) * 100) : 0}%`;
    const waiting = state.pending.length + (state.batch.length ? 1 : 0);
    setBadge(waiting);
    return h('div', { class: 'sf-head' },
      h('div', { class: 'sf-head-main' },
        h('div', {},
          h('h1', { class: 'sf-title' }, 'Outreach'),
          h('div', { class: 'sf-count' },
            h('span', { class: 'sf-num' }, allDone ? `${total}/${total}` : `${reached}/${total}`),
            h('span', { class: 'sf-numlabel' }, allDone ? 'EVERYONE REACHED THIS WEEK' : 'REACHED THIS WEEK')),
          bar,
          h('div', { class: 'sf-meta' },
            `${(roster?.org || '').toUpperCase()} · UPDATED `, h('span', { class: 'sf-updated' }, roster?.fetchedAt ? ago(roster.fetchedAt).toUpperCase() : '—'), ' · ',
            h('button', { class: 'link', onclick: () => load(true), disabled: busy }, busy ? 'Refreshing…' : 'Refresh'))),
        h('div', { class: 'sf-head-actions' },
          waiting
            ? h('button', { class: 'gold big', onclick: () => root.querySelector('#sf-waiting')?.scrollIntoView({ behavior: 'smooth' }) }, `Log ${waiting} waiting`)
            : h('span', { class: 'status blue' }, 'NOTHING WAITING TO LOG'),
          h('button', { class: 'big', onclick: openMassEmail, disabled: !roster?.students?.length }, 'Email the class'))));
  }

  function alerts() {
    const out = [];
    if (roster?.error && !roster.students?.length) out.push(h('div', { class: 'sf-alert bad' }, h('b', {}, 'Can\'t reach Salesforce. '), roster.error));
    else if (roster?.stale) out.push(h('div', { class: 'sf-alert warn' }, h('b', {}, 'Offline. '), `Showing the list saved ${ago(roster.fetchedAt)}. `, roster.error));
    if (roster?.doneError) out.push(h('div', { class: 'sf-alert warn' }, 'Couldn\'t check who you reached this week. Reached marks may be out of date. ', roster.doneError));
    if (state.failed.length) {
      out.push(h('div', { class: 'sf-alert bad' },
        h('div', { class: 'sf-alert-row' },
          h('b', {}, `${state.failed.length} log${state.failed.length > 1 ? 's' : ''} didn't save. They're kept.`),
          h('button', { class: 'primary', onclick: async (ev) => {
            ev.target.disabled = true;
            const r = await api('/retry', { method: 'POST' });
            toast(r.failed ? `Saved ${r.saved}. ${r.failed} still failing.` : `All ${r.saved} saved ✓`, r.failed ? 'bad' : 'good');
            await reloadState();
          } }, 'Retry now')),
        h('ul', {}, state.failed.map((f) => h('li', {}, `${f.at} ${f.name}: ${f.subject} `, h('span', { class: 'muted' }, f.error), ' ',
          h('button', { class: 'link', onclick: async () => {
            if (!confirm(`Discard the unsaved log for ${f.name}? It will NOT be in Salesforce.`)) return;
            await api(`/failed/${encodeURIComponent(f.key)}`, { method: 'DELETE' });
            await reloadState();
          } }, 'discard')))),
      ));
    }
    return out;
  }

  function waiting() {
    if (!state.pending.length && !state.batch.length) return null;
    const items = [];
    if (state.batch.length) {
      items.push(h('div', { class: 'sf-wait-item' },
        h('span', {}, h('b', {}, `Mass email · ${state.batch.length} students`)),
        h('span', { class: 'sf-btns' },
          h('button', { class: 'link', onclick: async () => { if (confirm('Forget this mass email without logging it?')) { await api('/batch', { method: 'DELETE' }); await reloadState(); } } }, 'forget'),
          h('button', { class: 'primary', onclick: () => openLog({ mode: 'batch', count: state.batch.length }) }, 'Log mass email'))));
    }
    for (const p of state.pending) {
      items.push(h('div', { class: 'sf-wait-item' },
        h('span', {}, h('b', {}, p.name), p.kind ? h('span', { class: 'chip' }, p.kind.toUpperCase()) : null, h('span', { class: 'muted mono small' }, `  since ${p.at.slice(11)}`)),
        h('span', { class: 'sf-btns' },
          h('button', { class: 'link', title: 'Remove without logging', onclick: async () => { await api(`/pending/${p.id}`, { method: 'DELETE' }); await reloadState(); } }, 'not needed'),
          h('button', { class: 'primary', onclick: () => openLog({ mode: 'one', id: p.id, name: p.name, kind: p.kind }) }, 'Log'))));
    }
    return h('div', { class: 'sf-waiting', id: 'sf-waiting' }, h('h2', { class: 'label gold-label' }, `WAITING TO LOG · ${state.pending.length + (state.batch.length ? 1 : 0)}`), items);
  }

  function row(st) {
    const noPhone = !digits(st.phone);
    const noEmail = !st.email;
    const pill = st.status === 'done' ? ['blue', 'REACHED'] : st.status === 'pending' ? ['gold', `TO LOG${st.pendingKind ? ` · ${st.pendingKind.toUpperCase()}` : ''}`] : ['soft', 'NOT REACHED'];
    return h('div', { class: `sf-row ${st.status}` },
      h('div', { class: 'sf-who' },
        h('span', { class: 'sf-star', 'aria-hidden': 'true' }),
        h('div', {},
          h('div', { class: 'sf-name' }, st.name),
          h('div', { class: 'muted small' },
            st.phone ? h('span', { class: 'sf-phone', 'data-sfid': st.id }, st.phone) : null,
            st.phone && st.email ? ' · ' : null,
            st.email || null,
            !st.phone && !st.email ? 'No phone or email on the report' : null))),
      h('span', { class: `status ${pill[0]}` }, pill[1]),
      h('div', { class: 'sf-btns' },
        h('button', { onclick: () => doCall(st), disabled: noPhone, title: noPhone ? 'No phone on the report' : `Call ${st.phone}` }, 'Call'),
        h('button', { onclick: () => doCopyNumber(st), disabled: noPhone, title: 'Copy number' }, 'Copy #'),
        // The number lies on the button, see-through: to the Text Request extension the pointer on Text is a
        // pointer on this student's phone number. A click that lands on it counts as a click on the button.
        h('span', { class: 'sf-text-wrap', title: noPhone ? 'No phone on the report' : 'Copy the message and open Text Request for this number' },
          h('button', { class: 'sf-text', 'data-sfid': st.id, onclick: (e) => doText(st, e.currentTarget, e), disabled: noPhone }, 'Text'),
          noPhone ? null : h('span', { class: 'sf-text-n', 'aria-hidden': 'true', onclick: (e) => doText(st, e.currentTarget.previousElementSibling, e) }, st.phone)),
        h('button', { onclick: () => doEmail(st), disabled: noEmail, title: noEmail ? 'No email on the report' : st.email }, 'Email'),
        h('button', { class: 'primary', onclick: () => openLog({ mode: 'one', id: st.id, name: st.name, kind: st.pendingKind }) }, 'Log')));
  }

  function list() {
    const students = (roster?.students || []).filter((s) => !filter || s.name.toLowerCase().includes(filter));
    const todo = students.filter((s) => s.status !== 'done');
    const done = students.filter((s) => s.status === 'done');
    const search = h('input', { type: 'search', class: 'sf-search', placeholder: 'Find a student…', value: filter, 'aria-label': 'Find a student' });
    search.addEventListener('input', () => {
      filter = search.value.trim().toLowerCase();
      const pos = search.selectionStart;
      render();
      const again = root.querySelector('.sf-search');
      again.focus();
      again.setSelectionRange(pos, pos);
    });
    return h('div', { class: 'box sf-list-box' },
      h('div', { class: 'sf-list-head' }, h('h2', { class: 'label' }, `NOT REACHED · ${todo.length}`), search),
      todo.length ? h('div', { class: 'sf-list' }, todo.map(row)) : h('p', { class: 'sf-empty' }, filter ? 'No match.' : 'Nobody left to reach this week.'),
      done.length ? h('h2', { class: 'label sf-done-label' }, `REACHED THIS WEEK · ${done.length}`) : null,
      done.length ? h('div', { class: 'sf-list' }, done.map(row)) : null);
  }

  function history() {
    const link = (id) => (who?.instanceUrl && who.instanceUrl !== 'demo' ? h('a', { href: `${who.instanceUrl}/${id}`, target: '_blank', rel: 'noopener' }, id) : id);
    return h('details', { class: 'box sf-history' },
      h('summary', {}, h('span', { class: 'label' }, `LOGGED TODAY · ${state.today.length}`)),
      state.today.length
        ? h('div', { class: 'scroll-x' }, h('table', { class: 't' },
          h('thead', {}, h('tr', {}, ['TIME', 'STUDENT', 'SUBJECT', 'COMMENTS', 'TASK'].map((t) => h('th', {}, t)))),
          h('tbody', {}, state.today.map((e) => h('tr', {}, h('td', { class: 'mono' }, e.time.slice(11)), h('td', {}, e.name), h('td', {}, e.subject), h('td', {}, e.comments), h('td', { class: 'mono small' }, link(e.task)))))))
        : h('p', { class: 'muted' }, 'Nothing logged yet today.'));
  }

  function render() {
    closeBubble();
    const openHist = root.querySelector('.sf-history')?.open;
    root.replaceChildren(h('div', { class: 'sf' }, header(), alerts(), waiting(), list(), history()));
    mine = new WeakSet(root.querySelectorAll('*'));
    stopHiding?.();
    stopHiding = !cfg.showTextIcon ? hideForeign(root, mine) : null;
    if (openHist) root.querySelector('.sf-history').open = true;
  }

  // ── start ────────────────────────────────────────────────────────
  armText(root, () => mine, { isOn: () => !!cfg, onDown: textDown, onClick: textClicked });
  root.replaceChildren(h('p', { class: 'muted' }, 'Loading roster…'));
  cfg = await api('/config');
  api('/whoami').then((w) => { who = w; }).catch(() => {});
  await load(false);
  // Students / Grades "Outreach" buttons open this view filtered to one student.
  const takeFind = () => {
    if (!window.__constellationFind) return;
    filter = String(window.__constellationFind).toLowerCase();
    window.__constellationFind = null;
    render();
    root.querySelector('.sf-search')?.focus();
  };
  window.addEventListener('constellation:find', takeFind);
  window.addEventListener('hashchange', () => { if (location.hash === '#outreach') takeFind(); });
  takeFind();
  // Keep "updated X min ago" honest without redrawing the list: a redraw removes the icons that the
  // Text Request extension added to the rows, and it has to find every number again.
  setInterval(() => {
    const el = root.querySelector('.sf-updated');
    if (el && roster?.fetchedAt) el.textContent = ago(roster.fetchedAt).toUpperCase();
  }, 60_000);
}
