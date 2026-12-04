const test = require('node:test');
const assert = require('node:assert/strict');
const { page, makeHost, waitFor, JSDOM } = require('./helpers.cjs');

test('QuickParser extracts priority, date, academic type, and tags while preserving normal titles', async t => {
  const p = await page('index.html');
  t.after(p.close);

  const parsed = p.win.QuickParser.parse('精读 Attention Is All You Need !高 @明天 #Transformer ~研读');
  assert.equal(parsed.title, '精读 Attention Is All You Need');
  assert.equal(parsed.priority, 'high');
  assert.equal(parsed.academicType, 'literature_reading');
  assert.equal(parsed.category, '论文研读');
  assert.deepEqual([...parsed.tags], ['Transformer']);

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  assert.equal(parsed.dueDate, p.Utils.toDateISO(tomorrow));

  const plain = p.win.QuickParser.parse('Plain task without tokens');
  assert.equal(plain.title, 'Plain task without tokens');
  assert.equal(plain.tokens.length, 0);
});

test('Matrix view, Literature grouping, incremental DOM reuse, and quick reschedule work end-to-end', async t => {
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const tasks = [
    {
      id: 't1',
      title: 'Urgent paper review',
      priority: 'high',
      dueDate: todayIso,
      completed: false,
      academicType: 'literature_reading',
      zoteroItemKey: 'PAPER_A',
      zoteroLibraryID: 1,
      zoteroItemTitle: 'Paper A Title',
      zoteroAuthors: 'Smith',
      zoteroYear: '2026',
      subtasks: [{ id: 's1', title: 'Read abstract', completed: false }],
      timeEntries: [{ date: today.toISOString(), duration: 1800000 }]
    },
    {
      id: 't2',
      title: 'Long-term experiment',
      priority: 'low',
      dueDate: null,
      completed: false,
      academicType: 'experiment'
    }
  ];

  const p = await page('index.html', { tasks });
  t.after(p.close);

  // 1. Subtask collapse toggle works in-place without destroying DOM node
  const firstCard = p.doc.querySelector('.task-card[data-task-id="t1"]');
  assert.ok(firstCard);
  const toggleBtn = firstCard.querySelector('.subtask-progress-toggle');
  assert.equal(toggleBtn.getAttribute('aria-expanded'), 'true');
  toggleBtn.click();
  assert.equal(toggleBtn.getAttribute('aria-expanded'), 'false');
  assert.ok(firstCard.querySelector('.card-subtasks-container').classList.contains('is-collapsed'));

  // 2. Quick reschedule button updates dueDate
  const reschedBtn = firstCard.querySelector('.btn-quick-reschedule[data-days="3"]');
  reschedBtn.click();
  const plus3 = new Date();
  plus3.setDate(plus3.getDate() + 3);
  const plus3Iso = p.Utils.toDateISO(plus3);
  await waitFor(() => p.TaskManager.getTaskById('t1')?.dueDate === plus3Iso);

  // 3. Literature grouped list renders paper header card
  p.UI.toggleGroupByLiterature();
  assert.ok(p.doc.querySelector('.lit-group-section'));
  assert.match(p.doc.querySelector('.lit-group-title').textContent, /Paper A Title/);
  assert.match(p.doc.querySelector('.lit-group-study-badge').textContent, /30m/);
  p.UI.toggleGroupByLiterature();

  // 4. Matrix view renders 4 quadrants and moves task cleanly
  await p.UI.switchView('matrix');
  assert.equal(p.doc.querySelectorAll('#matrix-view .matrix-quadrant').length, 4);
  await p.TaskManager.moveTaskToMatrixQuadrant('t2', 'do-first');
  assert.equal(p.TaskManager.getTaskById('t2').priority, 'high');
  assert.equal(p.TaskManager.getTaskById('t2').dueDate, todayIso);
});

