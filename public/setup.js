// Settings: one card per thing to connect. The installer does the first setup; these cards are for
// changing things later. Each card is one short question, the control it needs and a way to test it.
// Longer explanations live in README.md. Saved to data/settings.json on this computer (it wins over config.yaml).
import { THEMES } from '/themes.js';
import { K, state, reloadSettings, saveLayout, newId, field, select, input, area, copyBtn } from '/kit.js';
import { openTextRequest, describe, armText, hideForeign } from '/textrequest.js';
import { clearData } from '/studio.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let openCard = null; // which card stays open across redraws

export async function settingsView(el) {
  const { h, api, toast } = K;
  const st = await reloadSettings();
  const sf = st.salesforce;
  const demo = sf.org === 'demo';
  const sfOn = K.live().has('salesforce');
  const calOn = K.enabled().has('calendar');
  const redraw = () => { el.replaceChildren(); settingsView(el); };
  const linux = document.documentElement.dataset.platform === 'linux';

  async function save(body, msg = 'Saved') {
    await api('/api/settings/config', { method: 'PUT', body });
    K.dirty(); clearData();
    toast(msg, 'good', 2500);
  }
  const saveBtn = (label, collect, after) => {
    const b = h('button', { type: 'button', class: 'primary' }, label);
    b.addEventListener('click', async () => {
      b.disabled = true;
      try { await save(collect()); if (after) await after(); else redraw(); } catch (e) { toast(e.message, 'bad', 9000); b.disabled = false; }
    });
    return b;
  };
  const code = (text) => h('span', { class: 'cmd' }, h('code', {}, text), copyBtn(text));
  const b = (t) => h('b', {}, t);
  const more = (topic) => h('p', { class: 'muted small' }, `More detail: README.md in your Constellation folder, under "${topic}".`);

  // ── live checks (run together, cards fill in as they return) ────
  const [who, logins, cols, cal] = await Promise.all([
    sfOn ? api('/api/salesforce/whoami').catch((e) => ({ error: e.message })) : { error: 'off' },
    sfOn ? api('/api/salesforce/logins').catch(() => ({ logins: [] })) : { logins: [] },
    sfOn && (demo || sf.reportId) ? api('/api/salesforce/columns').catch((e) => ({ error: e.message })) : { error: demo ? '' : 'No report link yet.' },
    calOn ? api('/api/calendar/status').catch((e) => ({ error: e.message })) : null,
  ]);
  const signedIn = !demo && !who.error;
  const reportOk = !demo && !!sf.reportId && !cols.error;
  const fieldsOk = reportOk && !!sf.nameCol && sf.nameCol.split(/\s+/).every((n) => cols.columns.some((c) => c.api === n || c.label === n));

  const cards = [];
  // card(id, title, state, summary, body). state: done | todo | optional
  function card(id, title, status, summary, body) { cards.push({ id, title, status, summary, body }); }

  // 1 · you
  {
    const name = input(sf.myName, { autocomplete: 'given-name', maxlength: 60 });
    const email = input(sf.myEmail, { type: 'email', autocomplete: 'email', maxlength: 120 });
    card('you', 'You', sf.myName && sf.myEmail ? 'done' : 'todo', sf.myName ? `${sf.myName} · ${sf.myEmail || 'no email yet'}` : 'Your first name and work email',
      [h('p', { class: 'muted' }, 'Your first name signs your texts and emails. Email buttons open Gmail as this account.'),
        h('div', { class: 'f-row' }, field('First name', name), field('Work email', email)),
        h('div', { class: 'dc-actions' }, saveBtn('Save', () => ({ salesforce: { myName: name.value, myEmail: email.value } })))]);
  }

  // 2 · Salesforce sign-in
  {
    const loginUrl = input(sf.loginUrl || 'https://login.salesforce.com', { inputmode: 'url' });
    const known = new Map([['demo', 'demo (practice students, no Salesforce)']]);
    for (const l of logins.logins || []) { const id = l.aliases?.[0] || l.username; known.set(id, l.aliases?.length ? `${l.aliases[0]} (${l.username})` : l.username); }
    for (const o of sf.orgs) if (!known.has(o)) known.set(o, `${o} (not signed in on this computer yet)`);
    if (!known.has(sf.org)) known.set(sf.org, sf.org);
    const orgSel = select([...known.entries()], sf.org);
    const find = h('button', { type: 'button' }, 'Find my sign-in');
    find.addEventListener('click', async () => { find.disabled = true; try { await api('/api/salesforce/logins/refresh', { method: 'POST' }); toast('Checked this computer for Salesforce sign-ins.'); redraw(); } catch (e) { toast(e.message, 'bad'); find.disabled = false; } });
    const cmd = h('span', {});
    const drawCmd = () => cmd.replaceChildren(code(`sf org login web --alias work-org --instance-url ${loginUrl.value.trim()}`));
    loginUrl.addEventListener('input', drawCmd); drawCmd();
    card('sf', 'Salesforce sign-in', !sfOn ? 'todo' : signedIn ? 'done' : 'todo',
      !sfOn ? 'Turned off in config.yaml' : demo ? 'Practice students (demo)' : who.error ? `Not working: ${who.error}` : `Signed in as ${who.username}`,
      [h('p', { class: 'muted' }, 'Which Salesforce sign-in should Constellation use? Your password never goes into Constellation.'),
        h('div', { class: 'f-row' }, field('Use this sign-in', orgSel, 'Pick demo to practise without touching Salesforce.'), h('div', { class: 'f f-end' }, find)),
        h('div', { class: 'dc-actions' }, saveBtn('Save sign-in', () => ({ salesforce: { org: orgSel.value, ...(orgSel.value !== 'demo' ? { linkField: sf.orgs.includes(orgSel.value) ? undefined : 'WhatId', loginUrl: orgSel.value === sf.org || !sf.orgs.includes(orgSel.value) ? loginUrl.value.trim() : undefined } : {}) } }))),
        who.error && !demo ? h('p', { class: 'error small' }, `Salesforce said: ${who.error}`) : null,
        h('details', { class: 'help' }, h('summary', {}, 'Sign in again, or as someone else'),
          ...(linux
            ? [h('p', { class: 'small' }, 'Easiest: in a terminal, run the line below, sign in on the page that opens, then click Find my sign-in above. It keeps all your settings.'),
              h('div', {}, code('constellation signin'))]
            : [h('p', { class: 'small' }, 'Easiest: run the Constellation installer again and tick "Go through every connection step again". It has a Sign in to Salesforce page and keeps all your settings.'),
              h('p', { class: 'small' }, 'Or paste this line into PowerShell, sign in on the page that opens, then click Find my sign-in above.'),
              field('Salesforce address', loginUrl), h('div', {}, cmd)]))]);
  }

  // 3 · report links
  {
    const main = input(sf.reportId, { placeholder: 'Paste the report\'s address from Salesforce', inputmode: 'url' });
    let extra = structuredClone(st.reports || []);
    const list = h('div', { class: 'stack-s' });
    const drawList = () => list.replaceChildren(...extra.map((r, i) => {
      const n = input(r.name, { placeholder: 'Name, e.g. Graduates', maxlength: 60 });
      const l = input(r.reportId, { placeholder: 'Report address or ID', inputmode: 'url' });
      n.addEventListener('input', () => { r.name = n.value; }); l.addEventListener('input', () => { r.reportId = l.value; });
      const rm = h('button', { type: 'button', class: 'link' }, 'remove');
      rm.addEventListener('click', () => { extra.splice(i, 1); drawList(); });
      return h('div', { class: 'f-row rep-row' }, field('Name', n), field('Report link', l), rm);
    }), extra.length ? '' : h('p', { class: 'muted small' }, 'No extra reports yet.'));
    drawList();
    const add = h('button', { type: 'button' }, '+ Add another report');
    add.addEventListener('click', () => { extra.push({ key: newId(), name: '', reportId: '' }); drawList(); list.querySelector('.rep-row:last-of-type input')?.focus(); });
    const saveAll = h('button', { type: 'button', class: 'primary' }, 'Save report links');
    saveAll.addEventListener('click', async () => {
      saveAll.disabled = true;
      try {
        if (main.value.trim() && main.value.trim() !== sf.reportId) {
          await save({ salesforce: { report: main.value } }, 'Student report saved');
          // Match the new report's columns (name, phone, email) straight away.
          try { await api('/api/salesforce/auto-fields', { method: 'POST' }); } catch { /* the Report fields card shows what is missing */ }
        }
        await saveLayout({ reports: extra.filter((r) => r.name.trim() || String(r.reportId).trim()) });
        K.dirty(); clearData(); openCard = 'fields'; toast('Report links saved', 'good'); redraw();
      } catch (e) { toast(e.message, 'bad', 9000); saveAll.disabled = false; }
    });
    card('reports', 'Report links', reportOk ? 'done' : 'todo',
      demo ? 'Demo mode has no report' : !sf.reportId ? 'Paste your student report link' : cols.error ? `Can't read the report: ${cols.error}` : `"${cols.name}" · ${cols.rows} rows${st.reports.length ? ` · plus ${st.reports.length} more` : ''}`,
      [h('p', { class: 'muted' }, 'Which Salesforce report lists your students? Paste its address. Constellation only reads it.'),
        field('Your student report', demo ? h('p', { class: 'muted small' }, 'Not available in demo mode.') : main, 'Open the report in Salesforce and copy the whole address bar.'),
        h('h3', { class: 'sub' }, 'More reports (optional)'),
        h('p', { class: 'muted small' }, 'Other reports for your dashboards. You can also add one while editing a dashboard.'),
        list, h('div', { class: 'dc-actions' }, add, demo ? null : saveAll), more('Your student report')]);
  }

  // 4 · report fields
  {
    const columns = cols.columns || [];
    const opts = (blank) => [['', blank], ...columns.map((c) => [c.api, `${c.label || c.api}${c.sampleLabel ? `  (e.g. ${String(c.sampleLabel).slice(0, 24)})` : ''}`])];
    const guess = (...words) => columns.find((c) => words.every((w) => String(c.label || '').toLowerCase().includes(w)))?.api || '';
    const toApi = (v) => columns.find((c) => c.api === v || c.label === v)?.api || '';
    const names = String(sf.nameCol || '').split(/\s+/).filter(Boolean).map(toApi);
    const picks = {};
    const pick = (key, label, cur, blank, hint, suggestion) => {
      const val = toApi(cur) || '';
      const sel = select(opts(blank), val || suggestion || '');
      picks[key] = sel;
      return field(label, sel, !val && suggestion ? 'Suggested from the column name. Check it, then save.' : hint);
    };
    const need = [
      pick('name1', 'Student name', names[0], 'Pick a column', 'The column whose link opens the student\'s record.', columns.find((c) => c.api === 'CUST_NAME')?.api || guess('name')),
      pick('name2', 'Second name column (only if first and last are separate)', names[1], 'Not needed'),
      pick('phoneCol', 'Phone number', sf.phoneCol, 'None', 'Call, Copy # and Text use this.', guess('phone')),
      pick('emailCol', 'Email', sf.emailCol, 'None', 'Email and Email the class use this.', guess('email')),
      pick('contactCol', 'Contact ID (optional)', sf.contactCol, 'None', 'Lets "reached this week" also count logs saved on the Contact.', guess('contact', 'id')),
    ];
    const link = select([['WhatId', 'The record in the name column (Student Program). Recommended.'], ['WhoId', 'The Contact']], sf.linkField);
    const AUTO = { gradeCol: ['Grade', 'Canvas Course GPA'], hoursCol: ['Hours', 'Total Hours (Canvas/Flex + Attendance)'], lastAttendanceCol: ['Last attended', 'Last Date of Attendance'], lastActivityCol: ['Last activity', 'Student Program: Last Activity Date'],
      gradedCol: ['Last graded work', 'Canvas Grade Last updated'], labsCol: ['Labs completed', 'Canvas Learning Labs Completed'], socCol: ['Student of Concern', 'Student of Concern'], courseCol: ['Course name', 'Course Name'] };
    const optional = Object.entries(AUTO).map(([key, [label, auto]]) => {
      const found = columns.some((c) => String(c.label || '').trim().toLowerCase() === auto.toLowerCase());
      return pick(key, label, sf[key], found ? `Automatic: found "${auto}"` : `Automatic: looks for "${auto}" (not in this report)`);
    });
    const extras = new Set(sf.extraColumns.map((x) => columns.find((c) => c.api === x || c.label === x)?.label).filter(Boolean));
    const extraBox = h('div', { class: 'dc-checks' }, columns.map((c) => {
      const cb = h('input', { type: 'checkbox', checked: extras.has(c.label) });
      cb.addEventListener('change', () => (cb.checked ? extras.add(c.label) : extras.delete(c.label)));
      return h('label', { class: 'f-check' }, cb, c.label || c.api);
    }));
    const collect = () => ({ salesforce: { nameCol: [picks.name1.value, picks.name2.value].filter(Boolean).join(' '), phoneCol: picks.phoneCol.value, emailCol: picks.emailCol.value, contactCol: picks.contactCol.value, linkField: link.value,
      ...Object.fromEntries(Object.keys(AUTO).map((k) => [k, picks[k].value])), extraColumns: [...extras] } });
    card('fields', 'Report fields', fieldsOk ? 'done' : 'todo',
      demo ? 'Demo mode uses built-in practice fields.' : !reportOk ? 'Add your report link first' : fieldsOk ? `Name, ${sf.phoneCol ? 'phone' : 'no phone'}, ${sf.emailCol ? 'email' : 'no email'} matched` : 'Pick which column is which',
      demo || !reportOk ? [h('p', { class: 'muted' }, demo ? 'Nothing to set in demo mode.' : 'Save your report link first. Its columns then appear here.')]
        : [h('p', { class: 'muted' }, `Constellation matched the columns of "${cols.name}" for you. Change one only if it picked the wrong column.`),
          h('h3', { class: 'sub' }, 'Who the student is'), h('div', { class: 'f-grid' }, need),
          field('Logs are saved on', link, 'Where the "Log a Call" Task goes when you click Log.'),
          h('h3', { class: 'sub' }, 'Numbers for the charts and alerts'),
          h('p', { class: 'muted small' }, 'Leave these on Automatic.'), h('div', { class: 'f-grid' }, optional),
          h('h3', { class: 'sub' }, 'Extra columns to show in the Dashboard table'), extraBox,
          h('div', { class: 'dc-actions' }, saveBtn('Save fields', collect, async () => { try { await api('/api/salesforce/roster?force=1'); toast('Fields saved. Your students loaded.', 'good'); } catch (e) { toast(`Saved, but the report didn't load: ${e.message}`, 'bad', 10000); } redraw(); }))]);
  }

  // 5 · Vonage
  {
    const numIn = input('', { placeholder: 'Your own cell number', inputmode: 'tel', autocomplete: 'tel' });
    const test = h('button', { type: 'button' }, 'Test a call');
    test.addEventListener('click', () => {
      const d = numIn.value.replace(/[^0-9+]/g, '');
      if (d.replace(/\D/g, '').length < 10) { numIn.focus(); return toast('Type a 10-digit number to test with.', 'bad'); }
      const a = h('a', { href: `tel:${d}` }); document.body.append(a); a.click(); a.remove();
    });
    const ok = h('input', { type: 'checkbox', checked: !!st.setup.vonage });
    ok.addEventListener('change', async () => { await saveLayout({ setup: { ...st.setup, vonage: ok.checked } }); redraw(); });
    card('vonage', 'Vonage (calls)', st.setup.vonage ? 'done' : 'todo', st.setup.vonage ? 'Call buttons open Vonage' : 'Do you call students with Vonage?',
      [h('p', { class: 'muted' }, 'Do you call students with the Vonage app? Test it once: type your own cell number and click Test a call. Vonage should open with the number filled in.'),
        h('div', { class: 'f-row' }, field('Your cell number', numIn), h('div', { class: 'f f-end' }, test)),
        h('label', { class: 'f-check' }, ok, 'Vonage opened. It works.'),
        more('Vonage')]);
  }

  // 6 · Text Request
  {
    const TR_APP = 'https://app.textrequest.com/';
    const BLIND = 'constellation:trBlind';
    const isBlind = () => { try { return localStorage.getItem(BLIND) === '1'; } catch { return false; } };
    const mode = select([['ext', 'The Text Request Chrome extension (recommended)'], ['url', 'Just open a web page (I\'ll paste the number myself)']], sf.textRequestUrl ? 'url' : 'ext');
    const url = input(sf.textRequestUrl, { placeholder: 'https://…', inputmode: 'url' });
    const urlF = field('Page to open', url, 'For example your school\'s Text Request compose page.');
    const showIcon = h('input', { type: 'checkbox', checked: sf.showTextIcon });
    const showF = h('label', { class: 'f-check' }, showIcon, 'Show the extension\'s own green paper airplanes next to the numbers.');
    const check = h('input', { type: 'checkbox', checked: !isBlind() });
    check.addEventListener('change', () => { try { if (check.checked) localStorage.removeItem(BLIND); else localStorage.setItem(BLIND, '1'); } catch { /* private mode */ } });
    const checkF = h('label', { class: 'f-check' }, check, 'After I click Text, check that Text Request opened and tell me if it didn\'t.');
    const sync = () => { urlF.hidden = mode.value !== 'url'; showF.hidden = checkF.hidden = mode.value === 'url'; };
    mode.addEventListener('change', sync); sync();

    // Try it here with your own number: the same one-click Text button as in Outreach.
    const numIn = input('', { placeholder: 'Your own cell number', inputmode: 'tel', autocomplete: 'tel' });
    const sample = h('div', { class: 'sf-row tr-sample', hidden: true });
    const wrap = h('div', {}, sample);
    let mine = new WeakSet();
    let last = null;
    let stopHide = null;
    const outcome = h('p', { class: 'small tr-outcome', hidden: true });
    const say = (text, kind) => { outcome.textContent = text; outcome.className = `small tr-outcome ${kind}`; outcome.hidden = false; };
    const report = (res, how) => {
      last = { ...res, how };
      if (!res.found) return say('Text Request isn\'t on this page: its extension didn\'t mark the number. Check that it is added to Chrome and switched on, press F5 and try again.', 'bad');
      if (res.opened) return say('It works. Text Request opened for your number.', 'good');
      if (how === 'pressed from code') return say('Text Request was still getting ready. Click Text once more.', 'muted');
      say(res.refused?.length ? 'Constellation\'s own safety rules stopped the extension. Click Copy details and send them to whoever supports Constellation.'
        : 'The click reached the extension, but nothing opened. Are you signed in on the Text Request website? Click Sign in to Text Request above, then try again.', 'bad');
    };
    const tryBtn = h('button', { type: 'button', class: 'sf-text' }, 'Text');
    tryBtn.addEventListener('click', async () => { say('Opening…', 'muted'); report(await openTextRequest(sample, mine), 'pressed from code'); });
    armText(wrap, () => mine, { onClick: async (btn, opened) => { say('Opening…', 'muted'); const signs = await opened; report({ found: true, opened: signs.length > 0, signs, refused: [] }, 'real click'); } });
    const show = h('button', { type: 'button' }, 'Show my number');
    show.addEventListener('click', () => {
      const d = numIn.value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (d.length !== 10) { numIn.focus(); return toast('Type a 10-digit number to test with.', 'bad'); }
      sample.replaceChildren(
        h('div', { class: 'sf-who' }, h('div', {}, h('div', { class: 'sf-name' }, 'Test student'), h('div', { class: 'muted small' }, h('span', { class: 'sf-phone' }, `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`), ' · test@example.com'))),
        h('div', { class: 'sf-btns' }, tryBtn));
      sample.hidden = false;
      mine = new WeakSet([sample, ...sample.querySelectorAll('*')]);
      stopHide?.();
      stopHide = sf.showTextIcon ? null : hideForeign(wrap, mine);
      say('Now click Text. Text Request should open for your number.', 'muted');
    });
    // What the extension put on this page, as plain text, for whoever supports Constellation.
    const details = area('', { rows: 6, readonly: true, class: 'tr-details', 'aria-label': 'Text Request details', hidden: true });
    const copyDetails = h('button', { type: 'button', class: 'link' }, 'Copy details for support');
    copyDetails.addEventListener('click', async () => {
      if (sample.hidden) return toast('Type your number and click Show my number first.', 'bad');
      details.value = describe(sample, mine, last, (document.getElementById('railFoot')?.textContent || '').split(' ')[0]);
      details.hidden = false;
      try { await navigator.clipboard.writeText(details.value); toast('Details copied. Paste them to whoever helps you with Constellation.', 'good', 6000); } catch { details.select(); toast('Select the text in the box and press Ctrl+C.', 'bad'); }
    });
    const ok = h('input', { type: 'checkbox', checked: !!st.setup.text });
    ok.addEventListener('change', async () => { await saveLayout({ setup: { ...st.setup, text: ok.checked } }); redraw(); });
    const store = h('a', { class: 'btn', href: 'https://chromewebstore.google.com/search/Text%20Request', target: '_blank', rel: 'noopener' }, 'Get the Chrome extension');
    const signIn = h('a', { class: 'btn', href: TR_APP, target: '_blank', rel: 'noopener' }, 'Sign in to Text Request');
    card('text', 'Text Request (texts)', st.setup.text ? 'done' : 'todo', st.setup.text ? (sf.textRequestUrl ? 'Text opens your Text Request page' : 'Text opens Text Request for the student\'s number') : 'Do you text students with Text Request?',
      [h('p', { class: 'muted' }, 'Do you text students with Text Request? Two things make the Text button work:'),
        h('p', {}, '1. The Text Request extension is added to Chrome. ', store),
        h('p', {}, '2. You are signed in on the Text Request website, in Chrome. The extension alone is not enough. ', signIn),
        h('p', { class: 'muted' }, 'Then test it with your own cell number:'),
        h('div', { class: 'f-row' }, field('Your cell number', numIn), h('div', { class: 'f f-end' }, show)), wrap,
        outcome, details,
        h('label', { class: 'f-check' }, ok, 'Text Request opened. It works.'),
        h('details', { class: 'help' }, h('summary', {}, 'Options'),
          field('When I click Text, open', mode), urlF, showF, checkF,
          h('div', { class: 'dc-actions' }, saveBtn('Save', () => ({ salesforce: { textRequestUrl: mode.value === 'url' ? url.value : '', showTextIcon: mode.value === 'ext' && showIcon.checked } })), copyDetails)),
        more('Text Request')]);
  }

  // 7 · Google Calendar
  {
    const body = [];
    let status = 'todo', summary = 'Do you want your Google Calendar here?';
    if (!calOn) { summary = 'Turned off in config.yaml'; body.push(h('p', { class: 'muted' }, 'Set panels.calendar.enabled: true in config\\config.yaml, then start Constellation again.')); } else {
      if (cal?.connected) { status = 'done'; summary = cal.demo ? 'Practice events (demo calendar)' : `Connected${cal.account ? ` · ${cal.account}` : ''}`; } else if (cal?.configured) summary = 'One click left: Connect';
      const file = h('input', { type: 'file', accept: '.json,application/json' });
      file.addEventListener('change', async () => {
        try {
          const j = JSON.parse(await file.files[0].text());
          await api('/api/calendar/client', { method: 'POST', body: j });
          toast('File added. Now click Connect.', 'good'); openCard = 'cal'; redraw();
        } catch (e) { toast(e instanceof SyntaxError ? 'That file isn\'t the JSON file from Google.' : e.message, 'bad', 9000); }
      });
      const connect = h('button', { type: 'button', class: 'primary', disabled: !cal?.configured }, 'Connect Google Calendar');
      connect.addEventListener('click', async () => { connect.disabled = true; try { sessionStorage.setItem('constellation:return', location.hash); location.href = (await api('/api/calendar/auth/start')).url; } catch (e) { connect.disabled = false; toast(e.message, 'bad', 8000); } });
      const disc = h('button', { type: 'button' }, 'Disconnect');
      disc.addEventListener('click', async () => { if (!confirm('Disconnect Google Calendar from Constellation?')) return; await api('/api/calendar/disconnect', { method: 'POST' }); location.reload(); });
      const calId = input(st.calendar.calendarId, { maxlength: 200 });
      if (cal?.connected) {
        body.push(h('p', { class: 'muted' }, cal.demo ? 'Showing practice events. Turn off demo in config.yaml to connect your own calendar.' : 'Your Google Calendar is connected. Constellation can only read your events.'),
          cal.demo || cal.lists ? null : h('p', { class: 'muted' }, 'To also see the calendars you subscribe to, click Connect once more. Google asks for one more thing: to see the list of your calendars.'),
          cal.demo || cal.lists ? null : h('p', {}, connect),
          cal.demo ? null : h('p', {}, disc));
      } else {
        body.push(h('p', { class: 'muted' }, 'Do you want your Google Calendar in Constellation? Choose the Google OAuth client JSON file, then click Connect. Constellation can only read your events.'),
          field('Google OAuth client file (.json)', h('span', { class: 'f-inline' }, file, cal?.configured ? h('span', { class: 'status live' }, 'FILE ADDED') : null), 'Don\'t have the file? Skip this for now. Everything else works without it.'),
          h('p', {}, connect));
      }
      body.push(
        h('details', { class: 'help' }, h('summary', {}, 'Options'),
          field('Main calendar', calId, '"primary" is your own calendar. Calendars you subscribe to in Google Calendar are added by themselves: switch each one on or off on the Calendar page.'),
          h('div', { class: 'dc-actions' }, saveBtn('Save', () => ({ calendar: { calendarId: calId.value } })))),
        more('Google Calendar'),
        cal?.error ? h('p', { class: 'error small' }, cal.error) : null);
    }
    card('cal', 'Google Calendar', status, summary, body);
  }

  // 8 · messages
  {
    const t = { textTemplate: area(sf.textTemplate, { rows: 3 }), emailSubject: input(sf.emailSubject), emailTemplate: area(sf.emailTemplate, { rows: 6 }), massEmailSubject: input(sf.massEmailSubject), massEmailTemplate: area(sf.massEmailTemplate, { rows: 6 }) };
    const subj = area(sf.subjects.join('\n'), { rows: Math.max(6, sf.subjects.length + 1), spellcheck: 'false' });
    card('msg', 'Messages and log buttons', 'optional', 'Your text, email and "Log" wording',
      [h('p', { class: 'muted' }, '{first} becomes the student\'s first name. {me} becomes your first name.'),
        field('Text message', t.textTemplate), h('div', { class: 'f-row' }, field('Email subject', t.emailSubject), field('Class email subject', t.massEmailSubject)),
        h('div', { class: 'f-row' }, field('Email', t.emailTemplate), field('Class email', t.massEmailTemplate)),
        field('Log buttons, one per line', subj, 'Button label, then |, then the subject saved in Salesforce. The first nine get keys 1 to 9.'),
        h('div', { class: 'dc-actions' }, saveBtn('Save messages', () => ({ salesforce: { ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.value])), subjects: subj.value.split('\n') } })))]);
  }

  // 9 · alerts and class schedule
  {
    const A = sf.attendance;
    const n = (v, min, max, step = 1) => input(v, { type: 'number', min, max, step, class: 'short' });
    const grade = n(sf.gradeThreshold, 0, 100), act = n(sf.activityAlertDays, 1, 60), graded = n(sf.gradedAlertDays, 1, 90), fail = n(A.failAfter, 1, 20), grace = n(A.graceHours, 0, 72, 0.5);
    const start = input(A.classStart, { type: 'time', class: 'short' }), end = input(A.classEnd, { type: 'time', class: 'short' });
    const tz = input(A.timezone, { class: 'mid', list: 'tz-list' });
    const days = DAYS.map((d) => { const cb = h('input', { type: 'checkbox', checked: A.classDays.includes(d), value: d }); return [cb, h('label', { class: 'f-check' }, cb, d)]; });
    card('alerts', 'Alerts and class schedule', 'optional', `Flag under ${sf.gradeThreshold}% · ${A.classDays.join(' ')} ${A.classStart}–${A.classEnd}`,
      [h('div', { class: 'f-row' }, field('Flag grades under (%)', grade), field('No-activity alert after (days)', act), field('No-graded-work alert after (days)', graded)),
        h('h3', { class: 'sub' }, 'Class schedule (for counting missed classes)'),
        h('div', { class: 'f' }, h('span', { class: 'f-l' }, 'Class days'), h('div', { class: 'dc-checks' }, days.map((d) => d[1]))),
        h('div', { class: 'f-row' }, field('Starts', start), field('Ends', end), field('Time zone of those times', tz), h('datalist', { id: 'tz-list' }, ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles'].map((z) => h('option', { value: z })))),
        h('div', { class: 'f-row' }, field('Classes missed in a row that fail the course', fail), field('Hours to wait before counting a class as missed', grace, 'Use this if attendance reaches Salesforce late.')),
        h('div', { class: 'dc-actions' }, saveBtn('Save alerts', () => ({ salesforce: { gradeThreshold: grade.value, activityAlertDays: act.value, gradedAlertDays: graded.value,
          attendance: { classDays: days.filter((d) => d[0].checked).map((d) => d[0].value), classStart: start.value, classEnd: end.value, timezone: tz.value.trim(), failAfter: fail.value, graceHours: grace.value } } })))]);
  }

  // 10 · appearance
  {
    const size = select([['small', 'Small'], ['standard', 'Standard'], ['large', 'Large'], ['xlarge', 'Extra large']], st.ui?.fontSize || 'standard');
    size.addEventListener('change', async () => {
      try { await saveLayout({ ui: { fontSize: size.value } }); K.applyUi(state.st.ui); openCard = 'look'; redraw(); } catch (e) { toast(e.message, 'bad', 8000); }
    });
    const theme = select(THEMES, st.ui?.theme || 'night');
    theme.addEventListener('change', async () => {
      K.applyUi({ ...state.st.ui, theme: theme.value }); // show it at once; the save follows
      try { await saveLayout({ ui: { theme: theme.value } }); K.applyUi(state.st.ui); K.dirty(); openCard = 'look'; redraw(); } catch (e) { toast(e.message, 'bad', 8000); }
    });
    const themeName = Object.fromEntries(THEMES)[st.ui?.theme || 'night'].replace(/ \(.*\)$/, '');
    card('look', 'Appearance', 'optional', `Theme: ${themeName} · Text size: ${{ small: 'small', standard: 'standard', large: 'large', xlarge: 'extra large' }[st.ui?.fontSize || 'standard']}`,
      [h('div', { class: 'f-row' },
        field('Theme', theme, 'Polaris and Eclipse are glass. Dusk is warm for late classes. Quiet Paper is the calmest.'),
        field('Text size', size, 'Changes right away, for everything in Constellation on this computer.'))]);
  }

  // 11 · share
  {
    const file = h('input', { type: 'file', accept: '.json,application/json' });
    file.addEventListener('change', async () => {
      try {
        const j = JSON.parse(await file.files[0].text());
        if (!confirm('Use this setup file? It replaces your report links, report fields, dashboards and menu items. Your name, email and sign-ins are not touched.')) { file.value = ''; return; }
        const r = await api('/api/settings/import', { method: 'POST', body: j });
        toast('Setup loaded.', 'good', 5000);
        setTimeout(() => location.reload(), 1200);
      } catch (e) { toast(e instanceof SyntaxError ? 'That isn\'t a Constellation setup file.' : e.message, 'bad', 9000); }
    });
    card('share', 'Share your setup with teammates', 'optional', 'One file with your reports, fields, dashboards and menu items',
      [h('p', { class: 'muted' }, 'A setup file carries your report links, which column is which, message templates, alert numbers, dashboards and menu items. No names, emails, sign-ins or student data. Teammates pick it in the installer (on Linux: constellation setup) and sign in as themselves.'),
        h('div', { class: 'f-row' },
          h('div', { class: 'f' }, h('span', { class: 'f-l' }, 'Give yours to a teammate'), h('a', { class: 'btn', href: '/api/settings/export', download: 'constellation-team-setup.json' }, 'Download setup file')),
          h('div', { class: 'f' }, h('span', { class: 'f-l' }, 'Use a teammate\'s'), file))]);
  }

  // ── draw ─────────────────────────────────────────────────────────
  const must = cards.filter((c) => c.status !== 'optional');
  const done = must.filter((c) => c.status === 'done').length;
  const next = must.find((c) => c.status !== 'done');
  const PILL = { done: ['live', 'CONNECTED'], todo: ['gold', 'TO DO'], optional: ['soft', 'OPTIONAL'] };

  if (!openCard || !cards.some((c) => c.id === openCard)) openCard = next?.id || null;
  const bar = h('div', { class: 'sf-bar set-bar', 'aria-hidden': 'true' }, h('i'));
  bar.firstChild.style.width = `${Math.round((done / must.length) * 100)}%`;
  el.append(h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, 'Settings'),
    h('p', { class: 'muted lead' }, done === must.length ? 'Everything is connected.' : `${done} of ${must.length} connected. Next: ${next.title}.`), bar)));
  if (demo) el.append(h('div', { class: 'sf-alert warn' }, b('Demo mode. '), 'You are looking at practice students. Pick your Salesforce sign-in in card 2 to see your own.'));
  cards.forEach((c, i) => {
    const d = h('details', { class: 'box set-card', id: `set-${c.id}`, open: c.id === openCard },
      h('summary', {}, h('span', { class: 'set-n mono' }, String(i + 1)), h('span', { class: 'set-t' }, h('span', { class: 'set-title' }, c.title), h('span', { class: 'muted small' }, c.summary)),
        h('span', { class: `status ${PILL[c.status][0]}` }, c.status === 'done' && !['sf', 'cal', 'vonage', 'text'].includes(c.id) ? 'DONE' : PILL[c.status][1])),
      h('div', { class: 'set-body' }, c.body));
    d.addEventListener('toggle', () => { if (d.open) { openCard = c.id; for (const o of el.querySelectorAll('details.set-card[open]')) if (o !== d) o.open = false; } else if (openCard === c.id) openCard = '-'; });
    el.append(d);
  });
  el.append(h('p', { class: 'muted small' }, 'To change a dashboard, open it and click Edit dashboard. Settings are saved in data\\settings.json on this computer.'));
}
