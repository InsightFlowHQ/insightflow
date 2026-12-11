// Importing real-world dumps, exporting them back, and running InsightFlow on your own computer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.mjs';

let srv, c;
before(async () => { srv = await startServer(); c = srv.client(); });
after(async () => { await srv.stop(); });
const importInto = async (id, name, body, q = '') => (await c.call(`/api/datasets/${id}/import${q}`, { body, headers: { 'X-File-Name': encodeURIComponent(name) } })).data;
const rows = async (id, sql, extra) => { const r = await c.sql(id, sql, extra); assert.ok(!r.error, r.error && r.error.message); return r.results.at(-1).rows; };

const PG_DUMP = `--
-- PostgreSQL database dump
--

SET statement_timeout = 0;
SELECT pg_catalog.set_config('search_path', '', false);

--
-- Name: people; Type: TABLE; Schema: public; Owner: bob
--

CREATE TABLE public.people (
    id integer NOT NULL,
    name text,
    note text
);


ALTER TABLE public.people OWNER TO bob;

--
-- Data for Name: people; Type: TABLE DATA; Schema: public; Owner: bob
--

COPY public.people (id, name, note) FROM stdin;
1\tAda\tfirst; with a semicolon
2\tO'Brien\t\\N
\\.


--
-- Name: people people_pkey; Type: CONSTRAINT; Schema: public; Owner: bob
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT people_pkey PRIMARY KEY (id);


--
-- Name: TABLE people; Type: ACL; Schema: public; Owner: bob
--

GRANT SELECT ON TABLE public.people TO alice;
`;

test('a pg_dump file imports with all of its COPY rows', async () => {
  for (const engine of ['postgres', 'sqlite']) {
    const id = await c.dataset(engine);
    const r = await importInto(id, 'dump.sql', PG_DUMP);
    assert.equal(r.failed, 0, JSON.stringify(r.errors));
    assert.deepEqual(await rows(id, 'SELECT id, name, note FROM people ORDER BY id'), [[1, 'Ada', 'first; with a semicolon'], [2, "O'Brien", null]]);
  }
});

test('a mysqldump file imports', async () => {
  const sql = "-- MySQL dump 10.13\n--\n-- Host: localhost\n\n/*!40101 SET NAMES utf8mb4 */;\n--\n-- Table structure for table `shop`\n--\nDROP TABLE IF EXISTS `shop`;\nCREATE TABLE `shop` (\n  `id` int unsigned NOT NULL AUTO_INCREMENT,\n  `name` varchar(50) DEFAULT NULL,\n  PRIMARY KEY (`id`),\n  KEY `by_name` (`name`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n\nLOCK TABLES `shop` WRITE;\n/*!40000 ALTER TABLE `shop` DISABLE KEYS */;\nINSERT INTO `shop` VALUES (1,'It\\'s here'),(2,'B; two');\nUNLOCK TABLES;\n";
  for (const engine of ['postgres', 'sqlite']) {
    const id = await c.dataset(engine);
    const r = await importInto(id, 'shop.sql', sql);
    assert.equal(r.sourceDialect, 'mysql');
    assert.equal(r.failed, 0, JSON.stringify([r.errors, r.notes]));
    assert.deepEqual((await rows(id, 'SELECT id, name FROM shop ORDER BY id')).map((r) => [Number(r[0]), r[1]]), [[1, "It's here"], [2, 'B; two']]);
  }
});

test('a SQL Server script imports', async () => {
  const sql = "USE [Shop]\nGO\nSET ANSI_NULLS ON\nGO\nCREATE TABLE [dbo].[Ticket](\n\t[Id] [int] IDENTITY(1,1) NOT NULL,\n\t[Title] [nvarchar](80) NULL,\n CONSTRAINT [PK_Ticket] PRIMARY KEY CLUSTERED ([Id] ASC)\n) ON [PRIMARY]\nGO\nSET IDENTITY_INSERT [dbo].[Ticket] ON\nGO\nINSERT [dbo].[Ticket] ([Id], [Title]) VALUES (1, N'Printer on fire')\nGO\n";
  for (const engine of ['postgres', 'sqlite']) {
    const id = await c.dataset(engine);
    const r = await importInto(id, 'helpdesk.sql', sql);
    assert.equal(r.sourceDialect, 'tsql');
    assert.equal(r.failed, 0, JSON.stringify([r.errors, r.notes]));
    assert.deepEqual(await rows(id, 'SELECT id, title FROM ticket'), [[1, 'Printer on fire']]);
  }
});

