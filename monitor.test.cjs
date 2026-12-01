const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const read = (file) => readFileSync(join(__dirname, file), 'utf8');
const code = read('Code.gs');
const dashboard = read('Dashboard.html');

function load(properties = {}, services = {}) {
  const context = vm.createContext({
    console,
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (key) => properties[key] ?? null }),
    },
    ...services,
  });
  vm.runInContext(code, context);
  return context;
}

test('both source files parse and the manifest specifies V8', () => {
  new vm.Script(code);
  const scripts = Array.from(dashboard.matchAll(/<script>([\s\S]*?)<\/script>/g));
  assert.ok(scripts.length);
  for (const [, script] of scripts) new vm.Script(script);
  assert.equal(JSON.parse(read('appsscript.json')).runtimeVersion, 'V8');
});

test('spreadsheet must be explicit and opens only by the configured ID', () => {
  assert.throws(() => load().getOrCreateSpreadsheet(), /SPREADSHEET_ID/);
  const ss = {};
  const project = load({ SPREADSHEET_ID: ' test-sheet ' }, {
    SpreadsheetApp: { openById: (id) => { assert.equal(id, 'test-sheet'); return ss; } },
  });
  assert.equal(project.getOrCreateSpreadsheet(), ss);
  assert.doesNotMatch(code, /getFilesByName/);
});

test('worksheet initialization creates a separate tab and retains existing tabs', () => {
  let existing = null;
  let insertions = 0;
  const calls = [];
  const sheet = {
    appendRow: (headers) => calls.push(['headers', Array.from(headers)]),
    setFrozenRows: (count) => calls.push(['frozen', count]),
    hideColumns: (column) => calls.push(['hidden', column]),
  };
  const ss = {
    getSheetByName: (name) => { assert.equal(name, 'Literature Table'); return existing; },
    insertSheet: (name) => { assert.equal(name, 'Literature Table'); insertions++; return existing = sheet; },
  };
  const project = load();
  assert.equal(project.getOrCreateSheet(ss), sheet);
  assert.equal(project.getOrCreateSheet(ss), sheet);
  assert.equal(insertions, 1);
  assert.deepEqual(calls.slice(1), [['frozen', 1], ['hidden', 18]]);
  assert.equal(calls[0][1].at(-1), 'Tags');
});

test('missing email prevents scheduling and no deployment URL is assumed', () => {
  const project = load({ SPREADSHEET_ID: 'test-sheet' });
  assert.throws(() => project.setupTriggers(), /DIGEST_EMAIL/);
  assert.equal(project.webAppUrl_(), '');
});

test('trigger setup replaces only daily and weekly project triggers', () => {
  const deleted = [];
  const created = [];
  const handlers = ['runDailyLiteratureSearch', 'runWeeklyDigest', 'maintenanceTick'];
  const project = load({ SPREADSHEET_ID: 'test-sheet', DIGEST_EMAIL: 'owner@example.test' }, {
    ScriptApp: {
      WeekDay: { SATURDAY: 'SATURDAY' },
      getProjectTriggers: () => handlers.map((handler) => ({ getHandlerFunction: () => handler })),
      deleteTrigger: (t) => deleted.push(t.getHandlerFunction()),
      newTrigger: (handler) => {
        const args = [handler];
        const builder = { create: () => created.push(args) };
        for (const name of ['timeBased', 'atHour', 'everyDays', 'onWeekDay', 'inTimezone']) {
          builder[name] = (...values) => { args.push([name, ...values]); return builder; };
        }
        return builder;
      },
    },
  });
  project.setupTriggers();
  assert.deepEqual(deleted, handlers.slice(0, 2));
  assert.deepEqual(created, [
    [handlers[0], ['timeBased'], ['atHour', 8], ['everyDays', 1], ['inTimezone', 'America/Los_Angeles']],
    [handlers[1], ['timeBased'], ['onWeekDay', 'SATURDAY'], ['atHour', 8], ['inTimezone', 'America/Los_Angeles']],
  ]);
});

test('dashboard rejects anonymous access and cross-account actions', () => {
  for (const viewer of ['', 'other@example.test']) {
    const project = load({}, {
      Session: {
        getActiveUser: () => ({ getEmail: () => viewer }),
        getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }),
      },
      HtmlService: { createHtmlOutput: (html) => html },
    });
    assert.match(project.doGet({ parameter: { action: 'rate' } }), /restricted/);
  }
});

test('discovery keeps relevant new papers and rejects duplicates and off-topic records', () => {
  const project = load();
  const ids = new Set();
  const titles = new Set();
  const papers = [];
  const paper = { paperId: 'one', title: 'ChatGPT and adolescent mental health', year: 2026 };
  assert.equal(project.addIfNew(paper, ids, titles, papers, { source: 'test' }), true);
  assert.equal(project.addIfNew({ ...paper, paperId: 'two' }, ids, titles, papers, {}), false);
  assert.equal(project.addIfNew({ paperId: 'three', title: 'Marine geology', year: 2026 }, ids, titles, papers, {}), false);
  assert.equal(papers.length, 1);
});

