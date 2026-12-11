'use strict';
// Dataset registry on disk + a small pool of engine worker threads (one per open dataset).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');

const DATA_DIR = require('./config').DATA_DIR();
const DS_DIR = path.join(DATA_DIR, 'datasets');
const TRASH_DIR = path.join(DATA_DIR, '.trash');
fs.mkdirSync(DS_DIR, { recursive: true });

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

function dsDir(id) {
  if (!ID_RE.test(id)) throw httpError(400, 'Bad dataset id');
  return path.join(DS_DIR, id);
}
function httpError(status, message) { return Object.assign(new Error(message), { status }); }

function readMeta(id) {
  try { return JSON.parse(fs.readFileSync(path.join(dsDir(id), 'meta.json'), 'utf8')); } catch { return null; }
}
function writeMeta(meta) {
  meta.updatedAt = new Date().toISOString();
  const file = path.join(dsDir(meta.id), 'meta.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(meta, null, 2));   // temp file + rename: a crash never leaves half a file
  fs.renameSync(file + '.tmp', file);
  return meta;
}
function list() {
  return fs.readdirSync(DS_DIR).filter((d) => ID_RE.test(d)).map(readMeta).filter(Boolean)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}
function get(id) {
  const m = readMeta(id); if (!m) throw httpError(404, 'Dataset not found'); return m;
}
function create({ name, engine = 'postgres', description = '', learn = null }) {
  if (!['postgres', 'sqlite'].includes(engine)) throw httpError(400, 'Engine must be postgres or sqlite');
  const slug = String(name || 'dataset').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'dataset';
  const id = `${slug}-${crypto.randomBytes(3).toString('hex')}`;
  fs.mkdirSync(dsDir(id), { recursive: true });
  return writeMeta({ id, name: String(name || 'Untitled dataset').slice(0, 120), engine, description: String(description).slice(0, 2000),
    ...(learn ? { learn } : {}), createdAt: new Date().toISOString(), files: [], dashboards: [] });
}
function update(id, patch) {
  const m = get(id);
  for (const k of ['name', 'description', 'dashboards']) if (k in patch) m[k] = patch[k];
  return writeMeta(m);
}
async function remove(id, { forever = false } = {}) {
  removing.add(id);               // no new engine may open it while it moves
  try {
    const h = hosts.get(id);
    if (h && h.pending.size) await cancel(id);
    await closeHost(id);
    await closing.get(id);
    if (forever) { fs.rmSync(dsDir(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); return { trashed: false }; }
    fs.mkdirSync(TRASH_DIR, { recursive: true });
    fs.renameSync(dsDir(id), path.join(TRASH_DIR, `${id}-${Date.now()}`));   // kept in data/.trash so nothing is lost by accident
    return { trashed: true };
  } finally { removing.delete(id); }
}
function dbPath(meta) {
  return meta.engine === 'postgres' ? path.join(dsDir(meta.id), 'pgdata') : path.join(dsDir(meta.id), 'db.sqlite');
}

// ---------------- worker pool ----------------
const os = require('node:os');
// Each open dataset engine holds memory (PostgreSQL's never shrinks), so: few open at once, close when idle,
// and close the least recently used ones when the whole server uses too much memory.
const MAX_OPEN = Number(process.env.MAX_OPEN_ENGINES || 4), IDLE_MS = 5 * 60 * 1000;
const MEM_LIMIT = Number(process.env.MEMORY_LIMIT_MB || Math.min(2048, Math.round(os.totalmem() / 1048576 * 0.5))) * 1048576;
const hosts = new Map();     // id -> host
const opening = new Map();   // id -> promise of a host that is still starting
const closing = new Map();   // id -> promise that settles once the old engine has let go of the database files
const removing = new Set();  // datasets being deleted

class EngineHost {
  constructor(meta) {
    this.id = meta.id; this.engine = meta.engine; this.pending = new Map(); this.next = 1; this.lastUsed = Date.now();
    this.worker = new Worker(path.join(__dirname, 'engine-worker.mjs'), { workerData: { engine: meta.engine, path: dbPath(meta) } });
    this.ready = new Promise((resolve, reject) => {
      this.worker.once('error', reject);
      const onMsg = (m) => { if ('ready' in m) { this.worker.off('message', onMsg); m.ready ? resolve() : reject(new Error(m.error)); } };
      this.worker.on('message', onMsg);
    });
    this.ready.catch(() => { this.dead = true; if (hosts.get(this.id) === this) hosts.delete(this.id); this.worker.terminate(); });
    this.worker.on('message', (m) => {
      if (m.id == null) return;
      const p = this.pending.get(m.id); if (!p) return;
      this.pending.delete(m.id);
      m.ok ? p.resolve(m.value) : p.reject(Object.assign(new Error(m.error?.message || 'Engine error'), { info: m.error }));
    });
    this.worker.on('error', (e) => this.failAll(e));
    this.worker.on('exit', () => { this.dead = true; this.failAll(new Error('The engine stopped')); if (hosts.get(this.id) === this) hosts.delete(this.id); });
  }
  failAll(e) { for (const [, p] of this.pending) p.reject(e); this.pending.clear(); }
  call(op, args, timeoutMs = 120000) {
    this.lastUsed = Date.now();
    return new Promise((resolve, reject) => {
      const id = this.next++;
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(Object.assign(new Error(`Cancelled: the query ran longer than ${Math.round(timeoutMs / 1000)} s.`), { cancelled: true }));
        this.terminate();          // the only reliable way to stop a running query in an embedded engine
      }, timeoutMs);
      this.pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
      this.worker.postMessage({ id, op, args });
    });
  }
  async terminate() {
    this.dead = true; if (hosts.get(this.id) === this) hosts.delete(this.id);
    await trackClose(this.id, this.worker.terminate());
  }
}
/** Remembers that an engine is shutting down, so the next one waits until the files are free. */
function trackClose(id, p) {
  const all = Promise.all([closing.get(id), p]).catch(() => {}).finally(() => { if (closing.get(id) === all) closing.delete(id); });
  closing.set(id, all);
  return all;
}

