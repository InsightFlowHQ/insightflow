// Learn: lessons, questions, answer checking and progress.
(function () {
  const { $, esc, api, toast, modal, closeModal, confirmBox, store, fmtNum, debounce } = U;
  const cm = Editor.cm;
  const L = { tracks: [], track: null, qi: 0, schema: [], running: false, grid: null, dialect: 'postgres' };

  // ---------- SQL language ----------
  // Lessons are written for PostgreSQL. Students can answer in any supported language: answers are translated
  // before they run and are checked against the same model result; solutions are shown in their language.
  const sel = $('#dialectSelect');
  sel.innerHTML = DIALECT_ORDER.map((id) => `<option value="${id}">${esc(DIALECTS[id].label)}</option>`).join('');
  function setDialect(d) {
    L.dialect = DIALECTS[d] ? d : 'postgres';
    sel.value = L.dialect; Editor.setDialect(L.dialect); store.set('learnDialect', L.dialect);
    sel.title = L.dialect === 'postgres' ? 'Lessons are written in PostgreSQL.' : `Writing ${DIALECTS[L.dialect].label}: your answers are translated to PostgreSQL and checked. A few PostgreSQL-only topics (JSONB, triggers, procedures) work best in PostgreSQL.`;
  }
  sel.onchange = () => { setDialect(sel.value); toast(L.dialect === 'postgres' ? 'Back to PostgreSQL, the language the lessons are written in.' : `Answering in ${DIALECTS[L.dialect].label}. Your SQL is translated and checked; solutions are shown in ${DIALECTS[L.dialect].label} too.`, 4500); cm.focus(); };
  const md = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');

  // ---------- lessons ----------
  async function loadTracks() {
    const r = await api('/api/learn');
    L.tracks = r.tracks;
    $('#overall').textContent = `${r.solved} of ${r.total} questions solved`;
    renderTrackList();
  }
  function renderTrackList() {
    $('#trackList').innerHTML = L.tracks.map((t) => {
      const pct = t.questions ? Math.round((t.solved / t.questions) * 100) : 0;
      return `<li data-t="${t.id}" class="${L.track && L.track.id === t.id ? 'active' : ''} ${pct === 100 ? 'done' : ''}" title="${esc(t.topics)}">
        <span class="num">${pct === 100 ? '&#10003;' : String(t.number).padStart(2, '0')}</span><span class="t">${esc(t.title)}</span><span class="bar"><i style="width:${pct}%"></i></span></li>`;
    }).join('');
  }
  $('#trackList').onclick = (e) => { const li = e.target.closest('[data-t]'); if (li) openTrack(li.dataset.t); };

  function showOverview() {
    const ov = $('#overview');
    ov.innerHTML = `<h1>Learn SQL by doing</h1>
      <p>Twelve lessons from your first SELECT to window functions, transactions and JSON. Each one comes with its own practice database. Your answers are checked instantly, and nothing you run can damage the data.</p>
      <div class="ov-grid">${L.tracks.map((t) => {
        const pct = t.questions ? Math.round((t.solved / t.questions) * 100) : 0;
        return `<button class="ov-card" data-t="${t.id}"><span class="lvl ${t.level}">${String(t.number).padStart(2, '0')} · ${t.level}</span><h3>${esc(t.title)}</h3>
          <span class="topics">${md(t.topics || '')}</span>
          <span class="foot"><span>${t.questions} questions</span><span>${t.solved ? `${t.solved} solved` : 'Not started'}</span></span><span class="bar"><i style="width:${pct}%"></i></span></button>`;
      }).join('')}</div>`;
    ov.classList.remove('hidden');
    if (!L.track) { $('#qCount').textContent = 'Pick a lesson'; $('#qText').innerHTML = '<span class="muted">Choose a lesson on the left to get your first question. Each lesson starts where you left off.</span>'; $('#dots').innerHTML = ''; }
    ov.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) openTrack(b.dataset.t); };
  }
  $('#btnTracks').onclick = () => { saveCode(); showOverview(); history.replaceState(null, '', '#'); };

  async function openTrack(id, qn) {
    saveCode();
    $('#overview').classList.add('hidden');
    const meta = L.tracks.find((t) => t.id === id);
    $('#qTrack').textContent = meta ? meta.title : '';
    $('#qText').innerHTML = '<div class="loading"><span class="spinner"></span>Preparing your practice database…</div>';
    $('#tableList').innerHTML = '';
    let t;
    try { t = await api(`/api/learn/${id}`); } catch (e) { toast(e.message); return; }
    L.track = t;
    L.solved = new Set(t.progress.solved || []);
    renderTrackList();
    loadSchema();
    const start = qn ? t.questions.findIndex((q) => q.n === qn) : t.questions.findIndex((q) => !L.solved.has(q.n));
    go(start >= 0 ? start : 0, true);
  }
  async function loadSchema() {
    try {
      const s = await api(`/api/datasets/${L.track.datasetId}/schema`);
      L.schema = s.tables; Editor.setSchema(L.schema);
      $('#tableList').innerHTML = L.schema.map((tb) => `<div class="tnode" data-tb="${esc(tb.name)}" title="${esc(tb.columns.map((c) => c.name + ' ' + c.type).join('\n'))}">
        <span class="caret">&#9654;</span><span class="tname">${esc(tb.name)}</span>${tb.rows != null ? `<span class="count">${fmtNum(tb.rows)}</span>` : ''}
        <button class="play" data-pv="${esc(tb.name)}" title="Preview rows"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M7 5v14l12-7z" fill="currentColor"/></svg></button></div>
        <div class="cols hidden" data-cols="${esc(tb.name)}">${tb.columns.map((c) => `<div class="col" data-col="${esc(c.name)}"><span class="cname">${esc(c.name)}</span><span class="ctype">${esc(c.type)}</span></div>`).join('')}</div>`).join('');
    } catch (_) {}
  }
  $('#tableList').onclick = (e) => {
    const pv = e.target.closest('[data-pv]');
    if (pv) { e.stopPropagation(); runSql(`SELECT *\nFROM ${pv.dataset.pv}\nLIMIT 50;`, null); return; }
    const col = e.target.closest('[data-col]'); if (col) { cm.replaceSelection(col.dataset.col); cm.focus(); return; }
    const node = e.target.closest('[data-tb]');
    if (node) { node.classList.toggle('open'); document.querySelector(`[data-cols="${CSS.escape(node.dataset.tb)}"]`).classList.toggle('hidden'); }
  };
  $('#btnReset').onclick = async () => {
    if (!L.track) return;
    if (!(await confirmBox('Reset practice data', 'Reload this lesson\'s practice database from scratch? Your answers and progress are kept.', 'Reset'))) return;
    await api(`/api/learn/${L.track.id}/reset`, { json: {} }); toast('Practice data reloaded.'); openTrack(L.track.id, q().n);
  };

  // ---------- questions ----------
  const q = () => L.track.questions[L.qi];
  const codeKey = () => `learn:${L.track.id}:${q().n}`;
  function saveCode() { if (L.track && q()) store.set(codeKey(), cm.getValue()); }
  cm.on('change', debounce(saveCode, 400));

  function go(i, force) {
    if (!L.track) return;
    i = Math.max(0, Math.min(L.track.questions.length - 1, i));
    if (i === L.qi && !force) return;
    saveCode();
    L.qi = i;
    const cur = q();
    $('#qCount').textContent = `Question ${i + 1} of ${L.track.questions.length}`;
    $('#qSection').textContent = cur.section || '';
    $('#qText').innerHTML = md(cur.text);
    $('#qHint').classList.add('hidden'); $('#qExpected').classList.add('hidden');
    $('#btnHint').disabled = !cur.hint;
    $('#qPrev').disabled = i === 0; $('#qNext').disabled = i === L.track.questions.length - 1;
    renderStatus();
    cm.setValue(store.get(codeKey(), '') || `-- ${cur.text.replace(/`/g, '').slice(0, 90)}\n\n`);
    cm.setCursor(cm.lineCount(), 0); cm.focus();
    $('#checkBanner').classList.add('hidden');
    $('#resultBody').innerHTML = '<div class="placeholder">Write your answer above, then press <b>Run</b> (Ctrl+Enter).<br><small>Your SQL runs in practice mode: nothing you do can damage the practice data.</small></div>';
    $('#resultInfo').textContent = '';
    renderDots();
    history.replaceState(null, '', `#${L.track.id}/${cur.n}`);
  }
  function renderStatus() {
    const cur = q();
    $('#qStatus').className = 'q-status' + (L.solved.has(cur.n) ? ' solved' : '');
    $('#qStatus').textContent = L.solved.has(cur.n) ? '✓ Solved' : cur.checkable ? 'Checked automatically when you run it' : 'Compare your result with the solution';
  }
  function renderDots() {
    $('#dots').innerHTML = L.track.questions.map((x, i) => `<button data-i="${i}" class="${L.solved.has(x.n) ? 'solved' : ''} ${i === L.qi ? 'current' : ''}" title="${esc(x.text.slice(0, 120))}">${x.n}</button>`).join('');
    $('#progText').textContent = `${L.solved.size} / ${L.track.questions.length}`;
  }
  $('#dots').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) go(Number(b.dataset.i)); };
  $('#qPrev').onclick = () => go(L.qi - 1);
  $('#qNext').onclick = () => go(L.qi + 1);
  $('#btnHint').onclick = () => { const h = $('#qHint'); h.innerHTML = md(q().hint || ''); h.classList.toggle('hidden'); };
  $('#btnSolution').onclick = async () => {
    const r = await api(`/api/learn/${L.track.id}/solution/${q().n}?dialect=${encodeURIComponent(L.dialect)}`).catch((e) => ({ error: e.message }));
    if (r.error) return toast(r.error);
    const langNote = r.translated ? `<p class="muted" style="font-size:12.5px;margin:0 0 8px">Shown in ${esc(DIALECTS[L.dialect].label)} (translated from the lesson's PostgreSQL answer). <a href="#" id="solOrig">Show the original</a></p>` : '';
    const b = modal(`Solution · question ${q().n}`, `${langNote}<pre id="solText" style="white-space:pre-wrap;background:var(--card2);padding:12px;border-radius:8px;font-size:13px;max-height:55vh;overflow:auto">${esc(r.text)}</pre>
      <p class="muted" style="font-size:13px">Try to understand why it works, then write it yourself. Copying won't help you learn it.</p>
      <div class="actions"><button class="btn" id="solCopy">Put it in the editor</button><button class="btn primary" id="solClose">Got it</button></div>`);
    $('#solClose', b).onclick = closeModal;
    const orig = $('#solOrig', b); if (orig) orig.onclick = (e) => { e.preventDefault(); $('#solText', b).textContent = r.original; orig.parentElement.textContent = 'Original PostgreSQL answer:'; };
    $('#solCopy', b).onclick = () => { cm.setValue(r.text + '\n'); closeModal(); cm.focus(); };
  };
  $('#btnExpected').onclick = async () => {
    const box = $('#qExpected');
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.innerHTML = '<div class="note"><span class="spinner"></span> Loading…</div>'; box.classList.remove('hidden');
    const r = await api(`/api/learn/${L.track.id}/expected/${q().n}`).catch((e) => ({ why: e.message }));
    if (!r.checkable) { box.innerHTML = `<div class="note">${esc(r.why || 'No expected output for this question.')}</div>`; return; }
    new Grid(box, r.result, {});
  };

  // ---------- running ----------
  Editor.S.onRun = () => run();
  Editor.S.onRunAll = () => run();
  $('#btnRun').onclick = () => run();
  $('#btnFormat').onclick = () => { Editor.format(); cm.focus(); };
  function run() {
    if (!L.track) { toast('Pick a lesson first.'); return; }
    const b = $('#btnRun'); b.classList.add('pressed'); setTimeout(() => b.classList.remove('pressed'), 140);
    const sql = cm.somethingSelected() ? cm.getSelection() : cm.getValue();
    runSql(sql, q().n);
  }
  let timer;
  async function runSql(sql, n) {
    if (L.running) return;
    if (!sql.replace(/--.*$/gm, '').trim()) { toast('Write some SQL first.'); return; }
    L.running = true;
    const btn = $('#btnRun'); btn.disabled = true; btn.classList.add('running');
    const t0 = performance.now(); timer = setInterval(() => { $('#runLabel').textContent = `Running ${((performance.now() - t0) / 1000).toFixed(1)}s`; }, 100);
    let r;
    try { r = await api(`/api/learn/${L.track.id}/run`, { json: { n, sql, dialect: L.dialect } }); }
    catch (e) { r = { results: [], error: { message: e.message } }; }
    clearInterval(timer); $('#runLabel').textContent = 'Run'; btn.disabled = false; btn.classList.remove('running'); L.running = false;
    showResult(r);
    if (n != null) showCheck(r.check, r);
  }
  function showResult(r) {
    const body = $('#resultBody');
    const last = [...(r.results || [])].reverse().find((x) => x.columns && x.columns.length);
    if (r.error) {
      body.innerHTML = `<div class="msg err"><b>Error:</b> ${esc(r.error.message)}${r.translated ? `<span class="hint">Ran as PostgreSQL: <code>${esc(r.translated.slice(0, 300))}</code></span>` : ''}${r.error.hint ? `<span class="hint">Hint: ${esc(r.error.hint)}</span>` : ''}</div>`;
      $('#resultInfo').textContent = '';
      return;
    }
    if (last) {
      L.grid = new Grid(body, last, { onInfo: (g) => { $('#resultInfo').textContent = `${fmtNum(last.rowCount)} row${last.rowCount === 1 ? '' : 's'} · ${last.ms.toFixed(last.ms < 10 ? 1 : 0)} ms`; } });
    } else {
      const done = (r.results || []).map((x) => (x.practice ? `${x.practice} (practice mode)` : x.affected ? `${fmtNum(x.affected)} row${x.affected === 1 ? '' : 's'} affected` : 'OK'));
      body.innerHTML = `<div class="msg ok">${done.map(esc).join(' · ') || 'Done.'}<br><small class="muted">Practice mode: changes were undone afterwards, so the data is ready for the next try.</small></div>`;
      $('#resultInfo').textContent = '';
    }
  }
  function showCheck(c, r) {
    const b = $('#checkBanner');
    if (!c) { b.classList.add('hidden'); return; }
    const isLast = L.qi === L.track.questions.length - 1;
    if (c.ok) {
      const cur = q();
      L.solved.add(cur.n);
      const t = L.tracks.find((x) => x.id === L.track.id); if (t) t.solved = L.solved.size;
      b.className = 'check-banner ok';
      b.innerHTML = `<span class="ico">&#10003;</span><span class="msg"><b>Correct!</b>${c.reason ? ` ${esc(c.reason)}` : ''}${c.note ? `<small>${esc(c.note)}</small>` : ''}</span>
        ${isLast ? '<button class="btn primary small" id="cbNext">Back to lessons</button>' : '<button class="btn primary small" id="cbNext">Next question &rarr;</button>'}`;
      $('#cbNext').onclick = () => (isLast ? showOverview() : go(L.qi + 1));
      renderStatus(); renderDots(); renderTrackList();
      const total = L.tracks.reduce((a, x) => a + x.questions, 0), solved = L.tracks.reduce((a, x) => a + x.solved, 0);
      $('#overall').textContent = `${solved} of ${total} questions solved`;
      if (L.solved.size === L.track.questions.length) toast(`Lesson complete: ${L.track.title}! 🎉`, 4000);
    } else if (c.checkable === false) {
      b.className = 'check-banner eye';
      b.innerHTML = `<span class="ico">?</span><span class="msg"><b>Compare with the solution.</b><small>${esc(c.why || '')}</small></span><button class="btn small" id="cbSol">Show solution</button>`;
      $('#cbSol').onclick = () => $('#btnSolution').click();
    } else {
      b.className = 'check-banner bad';
      b.innerHTML = `<span class="ico">&#10007;</span><span class="msg"><b>Not quite.</b> ${esc(c.reason || '')}<small>Tip: open "Expected output" to compare.</small></span><button class="btn small" id="cbExp">Expected output</button>`;
      $('#cbExp').onclick = () => { if ($('#qExpected').classList.contains('hidden')) $('#btnExpected').click(); };
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); go(L.qi + 1); }
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); go(L.qi - 1); }
    if (e.key === 'Escape') closeModal();
  });

  // ---------- start ----------
  (async function init() {
    setDialect(store.get('learnDialect', 'postgres'));
    await loadTracks();
    const m = /^#([\w-]+)(?:\/(\d+))?/.exec(location.hash);
    if (m && L.tracks.some((t) => t.id === m[1])) openTrack(m[1], m[2] ? Number(m[2]) : null);
    else showOverview();
    setTimeout(() => cm.refresh(), 50);
  })();
})();
