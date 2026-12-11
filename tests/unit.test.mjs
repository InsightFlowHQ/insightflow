// Fast tests of the pure building blocks (no server needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { splitStatements, detectDialect, isNoiseStatement } = require('../server/sqlsplit.js');

test('splits statements, respecting strings, comments and dollar quotes', () => {
  const s = splitStatements("select 'a;b'; -- c;\nselect 2; create function f() returns int as $$ select 1; $$ language sql;", { dialect: 'postgres' });
  assert.equal(s.length, 3);
  assert.match(s[2].sql, /\$\$ select 1; \$\$/);
});

test('splits SQL Server batches on GO and MySQL on DELIMITER', () => {
  assert.equal(splitStatements('select 1\nGO\nselect 2\nGO\n', { dialect: 'tsql' }).length, 2);
  const my = splitStatements('DELIMITER //\nCREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; END //\nDELIMITER ;\nSELECT 3;', { dialect: 'mysql' });
  assert.equal(my.length, 2);
});

test('detects dialects of common dumps', () => {
  assert.equal(detectDialect('CREATE TABLE `t` (`id` int unsigned NOT NULL AUTO_INCREMENT) ENGINE=InnoDB;').dialect, 'mysql');
  assert.equal(detectDialect('CREATE TABLE [dbo].[T] ([Id] INT IDENTITY(1,1))\nGO\n').dialect, 'tsql');
  assert.equal(detectDialect('COPY public.t (a) FROM stdin;\n1\n\\.\n').dialect, 'postgres');
});

test('skips server-only noise in dumps', () => {
  assert.ok(isNoiseStatement('LOCK TABLES `t` WRITE', 'mysql'));
  assert.ok(isNoiseStatement('SET ANSI_NULLS ON', 'tsql'));
  assert.ok(!isNoiseStatement('INSERT INTO t VALUES (1)', 'mysql'));
});
