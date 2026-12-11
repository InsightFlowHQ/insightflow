// Starts a throwaway InsightFlow server (own port, own temp data folder) for tests.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let nextPort = 18790 + Math.floor(Math.random() * 500);

export async function startServer(env = {}) {
  const port = nextPort++;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'insightflow-test-'));
  const proc = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), INSIGHTFLOW_DATA: dataDir, NO_BROWSER: '1', BACKUP_HOUR: 'off', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; proc.stdout.on('data', (d) => (log += d)); proc.stderr.on('data', (d) => (log += d));
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(base + '/api/status'); if (r.ok) break; } catch (_) {}
    await new Promise((r) => setTimeout(r, 150));
  }
  return {
    base, dataDir, log: () => log,
    client: () => makeClient(base),
    async stop() { proc.kill(); await new Promise((r) => setTimeout(r, 300)); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {} },
  };
}

export function makeClient(base) {
  async function call(p, { method, json, body, headers = {}, redirect = 'follow' } = {}) {
    const r = await fetch(base + p, { method: method || (json || body ? 'POST' : 'GET'), redirect,
      headers: { Origin: base, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json ? JSON.stringify(json) : body });
    const text = await r.text(); let data = text; try { data = JSON.parse(text); } catch (_) {}
    return { status: r.status, data, headers: r.headers };
  }
  return {
    call,
    async dataset(engine = 'postgres', name = 'test') { const r = await call('/api/datasets', { json: { name, engine } }); return r.data.dataset && r.data.dataset.id; },
    async sql(id, sql, extra = {}) { return (await call(`/api/datasets/${id}/query`, { json: { sql, ...extra } })).data; },
  };
}
