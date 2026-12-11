'use strict';
// InsightFlow by Hardik Bansal: SQL workspace + visual analytics.
// Serves the homepage on http://localhost:8790/ and the app on /app. There are no accounts, so only this computer can reach it.
require('./config');   // first: checks the Node version and loads .env
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { exec } = require('node:child_process');
const ds = require('./engines');
const translator = require('./translator');
const { importFile } = require('./importer');
const { splitStatements } = require('./sqlsplit');
const { createOps } = require('./ops');
const { createProfile } = require('./profile');
const { createLearn } = require('./learn');

const PORT = Number(process.env.PORT || process.env.INSIGHTFLOW_PORT || 8790);
const HOST = '127.0.0.1';   // never anything else: whoever can reach this server can open the files
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const NM = path.join(ROOT, 'node_modules');
const VERSION = require('../package.json').version;
const { site: SITE_URL } = require('../package.json');
const SOURCE_URL = String(require('../package.json').homepage || '').replace(/#.*$/, '');
const MAX_UPLOAD = 300 * 1024 * 1024;   // load-tested: a 58 MB CSV peaks around 450 MB of memory
const LIMITS = { maxRows: 100000, liveRows: 50000, timeoutSec: 3600 };
// the only other website that may ask "is InsightFlow running?" (the connect page)
const SITE_ORIGINS = [SITE_URL, process.env.INSIGHTFLOW_SITE].filter(Boolean).map((u) => new URL(u).origin);
const ops = createOps(ds.DATA_DIR);
const profile = createProfile(ds.DATA_DIR);
let learn = null;   // created below, once prepare() exists
let clientErrors = 0;   // this hour

// Front-end libraries served from node_modules (explicit list, nothing else is exposed).
const LIBS = {
  'codemirror.js': 'codemirror/lib/codemirror.js', 'codemirror.css': 'codemirror/lib/codemirror.css',
  'sql.js': 'codemirror/mode/sql/sql.js', 'show-hint.js': 'codemirror/addon/hint/show-hint.js',
  'show-hint.css': 'codemirror/addon/hint/show-hint.css', 'matchbrackets.js': 'codemirror/addon/edit/matchbrackets.js',
  'closebrackets.js': 'codemirror/addon/edit/closebrackets.js', 'active-line.js': 'codemirror/addon/selection/active-line.js',
  'comment.js': 'codemirror/addon/comment/comment.js', 'search.js': 'codemirror/addon/search/search.js',
  'searchcursor.js': 'codemirror/addon/search/searchcursor.js', 'dialog.js': 'codemirror/addon/dialog/dialog.js',
  'dialog.css': 'codemirror/addon/dialog/dialog.css', 'jump-to-line.js': 'codemirror/addon/search/jump-to-line.js',
  'placeholder.js': 'codemirror/addon/display/placeholder.js',
  'sql-formatter.min.js': 'sql-formatter/dist/sql-formatter.min.js', 'echarts.min.js': 'echarts/dist/echarts.min.js',
  'jspdf.umd.min.js': 'jspdf/dist/jspdf.umd.min.js',
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };

const ENGINE_DIALECT = { postgres: 'postgres', sqlite: 'sqlite' };
const SAME = { postgres: ['postgres'], sqlite: ['sqlite'] };

// ---------------- helpers ----------------
function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string';
  res.writeHead(status, { 'Content-Type': isBuf ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    ...SECURITY_HEADERS, ...headers });
  res.end(isBuf ? body : JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, over = false;
    req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); else if (!over) { over = true; chunks.length = 0; reject(ds.httpError(413, 'That file is too large.')); } });   // keep reading, so the browser gets the message
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req, limit = 50 * 1024 * 1024) {
  const b = await readBody(req, limit);
  try { return b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { throw ds.httpError(400, 'Bad JSON'); }
}
const LOCAL_HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`];
function hostAllowed(req) { return LOCAL_HOSTS.includes(String(req.headers.host || '')); }   // stops other websites pointing a name at this computer
function originAllowed(req) {
  const o = req.headers.origin;
  return !o ? !/^(cross-site|same-site)$/.test(req.headers['sec-fetch-site'] || '') : LOCAL_HOSTS.some((h) => o === 'http://' + h);
}
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

/** Turns editor SQL into engine statements, translating dialects when needed. */
async function prepare(meta, sql, dialect) {
  const engine = meta.engine;
  const d = dialect || ENGINE_DIALECT[engine];
  if (SAME[engine].includes(d)) return { statements: splitStatements(sql, { dialect: engine }), translated: null };
  await translator.ready();
  const st = translator.status();
  if (!st.available) throw ds.httpError(400, `To run ${d} SQL on this ${engine === 'postgres' ? 'PostgreSQL' : 'SQLite'} dataset, InsightFlow translates it with sqlglot, which is not available (${st.reason}).`);
  let r;
  try { r = await translator.transpile(sql, d, engine); }
  catch (e) { throw Object.assign(ds.httpError(400, 'Could not translate the SQL: ' + e.message.split('\n')[0]), { translateError: true }); }
  const statements = r.statements.filter((s) => s.trim()).map((s, i) => ({ sql: s, line: null, index: i }));
  return { statements, translated: r.statements.join(';\n\n') + (r.statements.length ? ';' : '') };
}

learn = createLearn({ ds, profile, importFile, prepare });

function errorLine(err) {
  if (!err || err.line == null) return err;
  if (err.position && err.statement) err.line = err.line + (err.statement.slice(0, err.position - 1).match(/\n/g) || []).length;
  return err;
}

// ---------------- routes ----------------
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);   // ['api', ...]
  const m = req.method;

  if (parts[1] === 'status' && m === 'GET') return send(res, 200, { version: VERSION, source: SOURCE_URL, translator: translator.status(), engines: ['postgres', 'sqlite'], dataDir: ds.DATA_DIR });
  // errors from the browser, so problems end up in the log too
  if (parts[1] === 'client-error' && m === 'POST') {
    if (++clientErrors <= 30) { const b = await readJson(req).catch(() => ({})); ops.logError('browser', { message: String(b.message || '').slice(0, 500), stack: String(b.stack || '').slice(0, 1500) }, { page: String(b.page || '').slice(0, 200) }); }
    return send(res, 204, '');
  }
  if (parts[1] === 'translate' && m === 'POST') {
    const { sql, from, to } = await readJson(req);
    try { const r = await translator.transpile(String(sql || '').slice(0, 200000), from, to); return send(res, 200, { sql: r.statements.join(';\n\n') + (r.statements.length ? ';' : '') }); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (parts[1] === 'learn') return learn.api(parts, m, () => readJson(req), send, res, url);
  if (parts[1] !== 'datasets') return send(res, 404, { error: 'Not found' });
  // practice datasets from Learn don't show in the dataset list
  const mine = () => ds.list().filter((d) => !d.learn);

  // /api/datasets
  if (parts.length === 2) {
    if (m === 'GET') return send(res, 200, mine());
    if (m === 'POST') {
      const body = await readJson(req);
      const meta = ds.create({ name: body.name, engine: body.engine, description: body.description });
      if (body.sample) {
        if (meta.engine === 'sqlite') {
          fs.copyFileSync(path.join(ROOT, 'samples', 'acme_retail.sqlite'), ds.dbPath(meta));
          meta.files.push({ name: 'acme_retail.sqlite (sample)', at: new Date().toISOString(), kind: 'sqlite' });
          ds.writeMeta(meta);
          return send(res, 200, { dataset: meta, report: { kind: 'sqlite', ok: 1, failed: 0, errors: [] } });
        }
        const h = await ds.host(meta.id);
        const r = await importFile(h, meta.engine, { name: 'acme_retail.sql', data: fs.readFileSync(path.join(ROOT, 'samples', 'acme_retail.sql')) }, { sourceDialect: 'postgres' });
        meta.files.push({ name: 'acme_retail.sql (sample)', at: new Date().toISOString(), kind: 'sql' });
        ds.writeMeta(meta);
        return send(res, 200, { dataset: meta, report: r });
      }
      return send(res, 200, { dataset: meta });
    }
  }
  // /api/datasets/open-sqlite : upload an existing SQLite database file as a new dataset
  if (parts[2] === 'open-sqlite' && m === 'POST') {
    const buf = await readBody(req, MAX_UPLOAD);
    if (buf.slice(0, 16).toString('latin1') !== 'SQLite format 3\u0000') throw ds.httpError(400, 'That file is not a SQLite database.');
    const name = url.searchParams.get('name') || 'SQLite database';
    const meta = ds.create({ name, engine: 'sqlite' });
    fs.writeFileSync(ds.dbPath(meta), buf);
    meta.files.push({ name, at: new Date().toISOString(), kind: 'sqlite' });
    ds.writeMeta(meta);
    return send(res, 200, { dataset: meta });
  }

  const id = parts[2];
  const meta = ds.get(id);
  const sub = parts[3];

  if (!sub) {
    if (m === 'GET') return send(res, 200, meta);
    if (m === 'PATCH') {
      const patch = await readJson(req);
      if ('name' in patch && !(patch.name = String(patch.name || '').trim().slice(0, 120))) throw ds.httpError(400, 'Please enter a name.');
      if (patch.dashboards && (!Array.isArray(patch.dashboards) || patch.dashboards.length > 500 || JSON.stringify(patch.dashboards).length > 2e6)) throw ds.httpError(400, 'Dashboard is too large.');
      return send(res, 200, ds.update(id, patch));
    }
    if (m === 'DELETE') return send(res, 200, await ds.remove(id));
  }
  if (sub === 'schema' && m === 'GET') {
    const h = await ds.host(id);
    return send(res, 200, await h.call('schema', {}, 120000));
  }
  if (sub === 'import' && m === 'POST') {
    let name = String(req.headers['x-file-name'] || 'upload.sql');
    try { name = decodeURIComponent(name); } catch (_) { /* a plain name with a % in it */ }
    name = name.slice(0, 200);
    const data = await readBody(req, MAX_UPLOAD);
    const h = await ds.host(id);
    const opts = { sourceDialect: url.searchParams.get('dialect') || 'auto', tableName: url.searchParams.get('table') || '', replace: url.searchParams.get('replace') === '1' };
    const report = await importFile(h, meta.engine, { name, data }, opts);
    const fresh = ds.get(id);   // re-read: something may have been pinned or renamed during a long import
    fresh.files.push({ name, at: new Date().toISOString(), kind: report.kind, size: data.length });
    ds.writeMeta(fresh);
    if (data.length > 20 * 1048576) ds.recycle(id).catch(() => {});   // give the engine's import memory back
    return send(res, 200, report);
  }
  if (sub === 'query' && m === 'POST') {
    const { sql, dialect, mode, maxRows, timeoutSec } = await readJson(req);
    const p = await prepare(meta, String(sql || ''), dialect);
    if (!p.statements.length) return send(res, 200, { results: [], error: null, translated: p.translated });
    const h = await ds.host(id);
    const t0 = Date.now();
    try {
      const r = await h.call('run', { statements: p.statements, mode: mode === 'safe' ? 'safe' : 'run', maxRows: Math.min(Number(maxRows) || 50000, LIMITS.maxRows) },
        Math.min(Math.max(Number(timeoutSec) || 120, 5), LIMITS.timeoutSec) * 1000);
      if (p.translated && r.error) r.error.line = null;
      return send(res, 200, { ...r, error: errorLine(r.error), translated: p.translated, totalMs: Date.now() - t0 });
    } catch (e) {
      return send(res, 200, { results: [], error: { message: e.message, cancelled: !!e.cancelled }, translated: p.translated });
    }
  }
  if (sub === 'preview' && m === 'POST') {
    const { sql, dialect, maxRows } = await readJson(req);
    let p;
    try { p = await prepare(meta, String(sql || ''), dialect); } catch (e) { return send(res, 200, { error: { message: e.message } }); }
    if (p.statements.length !== 1) return send(res, 200, { error: { message: p.statements.length ? 'Live preview runs one statement at a time.' : 'Type a SELECT query.' } });
    const h = await ds.host(id);
    try { return send(res, 200, await h.call('preview', { sql: p.statements[0].sql, maxRows: Math.min(Number(maxRows) || LIMITS.liveRows, LIMITS.liveRows) }, 15000)); }
    catch (e) { return send(res, 200, { error: { message: e.message, cancelled: !!e.cancelled } }); }
  }
  if (sub === 'cancel' && m === 'POST') return send(res, 200, { cancelled: await ds.cancel(id) });
  if (sub === 'export' && m === 'POST') {
    const { sql, dialect, format, filename } = await readJson(req);
    const p = await prepare(meta, String(sql || ''), dialect);
    const h = await ds.host(id);
    const r = await h.call('exportAll', { sql: p.statements.map((s) => s.sql).join(';\n'), maxRows: LIMITS.maxRows * 40 }, 10 * 60 * 1000);
    if (r.error) return send(res, 400, { error: r.error.message });
    return streamExport(res, r.result, format, filename || 'query-result');
  }
  if (sub === 'download' && m === 'GET') {
    if (meta.engine === 'sqlite') {
      const h = await ds.host(id); await h.call('run', { statements: [{ sql: 'PRAGMA wal_checkpoint(TRUNCATE)', line: 1 }] });
      return send(res, 200, fs.readFileSync(ds.dbPath(meta)), { 'Content-Type': 'application/vnd.sqlite3', 'Content-Disposition': `attachment; filename="${safeName(meta.name)}.sqlite"` });
    }
    const h = await ds.host(id);
    const r = await h.call('dump', { name: meta.name }, 10 * 60 * 1000), dump = r.sql;
    return send(res, 200, dump, { 'Content-Type': 'application/sql; charset=utf-8', 'Content-Disposition': `attachment; filename="${safeName(meta.name)}.sql"` });
  }
  return send(res, 404, { error: 'Not found' });
}

function safeName(s) { return String(s).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'export'; }

function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function streamExport(res, result, format, filename) {
  const cols = result.columns.map((c) => c.name);
  const name = safeName(filename);
  if (format === 'csv') {
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
    res.write('﻿' + cols.map(csvCell).join(',') + '\r\n');
    for (const r of result.rows) res.write(r.map(csvCell).join(',') + '\r\n');
    return res.end();
  }
  const objs = (r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]));
  if (format === 'ndjson') {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.ndjson"` });
    for (const r of result.rows) res.write(JSON.stringify(objs(r)) + '\n');
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.json"` });
  res.write('[\n');
  result.rows.forEach((r, i) => res.write((i ? ',\n' : '') + '  ' + JSON.stringify(objs(r))));
  res.end('\n]\n');
}

