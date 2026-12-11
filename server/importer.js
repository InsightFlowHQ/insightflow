'use strict';
// Turns uploaded files (SQL scripts in any dialect, CSV/TSV, JSON) into data in a dataset.
const Papa = require('papaparse');
const { splitStatements, stripLeadingComments, isNoiseStatement, extractCopyBlocks, detectDialect } = require('./sqlsplit');
const translator = require('./translator');

const TX_ONLY = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK|END)(\s+(TRANSACTION|WORK))?\s*;?\s*$/i;

function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);             // SSMS often saves UTF-16
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { s = new TextDecoder('windows-1252').decode(buf); }                               // Excel's plain "CSV" format
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  if (s.slice(0, 2000).includes('\u0000')) s = buf.toString('utf16le').replace(/^\ufeff/, '');
  return s;
}

function snake(name, fallback) {
  const s = String(name || '').trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return s ? (/^[0-9]/.test(s) ? '_' + s : s) : fallback;
}

// ---------- SQL scripts ----------
async function importSqlScript(host, engine, text, { sourceDialect = 'auto' } = {}) {
  const detected = detectDialect(text);
  // Dumps put "-- Name: …" banners above every statement; without this the clean-up rules would not recognise them.
  const bare = (list) => list.map((s) => ({ ...s, sql: stripLeadingComments(s.sql) })).filter((s) => s.sql);
  let src = sourceDialect === 'auto' ? detected.dialect : sourceDialect;
  if (src === 'mariadb') src = 'mysql';
  if (src === 'azuresql') src = 'tsql';
  const notes = [];
  let statements, copyBlocks = [], untranslated = 0;

  if (src === engine) {
    if (engine === 'postgres') { const x = extractCopyBlocks(text); text = x.sql; copyBlocks = x.blocks; }
    statements = bare(splitStatements(text, { dialect: engine })).filter((s) => !isNoiseStatement(s.sql, src) && !TX_ONLY.test(s.sql));
  } else {
    // Translate to the engine's dialect with sqlglot, statement by statement.
    if (src === 'postgres') {
      const x = extractCopyBlocks(text); text = x.sql;
      if (x.blocks.length) notes.push(`${x.blocks.length} COPY data block(s) were converted to INSERT statements.`);
      copyBlocks = x.blocks;
    }
    let pre = bare(splitStatements(text, { dialect: src })).filter((s) => !isNoiseStatement(s.sql, src) && !TX_ONLY.test(s.sql));
    if (engine === 'sqlite') { const n = pre.length; pre = pre.map(forSqlite).filter(Boolean); if (pre.length < n) notes.push(`${n - pre.length} statement(s) that SQLite has no equivalent for were skipped (sequences, keys added after the table, comments).`); }
    await translator.ready();
    const st = translator.status();
    if (!st.available) throw Object.assign(new Error(`This file looks like ${label(src)} SQL. Translating it to ${label(engine)} is not available right now: ${st.reason}.`), { status: 400 });
    statements = [];
    const CHUNK = 400;
    for (let i = 0; i < pre.length; i += CHUNK) {
      const part = pre.slice(i, i + CHUNK);
      const plain = part.filter((s) => !/^\/\*IF_COPY_\d+\*\//.test(s.sql));
      if (plain.length) {
        const r = await translator.transpileMany(plain.map((s) => s.sql), src, engine);
        for (const sql of r.statements) if (sql && sql.trim()) statements.push({ sql, line: null });
        untranslated += r.failed || 0;
        if (r.warnings.length) notes.push(...r.warnings.slice(0, 5));
      }
      for (const s of part) {
        const m = /^\/\*IF_COPY_(\d+)\*\//.exec(s.sql);
        if (m) statements.push(...copyToInserts(copyBlocks[Number(m[1])]));
      }
    }
    copyBlocks = [];
    notes.unshift(`Translated from ${label(src)} to ${label(engine)}.`);
  }
  // send to the engine in chunks, so a big dump never sits in the engine's memory all at once
  const report = { ok: 0, failed: 0, errors: [] };
  const CHUNK_STATEMENTS = 2000;
  for (let i = 0; i < statements.length; i += CHUNK_STATEMENTS) {
    const part = statements.slice(i, i + CHUNK_STATEMENTS);
    const blocks = {};
    for (const s of part) { const m = /^\/\*IF_COPY_(\d+)\*\//.exec(s.sql); if (m) blocks[m[1]] = copyBlocks[Number(m[1])]; }
    const r = await host.call('importScript', { statements: part, copyBlocks: blocks, analyze: i + CHUNK_STATEMENTS >= statements.length }, 30 * 60 * 1000);
    report.ok += r.ok; report.failed += r.failed; report.errors.push(...r.errors.slice(0, 40 - report.errors.length));
  }
  report.failed += untranslated;
  return { kind: 'sql', sourceDialect: src, detected: detected.dialect, statements: statements.length, ...report, notes };
}

/** Keys added by ALTER TABLE become unique indexes; things SQLite does not have at all return null. */
function forSqlite(s) {
  const t = s.sql;
  if (/^SET\s/i.test(t) || /^(CREATE|ALTER|DROP)\s+(SEQUENCE|EXTENSION|SCHEMA)\b/i.test(t) || /^COMMENT\s+ON\b/i.test(t) || /^SELECT\s+(pg_catalog\.)?setval\(/i.test(t)) return null;
  const key = /^ALTER\s+TABLE\s+(?:ONLY\s+)?([^\s(]+)\s+ADD\s+CONSTRAINT\s+([^\s(]+)\s+(?:PRIMARY\s+KEY|UNIQUE)(?:\s+(?:NON)?CLUSTERED)?\s*\(([^()]*)\)[^,]*$/i.exec(t);
  if (key) return { ...s, sql: `CREATE UNIQUE INDEX ${key[2]} ON ${key[1]} (${key[3]})` };
  if (/^ALTER\s+TABLE\b[\s\S]*\b(ADD\s+(CONSTRAINT|PRIMARY|UNIQUE|KEY|INDEX|FOREIGN)|ALTER\s+COLUMN|MODIFY|ATTACH\s+PARTITION)\b/i.test(t)) return null;
  return s;
}

function copyToInserts(b) {
  if (!b) return [];
  const unescape = (v) => v === '\\N' ? null : v.replace(/\\(.)/g, (m, c) => ({ t: '\t', n: '\n', r: '\r', b: '\b', f: '\f', v: '\v', '\\': '\\' }[c] ?? c));
  const lines = b.data.split(/\r?\n/).filter((l) => l.length);
  const out = [];
  for (let i = 0; i < lines.length; i += 500) {
    const vals = lines.slice(i, i + 500).map((l) => '(' + l.split('\t').map(unescape).map((v) => v === null ? 'NULL' : "'" + v.replace(/'/g, "''") + "'").join(', ') + ')');
    out.push({ sql: `INSERT INTO ${b.table.replace(/^public\./, '')} ${b.columns} VALUES\n${vals.join(',\n')}`, line: null });
  }
  return out;
}

const LABELS = { postgres: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', tsql: 'SQL Server', azuresql: 'Azure SQL', sqlite: 'SQLite', oracle: 'Oracle' };
function label(d) { return LABELS[d] || d; }

// ---------- tabular files ----------
function inferColumn(values) { const t = typeTracker(); for (const v of values) observe(t, v); return typeOf(t); }
function convert(v, type) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') return v;
  const s = String(v).trim();
  if (type === 'integer' || type === 'double precision') return Number(s);
  if (type === 'bigint') return s;
  if (type === 'boolean') return /^true$/i.test(s);
  return typeof v === 'string' ? v : s;
}
function uniqueNames(raw) {
  const seen = new Map();
  return raw.map((h, i) => {
    let n = snake(h, `column_${i + 1}`), k = n, c = 2;
    while (seen.has(k)) k = `${n}_${c++}`;
    seen.set(k, true); return k;
  });
}

// Column types are worked out while reading, one value at a time, so nothing has to be kept in memory.
function typeTracker() {
  return { isInt: true, isNum: true, isBool: true, isDate: true, isTs: true, any: false, big: false };
}
function observe(t, raw) {
  if (raw === null || raw === undefined || raw === '') return;
  t.any = true;
  const v = String(raw).trim();
  if (/^-?0\d/.test(v)) t.isInt = t.isNum = false;   // 00123 is a code (postcode, phone, SKU), not a number
  if (t.isInt && !/^-?\d{1,18}$/.test(v)) t.isInt = false;
  if (t.isInt && Math.abs(Number(v)) > 2147483647) t.big = true;
  if (t.isNum && !(/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v))) t.isNum = false;
  if (t.isBool && !/^(true|false)$/i.test(v)) t.isBool = false;
  if (t.isDate && !/^\d{4}-\d{2}-\d{2}$/.test(v)) t.isDate = false;
  if (t.isTs && !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(v)) t.isTs = false;
}
function typeOf(t) {
  if (!t.any) return 'text';
  if (t.isInt) return t.big ? 'bigint' : 'integer';
  if (t.isNum) return 'double precision';
  if (t.isBool) return 'boolean';
  if (t.isDate) return 'date';
  if (t.isTs) return 'timestamp';
  return 'text';
}

/** Streams a CSV/TSV into a table: pass 1 works out column types, pass 2 inserts in batches. Memory stays flat. */
async function importDelimited(host, text, fileName, { tableName, replace, delimiter } = {}) {
  const opts = { delimiter: delimiter || '', skipEmptyLines: 'greedy' };
  // pass 1: header + types
  let header = null; const trackers = []; let count = 0, badRows = 0, firstBad = null;
  Papa.parse(text, { ...opts, step: (r) => {
    if (r.errors && r.errors.length) { badRows++; firstBad ||= r.errors[0]; }
    if (!header) { header = r.data; return; }
    count++;
    r.data.forEach((v, i) => observe(trackers[i] ||= typeTracker(), v));
  } });
  if (!header) throw Object.assign(new Error('The file is empty.'), { status: 400 });
  const names = uniqueNames(header);
  const columns = names.map((name, i) => ({ name, type: typeOf(trackers[i] || typeTracker()) }));
  const table = snake(tableName || fileName.replace(/\.[^.]+$/, ''), 'imported_table');
  // pass 2: insert in batches
  const BATCH = 20000;
  await host.call('importRows', { table, columns, rows: [], create: true, replace }, 5 * 60 * 1000);
  let batch = [], first = true, inserted = 0, failure = null;
  const undo = () => host.call('importRows', { table, columns, drop: true }, 60000).catch(() => {});   // no half-filled table left behind
  await new Promise((resolve) => {
    Papa.parse(text, { ...opts, step: (r, parser) => {
      if (first) { first = false; return; }
      batch.push(columns.map((c, i) => convert(r.data[i], c.type)));
      if (batch.length >= BATCH) {
        parser.pause();
        const rows = batch; batch = [];
        host.call('importRows', { table, columns, rows }, 10 * 60 * 1000)
          .then(() => { inserted += rows.length; parser.resume(); })
          .catch((e) => { failure = e; parser.abort(); });
      }
    }, complete: resolve });
  });
  if (!failure && batch.length) { try { await host.call('importRows', { table, columns, rows: batch }, 10 * 60 * 1000); inserted += batch.length; } catch (e) { failure = e; } }
  if (failure) { await undo(); throw failure; }
  await host.call('importRows', { table, columns, rows: [], finish: true }, 5 * 60 * 1000);
  return { kind: 'table', table, rows: inserted, columns, ok: 1, failed: 0, errors: [],
    notes: badRows ? [`${badRows} row(s) had formatting problems (e.g. "${firstBad.message}").`] : [] };
}

async function importJson(host, text, fileName, { tableName, replace } = {}) {
  let data;
  const t = text.trim();
  const bad = (e) => Object.assign(new Error(`This is not valid JSON: ${e.message}`), { status: 400 });
  const lines = () => { try { return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)); } catch (e) { throw bad(e); } };
  if (/\.(ndjson|jsonl)$/i.test(fileName)) data = lines();
  else {
    try { data = JSON.parse(t); } catch (e) { if (!/^\{[\s\S]*\n\s*\{/.test(t)) throw bad(e); data = lines(); }
    if (!Array.isArray(data) && data && typeof data === 'object') {
      const arr = Object.values(data).find(Array.isArray);
      data = arr || [data];
    }
  }
  if (!Array.isArray(data) || !data.length) throw Object.assign(new Error('The JSON file has no rows (expected an array of objects).'), { status: 400 });
  const keys = [];
  for (const row of data.slice(0, 5000)) if (row && typeof row === 'object') for (const k of Object.keys(row)) if (!keys.includes(k)) keys.push(k);
  if (!keys.length) { keys.push('value'); data = data.map((v) => ({ value: v })); }
  const names = uniqueNames(keys);
  const columns = keys.map((k, i) => {
    const vals = data.map((r) => r?.[k]);
    const nested = vals.some((v) => v !== null && typeof v === 'object');
    return { name: names[i], type: nested ? 'jsonb' : inferColumn(vals.map((v) => (v === null || v === undefined ? null : String(v)))) };
  });
  const rows = data.map((r) => keys.map((k, i) => {
    const v = r?.[k];
    if (columns[i].type === 'jsonb') return v === undefined || v === null ? null : JSON.stringify(v);
    return convert(v === null || v === undefined ? null : typeof v === 'string' ? v : String(v), columns[i].type);
  }));
  const table = snake(tableName || fileName.replace(/\.[^.]+$/, ''), 'imported_json');
  const r = await host.call('importTable', { table, columns, rows, replace }, 30 * 60 * 1000);
  return { kind: 'table', table: r.table, rows: r.rows, columns, ok: 1, failed: 0, errors: [], notes: [] };
}

async function importFile(host, engine, file, opts = {}) {
  const name = file.name || 'upload';
  const ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  const text = decode(file.data);
  if (['csv'].includes(ext)) return importDelimited(host, text, name, opts);
  if (['tsv', 'tab'].includes(ext)) return importDelimited(host, text, name, { ...opts, delimiter: '\t' });
  if (['json', 'ndjson', 'jsonl', 'geojson'].includes(ext)) return importJson(host, text, name, opts);
  if (ext === 'txt' && !/;\s*$/m.test(text.slice(0, 20000))) return importDelimited(host, text, name, opts);
  return importSqlScript(host, engine, text, opts);
}

module.exports = { importFile, importSqlScript, detectDialect, decode };
