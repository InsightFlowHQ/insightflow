// End-to-end tests against a real server process with its own temporary data folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.mjs';

let srv;
before(async () => { srv = await startServer(); });
after(async () => { await srv.stop(); });

test('SQL cannot reach files outside the dataset', async () => {
  const c = srv.client();
  const lite = await c.dataset('sqlite'), pg = await c.dataset('postgres');
  assert.ok((await c.sql(lite, "ATTACH DATABASE 'x.db' AS x")).error);
  assert.ok((await c.sql(lite, "VACUUM INTO 'copy.db'")).error);
  assert.ok((await c.sql(pg, "select pg_read_file('PG_VERSION')")).error);
  assert.ok((await c.sql(pg, "COPY (select 1) TO PROGRAM 'echo hi'")).error);
  assert.ok(!(await c.sql(lite, "select 'please attach the copy to file' as note")).error, 'normal text is fine');
});

test('other dialects run on SQLite, dates included', async () => {
  const c = srv.client();
  const id = await c.dataset('sqlite');
  await c.sql(id, "create table t(d text); insert into t values ('2025-05-17 14:30:00')");
  const ts = await c.sql(id, 'SELECT TOP 1 DATEPART(year, d) AS y, DATEPART(quarter, d) AS q, MONTH(d) AS m FROM t', { dialect: 'tsql' });
  assert.deepEqual(ts.results[0].rows[0], [2025, 2, 5]);
  const my = await c.sql(id, "SELECT YEAR(d), DATE_FORMAT(d, '%Y-%m') FROM t", { dialect: 'mysql' });
  assert.deepEqual(my.results[0].rows[0], [2025, '2025-05']);
  const pg = await c.sql(id, "SELECT date_trunc('month', d) FROM t", { dialect: 'postgres' });
  assert.deepEqual(pg.results[0].rows[0], ['2025-05-01']);
});

test('CSV import streams into a typed table', async () => {
  const c = srv.client();
  const id = await c.dataset('postgres');
  const csv = 'Order Date,Region,Amount,Online\n' + Array.from({ length: 45000 }, (_, i) => `2025-01-${String(1 + (i % 28)).padStart(2, '0')},R${i % 5},${i}.5,${i % 2 ? 'true' : 'false'}`).join('\n');
  const r = await c.call(`/api/datasets/${id}/import`, { body: csv, headers: { 'X-File-Name': 'sales.csv' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.rows, 45000);
  assert.deepEqual(r.data.columns.map((x) => x.type), ['date', 'text', 'double precision', 'boolean']);
  const q = await c.sql(id, 'select count(*), sum(amount) from sales');
  assert.equal(Number(q.results[0].rows[0][0]), 45000);
});

test('Learn: lessons load, answers are checked, progress is saved', async () => {
  const c = srv.client();
  const list = await c.call('/api/learn');
  assert.equal(list.data.tracks.length, 12);
  const t = (await c.call('/api/learn/01-select-basics')).data;
  assert.ok(t.datasetId && t.questions.length >= 20);
  const wrong = (await c.call('/api/learn/01-select-basics/run', { json: { n: 1, sql: 'select first_name from employees' } })).data;
  assert.equal(wrong.check.ok, false);
  const right = (await c.call('/api/learn/01-select-basics/run', { json: { n: 1, sql: 'SELECT * FROM employees;' } })).data;
  assert.equal(right.check.ok, true);
  assert.deepEqual((await c.call('/api/learn')).data.tracks[0].solved, 1);
  // practice datasets don't appear in the dataset list
  assert.ok(!(await c.call('/api/datasets')).data.some((d) => d.id === t.datasetId));
  // transaction lessons: BEGIN/ROLLBACK work inside practice mode
  const tx = (await c.call('/api/learn/09-transactions/run', { json: { sql: 'BEGIN; SELECT 1 AS x; ROLLBACK;' } })).data;
  assert.ok(!tx.error, tx.error && tx.error.message);
});

test('Learn: answers in other SQL languages are translated and checked', async () => {
  const c = srv.client();
  await c.call('/api/learn/01-select-basics');
  const tsql = (await c.call('/api/learn/01-select-basics/run', { json: { n: 1, sql: 'SELECT * FROM [employees];', dialect: 'tsql' } })).data;
  assert.equal(tsql.check.ok, true, 'SQL Server brackets work');
  const mysql = (await c.call('/api/learn/01-select-basics/run', { json: { n: 2, sql: 'SELECT `first_name`, `last_name`, `salary` FROM `employees`', dialect: 'mysql' } })).data;
  assert.equal(mysql.check.ok, true, 'MySQL backticks work');
  const sol = (await c.call('/api/learn/01-select-basics/solution/17?dialect=tsql')).data;
  assert.equal(sol.translated, true);
  assert.match(sol.text, /TOP 5/i, 'the solution is shown in SQL Server syntax');
});

test('safe mode cannot be escaped with a commented COMMIT', async () => {
  const c = srv.client();
  const id = await c.dataset('postgres');
  await c.sql(id, 'create table t(x int)');
  const r = await c.sql(id, ['insert into t values (1);', '-- sneaky', 'COMMIT;'].join('\n'), { mode: 'safe' });
  assert.ok(r.error, 'transaction commands are refused in safe mode');
  const n = await c.sql(id, 'select count(*) from t');
  assert.equal(Number(n.results[0].rows[0][0]), 0);
});

test('security headers and blocked hosts', async () => {
  const r = await fetch(srv.base + '/');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  // fetch() won't send a custom Host header, so use a raw request
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const u = new URL(srv.base);
    http.get({ host: '127.0.0.1', port: u.port, path: '/api/status', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(status, 403);
  const cross = await fetch(srv.base + '/api/datasets', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(cross.status, 403);
});