/** Fills in the project's own addresses, which live in package.json. */
const fill = (text) => text.replaceAll('__SITE__', SITE_URL).replaceAll('__SOURCE__', SOURCE_URL).replaceAll('https://github.com/InsightFlowHQ/insightflow', SOURCE_URL);
function serveStatic(req, res, url) {
  let file;
  if (url.pathname.startsWith('/lib/')) {
    const rel = LIBS[url.pathname.slice(5)];
    if (!rel) return send(res, 404, 'Not found');
    file = path.join(NM, rel);
  } else {
    const p = url.pathname === '/' ? '/index.html' : /^\/app\/?$/.test(url.pathname) ? '/app.html' : /^\/viz\/?$/.test(url.pathname) ? '/popout.html' : /^\/(connect|learn)\/?$/.test(url.pathname) ? `/${url.pathname.replace(/\W/g, '')}.html` : url.pathname;
    try { file = path.normalize(path.join(PUBLIC, decodeURIComponent(p))); } catch { return send(res, 400, 'Bad address'); }
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
    if (/[\\/]\./.test(file.slice(PUBLIC.length))) return send(res, 404, 'Not found');   // hidden files are never pages
  }
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    if (/\.(html|ps1|sh)$/.test(file)) data = fill(data.toString('utf8'));
    if (path.basename(file) === 'index.html') data = data.replaceAll('href="/connect"', 'href="/app"');   // already running here: go straight in
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(String(req.url).replace(/^\/+/, '/'), `http://localhost:${PORT}`); } catch { return send(res, 400, 'Bad address'); }
  try {
    if (!hostAllowed(req)) return send(res, 403, 'Forbidden host');
    // "Test connection" on the website: says InsightFlow is running and its version, nothing else
    if (url.pathname === '/api/ping') {
      const o = req.headers.origin;
      const cors = SITE_ORIGINS.includes(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin' } : {};
      return req.method === 'OPTIONS' ? send(res, 204, '', cors) : send(res, 200, { app: 'InsightFlow', version: VERSION }, cors);
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && !originAllowed(req)) return send(res, 403, { error: 'Cross-site request blocked' });
      return await api(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return serveStatic(req, res, url);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) { console.error(e); ops.logError(`${req.method} ${url.pathname}`, e); }
    if (!res.headersSent) send(res, status, { error: e.message, ...(e.info ? { info: e.info } : {}), ...(e.field ? { field: e.field } : {}) });
    else res.end();
  }
});