test('Completed list folds beyond 30 items and CommandPalette generates weekly report', async t => {
  const tasks = Array.from({ length: 35 }, (_, i) => ({
    id: `done_${i}`,
    title: `Completed item ${i}`,
    completed: true,
    completedAt: new Date().toISOString(),
    priority: 'medium'
  }));
  const p = await page('index.html', { tasks });
  t.after(p.close);

  assert.equal(p.doc.querySelectorAll('.task-card').length, 30);
  const expandBtn = p.doc.querySelector('.btn-expand-completed');
  assert.ok(expandBtn);
  assert.match(expandBtn.textContent, /5/);
  expandBtn.click();
  assert.equal(p.doc.querySelectorAll('.task-card').length, 35);

  // CommandPalette opens via Ctrl+K and builds weekly report markdown
  p.doc.dispatchEvent(new p.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  assert.equal(p.win.CommandPalette.dialog.open, true);
  const report = p.win.CommandPalette.generateWeeklyReportMarkdown();
  assert.match(report, /科研周报/);
  assert.match(report, /35/);
});

test('Enhanced batch reschedule and priority operations update selected tasks atomically', async t => {
  const tasks = [
    { id: 'b1', title: 'Batch 1', priority: 'low', completed: false, dueDate: '2026-01-01', status: 'overdue' },
    { id: 'b2', title: 'Batch 2', priority: 'medium', completed: false, dueDate: null }
  ];
  const p = await page('index.html', { tasks });
  t.after(p.close);

  p.TaskManager.setSelectionMode(true);
  p.TaskManager.toggleSelection('b1');
  p.TaskManager.toggleSelection('b2');
  const count = await p.TaskManager.batchReschedule(0);
  assert.equal(count, 2);
  assert.equal(p.TaskManager.getTaskById('b1').dueDate, p.Utils.getTodayISO());
  assert.equal(p.TaskManager.getTaskById('b1').status, 'todo');

  p.TaskManager.setSelectionMode(true);
  p.TaskManager.toggleSelection('b2');
  await p.TaskManager.batchSetPriority('high');
  assert.equal(p.TaskManager.getTaskById('b2').priority, 'high');
});

test('Host zoteroContext service provides hierarchy collections, QuickCopy citations, rich reader context, and ItemPane timer', async t => {
  const native = makeHost();
  const paper = {
    id: 101,
    key: 'CTX_PAPER',
    libraryID: 1,
    isRegularItem: () => true,
    getField: f => ({ title: 'Deep Zotero Integration', date: '2026', publicationTitle: 'Nature AI', DOI: '10.1000/test' })[f] || '',
    getCreators: () => [{ firstName: 'Ada', lastName: 'Lovelace' }],
    getTags: () => [{ tag: 'AI' }],
    getCollections: () => [202]
  };
  const pdf = { id: 102, key: 'CTX_PDF', libraryID: 1, parentItemID: 101, isAttachment: () => true, isPDFAttachment: () => true };
  const cols = [
    { id: 201, key: 'ROOT', name: 'Research', parentID: null, getChildItemsCount: () => 5 },
    { id: 202, key: 'SUB', name: 'NLP', parentID: 201, getChildItemsCount: () => 3 }
  ];
  native.context.Zotero.Items.get = id => (id === 101 ? paper : id === 102 ? pdf : null);
  native.context.Zotero.Items.getByLibraryAndKey = (_lib, key) => (key === 'CTX_PAPER' ? paper : key === 'CTX_PDF' ? pdf : null);
  native.context.Zotero.Collections = {
    get: id => cols.find(c => c.id === id) || null,
    getByLibrary: () => cols
  };
  native.context.Zotero.Reader = {
    getByTabID: () => ({
      itemID: 102,
      state: { pageIndex: 11 },
      getSelectedText: async () => 'Key theoretical result'
    })
  };
  native.context.Zotero.QuickCopy = {
    getContentFromItems: () => ({ text: 'Lovelace, A. (2026). Deep Zotero Integration. Nature AI.' })
  };

  const hierarchy = native.host.getZoteroCollections(1);
  assert.equal(hierarchy[1].path, 'Research / NLP');

  const textCite = await native.host.formatItemCitation('CTX_PAPER', 1, 'text');
  assert.match(textCite, /Lovelace, A\. \(2026\)/);
  const bibCite = await native.host.formatItemCitation('CTX_PAPER', 1, 'bibtex');
  assert.match(bibCite, /@article\{/);
  assert.match(bibCite, /doi = \{10\.1000\/test\}/);
  const mdCite = await native.host.formatItemCitation('CTX_PAPER', 1, 'markdown');
  assert.match(mdCite, /\[Deep Zotero Integration/);

  await native.host.addLiteratureReadingTask(paper, { profileID: 'general' });
  const fakeWin = {
    Zotero_Tabs: { selectedTab: { id: 'tab-r', type: 'reader', data: { itemID: 102 } } }
  };
  const ctx = await native.host.getRichActiveContext(fakeWin);
  assert.equal(ctx.isReader, true);
  assert.equal(ctx.pageNum, 12);
  assert.equal(ctx.selectedText, 'Key theoretical result');
  assert.equal(ctx.item.collections[0].name, 'NLP');
  assert.equal(ctx.taskSummary.total, 1);

  // ItemPane inline timer & quick subtask input
  const dom = new JSDOM('<body><div id="pane"></div></body>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const body = doc.getElementById('pane');
  native.host.registerItemPaneSection();
  const pane = native.pane();
  const refresh = async () => {
    pane.onRender({ doc, body, item: paper });
    await pane.onAsyncRender({ doc, body, item: paper });
  };
  pane.onInit({ doc, body, item: paper, refresh });
  t.after(() => pane.onDestroy({ body }));
  await refresh();

  const timerBtn = body.querySelector('.td-task-timer');
  assert.ok(timerBtn);
  timerBtn.click();
  await waitFor(() => Object.keys(native.disk().activeTimers || {}).length === 1);
  await refresh();
  assert.match(body.querySelector('.td-task-timer').textContent, /计时中/);

  const subInput = body.querySelector('.td-subtask-quick-input');
  assert.ok(subInput);
  subInput.value = 'Verify theorem 2';
  subInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await waitFor(() => native.disk().tasks[0].subtasks.some(s => s.title === 'Verify theorem 2'));

  // Harmonized Zotero 10-12 native sidebar tokens & structured layout metrics
  const paneStyle = doc.getElementById('todolist-itempane-styles')?.textContent || '';
  assert.match(paneStyle, /--material-background/);
  assert.match(paneStyle, /--material-panedivider/);
  assert.match(paneStyle, /--accent-blue/);
  assert.ok(body.querySelector('.td-header-metrics'));
  const taskCard = body.querySelector('.td-task-card');
  assert.ok(taskCard?.classList.contains('is-prio-medium'));
  assert.equal(taskCard?.dataset.prio, 'medium');
});
