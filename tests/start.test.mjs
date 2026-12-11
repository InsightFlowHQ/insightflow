// Running on somebody's own computer: where files go, who may connect, and the website that is built from here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from './helpers.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const pkg = createRequire(import.meta.url)('../package.json');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'insightflow-start-'));

/** Runs start.js with no terminal, until it is up or gives up. */
async function start(home, env = {}, args = []) {
  const port = 19400 + Math.floor(Math.random() * 400);
  const p = spawn(process.execPath, ['start.js', ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), NO_BROWSER: '1', BACKUP_HOUR: 'off', INSIGHTFLOW_DATA: '', INSIGHTFLOW_HOME: home, HOME: home, USERPROFILE: home, ...env } });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 80 && p.exitCode === null; i++) {
    try { const r = await fetch(`http://localhost:${port}/api/status`); if (r.ok) { const s = await r.json(); p.kill(); await new Promise((r) => setTimeout(r, 300)); return { folder: s.dataDir, log }; } } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return { code: p.exitCode, log };
}

test('the chosen folder is remembered, and a missing one is never replaced quietly', async () => {
  const home = temp(), files = path.join(home, 'my files');
  try {
    fs.mkdirSync(files); fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ dataFolder: files }));
    assert.equal((await start(home)).folder, files);
    fs.renameSync(files, files + ' moved');
    const r = await start(home);
    assert.equal(r.code, 1); assert.match(r.log, /that folder isn't there/);
    assert.ok(!fs.existsSync(files));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('only this computer can connect, and the website can only ask if it is running', async () => {
  const s = await startServer();
  try {
    const port = new URL(s.base).port, site = new URL(pkg.site).origin;
    const raw = (headers, p = '/api/ping', method = 'GET') => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: `localhost:${port}`, ...headers } }, (x) => { let b = ''; x.on('data', (d) => { b += d; }); x.on('end', () => ok({ status: x.statusCode, cors: x.headers['access-control-allow-origin'], body: b })); }); r.on('error', no); r.end(); });
    const ping = await raw({ Origin: site });
    assert.equal(ping.cors, site); assert.deepEqual(Object.keys(JSON.parse(ping.body)).sort(), ['app', 'version']);
    assert.equal((await raw({ Origin: 'https://evil.example' })).cors, undefined);
    assert.equal((await raw({ Origin: site }, '/api/status')).cors, undefined, 'nothing but ping is readable by the website');
    assert.equal((await raw({ Origin: site }, '/api/datasets', 'POST')).status, 403);
    assert.equal((await raw({ Host: `evil.example:${port}` })).status, 403);
    const lan = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
    if (lan) await assert.rejects(fetch(`http://${lan.address}:${port}/api/ping`, { signal: AbortSignal.timeout(3000) }));
  } finally { await s.stop(); }
});

test('Learn progress made before accounts were removed is kept', async () => {
  const dir = temp();
  fs.mkdirSync(path.join(dir, 'auth')); fs.writeFileSync(path.join(dir, 'auth', 'users.json'), JSON.stringify({ users: [{ learn: { '01-select-basics': { solved: [1, 2] } } }, { learn: { '01-select-basics': { solved: [2, 5] } } }] }));
  const s = await startServer({ INSIGHTFLOW_DATA: dir });
  try { assert.equal((await s.client().call('/api/learn')).data.tracks[0].solved, 3); } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the website builds, with working links and filled-in installers', () => {
  const r = spawnSync(process.execPath, ['scripts/build-site.mjs'], { cwd: ROOT, env: { ...process.env, SITE_DOMAIN: '' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const site = path.join(ROOT, '_site');
  for (const f of ['index.html', 'connect.html']) {
    const html = fs.readFileSync(path.join(site, f), 'utf8');
    for (const [, u] of html.matchAll(/(?:href|src)="(\.\/[^"#]*)"/g)) assert.ok(fs.existsSync(path.join(site, u)), `${f}: ${u}`);
    assert.doesNotMatch(html, /__S\w+__|href="\/|src="\//);
  }
  for (const f of ['install.ps1', 'install.sh']) assert.match(fs.readFileSync(path.join(site, f), 'utf8'), /github\.com\/[\w-]+\/[\w.-]+\/archive/);
});
