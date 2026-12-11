// Pop-out visualization window. The editor window runs the queries and sends each new result here;
// changes made here (chart type, settings, Live) are sent back so both windows stay in step.
(function () {
  const { $, $$, esc, toast, fmtNum } = U;
  const P = { data: null, state: null, handle: {}, live: true };
  const opener = window.opener || (window.parent !== window ? window.parent : null);   // a real pop-up window, or embedded (used in testing)
  const send = (msg) => { if (opener && !opener.closed) opener.postMessage(msg, location.origin); };

  if (!opener) {
    $('#popSource').textContent = 'Open this window with "Pop out" in the InsightFlow editor.';
    $('#popEmpty').innerHTML = '<div><b>No editor connected</b><br>Go back to InsightFlow and press <b>Pop out</b> in Visualize Data.</div>';
  }

  // ---------- chart type rail ----------
  function renderTypes() {
    const cur = P.state && P.state.type; let html = '', grp = '', open = false;
    for (const t of Viz.TYPES) {
      if (t.group !== grp) { if (open) html += '</div>'; grp = t.group; html += `<div class="gsec">${esc(grp)}</div><div class="tgrid">`; open = true; }
      html += `<button data-type="${t.id}" class="${t.id === cur ? 'active' : ''}" title="${esc(t.label)}">${t.icon}<span>${esc(t.label)}</span></button>`;
    }
    $('#popTypes').innerHTML = html + (open ? '</div>' : '');
  }
  $('#popTypes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    const st = { ...(P.state || {}), type: b.dataset.type, userType: true };
    P.state = P.data ? Viz.suggest(P.data, st) : st;
    commit(true);
  });

  // ---------- settings ----------
  function renderConfig(force) {
    const box = $('#popConfig');
    const typing = box.contains(document.activeElement) && /^(text|number)$/.test(document.activeElement.type || '');
    if (typing && !force) return;            // don't rebuild the form under the cursor
    box.innerHTML = Viz.configHtml(P.state, P.data);
  }
  Viz.bindConfig($('#popConfig'), { getState: () => P.state, getData: () => P.data, commit: (re) => commit(re) });

  function commit(rerenderForm) {
    send({ type: 'state', state: P.state });
    renderTypes();
    if (rerenderForm) renderConfig(true);
    draw();
  }

  // ---------- chart ----------
  function draw() {
    const el = $('#popCanvas'), st = P.state || { type: 'bar', measures: [] };
    const t = Viz.TYPE[st.type];
    $('#popChartTitle').textContent = st.title || (t ? t.label : 'Chart');
    if (!P.data) { if (P.handle.chart) { P.handle.chart.dispose(); P.handle.chart = null; } el.innerHTML = ''; if (opener) $('#popEmpty').innerHTML = '<div><b>Waiting for data</b><br>Put the cursor in a SELECT query in the editor.</div>'; return; }
    Viz.renderInto(el, P.data, st, P.handle);
    const res = P.handle.res || {};
    $('#popEmpty').innerHTML = res.empty ? `<div>${esc(res.empty)}</div>` : '';
    $('#popNotes').textContent = (res.notes || []).filter(Boolean).join(' ');
    $('#popRows').textContent = `${fmtNum(P.data.rows.length)} rows · ${P.data.columns.length} columns`;
  }

  // ---------- messages from the editor ----------
  let lastStateJson = '';
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== opener) return;
    const d = e.data || {};
    if (d.type === 'editorClosed') { $('#popBanner').textContent = 'The editor window was closed. This chart no longer updates.'; $('#popBanner').classList.remove('hidden'); return; }
    if (d.type !== 'viz') return;
    if (d.theme && document.documentElement.dataset.theme !== d.theme) { document.documentElement.dataset.theme = d.theme; P.handle.dark = null; }
    P.live = d.live; $('#popLive').checked = !!d.live;
    const dataChanged = d.data !== P.data;
    P.data = d.data;
    const sj = JSON.stringify(d.state || null);
    const stateChanged = sj !== lastStateJson;
    lastStateJson = sj; P.state = d.state;
    $('#popName').textContent = `${d.tab || 'Query'} · Visualization`;
    document.title = `${d.tab || 'Query'} · Visualization · InsightFlow`;
    $('#popSource').textContent = `${d.dataset || ''}${d.tab ? ' · ' + d.tab : ''}`;
    const s = d.status, el = $('#popStatus');
    el.className = 'viz-status ' + ((s && s.kind) || ''); el.innerHTML = s && s.text ? `<span class="dot"></span>${esc(s.text)}` : '';
    renderTypes();
    if (stateChanged || dataChanged) renderConfig(false);
    draw();
  });

  // ---------- header actions ----------
  $('#popLive').addEventListener('change', (e) => send({ type: 'live', live: e.target.checked }));
  $('#popEditor').addEventListener('click', () => { send({ type: 'focusEditor' }); if (opener) opener.focus(); });
  $('#popDownload').addEventListener('click', () => $('#popMenu').classList.toggle('hidden'));
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.menu-wrap')) $('#popMenu').classList.add('hidden'); });
  $('#popMenu').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vexp]'); if (!b) return;
    $('#popMenu').classList.add('hidden');
    if (!P.data) { toast('Nothing to download yet.'); return; }
    try { await Viz.exportChart(b.dataset.vexp, P.handle, P.data, P.state, P.state && P.state.title || 'chart'); } catch (err) { toast('Download failed: ' + err.message); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#popMenu').classList.add('hidden'); });

  renderTypes(); renderConfig(true); draw();
  send({ type: 'ready' });
})();