test('an Oracle script imports', async () => {
  const sql = "CREATE TABLE emp (\n id NUMBER(10) PRIMARY KEY,\n name VARCHAR2(40),\n hired DATE\n);\nINSERT INTO emp VALUES (1, 'Scott', TO_DATE('2020-01-05','YYYY-MM-DD'));\nINSERT INTO emp VALUES (2, NVL(NULL,'Tiger'), SYSDATE);\n";
  for (const engine of ['postgres', 'sqlite']) {
    const id = await c.dataset(engine);
    const r = await importInto(id, 'emp.sql', sql);
    assert.equal(r.sourceDialect, 'oracle');
    assert.equal(r.failed, 0, `${engine}: ${JSON.stringify([r.errors, r.notes])}`);
    assert.equal(Number((await rows(id, 'SELECT count(*) FROM emp'))[0][0]), 2);
  }
});

test('CSV keeps leading zeros, and reads Excel encodings and TSV', async () => {
  const id = await c.dataset('sqlite');
  await importInto(id, 'codes.csv', 'zip,n\n00123,1\n90210,2\n');
  assert.deepEqual(await rows(id, 'SELECT zip, n FROM codes'), [['00123', 1], ['90210', 2]]);
  await importInto(id, 'cafe.csv', Buffer.from('name\ncaf\xe9\n', 'latin1'));
  assert.deepEqual(await rows(id, 'SELECT name FROM cafe'), [['café']]);
  await importInto(id, 'wide.csv', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('a,b\n1,é\n', 'utf16le')]));
  assert.deepEqual(await rows(id, 'SELECT a, b FROM wide'), [[1, 'é']]);
  await importInto(id, 'tabs.tsv', 'a\tb\n1\t"x\ty"\n');
  assert.deepEqual(await rows(id, 'SELECT a, b FROM tabs'), [[1, 'x\ty']]);
});

test('JSON imports: array, pretty-printed object, JSON Lines, nested, broken', async () => {
  const id = await c.dataset('postgres');
  assert.equal((await importInto(id, 'one.json', JSON.stringify([{ a: 1, tags: ['x'] }, { a: 2, tags: null }]))).rows, 2);
  assert.deepEqual(await rows(id, 'SELECT a FROM one WHERE tags IS NULL'), [[2]]);
  assert.equal((await importInto(id, 'two.json', '{\n  "items": [\n{\n"a": 1 },\n{ "a": 2 }\n]\n}')).rows, 2);
  assert.equal((await importInto(id, 'three.ndjson', '{"a":1}\n{"a":2}\n\n{"a":3}\n')).rows, 3);
  assert.equal((await importInto(id, 'four.json', '{"a":1}\n{"a":2}\n')).rows, 2);
  assert.match((await importInto(id, 'bad.json', '{"a":')).error, /not valid JSON/);
});

test('a failed CSV import leaves no half-filled table', async () => {
  const id = await c.dataset('postgres');
  await importInto(id, 'x.csv', 'a\n1\n');
  const again = await importInto(id, 'x.csv', 'a\n1\n');
  assert.match(again.error, /already exists/);
  assert.equal((await rows(id, 'SELECT a FROM x')).length, 1, 'the first table is untouched');
  await importInto(id, 'x.csv', 'a\n7\n8\n', '?replace=1');
  assert.deepEqual(await rows(id, 'SELECT a FROM x ORDER BY a'), [[7], [8]]);
});

test('a dataset downloads as SQL that imports back the same', async () => {
  const a = await c.dataset('postgres'), b = await c.dataset('postgres');
  await rows(a, `CREATE TYPE mood AS ENUM ('sad','ok');
    CREATE TABLE parent (id serial PRIMARY KEY, name text NOT NULL UNIQUE, tags text[], meta jsonb, m mood DEFAULT 'ok', at timestamptz, price numeric(8,2) CHECK (price >= 0), raw bytea);
    CREATE TABLE kid (a int, b int, parent_id int REFERENCES parent(id), total int GENERATED ALWAYS AS (a + b) STORED, PRIMARY KEY (a, b));
    CREATE INDEX kid_b ON kid (b);
    CREATE FUNCTION twice(x int) RETURNS int LANGUAGE plpgsql AS $$ BEGIN RETURN x * 2; END; $$;
    CREATE VIEW v AS SELECT p.name, twice(k.total) AS t FROM parent p JOIN kid k ON k.parent_id = p.id;
    INSERT INTO parent (name, tags, meta, at, price, raw) VALUES ('O''Neil', '{a,"b c"}', '{"k":[1]}', '2025-01-02 03:04:05+00', 9.50, '\\x00ff');
    INSERT INTO parent (name) VALUES (E'line\\nbreak; --x');
    INSERT INTO kid (a, b, parent_id) VALUES (1, 2, 1);
    SELECT 1`);
  const dump = (await c.call(`/api/datasets/${a}/download`)).data;
  const r = await importInto(b, 'back.sql', dump);
  assert.equal(r.failed, 0, JSON.stringify(r.errors));
  for (const sql of ['SELECT id, name, tags, meta, m, at, price, raw FROM parent ORDER BY id', 'SELECT * FROM kid', 'SELECT * FROM v'])
    assert.deepEqual(await rows(b, sql), await rows(a, sql), sql);
  assert.deepEqual(await rows(b, "INSERT INTO parent (name) VALUES ('next') RETURNING id"), [[3]], 'numbering continues');
  assert.match((await c.sql(b, 'INSERT INTO kid (a, b) VALUES (1, 2)')).error.message, /duplicate key/);
});

