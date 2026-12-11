'use strict';
// Translates SQL between dialects with sqlglot, in a worker thread (translate-worker.mjs).
const { Worker } = require('node:worker_threads');
const path = require('node:path');

const SQLGLOT = {
  postgres: 'postgres', mysql: 'mysql', mariadb: 'mysql', tsql: 'tsql', azuresql: 'tsql', sqlite: 'sqlite',
  oracle: 'oracle', snowflake: 'snowflake', bigquery: 'bigquery', redshift: 'redshift', duckdb: 'duckdb',
  spark: 'databricks', trino: 'trino', clickhouse: 'clickhouse',
};

let worker = null, nextId = 1, restarts = 0, status = { available: false, version: null, reason: 'starting' }, ready = Promise.resolve();
const pending = new Map();

function start() {
  const w = worker = new Worker(path.join(__dirname, 'translate-worker.mjs'));
  w.unref();
  w.on('message', (line) => {
    const msg = JSON.parse(line), cb = pending.get(msg.id); if (!cb) return;
    pending.delete(msg.id);
    msg.ok ? cb.resolve(msg) : cb.reject(Object.assign(new Error(msg.error || 'Translation failed'), { translate: true }));
  });
  let why = 'The SQL translator stopped. Please try again.';
  w.on('error', (e) => { why = `The SQL translator could not run: ${e.message}`; });
  w.on('exit', () => {
    if (worker === w) worker = null;
    for (const [id, cb] of pending) if (cb.worker === w) { pending.delete(id); cb.reject(new Error(why)); }
    status = { available: false, version: null, reason: why };
    if (restarts < 5) setTimeout(start, 500 * 2 ** restarts++).unref();
  });
  ready = call({ op: 'hello' }, 60000).then((r) => {
    status = { available: !!r.available, version: r.version };
    setTimeout(() => { restarts = 0; }, 60000).unref();
  }, () => {});
}

function call(req, timeout = 60000) {
  return new Promise((resolve, reject) => {
    if (!worker) return reject(new Error(status.reason));
    const id = nextId++, owner = worker;
    const t = setTimeout(() => {
      pending.delete(id); reject(new Error('Translation timed out'));
      owner.terminate();     // a stuck parse would block everything after it; 'exit' starts a new one
    }, timeout);
    pending.set(id, { worker: owner, resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
    owner.postMessage(JSON.stringify({ id, ...req }));
  });
}

/** Translate SQL from one dialect to another; returns the statement list. */
async function transpile(sql, from, to) {
  await ready;
  const read = SQLGLOT[from] || from, write = SQLGLOT[to] || to;
  const r = await call({ op: 'transpile', sql, read, write }, 30000);
  return { statements: r.statements, warnings: r.warnings || [] };
}

/** Import mode: translate a list of statements, skipping (and reporting) ones that fail. */
async function transpileMany(statements, from, to) {
  await ready;
  const read = SQLGLOT[from] || from, write = SQLGLOT[to] || to;
  const r = await call({ op: 'transpile_many', statements, read, write }, 600000);
  return { statements: r.statements, warnings: r.warnings || [], failed: r.failed || 0 };
}

module.exports = { start, transpile, transpileMany, ready: () => ready, status: () => status, SQLGLOT };
