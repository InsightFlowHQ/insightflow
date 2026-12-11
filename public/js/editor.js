// SQL editor: CodeMirror with dialect-aware highlighting, keyword capitalisation and schema-aware suggestions.
(function () {
  const { esc } = U;
  const S = { dialect: DIALECTS.postgres, schema: [], names: null, settings: { autoUpper: true, autoSuggest: true }, onRun: null, onRunAll: null, onFormat: null };

  const cm = CodeMirror.fromTextArea(document.getElementById('editor'), {
    mode: S.dialect.cm, lineNumbers: true, matchBrackets: true, autoCloseBrackets: true, styleActiveLine: true,
    indentUnit: 2, tabSize: 2, lineWrapping: false, placeholder: '-- Write SQL here. Ctrl+Space shows suggestions.',
    extraKeys: {
      'Ctrl-Enter': () => S.onRun && S.onRun(), 'Cmd-Enter': () => S.onRun && S.onRun(),
      'Shift-Ctrl-Enter': () => S.onRunAll && S.onRunAll(), 'Shift-Cmd-Enter': () => S.onRunAll && S.onRunAll(),
      'F5': () => S.onRunAll && S.onRunAll(),
      'Shift-Alt-F': () => format(), 'Ctrl-Q': () => format(),
      'Ctrl-Space': 'autocomplete', 'Ctrl-/': 'toggleSqlComment', 'Cmd-/': 'toggleSqlComment',
      'Alt-G': 'jumpToLine',
      'Enter': (c) => { upcaseBeforeCursor(c); return CodeMirror.Pass; },
      'Tab': (c) => { upcaseBeforeCursor(c); return CodeMirror.Pass; },
    },
    hintOptions: { completeSingle: false, hint: sqlHint },
  });
  CodeMirror.commands.toggleSqlComment = (c) => {
    const from = c.getCursor('from').line, to = c.getCursor('to').line;
    const lines = []; for (let i = from; i <= to; i++) lines.push(c.getLine(i));
    const all = lines.every((l) => /^\s*--/.test(l) || !l.trim());
    c.operation(() => { for (let i = from; i <= to; i++) { const l = c.getLine(i); c.replaceRange(all ? l.replace(/^(\s*)-- ?/, '$1') : '-- ' + l, { line: i, ch: 0 }, { line: i, ch: l.length }); } });
  };

  // Enter while suggestions are open: when the typed word is already complete, make a new line instead.
  cm.on('keydown', (c, e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const comp = c.state.completionActive; if (!comp) return;
    if (!typedWordIsComplete(c)) {
      const w = comp.widget;
      const refreshing = !w || (w.keyMap && Object.keys(w.keyMap).length === 1);
      if (!refreshing) return;
      const data = sqlHint(c); if (!data) return;
      e.preventDefault(); comp.pick(data, 0); return;
    }
    e.preventDefault(); c.closeHint(); upcaseWordAt(c, c.getCursor(), false); c.execCommand('newlineAndIndent');
  });
  cm.on('inputRead', (c, ch) => {
    const t = ch.text.join('');
    if (/^[\s(),;]$/.test(t) && !t.includes('\n')) upcaseWordAt(c, { line: ch.from.line, ch: ch.from.ch }, t === '(');
    if (!S.settings.autoSuggest || c.state.completionActive) return;
    const tok = c.getTokenAt(c.getCursor());
    if (tok.type === 'comment' || tok.type === 'string') return;
    if (/^[\w.]$/.test(t)) c.showHint({ completeSingle: false });
  });

  function schemaNames() {
    if (S.names) return S.names;
    const n = new Set();
    for (const t of S.schema) { n.add(t.name.toLowerCase()); for (const c of t.columns) n.add(c.name.toLowerCase()); }
    return (S.names = n);
  }
  function upcaseWordAt(c, end, isCall) {
    if (!S.settings.autoUpper) return;
    const line = c.getLine(end.line);
    const m = line.slice(0, end.ch).match(/([A-Za-z_][A-Za-z0-9_]*)$/); if (!m) return;
    const word = m[1], lw = word.toLowerCase(), start = end.ch - word.length;
    if (word === word.toUpperCase()) return;
    if (start > 0 && /[."$:`\[@]/.test(line[start - 1])) return;
    const tok = c.getTokenAt({ line: end.line, ch: end.ch });
    if (tok.type === 'string' || tok.type === 'comment' || (tok.string && /^["`\[]/.test(tok.string))) return;
    const isKw = S.dialect.kwSet.has(lw) || (isCall && S.dialect.fnSet.has(lw));
    if (!isKw || (schemaNames().has(lw) && !isCall)) return;
    c.replaceRange(word.toUpperCase(), { line: end.line, ch: start }, { line: end.line, ch: end.ch }, '+upcase');
  }
  function typedWordIsComplete(c) {
    const cur = c.getCursor(), m = c.getLine(cur.line).slice(0, cur.ch).match(/([A-Za-z_][\w$]*)$/);
    if (!m) return false;
    const w = m[1].toLowerCase();
    return S.dialect.kwSet.has(w) || S.dialect.fnSet.has(w) || schemaNames().has(w);
  }
  function upcaseBeforeCursor(c) { if (c.state.completionActive || c.somethingSelected()) return; upcaseWordAt(c, c.getCursor(), false); }

  // ---------- statement ranges (quotes, comments, $$ and [ ] aware) ----------
  function statementRanges(text) {
    const out = []; let i = 0, start = 0; const n = text.length;
    while (i < n) {
      const ch = text[i], nx = text[i + 1];
      if (ch === '-' && nx === '-') { const e = text.indexOf('\n', i); i = e < 0 ? n : e; continue; }
      if (ch === '#' && (S.dialect.id === 'mysql' || S.dialect.id === 'mariadb')) { const e = text.indexOf('\n', i); i = e < 0 ? n : e; continue; }
      if (ch === '/' && nx === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { i++; while (i < n && !(text[i] === ch && text[i + 1] !== ch)) { if (text[i] === ch) i++; i++; } i++; continue; }
      if (ch === '[' && (S.dialect.id === 'tsql' || S.dialect.id === 'azuresql')) { const e = text.indexOf(']', i); i = e < 0 ? n : e + 1; continue; }
      if (ch === '$') { const m = /^\$([A-Za-z_]\w*)?\$/.exec(text.slice(i, i + 40)); if (m) { const e = text.indexOf(m[0], i + m[0].length); i = e < 0 ? n : e + m[0].length; continue; } }
      if (ch === ';') { out.push([start, i + 1]); start = i + 1; }
      i++;
    }
    if (text.slice(start).trim()) out.push([start, n]);
    return out.map(([a, b]) => { const s = text.slice(a, b); const lead = s.length - s.trimStart().length; return { from: a + lead, to: a + s.trimEnd().length, text: s.trim() }; }).filter((r) => r.text && r.text !== ';' && !/^(--[^\n]*\s*)+;?$/.test(r.text));
  }
  function statementAtCursor() {
    const text = cm.getValue(), idx = cm.indexFromPos(cm.getCursor());
    const rs = statementRanges(text); if (!rs.length) return null;
    let best = rs.find((r) => idx >= r.from && idx <= r.to);
    if (!best) best = [...rs].reverse().find((r) => r.to <= idx) || rs[0];   // cursor after a statement: use the one before it
    return best;
  }

  // ---------- suggestions ----------
  function statementTextAt(c) {
    const text = c.getValue(), idx = c.indexFromPos(c.getCursor());
    const a = text.lastIndexOf(';', idx - 1) + 1; let b = text.indexOf(';', idx); if (b < 0) b = text.length;
    return text.slice(a, b).replace(/--.*$/gm, ' ');
  }
  function tablesInStatement(stmt) {
    const byName = new Map(S.schema.map((t) => [t.name.toLowerCase(), t]));
    const aliases = new Map(), used = new Set();
    const re = /\b(from|join|update|into|table)\s+((?:[\w"`\[\]]+\.)?[\w"`\[\]]+)(?:\s+(?:as\s+)?([a-z_]\w*))?/gi;
    let m;
    while ((m = re.exec(stmt))) {
      const name = m[2].replace(/["`\[\]]/g, '').split('.').pop().toLowerCase();
      const t = byName.get(name); if (!t) continue;
      used.add(t);
      const al = m[3] && m[3].toLowerCase();
      if (al && !S.dialect.kwSet.has(al)) aliases.set(al, t);
      aliases.set(name, t);
    }
    for (const t of S.schema) if (new RegExp(`[\\s,]${t.name.replace(/[^\w]/g, '')}\\b`, 'i').test(stmt)) used.add(t);
    return { used: [...used], aliases };
  }
  function renderItem(label, kind, detail) {
    return (el) => { el.innerHTML = `<span class="h-${kind}">${esc(label)}</span>${detail ? `<span class="h-detail">${esc(detail)}</span>` : ''}`; };
  }
  function sqlHint(c) {
    const cur = c.getCursor(), line = c.getLine(cur.line);
    let start = cur.ch; while (start > 0 && /[\w$]/.test(line[start - 1])) start--;
    const word = line.slice(start, cur.ch), lw = word.toLowerCase();
    const tok = c.getTokenAt(cur);
    if (tok.type === 'comment' || tok.type === 'string') return null;
    const { used, aliases } = tablesInStatement(statementTextAt(c));
    const list = [];
    const push = (text, kind, detail, rank) => list.push({ text, kind, detail, rank, render: renderItem(text, kind, detail) });
    const dot = line.slice(0, start).match(/([\w"`\]\[]+)\.$/);
    if (dot) {
      const key = dot[1].replace(/["`\[\]]/g, '').toLowerCase();
      const t = aliases.get(key) || S.schema.find((x) => x.name.toLowerCase() === key);
      if (t) { for (const col of t.columns) if (col.name.toLowerCase().startsWith(lw)) push(col.name, 'col', `${col.type}${col.pk ? ' · PK' : ''}${col.fk ? ' · FK' : ''}`, 0); }
      else {   // schema.table
        for (const tb of S.schema) if (tb.schema && tb.schema.toLowerCase() === key && tb.name.toLowerCase().startsWith(lw)) push(tb.name, 'tbl', tb.kind, 0);
      }
    } else {
      if (!word) return null;
      const usedSet = new Set(used), seen = new Map();
      for (const t of S.schema) for (const col of t.columns) {
        const ln = col.name.toLowerCase();
        if (!ln.startsWith(lw) && !(lw.length >= 2 && ln.includes(lw))) continue;
        const inQ = usedSet.has(t), prev = seen.get(ln);
        if (prev) { if (inQ && !prev.inQ) { prev.inQ = true; prev.rank = 0; } prev.tables.push(t.name); continue; }
        seen.set(ln, { name: col.name, type: col.type, tables: [t.name], inQ, rank: (inQ || !used.length ? 0 : 3) + (ln.startsWith(lw) ? 0 : 1) });
      }
      for (const col of seen.values()) push(col.name, 'col', `${col.tables.slice(0, 2).join(', ')}${col.tables.length > 2 ? '…' : ''} · ${col.type}`, col.rank);
      for (const t of S.schema) if (t.name.toLowerCase().startsWith(lw)) push(t.name, 'tbl', t.kind + (t.rows != null ? ` · ${U.compact(t.rows)} rows` : ''), 1);
      for (const k of S.dialect.keywords) if (k.toLowerCase().startsWith(lw)) push(k, 'kw', `${S.dialect.label} keyword`, 2);
      for (const f of S.dialect.functions) if (f.toLowerCase().startsWith(lw)) push(f + '(', 'fn', `${S.dialect.label} function`, 2);
    }
    const items = list.filter((x) => x.text.toLowerCase() !== lw && x.text.toLowerCase() !== lw + '(')
      .sort((a, b) => a.rank - b.rank || a.text.length - b.text.length || a.text.localeCompare(b.text)).slice(0, 80);
    if (!items.length) return null;
    return { list: items, from: CodeMirror.Pos(cur.line, start), to: CodeMirror.Pos(cur.line, cur.ch) };
  }

  function format() {
    const sel = cm.somethingSelected();
    const src = sel ? cm.getSelection() : cm.getValue();
    if (!src.trim()) return;
    try {
      const out = sqlFormatter.format(src, { language: S.dialect.fmt, keywordCase: S.settings.autoUpper ? 'upper' : 'preserve', functionCase: S.settings.autoUpper ? 'upper' : 'preserve', tabWidth: 2, linesBetweenQueries: 1 });
      if (sel) cm.replaceSelection(out); else { const cur = cm.getCursor(); cm.setValue(out); cm.setCursor(cur); }
    } catch (e) { U.toast('Could not format: ' + e.message.split('\n')[0]); }
  }

  let errMark = null;
  function clearError() { if (errMark != null) { cm.removeLineClass(errMark, 'background', 'err-line'); errMark = null; } }
  function markError(line) { clearError(); if (line == null || line < 0 || line >= cm.lineCount()) return; errMark = cm.addLineClass(line, 'background', 'err-line'); cm.scrollIntoView({ line, ch: 0 }, 80); }
  cm.on('change', () => clearError());

  window.Editor = {
    cm, S, format, statementAtCursor, statementRanges, markError, clearError,
    setDialect(id) { S.dialect = DIALECTS[id] || DIALECTS.postgres; cm.setOption('mode', S.dialect.cm); S.names = null; },
    setSchema(tables) { S.schema = tables || []; S.names = null; },
    setSettings(s) { Object.assign(S.settings, s); },
    quote(name) { return /^[a-z_][a-z0-9_]*$/.test(name) ? name : S.dialect.quote(name); },
  };
})();