test('email renders paper metadata as text and only links to web URLs', () => {
  const project = load();
  const paper = {
    title: 'A < B & "C"',
    authors: ["O'Connor"],
    doi: 'mailto:editor@example.test',
    openAccessPdf: { url: 'https://example.test/paper.pdf?x=1&y=2' },
    _methods: 'A < B',
  };
  const email = project.buildPaperCard(paper, true);
  assert.match(email, /A &lt; B &amp; &quot;C&quot;/);
  assert.match(email, /O&#39;Connor/);
  assert.match(email, /https:\/\/example\.test\/paper\.pdf\?x=1&amp;y=2/);
  assert.doesNotMatch(email, /href="mailto:/);
  assert.match(project.buildTop3Section([paper]), /A &lt; B &amp; &quot;C&quot;/);
});

test('paper import stores formula-like strings as literal text and keeps numeric cells', () => {
  let row;
  const project = load({}, { Utilities: { formatDate: () => '2026-11-30' } });
  const sheet = {
    getLastRow: () => 1,
    getRange: () => ({ setValues: (rows) => { [row] = rows; } }),
  };
  project.appendPapersToSheet(sheet, [{
    title: '=1+1',
    _methods: ' +Notes',
    citationCount: 7,
    openAccessPdf: { url: 'file:///paper.pdf' },
  }]);
  assert.equal(row[3], "'=1+1");
  assert.equal(row[9], "' +Notes");
  assert.equal(row[12], 7);
  assert.equal(row[13], '');
});

function loadDashboard() {
  const runner = {
    withSuccessHandler() { return this; },
    withFailureHandler() { return this; },
    dashGetData() {},
  };
  const context = vm.createContext({
    URL,
    document: { getElementById: () => ({ addEventListener() {} }) },
    google: { script: { run: runner } },
  });
  vm.runInContext(dashboard.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  return context;
}

test('dashboard encodes text and event arguments and rejects non-web destinations', () => {
  const context = loadDashboard();
  const id = 'O\'Connor "study"';
  const markup = context.card({ paperId: id, title: 'A < B', doi: 'file:///paper', subjects: [] });
  assert.match(markup, /A &lt; B/);
  assert.doesNotMatch(markup, /href="file:/);
  assert.match(markup, /toggleSel\(&quot;O'Connor \\&quot;study\\&quot;&quot;,this\.checked\)/);
  assert.match(context.tagBtn({ paperId: id }, 'Tag "A"'), /toggleTag\(this,&quot;/);
  const html = context.mdToHtml('[**Paper**](https://example.test/?x=1&y=2) [Local](file:///paper)');
  assert.match(html, /href="https:\/\/example\.test\/\?x=1&amp;y=2"/);
  assert.match(html, /<strong>Paper<\/strong>/);
  assert.doesNotMatch(html, /href="file:/);
});

test('status filters intersect within a shelf and the reading list keeps status and citations visible', () => {
  const app = loadDashboard();
  app.DATA.loadedDay = '2026-11-30';
  app.STATE.shelf = 'week';
  app.STATE.statuses.add('read');
  app.STATE.statuses.add('exemplars');
  const paper = {paperId:'p', title:'Study', dateAdded:'2026-11-29', subjects:[], read:true, exemplar:true, citations:1};
  assert.equal(app.match(paper), true);
  for (const change of [{read:false},{exemplar:false},{dateAdded:'2026-10-01'}]) {
    assert.equal(app.match({...paper,...change}), false);
  }
  assert.match(app.card(paper), />New</);
  assert.match(app.card(paper), />Read</);
  assert.match(app.studyDetails(paper), />1 citation</);
  assert.match(app.studyDetails({...paper,citations:0}), />0 citations</);
});

test('two papers can stay expanded while selecting and comparing studies', () => {
  const app = loadDashboard();
  app.DATA.papers = ['a','b'].map(id => ({paperId:id, title:id, subjects:[], abstract:'Abstract '+id}));
  const button = () => ({nextElementSibling:{hidden:true},setAttribute(){}});
  const first = button();
  app.toggleInline(first,'id:a');
  app.toggleInline(button(),'id:b');
  assert.deepEqual(Array.from(app.STATE.expanded), ['id:a','id:b']);
  assert.match(app.card(app.DATA.papers[1]), /Abstract b/);
  app.toggleInline(first,'id:a');
  assert.equal(app.STATE.expanded.has('id:b'), true);
  assert.equal(app.STATE.expanded.has('id:a'), false);
});
