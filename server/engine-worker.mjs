// One dataset's database engine, isolated in a worker thread so a slow or runaway
// query can be cancelled by terminating the thread without freezing the app.
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { splitStatements } = require('./sqlsplit.js');

const { engine, path: dbPath } = workerData;
let pg = null, lite = null, liteRO = null;

// ---------- PostgreSQL (PGlite) type handling ----------
const PG_TYPES = {
  16: 'boolean', 17: 'bytea', 18: 'char', 19: 'name', 20: 'bigint', 21: 'smallint', 23: 'integer', 25: 'text',
  26: 'oid', 114: 'json', 142: 'xml', 700: 'real', 701: 'double precision', 790: 'money', 1042: 'char',
  1043: 'varchar', 1082: 'date', 1083: 'time', 1114: 'timestamp', 1184: 'timestamptz', 1186: 'interval',
  1266: 'timetz', 1700: 'numeric', 2950: 'uuid', 3802: 'jsonb', 869: 'inet', 650: 'cidr', 1560: 'bit', 1562: 'varbit',
};
const asText = (v) => v;
const pgParsers = {};
for (const oid of [20, 1700, 790, 1082, 1083, 1114, 1184, 1186, 1266, 869, 650]) pgParsers[oid] = asText;

function category(typeName) {
  const t = String(typeName || '').toLowerCase();
  if (/int|numeric|decimal|real|double|float|money|serial|number/.test(t)) return 'number';
  if (/timestamp|datetime/.test(t)) return 'datetime';
  if (/date/.test(t)) return 'date';
  if (/time|interval/.test(t)) return 'time';
  if (/bool|bit$/.test(t)) return 'boolean';
  if (/json/.test(t)) return 'json';
  return 'text';
}

function cleanValue(v) {
  if (v instanceof Uint8Array) return '\\x' + Buffer.from(v).toString('hex');
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString();
  if (typeof v === 'bigint') return v.toString();
  return v;
}

