'use strict';
// Learn: guided SQL practice on ready-made datasets.
// Content lives in learn/<NN-topic>/{exercises.md, setup.sql, solutions.sql}. Each student gets their own copy of
// each practice database (created the first time they open a track); answers run in a rolled-back transaction
// so the practice data never changes, and are checked against the model solution.
const fs = require('node:fs');
const { splitStatements } = require('./sqlsplit');
const translator = require('./translator');
const LESSON_DIALECT = 'postgres';   // lessons and model answers are written in PostgreSQL
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'learn');
const LEVELS = ['Beginner', 'Beginner', 'Beginner', 'Intermediate', 'Intermediate', 'Intermediate', 'Intermediate', 'Intermediate', 'Advanced', 'Advanced', 'Advanced', 'Advanced'];

// ---------- parsing ----------
function splitHints(s) {
  const hints = []; let out = '', i = 0;
  while (i < s.length) {
    const j = s.toLowerCase().indexOf('(hint:', i);
    if (j < 0) { out += s.slice(i); break; }
    out += s.slice(i, j);
    let depth = 0, k = j, tick = false;
    for (; k < s.length; k++) {
      if (s[k] === '`') tick = !tick;
      else if (!tick && s[k] === '(') depth++;
      else if (!tick && s[k] === ')' && --depth === 0) break;
    }
    hints.push(s.slice(j + 6, k).trim()); i = k + 1;
  }
  return { text: out.replace(/\s+([.,;:?!])/g, '$1').replace(/\s{2,}/g, ' ').trim(), hints };
}
function parseExercises(md) {
  const out = { title: '', topics: '', tables: '', intro: [], questions: [] };
  let section = '', seen = false;
  for (const line of md.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^# (.+)/))) { out.title = m[1].replace(/^\d+\s*·\s*/, '').trim(); continue; }
    if ((m = line.match(/^## (.+)/))) { section = m[1].trim(); seen = true; continue; }
    if ((m = line.match(/^(\d+)\.\s+(.*)$/))) { const { text, hints } = splitHints(m[2].trim()); out.questions.push({ n: Number(m[1]), section, text, hint: hints.join(' · ') || null }); continue; }
    if ((m = line.match(/\*\*Topics:\*\*\s*(.+)/))) { out.topics = m[1].trim(); continue; }
    if ((m = line.match(/\*\*Tables:\*\*\s*(.+)/))) { out.tables = m[1].replace(/`/g, '').trim(); continue; }
    if (!seen && line.trim() && !/^(Connect:|\*\*Database|Answers:)/.test(line.trim())) out.intro.push(line.trim());
  }
  return out;
}
const stripPsql = (sql) => sql.split(/\r?\n/).filter((l) => !/^\s*\\/.test(l)).join('\n');
function parseSolutions(sql) {
  const blocks = {}; let cur = null;
  for (const line of sql.split(/\r?\n/)) {
    const m = line.match(/^--\s*(\d+)\b\s*(.*)$/);
    if (m) { cur = { n: Number(m[1]), note: m[2].trim(), lines: [] }; blocks[cur.n] = cur; continue; }
    if (cur) cur.lines.push(line);
  }
  const res = {};
  for (const b of Object.values(blocks)) {
    const text = b.lines.join('\n').replace(/\s+$/, '');
    const runnable = stripPsql(text);
    const code = runnable.replace(/--.*$/gm, '');
    const hasCode = code.trim().length > 0;
    // practice mode turns BEGIN/COMMIT into savepoints and handles CONCURRENTLY/VACUUM, so those are fine now
    const tx = false;
    const noTx = /\b(CREATE\s+DATABASE|DROP\s+DATABASE)\b/i.test(code);
    const changes = /\b(INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|COMMENT|GRANT|REVOKE)\b/i.test(code);
    const unstable = /^\s*EXPLAIN\b|\b(now|random|clock_timestamp|statement_timestamp|gen_random_uuid|txid_current|pg_backend_pid)\s*\(|\bcurrent_(date|timestamp|time)\b|\bpg_stat(io)?_\w+/im.test(code);
    res[b.n] = {
      text: (b.note ? `-- ${b.note}\n` : '') + text.trim(), runnable, changes,
      checkable: hasCode && !tx && !noTx && !unstable,
      why: !hasCode ? 'This one is answered in words: read the solution.'
        : tx ? 'This answer uses BEGIN/COMMIT, so compare your result with the solution by eye.'
        : noTx ? 'This statement cannot run inside a check, so compare by eye.'
        : unstable ? 'The output changes on every run (times or random values), so compare by eye.' : null,
    };
  }
  return res;
}
/** setup.sql is written for psql: drop the meta-commands and database-level statements. */
function cleanSetup(sql) {
  return stripPsql(sql)
    .replace(/^\s*(DROP|CREATE)\s+DATABASE\b[^;]*;/gim, '')
    .replace(/^\s*SET\s+client_min_messages[^;]*;/gim, '');
}

function loadTracks() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter((d) => /^\d\d-/.test(d)).sort().map((id, i) => {
    const read = (f) => (fs.existsSync(path.join(DIR, id, f)) ? fs.readFileSync(path.join(DIR, id, f), 'utf8') : '');
    const ex = parseExercises(read('exercises.md'));
    return { id, number: Number(id.slice(0, 2)), level: LEVELS[i] || 'Advanced', ...ex, solutions: parseSolutions(read('solutions.sql')), setup: cleanSetup(read('setup.sql')) };
  });
}

// ---------- checking ----------
const lastWithColumns = (results) => [...(results || [])].reverse().find((r) => r.columns && r.columns.length) || null;
function endsWithOrderBy(sql) {
  const stmts = stripPsql(sql).replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
  let depth = 0, top = '';
  for (const ch of stmts[stmts.length - 1] || '') { if (ch === '(') depth++; else if (ch === ')') depth--; else if (depth === 0) top += ch; }
  return /\border\s+by\b/i.test(top);
}
const norm = (v) => (v === null || v === undefined ? null : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : typeof v === 'object' ? JSON.stringify(v) : String(v));
function compare(expected, actual, ordered) {
  const full = compareCols(expected, actual, ordered, null);
  if (full.ok || !actual || expected.columns.length !== actual.columns.length) return full;
  // Columns filled by now() (timestamps of when a row was written) differ on every run: try again without them.
  const timeCols = expected.columns.map((c, i) => (/timestamp|time/.test(String(c.type)) || c.cat === 'datetime' ? i : -1)).filter((i) => i >= 0);
  if (!timeCols.length) return full;
  const again = compareCols(expected, actual, ordered, new Set(timeCols));
  return again.ok ? { ok: true, note: 'Timestamp columns were not compared, since they change on every run.' } : full;
}
function compareCols(expected, actual, ordered, skip) {
  if (!actual) return { ok: false, reason: "Your query didn't return any rows to compare." };
  if (expected.columns.length !== actual.columns.length) return { ok: false, reason: `Expected ${expected.columns.length} column${expected.columns.length === 1 ? '' : 's'}, you returned ${actual.columns.length}.` };
  if (expected.rowCount !== actual.rowCount) return { ok: false, reason: `Expected ${expected.rowCount} row${expected.rowCount === 1 ? '' : 's'}, you returned ${actual.rowCount}.` };
  const key = (row) => JSON.stringify(row.map((v, i) => (skip && skip.has(i) ? '*' : norm(v))));
  const a = expected.rows.map(key), b = actual.rows.map(key);
  if (ordered) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return { ok: false, reason: `Row ${i + 1} is different. Check the values and the ORDER BY.` };
    return { ok: true };
  }
  const sa = [...a].sort(), sb = [...b].sort();
  for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return { ok: false, reason: 'Right number of rows, but some values are different.' };
  return { ok: true };
}

function createLearn({ ds, profile, importFile, prepare }) {
  let tracks = loadTracks();
  const find = (id) => tracks.find((t) => t.id === id);
  const expectedCache = new Map();   // "track:n" -> expected result (practice data is the same for everyone)

  /** The working copy of a track's practice database (created on first use). */
  async function datasetFor(track) {
    const existing = ds.list().find((d) => d.learn === track.id);
    if (existing) return existing;
    const meta = ds.create({ name: `Learn · ${track.title}`, engine: 'postgres', learn: track.id });
    const h = await ds.host(meta.id);
    const report = await importFile(h, 'postgres', { name: 'setup.sql', data: Buffer.from(track.setup) }, { sourceDialect: 'postgres' });
    if (report.failed) console.warn(`  [learn] ${track.id}: ${report.failed} setup statement(s) failed`, report.errors.slice(0, 2).map((e) => e.message));
    return meta;
  }
  async function resetDataset(track) {
    const existing = ds.list().find((d) => d.learn === track.id);
    if (existing) await ds.remove(existing.id);
    return datasetFor(track);
  }

  /** Earlier steps of a lesson that change data (CREATE TABLE, INSERT…), replayed before question n. */
  function setupFor(track, n) {
    const out = [];
    for (const q of track.questions) {
      if (q.n >= n) break;
      const sol = track.solutions[q.n];
      if (sol && sol.changes) out.push(...splitStatements(sol.runnable, { dialect: 'postgres' }).map((s) => s.sql));
    }
    return out;
  }
  async function runSafe(meta, sql, dialect, { track, n, maxRows = 5000 } = {}) {
    const p = await prepare(meta, String(sql || ''), dialect);
    if (!p.statements.length) return { results: [], error: { message: 'Nothing to run.' }, translated: p.translated };
    const h = await ds.host(meta.id);
    const setup = track && Number.isInteger(n) ? setupFor(track, n) : [];
    const r = await h.call('practice', { setup, statements: p.statements, maxRows }, 30000);
    return { ...r, translated: p.translated };
  }
  async function expected(track, n) {
    const sol = track.solutions[n];
    if (!sol) return { checkable: false, why: 'There is no model answer for this question yet.' };
    if (!sol.checkable) return { checkable: false, why: sol.why };
    const key = `${track.id}:${n}`;
    if (expectedCache.has(key)) return expectedCache.get(key);
    const meta = await datasetFor(track);
    const r = await runSafe(meta, sol.runnable, 'postgres', { track, n });
    let out;
    if (r.error) out = { checkable: false, errorLesson: true, why: `This question shows an error on purpose. Run it and read the message: "${r.error.message}"` };
    else { const last = lastWithColumns(r.results); out = last ? { checkable: true, expected: last, ordered: endsWithOrderBy(sol.runnable) } : { checkable: false, why: "The model answer doesn't return rows, so compare by eye." }; }
    expectedCache.set(key, out);
    return out;
  }

  // ---------- progress (stored in profile.json) ----------
  const progress = () => profile.get().learn || {};
  async function markSolved(trackId, n) {
    const p = { ...progress() };
    const t = { solved: [], ...(p[trackId] || {}) };
    if (!t.solved.includes(n)) t.solved = [...t.solved, n].sort((a, b) => a - b);
    t.last = n; t.at = Date.now();
    p[trackId] = t;
    profile.save({ learn: p });
    return t;
  }

  function summary() {
    const prog = progress();
    return tracks.map((t) => ({ id: t.id, number: t.number, title: t.title, level: t.level, topics: t.topics, tables: t.tables,
      questions: t.questions.length, solved: (prog[t.id] && prog[t.id].solved.length) || 0, last: prog[t.id] && prog[t.id].last }));
  }

  /** Handles /api/learn/... requests. */
  async function api(parts, m, readJson, send, res, url) {
    if (parts.length === 2 && m === 'GET') {
      const s = summary();
      return send(res, 200, { tracks: s, total: s.reduce((a, t) => a + t.questions, 0), solved: s.reduce((a, t) => a + t.solved, 0) });
    }
    const track = find(parts[2]);
    if (!track) return send(res, 404, { error: 'No such track.' });
    const sub = parts[3];
    if (!sub && m === 'GET') {
      const meta = await datasetFor(track);
      const p = progress()[track.id] || { solved: [] };
      return send(res, 200, { id: track.id, number: track.number, title: track.title, level: track.level, topics: track.topics, tables: track.tables, intro: track.intro,
        datasetId: meta.id, progress: p,
        questions: track.questions.map((q) => ({ ...q, checkable: !!(track.solutions[q.n] && track.solutions[q.n].checkable) })) });
    }
    if (sub === 'run' && m === 'POST') {
      const { n, sql, dialect } = await readJson();
      const meta = await datasetFor(track);
      const known = Number.isInteger(n) && track.questions.some((q) => q.n === n);
      const r = await runSafe(meta, sql, dialect || 'postgres', known ? { track, n } : {});
      let check = null;
      if (known) {
        const e = await expected(track, n);
        if (e.errorLesson && r.error) { check = { checkable: true, ok: true, reason: 'That error is the lesson: read what PostgreSQL says and why.' }; check.progress = await markSolved(track.id, n); }
        else if (!e.checkable) check = { checkable: false, why: e.why };
        else if (r.error) check = { checkable: true, ok: false, reason: 'Your query has an error. Fix it and try again.' };
        else {
          check = { checkable: true, ...compare(e.expected, lastWithColumns(r.results), e.ordered) };
          if (check.ok) check.progress = await markSolved(track.id, n);
        }
      }
      return send(res, 200, { ...r, check });
    }
    if (sub === 'solution' && m === 'GET') {
      const sol = track.solutions[Number(parts[4])];
      if (!sol) return send(res, 404, { error: 'No solution for this question yet.' });
      // show the model answer in the student's chosen SQL language when it can be translated
      const dialect = url && url.searchParams.get('dialect');
      if (dialect && dialect !== LESSON_DIALECT && translator.status().available && sol.runnable.trim()) {
        try {
          const t = await translator.transpile(sol.runnable, LESSON_DIALECT, dialect);
          if (t.statements.length) return send(res, 200, { text: t.statements.join(';\n') + ';', original: sol.text, translated: true, dialect, checkable: sol.checkable, why: sol.why });
        } catch (_) { /* fall back to the PostgreSQL original */ }
      }
      return send(res, 200, { text: sol.text, checkable: sol.checkable, why: sol.why, translated: false });
    }
    if (sub === 'expected' && m === 'GET') {
      const e = await expected(track, Number(parts[4]));
      return send(res, 200, e.checkable ? { checkable: true, result: e.expected, ordered: e.ordered } : e);
    }
    if (sub === 'reset' && m === 'POST') { const meta = await resetDataset(track); return send(res, 200, { datasetId: meta.id }); }
    return send(res, 404, { error: 'Not found' });
  }

  return { api, tracks: () => tracks, reload: () => { tracks = loadTracks(); expectedCache.clear(); } };
}

module.exports = { createLearn };
