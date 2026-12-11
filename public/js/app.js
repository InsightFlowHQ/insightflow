// InsightFlow app: datasets, explorer, query tabs, results, live visualization, imports, dashboard, settings.
(function () {
  const { $, $$, esc, store, api, toast, modal, closeModal, confirmBox, promptBox, download, downloadPost, copyText, fmtNum, compact, bytes, ago, debounce, safeFile } = U;
  const cm = Editor.cm;
  const ENGINE_LABEL = { postgres: 'PostgreSQL', sqlite: 'SQLite' };

  const DEFAULT_SETTINGS = { theme: 'light', fontSize: 15, autoUpper: true, autoSuggest: true, maxRows: 50000, timeoutSec: 120, liveRows: 5000, liveDelay: 600, autoSave: true, autoSaveMin: 5 };
  const A = {
    settings: { ...DEFAULT_SETTINGS, ...store.get('settings', {}) },
    status: null, datasets: [], ds: null, schema: [], dialect: 'postgres',
    tabs: [], tab: null, running: false, lastRun: null, grid: null, resultIdx: 0,
    viz: { open: false, handle: {}, data: null, source: null, live: true, liveSeq: 0 },
  };

  const MAX_IMPORT_MB = 300;

  // ---------------- settings / theme ----------------
  function applySettings() {
    const s = A.settings;
    document.documentElement.dataset.theme = s.theme;
    document.documentElement.style.setProperty('--editor-font', s.fontSize + 'px');
    Editor.setSettings({ autoUpper: s.autoUpper, autoSuggest: s.autoSuggest });
    store.set('settings', s);
    cm.refresh();
  }
  $('#btnTheme').onclick = () => { A.settings.theme = A.settings.theme === 'dark' ? 'light' : 'dark'; applySettings(); redrawViz(); if (!$('#dashboard').classList.contains('hidden')) renderDashboard(); };

  // ---------------- datasets ----------------
  async function loadDatasets() { A.datasets = await api('/api/datasets'); renderDatasets(); }
  function renderDatasets() {
    const sel = $('#datasetSelect');
    sel.innerHTML = A.datasets.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('') + '<option value="__new">+ New dataset…</option>';
    if (A.ds) sel.value = A.ds.id;
    $('#dsList').innerHTML = A.datasets.length ? A.datasets.map((d) => `
      <li data-id="${esc(d.id)}" class="${A.ds && A.ds.id === d.id ? 'active' : ''}" title="${esc(d.description || d.name)}">
        <span class="badge ${d.engine}">${d.engine === 'postgres' ? 'PG' : 'SQLITE'}</span><span class="name">${esc(d.name)}</span>
        <button class="more" data-more="${esc(d.id)}" title="Dataset options">&#8943;</button></li>`).join('')
      : '<div class="empty-note">No datasets yet. Click <b>+ New</b> or <b>Import data</b>.</div>';
  }
  $('#datasetSelect').onchange = (e) => { if (e.target.value === '__new') { e.target.value = A.ds ? A.ds.id : ''; newDatasetDialog(); } else openDataset(e.target.value); };
  $('#dsList').onclick = (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { e.stopPropagation(); datasetMenu(more.dataset.more, more); return; }
    const li = e.target.closest('li[data-id]'); if (li) openDataset(li.dataset.id);
  };
  $('#btnNewDs').onclick = () => newDatasetDialog();

  function datasetMenu(id, anchor) {
    closeMenus();
    const d = A.datasets.find((x) => x.id === id); if (!d) return;
    const m = document.createElement('div'); m.className = 'menu'; m.style.cssText = 'position:fixed';
    const r = anchor.getBoundingClientRect(); m.style.left = r.left + 'px'; m.style.top = r.bottom + 4 + 'px';
    m.innerHTML = `<button data-a="open">Open</button><button data-a="rename">Rename…</button><button data-a="import">Import files into it…</button>
      <button data-a="download">Download (${d.engine === 'sqlite' ? '.sqlite' : '.sql'})</button><button data-a="info">Details</button><hr>
      <button data-a="delete" style="color:var(--red)">Delete…</button>`;
    document.body.appendChild(m); m.dataset.floating = '1';
    m.onclick = async (e) => {
      const a = e.target.dataset.a; m.remove(); if (!a) return;
      if (a === 'open') openDataset(id);
      if (a === 'rename') { const n = await promptBox('Rename dataset', 'Name', d.name); if (n) { await api(`/api/datasets/${id}`, { method: 'PATCH', json: { name: n } }); await loadDatasets(); if (A.ds && A.ds.id === id) { A.ds.name = n; renderDsInfo(); } } }
      if (a === 'import') { if (!A.ds || A.ds.id !== id) await openDataset(id); importDialog([]); }
      if (a === 'download') { window.location = `/api/datasets/${id}/download`; }
      if (a === 'info') showDatasetInfo(d);
      if (a === 'delete') {
        if (await confirmBox('Delete dataset', `Delete <b>${esc(d.name)}</b>? It is moved to InsightFlow's <code>data/.trash</code> folder, so you can still recover it by hand.`, 'Delete', true)) {
          await api(`/api/datasets/${id}`, { method: 'DELETE' }); toast('Dataset moved to data/.trash');
          if (A.ds && A.ds.id === id) A.ds = null;
          await loadDatasets(); if (!A.ds && A.datasets[0]) openDataset(A.datasets[0].id); else if (!A.ds) clearWorkspace();
        }
      }
    };
  }
  function showDatasetInfo(d) {
    modal(d.name, `<table class="keys-table"><tr><td class="muted">Engine</td><td>${ENGINE_LABEL[d.engine]} (embedded, runs on this computer)</td></tr>
      <tr><td class="muted">Created</td><td>${new Date(d.createdAt).toLocaleString()}</td></tr><tr><td class="muted">Updated</td><td>${new Date(d.updatedAt).toLocaleString()}</td></tr>
      <tr><td class="muted">Id</td><td><code>${esc(d.id)}</code></td></tr></table>
      <h4>Imported files</h4>${(d.files || []).length ? `<ul>${d.files.map((f) => `<li>${esc(f.name)} <span class="muted">· ${esc(f.kind)} · ${new Date(f.at).toLocaleString()}${f.size ? ' · ' + bytes(f.size) : ''}</span></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}`);
  }
  function newDatasetDialog(files) {
    const b = modal('New dataset', `
      <label class="f">Name</label><input type="text" id="ndName" placeholder="e.g. Sales 2025" value="${files && files[0] ? esc(files[0].name.replace(/\.[^.]+$/, '')) : ''}">
      <label class="f">Engine</label>
      <div class="engine-pick">
        <label><input type="radio" name="eng" value="postgres" checked> <b>PostgreSQL</b><small>Full PostgreSQL 18, embedded. Best for analysis: window functions, JSON, rich types.</small></label>
        <label><input type="radio" name="eng" value="sqlite"> <b>SQLite</b><small>Light and very fast to open. Data lives in one .sqlite file you can download.</small></label>
      </div>
      <p class="help">You can write queries in any SQL language (MySQL, SQL Server, Oracle…). InsightFlow translates them to the engine automatically.</p>
      <label class="chk" style="display:flex;gap:6px;margin-top:10px"><input type="checkbox" id="ndSample"> Fill it with the Acme Retail sample data</label>
      <div class="actions"><button class="btn" id="ndCancel">Cancel</button><button class="btn primary" id="ndOk">Create</button></div>`);
    $('#ndName', b).focus();
    $('#ndCancel', b).onclick = closeModal;
    $('#ndOk', b).onclick = async () => {
      const name = $('#ndName', b).value.trim() || 'Untitled dataset';
      const engine = $('input[name=eng]:checked', b).value, sample = $('#ndSample', b).checked;
      $('#ndOk', b).disabled = true; $('#ndOk', b).innerHTML = '<span class="spinner"></span> Creating…';
      try {
        const r = await api('/api/datasets', { json: { name, engine, sample } });
        closeModal(); await loadDatasets(); await openDataset(r.dataset.id);
        if (files && files.length) importDialog(files); else if (!sample) toast('Dataset created. Import files or write CREATE TABLE statements.');
      } catch (e) { toast(e.message); $('#ndOk', b).disabled = false; $('#ndOk', b).textContent = 'Create'; }
    };
  }

  async function openDataset(id) {
    if (A.ds && A.ds.id === id) return;
    saveTabs();
    const d = A.datasets.find((x) => x.id === id); if (!d) return;
    A.ds = d; store.set('lastDataset', id);
    A.dialect = store.get('dialect:' + id, d.engine);
    $('#dialectSelect').value = A.dialect; Editor.setDialect(A.dialect); updateDialectNote();
    renderDatasets(); loadTabs(); clearResults();
    $('#schemaTree').innerHTML = '<div class="empty-note"><span class="spinner"></span> Opening the database…</div>';
    await loadSchema();
    if (A.viz.open) scheduleLive(true);
  }
  function clearWorkspace() { A.schema = []; $('#schemaTree').innerHTML = ''; $('#dsInfo').innerHTML = ''; renderDatasets(); }

  async function loadSchema() {
    if (!A.ds) return;
    try {
      const s = await api(`/api/datasets/${A.ds.id}/schema`);
      A.schema = s.tables; A.sizeBytes = s.sizeBytes;
    } catch (e) { A.schema = []; $('#schemaTree').innerHTML = `<div class="empty-note" style="color:var(--red)">${esc(e.message)}</div>`; return; }
    Editor.setSchema(A.schema); renderSchema(); renderDsInfo();
  }
  $('#btnRefreshSchema').onclick = () => loadSchema();

  // ---------------- explorer ----------------
  const ICON_TABLE = '<svg class="tico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/></svg>';
  const ICON_VIEW = '<svg class="tico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const KEY = (cls, title) => `<svg class="key ${cls}" viewBox="0 0 24 24"><title>${esc(title)}</title><path d="M7 14a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm5.65-4A6 6 0 1 0 12.65 14H15v3h3v-3h2v-4h-7.35z"/></svg>`;
  const PLAY = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M7 5v14l12-7z" fill="currentColor"/></svg>';
  const openTables = new Set();
  function tableKey(t) { return t.schema + '.' + t.name; }
  function displayName(t) { return t.schema && !['public', 'main'].includes(t.schema) ? `${t.schema}.${t.name}` : t.name; }
  function renderSchema() {
    const q = $('#schemaFilter').value.trim().toLowerCase();
    if (!A.schema.length) { $('#schemaTree').innerHTML = `<div class="empty-note">This dataset is empty.<br><a href="#" id="emptyImport">Import SQL, CSV or JSON files</a> or run CREATE TABLE statements.</div>`; const l = $('#emptyImport'); if (l) l.onclick = (e) => { e.preventDefault(); importDialog([]); }; return; }
    const groups = [['Tables', A.schema.filter((t) => t.kind === 'table')], ['Views', A.schema.filter((t) => t.kind !== 'table')]];
    let html = '';
    for (const [g, list] of groups) {
      const items = list.filter((t) => !q || t.name.toLowerCase().includes(q) || t.columns.some((c) => c.name.toLowerCase().includes(q)));
      if (!items.length) continue;
      html += `<div class="grp">${g} · ${items.length}</div>`;
      for (const t of items) {
        const k = tableKey(t), open = openTables.has(k) || (q && t.columns.some((c) => c.name.toLowerCase().includes(q)));
        html += `<div class="tnode ${open ? 'open' : ''}" data-t="${esc(k)}" title="Click to show columns">
          <span class="caret">&#9654;</span>${t.kind === 'table' ? ICON_TABLE : ICON_VIEW}<span class="tname">${esc(displayName(t))}</span>
          ${t.rows != null ? `<span class="count">${compact(t.rows)}</span>` : ''}
          <button class="play" data-preview="${esc(k)}" title="Preview the first 100 rows">${PLAY}</button></div>`;
        if (open) html += `<div class="cols">${t.columns.map((c) => `<div class="col" data-col="${esc(c.name)}" title="${esc(c.name)} · ${esc(c.type)}${c.notnull ? ' · NOT NULL' : ''}${c.fk ? ' · references ' + esc(c.fk.table + '.' + c.fk.column) : ''}\nClick to insert">
          ${c.pk ? KEY('pk', 'Primary key') : c.fk ? KEY('fk', 'Foreign key → ' + c.fk.table) : '<span style="width:13px"></span>'}<span class="cname">${esc(c.name)}</span><span class="ctype">${esc(c.type)}</span></div>`).join('')}</div>`;
      }
    }
    $('#schemaTree').innerHTML = html || '<div class="empty-note">No matches.</div>';
  }
  $('#schemaFilter').oninput = debounce(renderSchema, 120);
  $('#schemaTree').onclick = (e) => {
    const pv = e.target.closest('[data-preview]');
    if (pv) { e.stopPropagation(); const t = A.schema.find((x) => tableKey(x) === pv.dataset.preview); if (t) previewTable(t); return; }
    const col = e.target.closest('[data-col]');
    if (col) { insertText(Editor.quote(col.dataset.col)); return; }
    const node = e.target.closest('[data-t]');
    if (node) { const k = node.dataset.t; openTables.has(k) ? openTables.delete(k) : openTables.add(k); renderSchema(); }
  };
  $('#schemaTree').ondblclick = (e) => { const node = e.target.closest('[data-t]'); if (node && !e.target.closest('[data-preview]')) { const t = A.schema.find((x) => tableKey(x) === node.dataset.t); if (t) insertText(qualified(t)); } };
  function qualified(t) { const d = DIALECTS[A.dialect]; const q = (n) => (/^[a-z_][a-z0-9_]*$/.test(n) ? n : d.quote(n)); return t.schema && !['public', 'main'].includes(t.schema) ? q(t.schema) + '.' + q(t.name) : q(t.name); }
  function insertText(s) { cm.replaceSelection(s); cm.focus(); }
  function previewTable(t) {
    const d = DIALECTS[A.dialect];
    const sql = d.limit(`SELECT *\nFROM ${qualified(t)}`, 100) + ';';
    runSql(sql, { label: displayName(t), offsetLine: null, fromEditor: false });
  }
  function renderDsInfo() {
    if (!A.ds) { $('#dsInfo').innerHTML = ''; return; }
    const tables = A.schema.filter((t) => t.kind === 'table');
    const rows = tables.reduce((a, t) => a + (t.rows || 0), 0);
    $('#dsInfo').innerHTML = `<b>${esc(A.ds.name)}</b><br>${ENGINE_LABEL[A.ds.engine]} · ${tables.length} table${tables.length === 1 ? '' : 's'} · ${compact(rows)} rows${A.sizeBytes ? ' · ' + bytes(A.sizeBytes) : ''}`;
  }

  // ---------------- dialect ----------------
  $('#dialectSelect').innerHTML = DIALECT_ORDER.map((id) => `<option value="${id}">${esc(DIALECTS[id].label)}</option>`).join('');
  $('#dialectSelect').onchange = (e) => {
    A.dialect = e.target.value; Editor.setDialect(A.dialect); if (A.ds) store.set('dialect:' + A.ds.id, A.dialect); updateDialectNote();
    if (A.tab) A.tab.dialect = A.dialect;
    const engine = A.ds ? A.ds.engine : 'postgres';
    if (DIALECTS[A.dialect].engine !== engine) {
      const tr = A.status && A.status.translator;
      toast(tr && tr.available ? `Writing ${DIALECTS[A.dialect].label}. Queries are translated to ${ENGINE_LABEL[engine]} when they run.` : `Translation is unavailable (${tr ? tr.reason : 'starting'}).`, 4200);
    }
  };
  function updateDialectNote() {
    const engine = A.ds ? A.ds.engine : 'postgres';
    const native = DIALECTS[A.dialect].engine === engine;
    $('#dialectSelect').title = native ? `${DIALECTS[A.dialect].label} runs directly on this dataset.` : `${DIALECTS[A.dialect].label} is translated to ${ENGINE_LABEL[engine]} when it runs.`;
    $('#dialectSelect').style.borderColor = native ? '' : 'var(--amber)';
  }

  // ---------------- query tabs ----------------
  let tabSeq = 1;
  function newTabObj(sql = '', name) { const n = tabSeq++; return { id: 't' + Date.now().toString(36) + n, name: name || `Query ${A.tabs.length + 1}`, sql, viz: null, doc: null }; }
  function loadTabs() {
    let saved = A.ds ? store.get('tabs:' + A.ds.id, null) : null;
    const sess = A.ds && A.session && A.session.datasets && A.session.datasets[A.ds.id];
    if (sess && (!saved || !saved.at || saved.at <= A.session.savedAt)) saved = sess;   // the session is the newer copy
    A.tabs = (saved && saved.tabs && saved.tabs.length ? saved.tabs : [newTabObj(starterSql(), 'Query 1')]).map((t) => ({ ...t, doc: null }));
    if (sess) for (const t of A.tabs) { const st = sess.tabs.find((x) => x.id === t.id); if (st && st.result && !t.result) t.result = st.result; }
    const active = saved && A.tabs.find((t) => t.id === saved.active);
    switchTab(active || A.tabs[0]);
  }
  function starterSql() {
    if (!A.ds) return '';
    if (A.ds.engine === 'sqlite' && (A.ds.files || []).some((f) => /acme_retail/.test(f.name))) return `-- Welcome to InsightFlow! Press Ctrl+Enter to run the statement under the cursor.
-- Open "Visualize Data" to chart it, then edit the query and watch the chart change live.

SELECT strftime('%Y-%m-01', order_date) AS month,
       channel,
       round(sum(revenue)) AS revenue
FROM order_revenue
WHERE status <> 'Cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
`;
    if ((A.ds.files || []).some((f) => /acme_retail/.test(f.name))) return `-- Welcome to InsightFlow! Press Ctrl+Enter to run the statement under the cursor.
-- Open "Visualize Data" to chart it, then edit the query and watch the chart change live.

SELECT date_trunc('month', order_date)::date AS month,
       channel,
       round(sum(revenue)) AS revenue
FROM order_revenue
WHERE status <> 'Cancelled'
GROUP BY 1, 2
ORDER BY 1, 2;
`;
    return '-- Write SQL here. Ctrl+Enter runs the statement under the cursor.\n\n';
  }
  const saveTabs = debounce(() => {
    if (!A.ds) return;
    if (A.tab && A.tab.doc) A.tab.sql = A.tab.doc.getValue();
    store.set('tabs:' + A.ds.id, { at: Date.now(), active: A.tab && A.tab.id, tabs: A.tabs.map(({ doc, result, ...t }) => t) });
  }, 400);
  function switchTab(t) {
    if (A.tab && A.tab.doc) { A.tab.sql = A.tab.doc.getValue(); }
    A.tab = t;
    if (!t.doc) t.doc = CodeMirror.Doc(t.sql || '', DIALECTS[A.dialect].cm);
    cm.swapDoc(t.doc); cm.setOption('mode', DIALECTS[A.dialect].cm);
    renderTabs(); cm.focus(); saveTabs();
    if (t.result) showRun(t.result, true); else clearResults();
    if (A.viz.open) { A.viz.state = t.viz || null; scheduleLive(true); }
  }
  function renderTabs() {
    $('#editorTabs').innerHTML = A.tabs.map((t) => `<div class="etab ${t === A.tab ? 'active' : ''}" data-tab="${t.id}" title="Double-click to rename"><span class="tn">${esc(t.name)}</span>${A.tabs.length > 1 ? `<button class="x" data-close="${t.id}" title="Close">&times;</button>` : ''}</div>`).join('');
  }
  $('#editorTabs').onclick = (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { e.stopPropagation(); closeTab(c.dataset.close); return; }
    const t = e.target.closest('[data-tab]'); if (t) { const tab = A.tabs.find((x) => x.id === t.dataset.tab); if (tab && tab !== A.tab) switchTab(tab); }
  };
  $('#editorTabs').ondblclick = async (e) => { const t = e.target.closest('[data-tab]'); if (!t) return; const tab = A.tabs.find((x) => x.id === t.dataset.tab); const n = await promptBox('Rename tab', 'Name', tab.name); if (n) { tab.name = n; renderTabs(); saveTabs(); } };
  function addTab(sql = '', name) { const t = newTabObj(sql, name); A.tabs.push(t); switchTab(t); return t; }
  function closeTab(id) {
    const i = A.tabs.findIndex((t) => t.id === id); if (i < 0 || A.tabs.length === 1) return;
    const [t] = A.tabs.splice(i, 1);
    if (t === A.tab) switchTab(A.tabs[Math.max(0, i - 1)]); else { renderTabs(); saveTabs(); }
  }
  $('#btnNewTab').onclick = () => addTab('');
  cm.on('change', () => { saveTabs(); if (vizActive() && A.viz.live) scheduleLive(); });
  cm.on('cursorActivity', debounce(() => { if (vizActive() && A.viz.live) scheduleLive(); }, 250));

  // ---------------- running ----------------
  Editor.S.onRun = () => run(false);
  Editor.S.onRunAll = () => run(true);
  $('#btnRun').onclick = () => run(false);
  $('#btnFormat').onclick = () => { Editor.format(); cm.focus(); };
  $('#btnStop').onclick = async () => { if (A.ds) { await api(`/api/datasets/${A.ds.id}/cancel`, { json: {} }); toast('Query stopped'); } };

  function run(all) {
    if (!A.ds) { toast('Create or open a dataset first.'); return; }
    pressRun();
    let sql, offsetLine = 0;
    if (cm.somethingSelected()) { sql = cm.getSelection(); offsetLine = cm.getCursor('from').line; }
    else if (all) { sql = cm.getValue(); offsetLine = 0; }
    else {
      const st = Editor.statementAtCursor();
      if (!st) { toast('Nothing to run.'); return; }
      sql = st.text; offsetLine = cm.posFromIndex(st.from).line;
      flashRange(st);
    }
    if (!sql.trim()) { toast('Nothing to run.'); return; }
    runSql(sql, { offsetLine, fromEditor: true });
  }
  function flashRange(st) {
    const m = cm.markText(cm.posFromIndex(st.from), cm.posFromIndex(st.to), { css: 'background: color-mix(in srgb, var(--accent) 16%, transparent)' });
    setTimeout(() => m.clear(), 450);
  }

  async function runSql(sql, { offsetLine = 0, label, fromEditor } = {}) {
    if (A.running) { toast('A query is still running. Press Stop to cancel it.'); return; }
    A.running = true; setRunning(true);
    Editor.clearError();
    $('#resultBody').innerHTML = '<div class="placeholder"><span class="spinner"></span> Running…</div>';
    $('#resultInfo').textContent = ''; $('#pager').innerHTML = '';
    const dialect = fromEditor ? A.dialect : A.dialect;
    const t0 = performance.now();
    let r;
    try {
      r = await api(`/api/datasets/${A.ds.id}/query`, { json: { sql, dialect, mode: $('#safeMode').checked ? 'safe' : 'run', maxRows: A.settings.maxRows, timeoutSec: A.settings.timeoutSec } });
    } catch (e) { r = { results: [], error: { message: e.message } }; }
    A.running = false; setRunning(false);
    r.clientMs = performance.now() - t0; r.sql = sql; r.label = label; r.offsetLine = offsetLine; r.dialect = dialect;
    if (A.tab) A.tab.result = r;
    addHistory(sql, r);
    showRun(r);
    if (r.error && r.error.line != null && offsetLine != null && fromEditor) Editor.markError(offsetLine + r.error.line - 1);
    if (r.results.some((x) => x.affected !== undefined) || /\b(create|drop|alter|rename|import)\b/i.test(sql)) loadSchema();
    if (A.viz.open && (!A.viz.live || !fromEditor)) useResultForViz();
    window.dispatchEvent(new CustomEvent('if:ran', { detail: { ok: !r.error } }));
  }
  // Run button: shows a live timer while a query runs
  let runTimer = null;
  function setRunning(on) {
    const b = $('#btnRun'); b.disabled = on; b.classList.toggle('running', on); $('#btnStop').classList.toggle('hidden', !on);
    clearInterval(runTimer);
    if (on) { const t0 = performance.now(); $('#runLabel').textContent = 'Running'; runTimer = setInterval(() => { $('#runLabel').textContent = `Running ${((performance.now() - t0) / 1000).toFixed(1)}s`; }, 100); }
    else $('#runLabel').textContent = 'Run';
  }
  // pressing Ctrl+Enter gives the button the same pressed look as a click
  function pressRun() { const b = $('#btnRun'); b.classList.add('pressed'); setTimeout(() => b.classList.remove('pressed'), 140); }

  // ---------------- results ----------------
  function clearResults() {
    $('#resultTabs').innerHTML = ''; $('#resultInfo').textContent = ''; $('#pager').innerHTML = ''; $('#btnExport').disabled = true; A.grid = null;
    $('#resultBody').innerHTML = '<div class="placeholder">Run a query to see results here.<br><small>Ctrl+Enter runs the statement under the cursor · Ctrl+Shift+Enter runs everything</small></div>';
  }
  function showRun(r, restoring) {
    A.lastRun = r;
    const sets = r.results.map((x, i) => ({ ...x, i })).filter((x) => x.columns.length);
    const tabs = sets.map((x, k) => ({ key: 'r' + x.i, label: r.label && sets.length === 1 ? r.label : `Result ${k + 1}`, n: x.rowCount }));
    tabs.push({ key: 'msg', label: r.error ? 'Error' : 'Messages', err: !!r.error });
    if (r.translated) tabs.push({ key: 'tr', label: 'Translated SQL' });
    const def = r.error ? 'msg' : tabs.length > 1 && sets.length ? 'r' + sets[sets.length - 1].i : 'msg';
    A.resultTab = restoring && A.resultTab && tabs.some((t) => t.key === A.resultTab) ? A.resultTab : def;
    $('#resultTabs').innerHTML = tabs.map((t) => `<button class="rtab ${t.key === A.resultTab ? 'active' : ''} ${t.err ? 'err' : ''}" data-rt="${t.key}">${esc(t.label)}${t.n !== undefined ? `<span class="n">${compact(t.n)}</span>` : ''}</button>`).join('');
    renderResultTab();
  }
  $('#resultTabs').onclick = (e) => { const b = e.target.closest('[data-rt]'); if (!b) return; A.resultTab = b.dataset.rt; $$('.rtab').forEach((x) => x.classList.toggle('active', x === b)); renderResultTab(); if (A.viz.open && !A.viz.live) useResultForViz(); };
  function renderResultTab() {
    const r = A.lastRun; if (!r) return;
    const body = $('#resultBody'); A.grid = null; $('#pager').innerHTML = ''; $('#btnExport').disabled = true; $('#gridFilter').value = '';
    if (A.resultTab === 'msg') {
      let h = '';
      if (r.error) {
        const e = r.error;
        h += `<div class="msg err">${e.cancelled ? '<b>Stopped.</b> ' : '<b>Error</b>' + (e.line != null && r.offsetLine != null ? ` on line ${r.offsetLine + e.line}` : '') + ': '}${esc(e.message)}${e.detail ? `<span class="hint">${esc(e.detail)}</span>` : ''}${e.hint ? `<span class="hint">Hint: ${esc(e.hint)}</span>` : ''}${e.statement && r.translated ? `<span class="hint">While running: <code>${esc(e.statement.slice(0, 300))}</code></span>` : ''}</div>`;
      }
      h += '<div class="msg-list">' + r.results.map((x, k) => `<div class="row"><span class="t">${x.ms != null ? x.ms.toFixed(x.ms < 10 ? 1 : 0) + ' ms' : ''}</span><span>${x.columns.length ? `${fmtNum(x.rowCount)} row${x.rowCount === 1 ? '' : 's'} returned${x.truncated ? ` (showing the first ${fmtNum(x.rows.length)})` : ''}` : `<span style="color:var(--green)">OK</span>${x.affected ? ` · ${fmtNum(x.affected)} row${x.affected === 1 ? '' : 's'} affected` : ''}`} · <code>${esc((x.statement || '').replace(/\s+/g, ' ').slice(0, 90))}</code></span></div>`).join('') + '</div>';
      if (!r.results.length && !r.error) h += '<div class="placeholder">Nothing ran.</div>';
      if ($('#safeMode').checked && r.results.some((x) => x.affected !== undefined)) h += '<div class="msg" style="color:var(--amber)">Safe mode is on: these changes were rolled back.</div>';
      body.innerHTML = h;
      $('#resultInfo').textContent = `${r.results.length} statement${r.results.length === 1 ? '' : 's'} · ${(r.totalMs ?? r.clientMs).toFixed(0)} ms`;
      return;
    }
    if (A.resultTab === 'tr') {
      body.innerHTML = `<div class="translated"><span class="muted">Your ${esc(DIALECTS[r.dialect]?.label || r.dialect)} SQL was translated to ${ENGINE_LABEL[A.ds.engine]} and run as:</span><pre>${esc(r.translated)}</pre><button class="btn small" id="trCopy">Open in a new tab</button></div>`;
      $('#trCopy').onclick = () => { const t = addTab(r.translated, 'Translated'); $('#dialectSelect').value = A.ds.engine; $('#dialectSelect').onchange({ target: $('#dialectSelect') }); };
      return;
    }
    const res = r.results[Number(A.resultTab.slice(1))];
    A.grid = new Grid(body, res, { onInfo: (g) => {
      $('#resultInfo').innerHTML = `${fmtNum(g.view.length)}${g.filter ? ` of ${fmtNum(res.rows.length)}` : ''} row${g.view.length === 1 ? '' : 's'}${res.truncated ? ` <span style="color:var(--amber)" title="Raise the row limit in Settings, or export the full result">· first ${fmtNum(res.rows.length)} of ${fmtNum(res.rowCount)}${res.rowCount > res.rows.length * 4 ? '+' : ''}</span>` : ''} · ${res.ms.toFixed(res.ms < 10 ? 1 : 0)} ms`;
      const pages = g.pages();
      $('#pager').innerHTML = pages > 1 ? `<button data-p="${g.page - 1}" ${g.page === 0 ? 'disabled' : ''}>&lsaquo;</button><span>Page ${g.page + 1} of ${pages}</span><button data-p="${g.page + 1}" ${g.page >= pages - 1 ? 'disabled' : ''}>&rsaquo;</button>` : '';
    } });
    $('#btnExport').disabled = false;
  }
  $('#pager').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b && A.grid) A.grid.go(Number(b.dataset.p)); };
  $('#gridFilter').oninput = debounce((e) => { if (A.grid) A.grid.setFilter(e.target.value); }, 150);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'c' && A.grid && document.activeElement === document.body) { const t = A.grid.selectedText(); if (t !== null) copyText(t, 'Copied'); }
  });

  // export menu
  function toggleMenu(id) { const m = $(id); const was = m.classList.contains('hidden'); closeMenus(); if (was) m.classList.remove('hidden'); }
  function closeMenus() { $$('.menu:not([data-floating])').forEach((m) => m.classList.add('hidden')); $$('.menu[data-floating]').forEach((m) => m.remove()); $('#chartGallery').classList.add('hidden'); }
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.menu, .menu-wrap, #chartGallery, #btnChartType')) closeMenus(); });
  $('#btnExport').onclick = () => toggleMenu('#exportMenu');
  $('#exportMenu').onclick = async (e) => {
    const k = e.target.closest('[data-exp]')?.dataset.exp; if (!k || !A.grid) return; closeMenus();
    const res = A.grid.r, cols = res.columns, rows = A.grid.visibleRows();
    const name = safeFile(A.lastRun.label || (A.tab ? A.tab.name : 'query-result'));
    const isLast = A.lastRun.results[A.lastRun.results.length - 1] === res;
    if (res.truncated && ['csv', 'json', 'ndjson'].includes(k) && !A.grid.filter && isLast) {
      toast('Exporting the full result from the database…');
      try { await downloadPost(`/api/datasets/${A.ds.id}/export`, { sql: A.lastRun.sql, dialect: A.lastRun.dialect, format: k, filename: name }, name + '.' + k); } catch (err) { toast('Export failed: ' + err.message); }
      return;
    }
    if (k === 'csv') download(name + '.csv', Export.csv(cols, rows), 'text/csv;charset=utf-8');
    if (k === 'json') download(name + '.json', Export.json(cols, rows), 'application/json');
    if (k === 'ndjson') download(name + '.ndjson', Export.ndjson(cols, rows), 'application/x-ndjson');
    if (k === 'xlsx') download(name + '.xlsx', Export.xlsx(cols, rows, name));
    if (k === 'sql') download(name + '.sql', Export.sql(cols, rows, name, DIALECTS[A.dialect].quote), 'application/sql');
    if (k === 'md') download(name + '.md', Export.md(cols, rows), 'text/markdown');
    if (k === 'html') download(name + '.html', Export.html(cols, rows, name), 'text/html');
    if (k === 'copy') { copyText(Export.tsv(cols, rows), `Copied ${fmtNum(rows.length)} rows (paste into Excel or Sheets)`); }
    if (k === 'copyjson') { copyText(Export.json(cols, rows), 'Copied as JSON'); }
  };

  // ---------------- history ----------------
  function addHistory(sql, r) {
    const h = store.get('history', []);
    h.unshift({ sql: sql.trim().slice(0, 5000), at: Date.now(), ok: !r.error, ds: A.ds.id, dialect: A.dialect });
    store.set('history', h.slice(0, 200)); renderHistory();
  }
  function renderHistory() {
    const h = store.get('history', []).filter((x) => !A.ds || x.ds === A.ds.id).slice(0, 60);
    $('#historyList').innerHTML = h.length ? h.map((x, i) => `<li data-h="${i}" class="${x.ok ? '' : 'err'}" title="${esc(x.sql.slice(0, 600))}"><span class="t">${new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>${esc((x.sql.replace(/--.*$/gm, ' ').replace(/\s+/g, ' ').trim() || x.sql).slice(0, 120))}</li>`).join('') : '<div class="empty-note">Queries you run appear here.</div>';
    $('#historyList')._items = h;
  }
  $('#historyList').onclick = (e) => { const li = e.target.closest('[data-h]'); if (!li) return; const x = $('#historyList')._items[Number(li.dataset.h)]; const doc = cm.getDoc(); const end = { line: doc.lastLine(), ch: doc.getLine(doc.lastLine()).length }; doc.replaceRange((doc.getValue().trim() ? '\n\n' : '') + x.sql + (x.sql.trim().endsWith(';') ? '' : ';'), end); cm.setCursor(doc.lastLine(), 0); cm.focus(); };
  $('#btnClearHistory').onclick = () => { store.set('history', store.get('history', []).filter((x) => A.ds && x.ds !== A.ds.id)); renderHistory(); };

  // ---------------- visualization panel ----------------
  $('#btnViz').onclick = () => toggleViz();
  $('#btnVizClose').onclick = () => toggleViz(false);
  function toggleViz(on = !A.viz.open) {
    A.viz.open = on;
    $('#vizPane').classList.toggle('hidden', !on); $('#vizSplit').classList.toggle('hidden', !on); $('#btnViz').classList.toggle('on', on);
    store.set('vizOpen', on);
    if (on) window.dispatchEvent(new Event('if:viz-open'));
    setTimeout(() => { cm.refresh(); cm.scrollTo(0, null); cm.scrollIntoView(null, 40); if (on) { A.viz.state = A.tab && A.tab.viz; if (A.viz.live) scheduleLive(true); else useResultForViz(); } }, 0);
  }
  $('#liveToggle').onchange = (e) => { A.viz.live = e.target.checked; store.set('vizLive', A.viz.live); if (A.viz.live) scheduleLive(true); else useResultForViz(); };
  $('#btnVizConfig').onclick = () => { const b = $('.viz-body'); b.classList.toggle('no-config'); store.set('vizConfig', !b.classList.contains('no-config')); setTimeout(redrawViz, 0); };

  function setVizStatus(kind, text) { A.viz.status = { kind, text }; pushPopout(); const s = $('#vizStatus'); s.className = 'viz-status ' + (kind || ''); s.innerHTML = text ? `<span class="dot"></span>${esc(text)}` : ''; }
  function useResultForViz() {
    const r = A.lastRun;
    const res = r && (A.resultTab && A.resultTab[0] === 'r' ? r.results[Number(A.resultTab.slice(1))] : [...(r.results || [])].reverse().find((x) => x.columns.length));
    if (res) { setVizData(res, 'Last run'); setVizStatus('', `From the last run · ${fmtNum(res.rows.length)} rows`); }
    else { setVizData(null); setVizStatus('wait', 'Run a SELECT query'); }
  }
  const READ_RE = /^\s*(\(?\s*SELECT|WITH|VALUES|TABLE)\b/i;
  let liveTimer = null;
  function scheduleLive(now) { clearTimeout(liveTimer); liveTimer = setTimeout(liveQuery, now ? 0 : A.settings.liveDelay); }
  async function liveQuery() {
    if (!vizActive() || !A.viz.live || !A.ds) return;
    const st = cm.somethingSelected() ? { text: cm.getSelection() } : Editor.statementAtCursor();
    if (!st || !READ_RE.test(st.text.replace(/^(\s*--[^\n]*\n)+/, ''))) { if (!A.viz.data) setVizStatus('wait', 'Put the cursor in a SELECT query'); else setVizStatus('wait', 'Waiting for a SELECT under the cursor'); return; }
    const sql = st.text.replace(/^(\s*--[^\n]*\n)+/, '');
    if (sql === A.viz.lastSql && A.viz.data) return;
    const seq = ++A.viz.liveSeq;
    setVizStatus('wait', 'Updating…');
    let r;
    try { r = await api(`/api/datasets/${A.ds.id}/preview`, { json: { sql, dialect: A.dialect, maxRows: A.settings.liveRows } }); }
    catch (e) { r = { error: { message: e.message } }; }
    if (seq !== A.viz.liveSeq) return;          // a newer keystroke already asked again
    if (r.error) { setVizStatus('err', 'Waiting for a valid query: ' + r.error.message.split('\n')[0].slice(0, 90)); return; }
    A.viz.lastSql = sql;
    setVizData(r.result, 'Live');
    setVizStatus('', `Live · ${fmtNum(r.result.rows.length)}${r.result.truncated ? '+' : ''} rows · ${r.result.ms.toFixed(0)} ms`);
  }

  function setVizData(data, source) {
    A.viz.data = data; A.viz.source = source;
    const prev = A.viz.state || (A.tab && A.tab.viz);
    if (data) {
      const keep = prev && prev.userType && sameShape(prev, data);
      A.viz.state = keep ? Viz.suggest(data, prev) : Viz.suggest(data, prev && prev.userType ? prev : null);
      if (prev && prev.userType && !keep) A.viz.state = Viz.suggest(data, { ...prev, x: has(data, prev.x) ? prev.x : null });
    }
    if (A.tab) { A.tab.viz = A.viz.state; saveTabs(); }
    renderVizConfig(); redrawViz();
  }
  const has = (data, n) => !!n && data.columns.some((c) => c.name === n);
  function sameShape(st, data) { return has(data, st.x) || has(data, st.value) || (st.measures || []).some((m) => has(data, m.col)); }

  function redrawViz() {
    if (!vizActive()) return;
    pushPopout();
    if (!A.viz.open) return;
    const el = $('#vizCanvas'), empty = $('#vizEmpty');
    const st = A.viz.state || { type: 'bar', measures: [] };
    renderChartTypeButton(st);
    if (!A.viz.data) { if (A.viz.handle.chart) { A.viz.handle.chart.dispose(); A.viz.handle.chart = null; } el.innerHTML = ''; empty.innerHTML = `<div><b>Visualize your data</b><br>Put the cursor in a SELECT query (or run one) and the chart appears here.<br><small>With <b>Live</b> on, the chart updates as you type.</small></div>`; return; }
    Viz.renderInto(el, A.viz.data, st, A.viz.handle);
    const res = A.viz.handle.res;
    empty.innerHTML = res.empty ? `<div>${esc(res.empty)}</div>` : '';
    const notes = (res.notes || []).filter(Boolean);
    $('#vizNotes') && ($('#vizNotes').textContent = notes.join(' '));
  }
  new ResizeObserver(debounce(() => { if (A.viz.handle.chart) { A.viz.handle.chart.resize(); if (A.viz.handle.res && (A.viz.handle.res.rerenderOnResize || A.viz.handle.watermark)) redrawViz(); } }, 60)).observe($('#vizCanvas'));

  function renderChartTypeButton(st) {
    const t = Viz.TYPE[st.type] || Viz.TYPES[0];
    $('#btnChartType').innerHTML = `${t.icon}<span>${esc(t.label)}</span> &#9662;`;
  }
  $('#btnChartType').onclick = () => {
    const g = $('#chartGallery');
    if (!g.classList.contains('hidden')) { g.classList.add('hidden'); return; }
    const cur = (A.viz.state || {}).type; let html = '', grp = '';
    for (const t of Viz.TYPES) { if (t.group !== grp) { grp = t.group; html += `<div class="gsec">${esc(grp)}</div>`; } html += `<button data-type="${t.id}" class="${t.id === cur ? 'active' : ''}" title="${esc(t.label)}">${t.icon}<span>${esc(t.label)}</span></button>`; }
    g.innerHTML = html; g.classList.remove('hidden');
  };
  $('#chartGallery').onclick = (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    const st = { ...(A.viz.state || {}), type: b.dataset.type, userType: true };
    $('#chartGallery').classList.add('hidden');
    if (A.viz.data) A.viz.state = Viz.suggest(A.viz.data, st); else A.viz.state = st;
    if (A.tab) { A.tab.viz = A.viz.state; saveTabs(); }
    renderVizConfig(); redrawViz();
  };

  // ---------------- pop-out chart window ----------------
  const popAlive = () => !!(A.viz.pop && !A.viz.pop.closed);
  function vizActive() { return A.viz.open || popAlive(); }
  function pushPopout() {
    if (!popAlive()) return;
    try {
      A.viz.pop.postMessage({ type: 'viz', data: A.viz.data, state: A.viz.state, status: A.viz.status || null, live: A.viz.live,
        tab: A.tab ? A.tab.name : '', dataset: A.ds ? A.ds.name : '', theme: A.settings.theme }, location.origin);
    } catch (_) {}
  }
  $('#btnPopout').onclick = () => {
    if (popAlive()) { A.viz.pop.focus(); return; }
    const w = Math.min(1440, screen.availWidth - 60), h = Math.min(900, screen.availHeight - 60);
    A.viz.pop = window.open('/viz', 'insightflow-viz', `popup,width=${w},height=${h},left=${(screen.availWidth - w) / 2},top=${(screen.availHeight - h) / 2}`);
    if (!A.viz.pop) { toast('Your browser blocked the window. Allow pop-ups for this page and try again.', 4500); return; }
    toggleViz(false);
    $('#btnViz').classList.add('popped');
    toast('The chart is open in its own window and keeps updating as you type.', 4000);
  };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !A.viz.pop || e.source !== A.viz.pop) return;
    const d = e.data || {};
    if (d.type === 'ready') { if (A.viz.live) { A.viz.lastSql = null; scheduleLive(true); } else useResultForViz(); pushPopout(); }
    if (d.type === 'state' && d.state) { A.viz.state = d.state; if (A.tab) { A.tab.viz = A.viz.state; saveTabs(); } if (A.viz.open) renderVizConfig(); redrawViz(); }
    if (d.type === 'live') { A.viz.live = !!d.live; $('#liveToggle').checked = A.viz.live; store.set('vizLive', A.viz.live); if (A.viz.live) { A.viz.lastSql = null; scheduleLive(true); } else useResultForViz(); }
    if (d.type === 'focusEditor') { window.focus(); cm.focus(); }
  });
  setInterval(() => { if (A.viz.pop && A.viz.pop.closed) { A.viz.pop = null; $('#btnViz').classList.remove('popped'); } }, 1000);
  window.addEventListener('beforeunload', () => { if (popAlive()) try { A.viz.pop.postMessage({ type: 'editorClosed' }, location.origin); } catch (_) {} });

  // settings form for the chart (shared component in viz.js)
  function renderVizConfig() { $('#vizConfig').innerHTML = Viz.configHtml(A.viz.state, A.viz.data); }
  Viz.bindConfig($('#vizConfig'), { getState: () => A.viz.state, getData: () => A.viz.data, commit: (re) => commitViz(re) });
  function commitViz(rerenderForm) { if (A.tab) { A.tab.viz = A.viz.state; saveTabs(); } if (rerenderForm) renderVizConfig(); redrawViz(); }

  // chart export + pin
  $('#btnVizExport').onclick = () => toggleMenu('#vizExportMenu');
  $('#vizExportMenu').onclick = async (e) => {
    const k = e.target.closest('[data-vexp]')?.dataset.vexp; if (!k) return; closeMenus();
    if (!A.viz.data) { toast('Nothing to download yet.'); return; }
    try { await Viz.exportChart(k, A.viz.handle, A.viz.data, A.viz.state, A.tab ? A.tab.name : 'chart'); } catch (err) { toast('Download failed: ' + err.message); }
  };
  $('#btnPin').onclick = async () => {
    if (!A.viz.data || !A.ds) { toast('Make a chart first.'); return; }
    const st = Viz.TYPE[A.viz.state.type];
    const sql = A.viz.source === 'Live' && A.viz.lastSql ? A.viz.lastSql : (A.lastRun && A.lastRun.sql);
    if (!sql) { toast('No query to pin.'); return; }
    const title = await promptBox('Pin to dashboard', 'Chart title', A.viz.state.title || (A.tab ? A.tab.name : st.label));
    if (!title) return;
    const dash = [...(A.ds.dashboards || []), { id: 'c' + Date.now().toString(36), title, sql, dialect: A.dialect, viz: { ...A.viz.state, title: '' }, at: new Date().toISOString() }];
    const m = await api(`/api/datasets/${A.ds.id}`, { method: 'PATCH', json: { dashboards: dash } });
    A.ds.dashboards = m.dashboards; toast(`Pinned "${title}" to the dashboard`);
  };

  // viz splitter
  dragSplit($('#vizSplit'), (x) => { const w = $('#work').getBoundingClientRect(); const px = Math.max(360, Math.min(w.width - 360, w.right - x)); document.documentElement.style.setProperty('--viz-w', px + 'px'); store.set('vizW', px); });

  // ---------------- dashboard ----------------
  const dashHandles = [];
  $('#btnDash').onclick = () => { if (!A.ds) return; $('#dashboard').classList.remove('hidden'); renderDashboard(); };
  $('#btnDashClose').onclick = () => { $('#dashboard').classList.add('hidden'); dashHandles.forEach((h) => h.chart && h.chart.dispose()); dashHandles.length = 0; };
  $('#btnDashRefresh').onclick = () => renderDashboard();
  async function renderDashboard() {
    dashHandles.forEach((h) => h.chart && !h.chart.isDisposed() && h.chart.dispose()); dashHandles.length = 0;
    const items = A.ds.dashboards || [];
    $('#dashTitle').textContent = `${A.ds.name} · Dashboard`;
    $('#dashSub').textContent = items.length ? `${items.length} chart${items.length === 1 ? '' : 's'} · refreshed ${new Date().toLocaleTimeString()}` : '';
    if (!items.length) { $('#dashGrid').innerHTML = '<div class="dash-empty"><b>No charts pinned yet.</b><br>Open <b>Visualize Data</b>, build a chart, then press <b>Pin</b>.</div>'; return; }
    $('#dashGrid').innerHTML = items.map((c) => `<div class="dcard ${c.wide ? 'wide' : ''}" data-c="${c.id}"><div class="dcard-h"><b title="${esc(c.sql)}">${esc(c.title)}</b><div class="acts">
      <button data-a="open" title="Open the query in a new tab">Edit</button><button data-a="png" title="Download PNG">PNG</button><button data-a="wide" title="Make wider / narrower">&#8596;</button><button data-a="del" title="Remove from dashboard">&times;</button></div></div>
      <div class="dcard-b"><div class="placeholder"><span class="spinner"></span></div></div></div>`).join('');
    await Promise.all(items.map(async (c) => {
      const card = $(`.dcard[data-c="${c.id}"] .dcard-b`); if (!card) return;
      try {
        const r = await api(`/api/datasets/${A.ds.id}/preview`, { json: { sql: c.sql, dialect: c.dialect, maxRows: 50000 } });
        if (r.error) throw new Error(r.error.message);
        card.innerHTML = '';
        const h = Viz.renderInto(card, r.result, Viz.suggest(r.result, { ...c.viz, userType: true }));
        h.item = c; h.data = r.result; dashHandles.push(h);
        if (h.res.empty) card.innerHTML = `<div class="placeholder">${esc(h.res.empty)}</div>`;
      } catch (e) { card.innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
    }));
  }
  $('#dashGrid').onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const id = b.closest('[data-c]').dataset.c, items = A.ds.dashboards || [], c = items.find((x) => x.id === id);
    if (b.dataset.a === 'del') { if (!(await confirmBox('Remove chart', `Remove "${esc(c.title)}" from the dashboard?`, 'Remove'))) return; await saveDash(items.filter((x) => x.id !== id)); renderDashboard(); }
    if (b.dataset.a === 'wide') { c.wide = !c.wide; await saveDash(items); renderDashboard(); }
    if (b.dataset.a === 'open') { $('#btnDashClose').onclick(); const t = addTab(c.sql, c.title); t.viz = { ...c.viz, userType: true }; if (c.dialect !== A.dialect) { $('#dialectSelect').value = c.dialect; $('#dialectSelect').onchange({ target: $('#dialectSelect') }); } if (!A.viz.open) toggleViz(true); else { A.viz.state = t.viz; scheduleLive(true); } }
    if (b.dataset.a === 'png') { const h = dashHandles.find((x) => x.item.id === id); if (h) Viz.exportChart('png', h, h.data, { ...h.item.viz, title: c.title }, c.title); }
  };
  async function saveDash(list) { const m = await api(`/api/datasets/${A.ds.id}`, { method: 'PATCH', json: { dashboards: list } }); A.ds.dashboards = m.dashboards; }
  async function dashCanvas() {
    const charts = dashHandles.filter((h) => h.chart);
    const bg = document.documentElement.dataset.theme === 'dark' ? '#121315' : '#eef1f4';
    const imgs = await Promise.all(charts.map((h) => new Promise((res) => { const i = new Image(); i.onload = () => res({ i, h }); i.src = h.chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: document.documentElement.dataset.theme === 'dark' ? '#1a1b1d' : '#ffffff' }); })));
    return { imgs, bg };
  }
  $('#btnDashPdf').onclick = async () => {
    const { imgs } = await dashCanvas(); if (!imgs.length) { toast('Nothing to export.'); return; }
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight(), m = 30;
    imgs.forEach(({ i, h }, k) => {
      if (k % 2 === 0) { if (k) doc.addPage(); doc.setFontSize(15); doc.setTextColor(30); doc.text(`${A.ds.name} · Dashboard`, m, m); doc.setFontSize(8); doc.setTextColor(120); doc.text(new Date().toLocaleString(), m, m + 14); }
      const slotH = (ph - m * 2 - 30) / 2, y = m + 30 + (k % 2) * slotH;
      doc.setFontSize(11); doc.setTextColor(40); doc.text(h.item.title, m, y + 10);
      const s = Math.min((pw - 2 * m) / i.width, (slotH - 24) / i.height);
      doc.addImage(i, 'PNG', m, y + 16, i.width * s, i.height * s, undefined, 'FAST');
    });
    doc.save(safeFile(A.ds.name + '-dashboard') + '.pdf');
  };
  $('#btnDashPng').onclick = async () => {
    const { imgs, bg } = await dashCanvas(); if (!imgs.length) { toast('Nothing to export.'); return; }
    const cols = Math.min(2, imgs.length), w = Math.max(...imgs.map((x) => x.i.width)), hh = Math.max(...imgs.map((x) => x.i.height)), pad = 40, head = 50;
    const rows = Math.ceil(imgs.length / cols), c = document.createElement('canvas');
    c.width = cols * w + (cols + 1) * pad; c.height = head + rows * (hh + pad + 30) + pad;
    const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text'); g.font = '600 36px Segoe UI, sans-serif'; g.fillText(`${A.ds.name} · Dashboard`, pad, 52);
    imgs.forEach(({ i, h }, k) => { const x = pad + (k % cols) * (w + pad), y = head + 30 + Math.floor(k / cols) * (hh + pad + 30); g.font = '600 26px Segoe UI, sans-serif'; g.fillText(h.item.title, x, y + 10); g.drawImage(i, x, y + 24); });
    c.toBlob((b) => download(safeFile(A.ds.name + '-dashboard') + '.png', b), 'image/png');
  };

  // ---------------- import ----------------
  $('#btnImport').onclick = () => importDialog([]);
  function importDialog(initialFiles) {
    const files = [...initialFiles];
    const b = modal('Import data', `
      <div class="dropzone" id="dz"><b>Choose files</b> or drop them here<br><small>.sql (PostgreSQL, MySQL, SQL Server, SQLite, Oracle dumps) · .csv · .tsv · .json · .ndjson · .sqlite / .db</small></div>
      <input type="file" id="fileIn" multiple hidden accept=".sql,.psql,.pgsql,.ddl,.txt,.csv,.tsv,.tab,.json,.ndjson,.jsonl,.sqlite,.sqlite3,.db">
      <ul class="files" id="fileList"></ul>
      <div class="row2">
        <div><label class="f">Import into</label><select id="imTarget">
          ${A.ds ? `<option value="current">Current dataset: ${esc(A.ds.name)} (${ENGINE_LABEL[A.ds.engine]})</option>` : ''}
          <option value="new-postgres">A new PostgreSQL dataset</option><option value="new-sqlite">A new SQLite dataset</option></select></div>
        <div><label class="f">SQL files are written in</label><select id="imDialect"><option value="auto">Detect automatically</option>
          ${['postgres', 'mysql', 'mariadb', 'tsql', 'sqlite', 'oracle'].map((d) => `<option value="${d}">${esc(DIALECTS[d].label)}</option>`).join('')}</select></div>
      </div>
      <div id="imNewName" class="hidden"><label class="f">New dataset name</label><input type="text" id="imName"></div>
      <label class="chk" style="display:flex;gap:6px;margin-top:10px"><input type="checkbox" id="imReplace"> Replace tables that already exist (CSV / JSON)</label>
      <div class="help">CSV and JSON files become one table each, named after the file. Column types are detected for you. SQLite files always open as their own dataset.</div>
      <div class="report" id="imReport"></div>
      <div class="actions"><button class="btn" id="imClose">Close</button><button class="btn primary" id="imGo" disabled>Import</button></div>`, { wide: true });
    const list = () => {
      $('#fileList', b).innerHTML = files.map((f, i) => `<li><span>${esc(f.name)} <span class="muted">· ${bytes(f.size)}</span></span><button class="mini" data-rmf="${i}">Remove</button></li>`).join('');
      $('#imGo', b).disabled = !files.length;
      if (files.length && !$('#imName', b).value) $('#imName', b).value = files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    };
    const add = (fl) => {
      for (const f of fl) {
        if (f.size > MAX_IMPORT_MB * 1048576) { toast(`${f.name} is ${bytes(f.size)}, larger than the ${MAX_IMPORT_MB} MB limit. Split it into smaller files, or import it as several CSVs.`, 6000); continue; }
        files.push(f);
      }
      list();
    };
    $('#dz', b).onclick = () => $('#fileIn', b).click();
    $('#fileIn', b).onchange = (e) => add(e.target.files);
    $('#dz', b).ondragover = (e) => { e.preventDefault(); $('#dz', b).classList.add('over'); };
    $('#dz', b).ondragleave = () => $('#dz', b).classList.remove('over');
    $('#dz', b).ondrop = (e) => { e.preventDefault(); e.stopPropagation(); $('#dz', b).classList.remove('over'); add(e.dataTransfer.files); };
    $('#fileList', b).onclick = (e) => { const r = e.target.dataset.rmf; if (r !== undefined) { files.splice(Number(r), 1); list(); } };
    $('#imTarget', b).onchange = (e) => $('#imNewName', b).classList.toggle('hidden', e.target.value === 'current');
    if (!A.ds) $('#imNewName', b).classList.remove('hidden');
    $('#imClose', b).onclick = closeModal;
    $('#imGo', b).onclick = async () => {
      const go = $('#imGo', b); go.disabled = true; go.innerHTML = '<span class="spinner"></span> Importing…';
      const rep = $('#imReport', b); rep.innerHTML = '';
      let target = $('#imTarget', b).value, dsId = A.ds && A.ds.id;
      const sqliteFiles = files.filter((f) => /\.(sqlite3?|db)$/i.test(f.name)), others = files.filter((f) => !sqliteFiles.includes(f));
      let opened = null;
      try {
        for (const f of sqliteFiles) {
          const r = await fetch(`/api/datasets/open-sqlite?name=${encodeURIComponent(f.name.replace(/\.[^.]+$/, ''))}`, { method: 'POST', body: f });
          const j = await r.json(); if (!r.ok) throw new Error(j.error);
          opened = j.dataset.id; rep.insertAdjacentHTML('beforeend', `<div class="item ok"><b>${esc(f.name)}</b> opened as a new SQLite dataset.</div>`);
        }
        if (others.length && target !== 'current') {
          const r = await api('/api/datasets', { json: { name: $('#imName', b).value.trim() || others[0].name, engine: target === 'new-sqlite' ? 'sqlite' : 'postgres' } });
          dsId = r.dataset.id; opened = dsId;
        }
        for (const f of others) {
          rep.insertAdjacentHTML('beforeend', `<div class="item" id="ir"><span class="spinner"></span> ${esc(f.name)}…</div>`);
          const q = new URLSearchParams({ dialect: $('#imDialect', b).value, replace: $('#imReplace', b).checked ? '1' : '0' });
          const resp = await fetch(`/api/datasets/${dsId}/import?${q}`, { method: 'POST', body: f, headers: { 'X-File-Name': encodeURIComponent(f.name) } });
          const j = await resp.json();
          $('#ir', b).remove();
          if (!resp.ok) { rep.insertAdjacentHTML('beforeend', `<div class="item bad"><b>${esc(f.name)}</b>: ${esc(j.error)}</div>`); continue; }
          const cls = j.failed ? (j.ok ? 'warn' : 'bad') : 'ok';
          const what = j.kind === 'table' ? `Created table <code>${esc(j.table)}</code> with ${fmtNum(j.rows)} rows and ${j.columns.length} columns.` : `${fmtNum(j.ok)} statement${j.ok === 1 ? '' : 's'} ran${j.failed ? `, <b>${fmtNum(j.failed)} failed</b>` : ''}. Written in ${esc(DIALECTS[j.sourceDialect]?.label || j.sourceDialect)}.`;
          rep.insertAdjacentHTML('beforeend', `<div class="item ${cls}"><b>${esc(f.name)}</b>: ${what}${(j.notes || []).length ? `<div class="muted">${j.notes.map(esc).join('<br>')}</div>` : ''}
            ${j.errors && j.errors.length ? `<details><summary>Show ${j.errors.length} problem${j.errors.length === 1 ? '' : 's'}</summary><pre>${esc(j.errors.map((x) => `${x.line ? 'Line ' + x.line + ': ' : ''}${x.message}\n  ${x.statement}`).join('\n\n'))}</pre></details>` : ''}</div>`);
        }
        await loadDatasets();
        if (opened && (!A.ds || A.ds.id !== opened)) await openDataset(opened); else await loadSchema();
        files.length = 0; list(); go.textContent = 'Import more';
      } catch (e) { rep.insertAdjacentHTML('beforeend', `<div class="item bad">${esc(e.message)}</div>`); go.disabled = false; go.textContent = 'Import'; }
    };
    list();
  }
  // drop files anywhere
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files') && $('#modal').classList.contains('hidden')) { dragDepth++; $('#dropOverlay').classList.remove('hidden'); } });
  window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#dropOverlay').classList.add('hidden'); });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('#dropOverlay').classList.add('hidden'); if (e.dataTransfer.files.length && $('#modal').classList.contains('hidden')) importDialog([...e.dataTransfer.files]); });

  // ---------------- settings ----------------
  $('#btnSettings').onclick = () => {
    const s = A.settings, tr = A.status && A.status.translator;
    const b = modal('Settings', `
      <div class="row2"><div><label class="f">Theme</label><select id="sTheme"><option value="light">Light</option><option value="dark">Dark</option></select></div>
      <div><label class="f">Editor font size</label><input type="number" id="sFont" min="11" max="26" value="${s.fontSize}"></div></div>
      <label class="chk" style="display:flex;gap:6px;margin-top:12px"><input type="checkbox" id="sUpper" ${s.autoUpper ? 'checked' : ''}> Capitalise keywords as you type (select → SELECT)</label>
      <label class="chk" style="display:flex;gap:6px;margin-top:6px"><input type="checkbox" id="sSuggest" ${s.autoSuggest ? 'checked' : ''}> Show suggestions while typing (tables, columns, keywords, functions)</label>
      <div class="row2"><div><label class="f">Rows shown per result</label><input type="number" id="sRows" min="100" max="200000" value="${s.maxRows}"><div class="help">Exports of bigger results come straight from the database.</div></div>
      <div><label class="f">Query time limit (seconds)</label><input type="number" id="sTimeout" min="5" max="3600" value="${s.timeoutSec}"></div></div>
      <div class="row2"><div><label class="f">Rows used for live charts</label><input type="number" id="sLive" min="100" max="50000" value="${s.liveRows}"></div>
      <div><label class="f">Live chart delay after typing (ms)</label><input type="number" id="sDelay" min="150" max="5000" value="${s.liveDelay}"></div></div>
      <h4 style="margin-top:18px">Session</h4>
      <div class="row2"><div><label class="chk" style="display:flex;gap:6px;margin-top:4px"><input type="checkbox" id="sAuto" ${s.autoSave ? 'checked' : ''}> Back up my session automatically</label></div>
      <div><label class="f" style="margin-top:0">Every (minutes)</label><input type="number" id="sAutoMin" min="1" max="120" value="${s.autoSaveMin}"></div></div>
      <div class="help">Your tabs, queries, latest results, charts and layout are kept in this browser's storage and restored when you open InsightFlow again. <kbd>Ctrl</kbd>+<kbd>S</kbd> saves at any moment. ${Session.info()}</div>
      <button class="btn small" id="sClearSession" style="margin-top:8px">Forget the saved session</button>
      <h4 style="margin-top:18px">About</h4>
      <p class="muted" style="margin:0">InsightFlow ${esc(A.status ? A.status.version : '')} · designed and built by Hardik Bansal<br>Engines: PostgreSQL 18 (embedded PGlite) and SQLite · SQL translation: ${tr && tr.available ? 'sqlglot ' + esc(tr.version) : 'unavailable (' + esc(tr ? tr.reason : '') + ')'}${A.status && A.status.dataDir ? `<br>Your files: <code>${esc(A.status.dataDir)}</code>` : ''}</p>
      <h4>Keyboard shortcuts</h4>
      <table class="keys-table">
        <tr><td><kbd>Ctrl</kbd>+<kbd>Enter</kbd></td><td>Run the statement under the cursor (or the selection)</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> / <kbd>F5</kbd></td><td>Run everything in the tab</td></tr>
        <tr><td><kbd>Shift</kbd>+<kbd>Alt</kbd>+<kbd>F</kbd></td><td>Format SQL</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>Space</kbd></td><td>Suggestions</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>/</kbd></td><td>Comment / uncomment lines</td></tr>
        <tr><td><kbd>Ctrl</kbd>+<kbd>F</kbd>, <kbd>Alt</kbd>+<kbd>G</kbd></td><td>Find, go to line</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>N</kbd></td><td>New query tab</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>V</kbd></td><td>Show / hide Visualize Data</td></tr>
        <tr><td><kbd>Alt</kbd>+<kbd>B</kbd></td><td>Show / hide the sidebar</td></tr>
      </table>
      <div class="actions"><button class="btn" id="sReset">Reset</button><button class="btn primary" id="sSave">Save</button></div>`);
    $('#sTheme', b).value = s.theme;
    $('#sClearSession', b).onclick = async () => { if (await confirmBox('Forget saved session', 'Remove the saved session from this browser? Your datasets are not affected.', 'Forget it', true)) { Session.clear(); toast('Saved session removed'); } };
    $('#sReset', b).onclick = () => { A.settings = { ...DEFAULT_SETTINGS }; applySettings(); closeModal(); redrawViz(); };
    $('#sSave', b).onclick = () => {
      const n = (id, d) => Number($(id, b).value) || d;
      Object.assign(A.settings, { theme: $('#sTheme', b).value, fontSize: n('#sFont', 15), autoUpper: $('#sUpper', b).checked, autoSuggest: $('#sSuggest', b).checked,
        maxRows: n('#sRows', 50000), timeoutSec: n('#sTimeout', 120), liveRows: n('#sLive', 5000), liveDelay: n('#sDelay', 600), autoSave: $('#sAuto', b).checked, autoSaveMin: Math.max(1, n('#sAutoMin', 5)) });
      Session.schedule();
      applySettings(); closeModal(); redrawViz(); toast('Settings saved');
    };
  };

  // ---------------- splitters / layout ----------------
  function dragSplit(el, onMove) {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault(); el.classList.add('drag'); document.body.style.userSelect = 'none';
      const move = (ev) => onMove(ev.clientX, ev.clientY);
      const up = () => { el.classList.remove('drag'); document.body.style.userSelect = ''; window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); cm.refresh(); if (A.viz.handle.chart) A.viz.handle.chart.resize(); };
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    });
  }
  dragSplit($('.vsplit[data-split=left]'), (x) => { const px = Math.max(200, Math.min(520, x - 6)); document.documentElement.style.setProperty('--left-w', px + 'px'); store.set('leftW', px); });
  dragSplit($('#hsplit'), (x, y) => {
    const pane = $('#queryPane').getBoundingClientRect(), top = $('#editorWrap').getBoundingClientRect().top;
    const h = Math.max(80, Math.min(pane.bottom - 120, y - top));
    $('#editorWrap').style.flex = `0 0 ${h}px`; store.set('editorH', h);
  });
  function toggleLeft() { $('#layout').classList.toggle('no-left'); store.set('leftHidden', $('#layout').classList.contains('no-left')); setTimeout(() => { cm.refresh(); if (A.viz.handle.chart) A.viz.handle.chart.resize(); }, 0); }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeMenus(); if (!$('#modal').classList.contains('hidden')) closeModal(); else if (!$('#dashboard').classList.contains('hidden')) $('#btnDashClose').onclick(); }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); Session.save('manual'); }
    if (e.altKey && !e.ctrlKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); addTab(''); }
    if (e.altKey && !e.ctrlKey && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); toggleViz(); }
    if (e.altKey && !e.ctrlKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); toggleLeft(); }
  });

  // ---------------- session (saved in this browser) ----------------
  // Cookies hold only ~4 KB, so the session itself goes to localStorage; a small cookie records when it was saved.
  const Session = (() => {
    const KEY = 'session';
    let timer = null, lastSaved = null;
    const trimResult = (r, maxRows) => r && {
      ...r, results: (r.results || []).map((x) => ({ ...x, rows: x.rows.slice(0, maxRows), truncated: x.truncated || x.rows.length > maxRows })),
    };
    function collect(maxRows) {
      if (A.tab && A.tab.doc) A.tab.sql = A.tab.doc.getValue();
      const datasets = {};
      for (const d of A.datasets) {
        if (A.ds && d.id === A.ds.id) {
          datasets[d.id] = { dialect: A.dialect, active: A.tab && A.tab.id, tabs: A.tabs.map(({ doc, result, ...t }) => ({ ...t, result: maxRows ? trimResult(result, maxRows) : undefined })) };
        } else {
          const t = store.get('tabs:' + d.id, null);
          if (t) datasets[d.id] = { dialect: store.get('dialect:' + d.id, d.engine), active: t.active, tabs: t.tabs };
        }
      }
      return {
        v: 1, savedAt: Date.now(), activeDataset: A.ds && A.ds.id, datasets,
        ui: { vizOpen: A.viz.open, vizLive: A.viz.live, resultTab: A.resultTab, leftHidden: $('#layout').classList.contains('no-left'),
          leftW: store.get('leftW'), vizW: store.get('vizW'), editorH: store.get('editorH'), safeMode: $('#safeMode').checked },
      };
    }
    function save(reason = 'auto') {
      if (!A.ds) return false;
      let snap = null, ok = false;
      for (const rows of [1000, 200, 50, 0]) {          // shrink stored results until it fits the browser's quota
        snap = collect(rows); snap.reason = reason;
        const json = JSON.stringify(snap);
        if (json.length > 3.5e6) continue;
        try { localStorage.setItem(store.key(KEY), json); ok = true; break; } catch (_) { /* quota: try smaller */ }
      }
      if (!ok) { if (reason === 'manual') toast('Could not save: browser storage is full.'); return false; }
      lastSaved = snap.savedAt;
      document.cookie = `insightflow_session=${snap.savedAt}; max-age=31536000; path=/; SameSite=Lax`;
      A.session = snap; render();
      const ss = $('#saveStatus'); if (ss) { ss.classList.remove('flash'); void ss.offsetWidth; ss.classList.add('flash'); }
      if (reason === 'manual') toast(`Session saved · ${new Date(snap.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      return true;
    }
    function load() { const s = store.get(KEY, null); if (s && s.v === 1) { lastSaved = s.savedAt; return s; } return null; }
    function clear() { localStorage.removeItem(store.key(KEY)); document.cookie = 'insightflow_session=; max-age=0; path=/'; A.session = null; lastSaved = null; render(); }
    function render() {
      const el = $('#saveStatus'); if (!el) return;
      if (!lastSaved) { el.textContent = 'Not saved yet'; el.title = ''; return; }
      const mins = Math.floor((Date.now() - lastSaved) / 60000);
      el.textContent = mins < 1 ? 'Saved just now' : mins < 60 ? `Saved ${mins} min ago` : `Saved ${new Date(lastSaved).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`;
      el.title = `Last saved ${new Date(lastSaved).toLocaleString()}${A.settings.autoSave ? ` · backs up every ${A.settings.autoSaveMin} min` : ' · automatic backup is off'}`;
      // on narrower windows the status text is hidden, so the Save button's tooltip carries it
      const sb = $('#btnSave'); if (sb) sb.title = `${el.textContent} (Ctrl+S). It is also backed up automatically.`;
    }
    function schedule() {
      clearInterval(timer); timer = null;
      if (A.settings.autoSave) timer = setInterval(() => save('auto'), A.settings.autoSaveMin * 60000);
      render();
    }
    function info() { return lastSaved ? `Last saved ${esc(new Date(lastSaved).toLocaleString())}.` : 'Nothing saved yet.'; }
    setInterval(render, 30000);
    window.addEventListener('beforeunload', () => { if (A.settings.autoSave) save('unload'); });
    return { save, load, clear, schedule, render, info };
  })();
  $('#btnSave').onclick = () => Session.save('manual');

  // ---------------- first-time tour ----------------
  function startTour() {
    closeMenus(); if (!$('#modal').classList.contains('hidden')) closeModal();
    const wasViz = A.viz.open;
    if (wasViz) toggleViz(false);
    Tour.start([
      { title: 'Welcome to InsightFlow', hero: '<div class="tour-hero"><img src="/brand/mark.svg" alt=""></div>',
        text: "Here's a one-minute tour of the things you'll use every day. You'll run a real query and make a real chart on the way.",
        list: ['Explore tables and columns', 'Run SQL in the dialect you know', 'Watch charts update as you type', 'Save your session and pick up later'],
        nextLabel: "Let's go", skipLabel: "I'll explore myself" },
      { target: () => $('#dsList').closest('.panel'), title: 'Your datasets', text: 'Each dataset is its own database, PostgreSQL or SQLite, running on your machine. The Acme Retail sample is ready to play with.', side: 'right' },
      { target: () => $('#schemaTree').closest('.panel'), title: 'Explore the tables', text: 'Click a table to see its columns, types and keys. The green ▶ previews the first 100 rows. Click a column to drop its name into your query.', side: 'right' },
      { target: '#editorWrap', title: 'Write SQL here', text: 'Type in lowercase if you like: keywords capitalise themselves, and real table and column names pop up as you type. <kbd>Ctrl</kbd>+<kbd>Space</kbd> shows suggestions any time.', side: 'bottom' },
      { target: () => $('#dialectSelect').closest('.field'), title: 'Pick your SQL language', text: 'SQL Server, MySQL, Oracle and nine more. Write the way you learned, and InsightFlow translates it for the dataset.', side: 'bottom' },
      { target: '#btnRun', title: 'Run your first query', text: 'This runs the statement under your cursor. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> does the same thing.', side: 'bottom',
        waitFor: 'if:ran', doText: 'Press <b>Run</b> now to continue', doneText: 'Your first query ran. Results are below.' },
      { target: () => $('.results'), title: 'Results', text: 'Sort by clicking a column, search across all rows, double-click a cell to read all of it. <b>Export</b> sends it to CSV, JSON, Excel and more.', side: 'top' },
      { target: '#btnViz', title: 'Now make it visual', text: 'This opens a chart right next to your query.', side: 'bottom',
        waitFor: 'if:viz-open', doText: 'Click <b>Visualize Data</b>', doneText: 'There it is.' },
      { target: () => $('#vizPane'), title: 'Charts that keep up with you', text: 'With <b>Live</b> on, the chart redraws a moment after you stop typing. Try changing the query later. Pick from 24 chart types with the button at the top left, and download it as PNG, SVG or PDF.', side: 'left', delay: 350 },
      { target: '#btnSave', title: 'Your work is kept', text: 'Your tabs, results and charts are backed up in this browser every 5 minutes. Press <b>Save</b> or <kbd>Ctrl</kbd>+<kbd>S</kbd> any time.', side: 'bottom' },
      { target: '#btnImport', title: 'Bring your own data', text: 'Drop SQL dumps, CSV, JSON or SQLite files anywhere on the window, or use this button.', side: 'bottom' },
      { title: "You're all set", hero: '<svg class="tour-check" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>',
        text: 'A few shortcuts worth remembering:',
        list: ['<kbd>Ctrl</kbd>+<kbd>Enter</kbd> run the statement under the cursor', '<kbd>Alt</kbd>+<kbd>V</kbd> show or hide charts', '<kbd>Ctrl</kbd>+<kbd>S</kbd> save your session', 'The <b>?</b> button at the top replays this tour'] },
    ], { onFinish: () => store.set('tourDone', true), onSkip: () => store.set('tourDone', true) });
  }
  $('#btnTour').onclick = () => startTour();

  // ---------------- start ----------------
  async function init() {
    applySettings();
    const lw = store.get('leftW'), vw = store.get('vizW'), eh = store.get('editorH');
    if (lw) document.documentElement.style.setProperty('--left-w', lw + 'px');
    if (vw) document.documentElement.style.setProperty('--viz-w', vw + 'px');
    if (eh) $('#editorWrap').style.flex = `0 0 ${eh}px`;
    if (store.get('leftHidden', false)) $('#layout').classList.add('no-left');
    if (store.get('vizConfig', true) === false) $('.viz-body').classList.add('no-config');
    A.session = Session.load();
    const ui = (A.session && A.session.ui) || {};
    if (A.session) {
      for (const [k, v] of [['leftW', ui.leftW], ['vizW', ui.vizW], ['editorH', ui.editorH]]) if (v) store.set(k, v);
      store.set('vizOpen', !!ui.vizOpen); store.set('vizLive', ui.vizLive !== false); store.set('leftHidden', !!ui.leftHidden);
      for (const [id, d] of Object.entries(A.session.datasets || {})) if (d.dialect) store.set('dialect:' + id, d.dialect);
      if (A.session.activeDataset) store.set('lastDataset', A.session.activeDataset);
      $('#safeMode').checked = !!ui.safeMode;
      if (ui.leftW) document.documentElement.style.setProperty('--left-w', ui.leftW + 'px');
      if (ui.vizW) document.documentElement.style.setProperty('--viz-w', ui.vizW + 'px');
      if (ui.editorH) $('#editorWrap').style.flex = `0 0 ${ui.editorH}px`;
      $('#layout').classList.toggle('no-left', !!ui.leftHidden);
    }
    A.viz.live = store.get('vizLive', true); $('#liveToggle').checked = A.viz.live;
    try { A.status = await api('/api/status'); } catch (_) {}
    setTimeout(async () => { try { A.status = await api('/api/status'); } catch (_) {} }, 4000);   // translator finishes starting
    await loadDatasets();
    if (!A.datasets.length) {
      $('#schemaTree').innerHTML = '<div class="empty-note"><span class="spinner"></span> Setting up the Acme Retail sample dataset…</div>';
      try { await api('/api/datasets', { json: { name: 'Acme Retail (sample)', engine: 'postgres', sample: true } }); await loadDatasets(); toast('Welcome! A sample dataset is ready. Import your own with "Import data".', 5000); } catch (e) { toast(e.message); }
    }
    const last = store.get('lastDataset');
    const first = A.datasets.find((d) => d.id === last) || A.datasets[0];
    if (first) await openDataset(first.id); else { loadTabs(); }
    renderHistory();
    if (store.get('vizOpen', false)) toggleViz(true);
    if (A.session && A.tab && A.tab.result) { A.resultTab = ui.resultTab; showRun(A.tab.result, true); }
    if (A.session) toast(`Session restored · saved ${new Date(A.session.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`, 3500);
    Session.schedule();
    if (!store.get('tourDone', false)) setTimeout(startTour, 700);
    setTimeout(() => cm.refresh(), 60);
  }
  init();
})();