function openBrowser(u) {
  if (process.env.NO_BROWSER) return;
  const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open "${u}"` : `xdg-open "${u}"`;
  exec(cmd);
}

function alreadyRunning() {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: '/api/status', timeout: 1500, headers: { Host: `localhost:${PORT}` } }, (res) => {
      let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => { try { resolve(!!JSON.parse(b).version); } catch { resolve(false); } });
    });
    r.on('error', () => resolve(false)); r.on('timeout', () => { r.destroy(); resolve(false); });
  });
}

async function main() {
  const appUrl = `http://localhost:${PORT}/app`;
  if (await alreadyRunning()) { console.log(`\n  InsightFlow is already running: ${appUrl}\n`); openBrowser(appUrl); return; }
  translator.start();
  ops.schedule();
  setInterval(() => { clientErrors = 0; }, 3600000).unref();
  process.on('unhandledRejection', (e) => { console.error(e); ops.logError('unhandledRejection', e); });
  process.on('uncaughtException', (e) => { console.error(e); ops.logError('uncaughtException', e); process.exit(1); });
  server.headersTimeout = 30000; server.requestTimeout = 15 * 60000;   // slow-client protection (uploads may take a while)
  server.on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`\n  Port ${PORT} is already used by another program.\n  Start InsightFlow on another one, for example:\n    ${process.platform === 'win32' ? '$env:PORT=8791; npm start' : 'PORT=8791 npm start'}\n`);
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    console.log(`
  InsightFlow ${VERSION} is running.

  Open      ${appUrl}
  Files     ${ds.DATA_DIR}

  Keep this window open while you use InsightFlow. Press Ctrl+C to stop.
`);
    openBrowser(appUrl);
  });
  const stop = async () => { await ds.closeAll(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main();