// ---- SQL safety: user SQL must never reach files outside its own dataset ----
// SQLite: the authorizer below blocks ATTACH/DETACH (which could create or read any file on the server);
// "VACUUM INTO 'file'" is blocked by pattern. PostgreSQL runs inside a WebAssembly sandbox; file and
// program functions are blocked as a second layer.
const PG_BLOCK = [
  /^\s*(\/\*[\s\S]*?\*\/\s*)*COPY\b[\s\S]*?\b(TO|FROM)\s+(PROGRAM\b|E?')/i,
  /"?\b(pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|pg_ls_logdir|pg_ls_waldir|pg_ls_tmpdir|pg_ls_archive_statusdir|lo_import|lo_export|pg_file_write|pg_reload_conf|pg_terminate_backend|pg_cancel_backend|dblink\w*)"?\s*\(/i,
  /^\s*(ALTER\s+SYSTEM|LOAD\s+'|CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)[\s\S]*\bLANGUAGE\s+'?c'?\b)/i,
];
const LITE_BLOCK = [/^\s*(\/\*[\s\S]*?\*\/\s*)*VACUUM\b[\s\S]*\bINTO\b/i, /\bload_extension\s*\(/i];   // ATTACH/DETACH: stopped by the authorizer
function guard(sql) {
  const rules = engine === 'postgres' ? PG_BLOCK : LITE_BLOCK;
  const text = String(sql).replace(/--[^\n]*/g, ' ');
  if (rules.some((re) => re.test(text))) throw Object.assign(new Error('This statement is blocked for security: it would read or write files outside your dataset.'), { code: 'blocked' });
}
function lockDown(db) {
  db.enableDefensive(true);                        // stops schema tricks that can corrupt a database file
  const { constants: C } = require('node:sqlite');
  db.setAuthorizer((action) => (action === C.SQLITE_ATTACH || action === C.SQLITE_DETACH ? C.SQLITE_DENY : C.SQLITE_OK));
  addDateFunctions(db);
}

// Date functions people expect from other databases, so translated SQL (and hand-written SQL) works on SQLite.
// Dates in SQLite are text like '2025-03-14' or '2025-03-14 09:30:00'.
function parts(v) {
  if (v === null || v === undefined) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v));
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0), time: !!m[4] };
}
const pad = (n) => String(n).padStart(2, '0');
function extract(unit, v) {
  const p = parts(v); if (!p) return null;
  const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d));
  switch (String(unit).toLowerCase()) {
    case 'year': return p.y; case 'month': return p.mo; case 'day': return p.d;
    case 'hour': return p.h; case 'minute': return p.mi; case 'second': return p.s;
    case 'quarter': return Math.floor((p.mo - 1) / 3) + 1;
    case 'dow': case 'dayofweek': case 'weekday': return dt.getUTCDay();
    case 'doy': case 'dayofyear': return Math.floor((dt - Date.UTC(p.y, 0, 1)) / 86400000) + 1;
    case 'week': { const t = new Date(dt); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3); const w1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - w1) / 86400000 - 3 + ((w1.getUTCDay() + 6) % 7)) / 7); }
    case 'epoch': return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) / 1000;
    default: return null;
  }
}
function trunc(unit, v) {
  const p = parts(v); if (!p) return null;
  const u = String(unit).toLowerCase();
  const date = (y, mo, d) => `${y}-${pad(mo)}-${pad(d)}`;
  switch (u) {
    case 'year': return date(p.y, 1, 1);
    case 'quarter': return date(p.y, Math.floor((p.mo - 1) / 3) * 3 + 1, 1);
    case 'month': return date(p.y, p.mo, 1);
    case 'week': { const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d)); dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7)); return dt.toISOString().slice(0, 10); }
    case 'day': return date(p.y, p.mo, p.d);
    case 'hour': return `${date(p.y, p.mo, p.d)} ${pad(p.h)}:00:00`;
    case 'minute': return `${date(p.y, p.mo, p.d)} ${pad(p.h)}:${pad(p.mi)}:00`;
    default: return date(p.y, p.mo, p.d);
  }
}
function addDateFunctions(db) {
  const f = (name, fn, n) => db.function(name, { deterministic: true, varargs: n === undefined }, fn);
  f('IF_EXTRACT', (u, v) => extract(u, v), 2);
  f('DATE_PART', (u, v) => extract(u, v), 2);
  f('DATE_TRUNC', (u, v) => trunc(u, v), 2);
  for (const u of ['year', 'month', 'day', 'hour', 'minute', 'second', 'quarter', 'week']) f(u.toUpperCase(), (v) => extract(u, v), 1);
  f('DAYOFWEEK', (v) => { const x = extract('dow', v); return x === null ? null : x + 1; }, 1);
  f('DAYOFYEAR', (v) => extract('doy', v), 1);
  f('ADD_MONTHS', (v, n) => { const p = parts(v); if (!p) return null; const dt = new Date(Date.UTC(p.y, p.mo - 1 + Number(n), 1)); const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate(); return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(Math.min(p.d, last))}`; }, 2);
  const str = (v) => (v === null || v === undefined ? null : String(v));
  const pad1 = (left) => (v, n, p) => { v = str(v); n = Number(n); if (v === null) return null; if (v.length >= n) return v.slice(0, n); const fill = (str(p) || ' ').repeat(n).slice(0, n - v.length); return left ? fill + v : v + fill; };
  f('LEFT', (v, n) => (v === null ? null : str(v).slice(0, Math.max(0, Number(n)))), 2);
  f('RIGHT', (v, n) => (v === null ? null : Number(n) > 0 ? str(v).slice(-Number(n)) : ''), 2);
  f('LPAD', pad1(true)); f('RPAD', pad1(false));
  f('REVERSE', (v) => (v === null ? null : [...str(v)].reverse().join('')), 1);
  f('REPEAT', (v, n) => (v === null ? null : str(v).repeat(Math.min(Math.max(0, Number(n)), 10000))), 2);
  f('SUBSTRING_INDEX', (v, d, n) => { if (v === null) return null; const a = str(v).split(str(d)); return (Number(n) >= 0 ? a.slice(0, Number(n)) : a.slice(Number(n))).join(str(d)); }, 3);
  f('MONTHS_BETWEEN', (a, b) => { const x = parts(a), y = parts(b); return x && y ? (x.y - y.y) * 12 + (x.mo - y.mo) + (x.d - y.d) / 31 : null; }, 2);
  // STR_TO_DATE('05/01/2020', '%d/%m/%Y'): the usual MySQL / Oracle codes
  f('STR_TO_DATE', (v, fmt) => {
    if (v === null || fmt === null) return null;
    const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), keys = [];
    const code = { Y: ['y', '(\\d{4})'], y: ['yy', '(\\d{2})'], m: ['mo', '(\\d{1,2})'], c: ['mo', '(\\d{1,2})'], d: ['d', '(\\d{1,2})'], e: ['d', '(\\d{1,2})'], H: ['h', '(\\d{1,2})'], k: ['h', '(\\d{1,2})'], h: ['h', '(\\d{1,2})'], I: ['h', '(\\d{1,2})'], i: ['mi', '(\\d{1,2})'], M: ['mon', '([A-Za-z]+)'], b: ['mon', '([A-Za-z]{3})'], B: ['mon', '([A-Za-z]+)'], S: ['s', '(\\d{1,2})'], s: ['s', '(\\d{1,2})'], p: ['ap', '([AaPp][Mm])'] };
    const re = str(fmt).replace(/%T/g, '%H:%i:%s').replace(/%(.)|[.*+?^${}()|[\]\\]/g, (m, k) => { if (!k) return '\\' + m; const x = code[k]; if (!x) return '.*?'; keys.push(x[0]); return x[1]; });
    const m = new RegExp('^' + re).exec(str(v).trim()); if (!m) return null;
    const g = {}; keys.forEach((k, i) => (g[k] = m[i + 1]));
    const y = g.y || (g.yy ? (Number(g.yy) < 70 ? '20' : '19') + g.yy : null), mo = g.mo || (g.mon ? MON.indexOf(g.mon.slice(0, 3).toLowerCase()) + 1 : 1);
    if (!y || !mo) return null;
    let h = Number(g.h || 0); if (g.ap) h = (h % 12) + (/p/i.test(g.ap) ? 12 : 0);
    return `${y}-${pad(mo)}-${pad(g.d || 1)}` + (g.h ? ` ${pad(h)}:${pad(g.mi || 0)}:${pad(g.s || 0)}` : '');
  }, 2);
  db.function('NOW', { deterministic: false }, () => new Date().toISOString().replace('T', ' ').slice(0, 19));
}

async function open() {
  if (engine === 'postgres') {
    const { PGlite } = await import('@electric-sql/pglite');
    pg = new PGlite(dbPath, { parsers: pgParsers });
    await pg.waitReady;
  } else {
    const { DatabaseSync } = require('node:sqlite');
    lite = new DatabaseSync(dbPath);
    lite.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    liteRO = new DatabaseSync(dbPath, { readOnly: true });
    lockDown(lite); lockDown(liteRO);
  }
}

// ---------- running statements ----------
const TX_RE = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK|END|ABORT|SAVEPOINT|RELEASE|PREPARE\s+TRANSACTION)\b/i;
// Leading comments must not hide a statement's real first word ("-- note\nCOMMIT" is still a COMMIT).
const stripLead = (sql) => String(sql).replace(/^(\s*(--[^\n]*(\n|$)|\/\*[\s\S]*?\*\/))*\s*/, '');
const isTx = (sql) => TX_RE.test(stripLead(sql));

async function pgOne(sql, maxRows) {
  guard(sql);
  const t0 = performance.now();
  const r = await pg.query(sql, [], { rowMode: 'array' });
  const ms = performance.now() - t0;
  if (r.fields && r.fields.length) {
    const total = r.rows.length;
    const rows = (total > maxRows ? r.rows.slice(0, maxRows) : r.rows).map((row) => row.map(cleanValue));
    const columns = r.fields.map((f) => { const type = PG_TYPES[f.dataTypeID] || 'oid:' + f.dataTypeID; return { name: f.name, type, cat: category(type) }; });
    return { columns, rows, rowCount: total, truncated: total > maxRows, ms };
  }
  return { columns: [], rows: [], rowCount: 0, affected: r.affectedRows ?? 0, ms };
}

function liteOne(db, sql, maxRows) {
  guard(sql);
  const t0 = performance.now();
  const st = db.prepare(sql);
  const cols = st.columns();
  if (cols.length) {
    st.setReturnArrays(true);
    const rows = []; let total = 0;
    for (const row of st.iterate()) { total++; if (rows.length < maxRows) rows.push(row.map(cleanValue)); else if (total > maxRows * 4) break; }
    const ms = performance.now() - t0;
    const columns = cols.map((c, i) => {
      let type = c.type || '';
      if (!type) { const v = rows.find((r) => r[i] != null)?.[i]; type = v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'real') : 'text'; }
      let cat = category(type);
      if (cat === 'text' && rows.length) {               // SQLite stores dates as text: sniff them
        const v = rows.find((r) => r[i] != null)?.[i];
        if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?/.test(v)) cat = v.length > 10 ? 'datetime' : 'date';
      }
      return { name: c.name, type: type || 'any', cat };
    });
    return { columns, rows, rowCount: total, truncated: total > maxRows, ms };
  }
  const r = st.run();
  return { columns: [], rows: [], rowCount: 0, affected: Number(r.changes), ms: performance.now() - t0 };
}

function errInfo(e, stmt) {
  return {
    message: e.message, code: e.code || e.errcode || null, position: e.position ? Number(e.position) : null,
    detail: e.detail || null, hint: e.hint || null, line: stmt?.line ?? null, statement: stmt?.sql?.slice(0, 400) ?? null,
  };
}

async function run({ statements, mode = 'run', maxRows = 50000 }) {
  const results = []; let error = null;
  const safe = mode === 'safe';
  if (safe && statements.some((s) => isTx(s.sql))) {
    return { results, error: { message: 'Safe mode rolls every run back, so it cannot run transaction commands (BEGIN, COMMIT, ROLLBACK). Turn Safe mode off to run this script.' } };
  }
  if (engine === 'postgres') {
    if (safe) await pg.exec('BEGIN');
    for (const s of statements) {
      try { const r = await pgOne(s.sql, maxRows); r.line = s.line; r.statement = s.sql.slice(0, 200); results.push(r); }
      catch (e) { error = errInfo(e, s); break; }
    }
    if (safe || error) { try { await pg.exec('ROLLBACK'); } catch {} }
  } else {
    if (safe) lite.exec('BEGIN');
    for (const s of statements) {
      try { const r = liteOne(lite, s.sql, maxRows); r.line = s.line; r.statement = s.sql.slice(0, 200); results.push(r); }
      catch (e) { error = errInfo(e, s); break; }
    }
    if (safe && lite.isTransaction) { try { lite.exec('ROLLBACK'); } catch {} }
  }
  return { results, error };
}

// ---- Learn practice mode (PostgreSQL) ----
// Everything runs inside one transaction that is always rolled back, so practice data never changes.
// "setup" replays earlier steps of the lesson (each in a savepoint, errors ignored); the student's own
// BEGIN/COMMIT/ROLLBACK become savepoints, so transaction lessons behave like the real thing.
function practiceSql(sql) {
  const t = stripLead(sql).trim().replace(/;\s*$/, '');
  if (/^(BEGIN|START\s+TRANSACTION)\b/i.test(t)) return { sql: 'SAVEPOINT learn_tx', note: 'BEGIN' };
  if (/^(COMMIT|END)\b/i.test(t)) return { sql: 'RELEASE SAVEPOINT learn_tx', note: 'COMMIT' };
  if (/^(ROLLBACK|ABORT)\s*(WORK|TRANSACTION)?\s*$/i.test(t)) return { sql: 'ROLLBACK TO SAVEPOINT learn_tx', note: 'ROLLBACK' };
  if (/^(PREPARE\s+TRANSACTION|COMMIT\s+PREPARED|ROLLBACK\s+PREPARED)/i.test(t)) return { sql: "SELECT 'Two-phase commit is not available in practice mode.' AS note", note: 'skipped' };
  if (/^VACUUM\b/i.test(t)) return { sql: "SELECT 'VACUUM cannot run inside practice mode. On a real database it reclaims space left by deleted and updated rows.' AS note", note: 'VACUUM' };
  return { sql: t.replace(/\bCONCURRENTLY\b/gi, '') };
}
async function practice({ setup = [], statements, maxRows = 5000 }) {
  if (engine !== 'postgres') throw new Error('Practice mode needs a PostgreSQL dataset.');
  const results = []; let error = null;
  // sequences ignore ROLLBACK, so remember where they are and put them back afterwards (repeatable results)
  const seqs = (await pg.query("SELECT format('%I.%I', schemaname, sequencename) AS name, last_value FROM pg_sequences")).rows;
  await pg.exec('BEGIN');
  try {
    let k = 0;
    for (const s of setup) {
      const sp = `learn_setup_${k++}`;
      await pg.exec(`SAVEPOINT ${sp}`);
      try { const p = practiceSql(s); guard(p.sql); await pg.exec(p.sql); await pg.exec(`RELEASE SAVEPOINT ${sp}`); }
      catch { try { await pg.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {} }
    }
    for (const s of statements) {
      const p = practiceSql(s.sql);
      try { const r = await pgOne(p.sql, maxRows); r.line = s.line; r.statement = s.sql.slice(0, 200); if (p.note) r.practice = p.note; results.push(r); }
      catch (e) { error = errInfo(e, s); break; }
    }
  } finally {
    try { await pg.exec('ROLLBACK'); } catch {}
    for (const q of seqs) {
      try { await pg.query(q.last_value === null ? 'SELECT setval($1, 1, false)' : 'SELECT setval($1, $2, true)', q.last_value === null ? [q.name] : [q.name, q.last_value]); } catch {}
    }
  }
  return { results, error };
}

// Live preview: one read-only statement, row-capped, never changes data.
async function preview({ sql, maxRows = 5000 }) {
  const body = stripLead(sql).trim().replace(/;\s*$/, '');
  if (!/^\s*(\(?\s*SELECT|WITH|VALUES|TABLE)\b/i.test(body)) return { error: { message: 'Live preview only runs read queries (SELECT / WITH).' } };
  const wrapped = `SELECT * FROM (\n${body}\n) AS _insightflow_preview LIMIT ${maxRows + 1}`;
  if (engine === 'postgres') {
    await pg.exec('BEGIN READ ONLY');
    try {
      let r; try { r = await pgOne(wrapped, maxRows); } catch (e) {
        await pg.exec('ROLLBACK'); await pg.exec('BEGIN READ ONLY');
        r = await pgOne(body, maxRows);
      }
      return { result: r };
    } catch (e) { return { error: errInfo(e, { sql: body, line: 1 }) }; }
    finally { try { await pg.exec('ROLLBACK'); } catch {} }
  }
  try {
    let r; try { r = liteOne(liteRO, wrapped, maxRows); } catch { r = liteOne(liteRO, body, maxRows); }
    return { result: r };
  } catch (e) { return { error: errInfo(e, { sql: body, line: 1 }) }; }
}

// ---------- schema ----------
async function schema() {
  if (engine === 'postgres') {
    const cols = (await pg.query(`
      SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, a.attname AS col,
             format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS notnull, a.attnum AS pos,
             pg_get_expr(d.adbin, d.adrelid) AS def
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE c.relkind IN ('r','v','m','p','f') AND n.nspname NOT IN ('pg_catalog','information_schema')
        AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
      ORDER BY 1, 2, a.attnum`)).rows;
    const cons = (await pg.query(`
      SELECT n.nspname AS schema, c.relname AS name, k.contype AS type,
             ARRAY(SELECT a.attname FROM unnest(k.conkey) WITH ORDINALITY u(n, o) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.n ORDER BY u.o) AS cols,
             rn.nspname AS ref_schema, rc.relname AS ref_name,
             ARRAY(SELECT a.attname FROM unnest(k.confkey) WITH ORDINALITY u(n, o) JOIN pg_attribute a ON a.attrelid = k.confrelid AND a.attnum = u.n ORDER BY u.o) AS ref_cols
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_class rc ON rc.oid = k.confrelid LEFT JOIN pg_namespace rn ON rn.oid = rc.relnamespace
      WHERE k.contype IN ('p','f') AND n.nspname NOT IN ('pg_catalog','information_schema')`)).rows;
    const map = new Map();
    for (const r of cols) {
      const key = r.schema + '.' + r.name;
      if (!map.has(key)) map.set(key, { schema: r.schema, name: r.name, kind: r.kind === 'v' ? 'view' : r.kind === 'm' ? 'matview' : 'table', columns: [], rows: null });
      map.get(key).columns.push({ name: r.col, type: r.type, cat: category(r.type), notnull: r.notnull, default: r.def });
    }
    for (const k of cons) {
      const t = map.get(k.schema + '.' + k.name); if (!t) continue;
      for (const [i, c] of k.cols.entries()) {
        const col = t.columns.find((x) => x.name === c); if (!col) continue;
        if (k.type === 'p') col.pk = true;
        else col.fk = { table: (k.ref_schema === 'public' ? '' : k.ref_schema + '.') + k.ref_name, column: k.ref_cols[i] };
      }
    }
    const tables = [...map.values()];
    for (const t of tables) {
      if (t.kind !== 'table' || tables.length > 300) continue;
      try { t.rows = Number((await pg.query(`SELECT count(*)::bigint AS n FROM ${qi(t.schema)}.${qi(t.name)}`)).rows[0].n); } catch {}
    }
    const size = (await pg.query(`SELECT pg_database_size(current_database())::bigint AS s`)).rows[0].s;
    return { tables, sizeBytes: Number(size) };
  }
  const objs = lite.prepare(`SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name`).all();
  const tables = [];
  for (const o of objs) {
    const info = lite.prepare(`PRAGMA table_info(${qi(o.name)})`).all();
    const fks = lite.prepare(`PRAGMA foreign_key_list(${qi(o.name)})`).all();
    const t = { schema: 'main', name: o.name, kind: o.type, rows: null, columns: info.map((c) => ({ name: c.name, type: c.type || 'any', cat: category(c.type), notnull: !!c.notnull, default: c.dflt_value, pk: c.pk > 0 || undefined })) };
    for (const f of fks) { const col = t.columns.find((c) => c.name === f.from); if (col) col.fk = { table: f.table, column: f.to }; }
    if (o.type === 'table') try { t.rows = Number(lite.prepare(`SELECT count(*) AS n FROM ${qi(o.name)}`).get().n); } catch {}
    tables.push(t);
  }
  const pages = lite.prepare('PRAGMA page_count').get().page_count, psize = lite.prepare('PRAGMA page_size').get().page_size;
  return { tables, sizeBytes: Number(pages) * Number(psize) };
}

function qi(name) { return '"' + String(name).replace(/"/g, '""') + '"'; }

// ---------- importing ----------
async function importScript({ statements, copyBlocks = {}, analyze = true }) {
  const report = { ok: 0, failed: 0, errors: [] };
  const fail = (s, e) => { report.failed++; if (report.errors.length < 40) report.errors.push({ line: s.line, message: e.message, statement: s.sql.slice(0, 240) }); };
  if (engine === 'postgres') {
    const isCopy = (s) => /^\/\*IF_COPY_\d+\*\/ SELECT 'copy:(\d+)'/.exec(s.sql);
    let batch = [];
    const flush = async () => {
      if (!batch.length) return;
      try { batch.forEach((s) => guard(s.sql)); await pg.exec(batch.map((s) => s.sql).join(';\n') + ';'); report.ok += batch.length; }
      catch {
        for (const s of batch) { try { guard(s.sql); await pg.exec(s.sql); report.ok++; } catch (e) { fail(s, e); } }
      }
      batch = [];
    };
    for (const s of statements) {
      const m = isCopy(s);
      if (m) {
        await flush();
        const b = copyBlocks[Number(m[1])];
        try {
          await pg.query(`COPY ${b.table} ${b.columns} FROM '/dev/blob' ${b.options || ''}`, [], { blob: new Blob([b.data]) });
          report.ok++;
        } catch (e) { fail({ line: s.line, sql: `COPY ${b.table} FROM stdin` }, e); }
        continue;
      }
      batch.push(s);
      if (batch.length >= 250) await flush();
    }
    await flush();
    if (analyze) try { await pg.exec('ANALYZE'); } catch {}
  } else {
    lite.exec('PRAGMA foreign_keys = OFF; BEGIN');
    for (const s of statements) { try { guard(s.sql); lite.exec(s.sql); report.ok++; } catch (e) { fail(s, e); } }
    lite.exec('COMMIT; PRAGMA foreign_keys = ON;');
  }
  return report;
}

function lit(v, type) {
  if (v === null || v === undefined || v === '') return 'NULL';
  if (type === 'boolean') return engine === 'postgres' ? (v ? 'TRUE' : 'FALSE') : (v ? '1' : '0');
  if ((type === 'integer' || type === 'bigint' || type === 'double precision' || type === 'numeric') && typeof v === 'number' && isFinite(v)) return String(v);
  if (typeof v === 'object') v = JSON.stringify(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

async function importTable({ table, columns, rows, replace }) {
  const name = qi(table);
  const sqlType = (t) => engine === 'postgres' ? t : ({ integer: 'INTEGER', bigint: 'INTEGER', 'double precision': 'REAL', numeric: 'REAL', boolean: 'INTEGER', date: 'DATE', timestamp: 'TIMESTAMP', jsonb: 'TEXT', text: 'TEXT' }[t] || 'TEXT');
  const ddl = `CREATE TABLE ${name} (\n  ${columns.map((c) => `${qi(c.name)} ${sqlType(c.type)}`).join(',\n  ')}\n)`;
  const stmts = [];
  if (replace) stmts.push(`DROP TABLE IF EXISTS ${name}`);
  stmts.push(ddl);
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    stmts.push(`INSERT INTO ${name} VALUES\n` + chunk.map((r) => '(' + columns.map((c, j) => lit(r[j], c.type)).join(', ') + ')').join(',\n'));
  }
  if (engine === 'postgres') {
    await pg.exec('BEGIN');
    try { for (const s of stmts) await pg.exec(s); await pg.exec('COMMIT'); }
    catch (e) { await pg.exec('ROLLBACK'); throw e; }
    try { await pg.exec(`ANALYZE ${name}`); } catch {}
  } else {
    lite.exec('BEGIN');
    try { for (const s of stmts) lite.exec(s); lite.exec('COMMIT'); }
    catch (e) { lite.exec('ROLLBACK'); throw e; }
  }
  return { table, rows: rows.length, ddl };
}

/** Streaming table import: create (once), append batches, finish. Each batch is its own transaction. */
async function importRows({ table, columns, rows, create, replace, finish, drop }) {
  const name = qi(table);
  if (drop) { engine === 'postgres' ? await pg.exec(`DROP TABLE IF EXISTS ${name}`) : lite.exec(`DROP TABLE IF EXISTS ${name}`); return {}; }
  const sqlType = (t) => engine === 'postgres' ? t : ({ integer: 'INTEGER', bigint: 'INTEGER', 'double precision': 'REAL', numeric: 'REAL', boolean: 'INTEGER', date: 'DATE', timestamp: 'TIMESTAMP', jsonb: 'TEXT', text: 'TEXT' }[t] || 'TEXT');
  const exec = async (sql) => (engine === 'postgres' ? pg.exec(sql) : lite.exec(sql));
  if (create) {
    if (replace) await exec(`DROP TABLE IF EXISTS ${name}`);
    await exec(`CREATE TABLE ${name} (\n  ${columns.map((c) => `${qi(c.name)} ${sqlType(c.type)}`).join(',\n  ')}\n)`);
  }
  if (rows && rows.length) {
    await exec('BEGIN');
    try {
      for (let i = 0; i < rows.length; i += 500) {
        await exec(`INSERT INTO ${name} VALUES\n` + rows.slice(i, i + 500).map((r) => '(' + columns.map((c, j) => lit(r[j], c.type)).join(', ') + ')').join(',\n'));
      }
      await exec('COMMIT');
    } catch (e) { try { await exec('ROLLBACK'); } catch {} throw e; }
  }
  if (finish && engine === 'postgres') try { await pg.exec(`ANALYZE ${name}`); } catch {}
  return { table, rows: rows ? rows.length : 0 };
}

// Rows as a stream of pages for full exports.
async function exportAll({ sql, maxRows = 2000000 }) {
  const st = splitStatements(sql, { dialect: engine === 'postgres' ? 'postgres' : 'sqlite' });
  const last = st[st.length - 1];
  if (!last) return { error: { message: 'Nothing to export.' } };
  if (engine === 'postgres') {
    await pg.exec('BEGIN READ ONLY');
    try { return { result: await pgOne(last.sql, maxRows) }; }
    catch (e) { return { error: errInfo(e, last) }; }
    finally { try { await pg.exec('ROLLBACK'); } catch {} }
  }
  try { return { result: liteOne(liteRO, last.sql, maxRows) }; } catch (e) { return { error: errInfo(e, last) }; }
}

// A plain-SQL copy of a PostgreSQL dataset that can be imported back: types, tables, keys, data, indexes, views, functions.
async function dump({ name }) {
  const q = async (sql) => (await pg.query(sql)).rows;
  const OURS = "n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg\\_%'";
  const out = [`-- InsightFlow export of "${String(name).replace(/[\r\n]/g, ' ')}" (PostgreSQL)`, `-- ${new Date().toISOString()}`, '', 'SET check_function_bodies = off;'];
  const fq = (s, n) => (s === 'public' ? '' : qi(s) + '.') + qi(n);
  for (const r of await q(`SELECT nspname AS s FROM pg_namespace n WHERE ${OURS} AND nspname <> 'public' ORDER BY oid`)) out.push(`CREATE SCHEMA IF NOT EXISTS ${qi(r.s)};`);
  for (const r of await q(`SELECT n.nspname AS s, t.typname AS t, ARRAY(SELECT quote_literal(enumlabel) FROM pg_enum e WHERE e.enumtypid = t.oid ORDER BY enumsortorder) AS labels
      FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typtype = 'e' AND ${OURS} ORDER BY t.oid`)) out.push(`CREATE TYPE ${fq(r.s, r.t)} AS ENUM (${r.labels.join(', ')});`);
  for (const r of await q(`SELECT n.nspname AS s, c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'S' AND ${OURS}
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a','i')) ORDER BY c.oid`)) out.push(`CREATE SEQUENCE ${fq(r.s, r.t)};`);
  const cols = await q(`SELECT c.oid::int AS oid, n.nspname AS s, c.relname AS t, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS nn,
      pg_get_expr(d.adbin, d.adrelid) AS def, a.attgenerated AS gen, a.attidentity AS ident,
      EXISTS (SELECT 1 FROM pg_depend x JOIN pg_class sq ON sq.oid = x.objid WHERE x.refobjid = c.oid AND x.refobjsubid = a.attnum AND x.deptype = 'a' AND sq.relkind = 'S') AS owns
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND ${OURS} ORDER BY c.oid, a.attnum`);
  const tables = new Map();
  for (const c of cols) { if (!tables.has(c.oid)) tables.set(c.oid, { s: c.s, t: c.t, cols: [] }); tables.get(c.oid).cols.push(c); }
  const SERIAL = { integer: 'serial', bigint: 'bigserial', smallint: 'smallserial' };
  for (const t of tables.values()) {
    out.push('', `CREATE TABLE ${fq(t.s, t.t)} (\n` + t.cols.map((c) => {
      const serial = c.owns && !c.ident && /^nextval/.test(c.def || '') && SERIAL[c.type];
      return `  ${qi(c.col)} ${serial || c.type}` + (c.gen ? ` GENERATED ALWAYS AS (${c.def}) STORED` : c.ident ? ' GENERATED BY DEFAULT AS IDENTITY' : c.def && !serial ? ` DEFAULT ${c.def}` : '') + (c.nn && !serial ? ' NOT NULL' : '');
    }).join(',\n') + '\n);');
  }
  for (const r of await q(`SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE ${OURS} AND p.prokind IN ('f','p')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') ORDER BY p.oid`)) out.push('', r.def.trim() + ';');
  for (const t of tables.values()) {
    const names = t.cols.filter((c) => !c.gen), list = names.map((c) => qi(c.col)).join(', ');
    if (!names.length) continue;
    const num = names.map((c) => /^(smallint|integer|bigint|numeric.*|boolean)$/.test(c.type));
    const quote = (v, i) => (v === null ? 'NULL' : num[i] && !/nan|inf/i.test(v) ? v : "'" + v.replace(/'/g, "''") + "'");
    await pg.exec('BEGIN READ ONLY');
    try {
      await pg.exec(`DECLARE _if_dump CURSOR FOR SELECT ${names.map((c) => `${qi(c.col)}::text`).join(', ')} FROM ${fq(t.s, t.t)}`);
      for (;;) {
        const rows = (await pg.query('FETCH 500 FROM _if_dump', [], { rowMode: 'array' })).rows;
        if (!rows.length) break;
        out.push('', `INSERT INTO ${fq(t.s, t.t)} (${list}) VALUES\n` + rows.map((r) => '(' + r.map(quote).join(', ') + ')').join(',\n') + ';');
      }
    } finally { await pg.exec('ROLLBACK'); }
    for (const c of t.cols) if (c.owns || c.ident) out.push(`SELECT setval(pg_get_serial_sequence('${fq(t.s, t.t).replace(/'/g, "''")}', '${c.col.replace(/'/g, "''")}'), GREATEST((SELECT max(${qi(c.col)}) FROM ${fq(t.s, t.t)}), 1));`);
  }
  out.push('');
  for (const kinds of ["'p','u','c','x'", "'f'"]) for (const r of await q(`SELECT n.nspname AS s, c.relname AS t, k.conname AS name, pg_get_constraintdef(k.oid) AS def FROM pg_constraint k
      JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE k.contype IN (${kinds}) AND ${OURS} ORDER BY k.contype = 'p' DESC, k.oid`)) out.push(`ALTER TABLE ${fq(r.s, r.t)} ADD CONSTRAINT ${qi(r.name)} ${r.def};`);
  for (const r of await q(`SELECT pg_get_indexdef(i.indexrelid) AS def FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r','p') AND ${OURS} AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid) ORDER BY i.indexrelid`)) out.push(r.def + ';');
  for (const r of await q(`SELECT n.nspname AS s, c.relname AS t, c.relkind AS kind, pg_get_viewdef(c.oid) AS def FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('v','m') AND ${OURS} ORDER BY c.oid`)) out.push('', `CREATE ${r.kind === 'm' ? 'MATERIALIZED ' : ''}VIEW ${fq(r.s, r.t)} AS\n${r.def.trim().replace(/;$/, '')};`);
  for (const r of await q(`SELECT pg_get_triggerdef(g.oid) AS def FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT g.tgisinternal AND ${OURS} ORDER BY g.oid`)) out.push('', r.def + ';');
  return { sql: out.join('\n') + '\n' };
}

async function close() {
  if (pg) { await pg.close(); pg = null; }
  if (lite) { lite.close(); liteRO.close(); lite = liteRO = null; }
}

const ops = { run, practice, preview, schema, importScript, importTable, importRows, exportAll, dump, close };
const ready = open();
let chain = ready.catch(() => {});
// One operation at a time: interleaving would mix transactions on the single connection.
parentPort.on('message', ({ id, op, args }) => {
  chain = chain.then(async () => {
    try {
      await ready;
      const value = await ops[op](args || {});
      parentPort.postMessage({ id, ok: true, value });
    } catch (e) {
      parentPort.postMessage({ id, ok: false, error: errInfo(e) });
    }
  });
});
ready.then(() => parentPort.postMessage({ ready: true }), (e) => parentPort.postMessage({ ready: false, error: e.message }));