async function host(id) {
  const h = hosts.get(id);
  if (h && !h.dead) { h.lastUsed = Date.now(); await h.ready; return h; }
  // Two requests arriving together must share one engine: a second one on the same files would corrupt them.
  if (!opening.has(id)) opening.set(id, openHost(id).finally(() => opening.delete(id)));
  return opening.get(id);
}
async function openHost(id) {
  await closing.get(id);
  if (removing.has(id)) throw httpError(404, 'Dataset not found');
  const meta = get(id);
  await relieveMemory(id);
  if (hosts.size >= MAX_OPEN) {
    // only close an engine nobody is waiting on; if all are busy, go over the limit rather than kill a query
    const oldest = [...hosts.values()].filter((x) => !x.pending.size).sort((a, b) => a.lastUsed - b.lastUsed)[0];
    if (oldest) await closeHost(oldest.id);
  }
  const h = new EngineHost(meta);
  hosts.set(id, h);
  await h.ready;
  return h;
}
async function closeHost(id) {
  const h = hosts.get(id); if (!h) return;
  hosts.delete(id);
  await trackClose(id, (async () => {
    try { await h.call('close', {}, 10000); } catch {}
    await h.worker.terminate();
  })());
}
/** Closes idle engines (oldest first) while the server is over its memory budget. */
async function relieveMemory(keepId) {
  const idle = [...hosts.values()].filter((h) => h.id !== keepId && !h.pending.size).sort((a, b) => a.lastUsed - b.lastUsed);
  while (process.memoryUsage().rss > MEM_LIMIT && idle.length) await closeHost(idle.shift().id);
}
/** Restart a dataset's engine to give its memory back (after a big import). */
async function recycle(id) { await closeHost(id); }

async function cancel(id) {
  const h = hosts.get(id); if (!h) return false;
  h.failAll(Object.assign(new Error('Cancelled by you.'), { cancelled: true }));
  await h.terminate();
  return true;
}
setInterval(() => {
  for (const h of hosts.values()) if (Date.now() - h.lastUsed > IDLE_MS && !h.pending.size) closeHost(h.id);
  relieveMemory(null);
}, 60000).unref();

async function closeAll() { await Promise.all([...hosts.keys()].map(closeHost)); }

module.exports = { recycle, relieveMemory, list, get, create, update, remove, host, cancel, closeAll, writeMeta, dsDir, dbPath, DATA_DIR, httpError };
