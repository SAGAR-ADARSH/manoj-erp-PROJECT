/**
 * View-layer smoke test - boots js/app.js (student portal) inside a minimal DOM
 * stub, pointed at the LIVE API, then drives the sidebar path:
 * setView('subject-details') -> openSubject() -> real render.
 *
 * Proves the whole chain works end to end: browser controller -> js/api.js ->
 * Express -> Prisma -> PostgreSQL -> rendered HTML.
 *
 * Run: node tests/view_smoke.test.js
 * Prerequisite: cd server && npx prisma migrate deploy
 */
'use strict';

const path = require('path');
const harness = require('./harness');

// ---------- stubs ----------
harness.installBrowserStubs();
const store = harness.store;

function fakeEl(sel) {
  const el = {
    _sel: sel, innerHTML: '', textContent: '', value: '',
    dataset: {}, style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
    addEventListener(t, fn) { (el._ls = el._ls || {})[t] = fn; },
    appendChild(c) { el.children.push(c); return c; },
    before() {}, insertAdjacentHTML(_, h) { el.innerHTML += h; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    closest() { return null; }, remove() {}, focus() {}, click() {},
    scrollIntoView() {}, offsetHeight: 0, offsetWidth: 0,
  };
  return el;
}

const elCache = new Map();
const docListeners = {};
global.document = {
  readyState: 'complete',
  querySelector: (s) => { if (!elCache.has(s)) elCache.set(s, fakeEl(s)); return elCache.get(s); },
  getElementById: (id) => { const s = '#' + id; if (!elCache.has(s)) elCache.set(s, fakeEl(s)); return elCache.get(s); },
  querySelectorAll: () => [],
  createElement: (t) => fakeEl('<' + t + '>'),
  addEventListener: (t, fn) => { docListeners[t] = fn; },
  body: fakeEl('body'), documentElement: fakeEl('html'), head: fakeEl('head'),
};
global.history = { pushState() {} };
global.scrollTo = () => {};
global.bootstrap = { Modal: class { static getInstance() { return { hide() {} }; } show() {} } };
global.Chart = undefined;
global.Charts = new Proxy({}, { get: () => () => {} });
global.ROLE = 'student';

let passed = 0;
let failed = 0;
const ok = (c, n) => { c ? (passed += 1, console.log('  PASS - ' + n)) : (failed += 1, console.log('  FAIL - ' + n)); };

const sleep = harness.sleep;

/** Poll until the element has content (the API is real, so wait for it). */
async function waitFor(predicate, timeoutMs = 15000, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(intervalMs);
  }
  return false;
}

(async () => {
  const server = await harness.startServer();

  try {
    // Log in against the real API before app.js boots, exactly like login.html does.
    const API = harness.loadApiClient();
    const user = await API.authenticate('manoj.das@bitmesra.ac.in', 'student', '1234');
    console.log(`== Logged in as ${user.name} (${user.roll}) via the live API ==`);
    ok(store.mca_auth_token, 'JWT present in storage');
    ok(JSON.parse(store.mca_current_user).id === 101, 'session user is Manoj (101)');

    // Pure calculation functions are globals in the browser (script tags).
    Object.assign(global, require(path.join(__dirname, '../js/calculations.js')));
    global.API = API;

    console.log('== Booting app.js under the DOM stub ==');
    require(path.join(__dirname, '../js/app.js'));
    if (docListeners['DOMContentLoaded']) docListeners['DOMContentLoaded']();
    const booted = await waitFor(() => document.querySelector('#dashboardContent').innerHTML.length > 500);
    ok(booted, 'dashboard rendered from live data');
    ok(document.querySelector('#headerUserName').textContent.includes('Manoj'),
      'header shows the logged-in student');

    console.log('== Sidebar "Subject Details" with no prior selection ==');
    window.setView('subject-details');
    const view = document.querySelector('#subjectDetailsView');
    const rendered = await waitFor(() => view.innerHTML.length > 5000);
    const html = view.innerHTML;

    ok(rendered, `container rendered rich content (${html.length} chars)`);
    ok(html.includes('Database Management System'), 'auto-selected first subject of Sem 1');
    ok(html.includes('END SEMESTER (50)'), 'end-sem panel rendered');
    ok(html.includes('BEST 2 COUNTED'), 'quiz Best-2 section rendered');
    ok(html.includes('FINAL MARKS'), 'theory total block rendered');
    ok(html.includes('Attendance') || html.includes('attendance'), 'attendance panel rendered');
    ok(!html.includes('Unable to load'), 'no error state');
    ok(!html.includes('skeleton-line'), 'loading skeleton replaced by real content');
    ok(view.dataset.loadedId === '1', `loadedId marker set for subject 1 (got "${view.dataset.loadedId}")`);

    console.log('== Re-entry: navigating away and back ==');
    const before = view.innerHTML;
    window.setView('dashboard');
    await sleep(300);
    window.setView('subject-details');
    await sleep(300);
    ok(view.innerHTML === before, 'cached view shown without a refetch');

    console.log('== Card path: openSubject(2) ==');
    await window.openSubject(2);
    await waitFor(() => view.dataset.loadedId === '2');
    ok(view.innerHTML.length > 5000, 'subject 2 renders via direct open');
    ok(view.dataset.loadedId === '2', 'loadedId switched to 2');
    ok(view.innerHTML.includes('Data Structures'), 'subject 2 content is the DSA subject');

    console.log('== Teacher portal smoke ==');
    await API.authenticate('rajesh.kumar@bitmesra.ac.in', 'teacher', '1234');
    const teacherSubjects = await API.getSubjects({});
    ok(teacherSubjects.length > 0, `teacher subject list loaded (${teacherSubjects.length})`);
    const dash = await API.getDashboard();
    ok(dash.kpis && typeof dash.kpis.studentsCount === 'number', 'teacher dashboard KPIs computed');

    console.log(`\n==== VIEW SMOKE: ${passed} passed, ${failed} failed ====`);
  } finally {
    await harness.stopServer(server);
  }

  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