test('a SQLite file downloads and opens again', async () => {
  const id = await c.dataset('sqlite');
  await rows(id, 'CREATE TABLE t (a int); INSERT INTO t VALUES (42); SELECT 1');
  const res = await fetch(`${srv.base}/api/datasets/${id}/download`);
  const file = Buffer.from(await res.arrayBuffer());
  const opened = (await c.call('/api/datasets/open-sqlite?name=100%25%20mine', { body: file })).data.dataset;
  assert.equal(opened.name, '100% mine');
  assert.deepEqual(await rows(opened.id, 'SELECT a FROM t'), [[42]]);
});

test('requests arriving together share one engine', async () => {
  const id = await c.dataset('postgres');
  await rows(id, 'CREATE TABLE t (a int); SELECT 1');
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => c.sql(id, `INSERT INTO t VALUES (${i}); SELECT 1`)));
  assert.ok(r.every((x) => !x.error));
  assert.equal(Number((await rows(id, 'SELECT count(*) FROM t'))[0][0]), 12);
});

test('Stop cancels a running query, and the data is fine afterwards', async () => {
  const id = await c.dataset('postgres');
  await rows(id, 'CREATE TABLE t (a int); INSERT INTO t VALUES (1); SELECT 1');
  const slow = c.sql(id, 'SELECT count(*) FROM generate_series(1, 100000000000)');
  await new Promise((r) => setTimeout(r, 700));
  await c.call(`/api/datasets/${id}/cancel`, { json: {} });
  assert.equal((await slow).error.cancelled, true);
  assert.deepEqual(await rows(id, 'SELECT a FROM t'), [[1]]);
});

test('live preview reads, and never writes', async () => {
  for (const engine of ['postgres', 'sqlite']) {
    const id = await c.dataset(engine);
    await rows(id, 'CREATE TABLE t (a int); INSERT INTO t VALUES (1); SELECT 1');
    const p = (sql) => c.call(`/api/datasets/${id}/preview`, { json: { sql } }).then((r) => r.data);
    assert.deepEqual((await p('/* note */ SELECT a FROM t')).result.rows, [[1]]);
    assert.ok((await p('DELETE FROM t')).error);
    if (engine === 'postgres') assert.ok((await p('WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x')).error);
    assert.equal((await rows(id, 'SELECT a FROM t')).length, 1);
  }
});

test('full exports: CSV, JSON and JSON Lines', async () => {
  const id = await c.dataset('sqlite');
  const ex = async (format) => (await fetch(`${srv.base}/api/datasets/${id}/export`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: srv.base }, body: JSON.stringify({ sql: "SELECT 1 AS a, 'x,\"y' AS b", format }) })).text();
  assert.equal(await ex('csv'), '﻿a,b\r\n1,"x,""y"\r\n'.slice(1));
  assert.deepEqual(JSON.parse(await ex('json')), [{ a: 1, b: 'x,"y' }]);
  assert.equal(await ex('ndjson'), '{"a":1,"b":"x,\\"y"}\n');
});

test('odd requests get an answer, not a crash', async () => {
  for (const p of ['//', '/%E0%A4%A', '/..%2f..%2fpackage.json', '/nope']) assert.ok((await fetch(srv.base + p)).status < 500, p);
  const r = await fetch(srv.base + '/api/status', { headers: { Cookie: 'if_sid=%E0%A4%A' } });
  assert.equal(r.status, 200);
  assert.equal((await c.call('/api/datasets', { json: { name: 'x', engine: 'sqlite', learn: '01-select-basics' } })).data.dataset.learn, undefined);
});

test('deleted datasets go to the trash', async () => {
  const id = await c.dataset('sqlite');
  await c.call(`/api/datasets/${id}`, { method: 'DELETE' });
  assert.ok(fs.readdirSync(path.join(srv.dataDir, '.trash')).some((d) => d.startsWith(id)));
  assert.equal((await c.call(`/api/datasets/${id}/schema`)).status, 404);
});
