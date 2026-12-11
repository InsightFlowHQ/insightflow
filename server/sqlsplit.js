'use strict';
/*
 * SQL script splitting and dump clean-up.
 * Splits a script into statements while respecting quotes, comments,
 * PostgreSQL dollar quotes, MySQL backticks, T-SQL [brackets], "GO" batch
 * separators, MySQL DELIMITER changes and trigger/procedure BEGIN ... END blocks.
 */

function isIdent(ch) { return /[A-Za-z0-9_$]/.test(ch); }

/**
 * @param {string} sql
 * @param {{dialect?: string}} opts
 * @returns {{sql: string, start: number, line: number}[]}
 */
function splitStatements(sql, opts = {}) {
  const dialect = opts.dialect || 'postgres';
  const out = [];
  const n = sql.length;
  let i = 0, start = 0, delim = ';';
  let blockDepth = 0;          // BEGIN ... END depth inside CREATE TRIGGER/FUNCTION/PROCEDURE bodies
  let stmtHead = '';           // first words of the current statement, to know whether blocks count

  // line numbers are counted forward from the last statement, so a huge dump stays fast
  let linePos = 0, lineNo = 1;
  const lineFor = (idx) => { for (; linePos < idx; linePos++) if (sql.charCodeAt(linePos) === 10) lineNo++; return lineNo; };
  const push = (endIdx, nextStart) => {
    const text = sql.slice(start, endIdx);
    if (text.trim()) {
      const lead = text.length - text.trimStart().length;
      out.push({ sql: text.trim(), start: start + lead, line: lineFor(start + lead) });
    }
    start = nextStart; stmtHead = ''; blockDepth = 0;
  };

  while (i < n) {
    const c = sql[i], d = sql[i + 1];

    // line comment
    if ((c === '-' && d === '-') || (c === '#' && (dialect === 'mysql' || dialect === 'mariadb'))) {
      const e = sql.indexOf('\n', i); i = e < 0 ? n : e + 1; continue;
    }
    // block comment (PostgreSQL allows nesting)
    if (c === '/' && d === '*') {
      let depth = 1; i += 2;
      while (i < n && depth) {
        if (sql[i] === '/' && sql[i + 1] === '*' && dialect === 'postgres') { depth++; i += 2; }
        else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2; }
        else i++;
      }
      continue;
    }
    // quoted strings / identifiers
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < n) {
        if (sql[i] === '\\' && q !== '"' && (dialect === 'mysql' || dialect === 'mariadb')) { i += 2; continue; }
        if (sql[i] === q) { if (sql[i + 1] === q) { i += 2; continue; } i++; break; }
        i++;
      }
      continue;
    }
    if (c === '[' && (dialect === 'tsql' || dialect === 'sqlite')) {
      const e = sql.indexOf(']', i + 1); i = e < 0 ? n : e + 1; continue;
    }
    // PostgreSQL dollar quotes
    if (c === '$' && dialect === 'postgres' && (i === 0 || !isIdent(sql[i - 1]))) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64));
      if (m) {
        const tag = m[0]; const e = sql.indexOf(tag, i + tag.length);
        i = e < 0 ? n : e + tag.length; continue;
      }
    }
    // line starts: GO (T-SQL), DELIMITER (MySQL), psql meta commands
    if (i === 0 || sql[i - 1] === '\n') {
      const lineEnd = (() => { const e = sql.indexOf('\n', i); return e < 0 ? n : e; })();
      const line = sql.slice(i, lineEnd).trim();
      if (dialect === 'tsql' && /^go(\s+\d+)?$/i.test(line)) { push(i, lineEnd); i = lineEnd; start = i; continue; }
      if (/^delimiter\s+(\S+)/i.test(line)) {
        push(i, lineEnd); delim = /^delimiter\s+(\S+)/i.exec(line)[1]; i = lineEnd; start = i; continue;
      }
      if (line.startsWith('\\') && dialect === 'postgres' && sql.slice(start, i).trim() === '') {
        // psql meta-command such as \connect or \restrict: drop the line
        start = lineEnd; i = lineEnd; continue;
      }
    }
    // words: track BEGIN/CASE ... END for trigger/procedure bodies
    if (/[A-Za-z_]/.test(c) && (i === 0 || !isIdent(sql[i - 1]))) {
      let e = i; while (e < n && isIdent(sql[e])) e++;
      const w = sql.slice(i, e).toUpperCase();
      if (stmtHead.length < 60) stmtHead += w + ' ';
      if (/^CREATE (OR REPLACE |TEMP |TEMPORARY |DEFINER\S* )*(TRIGGER|PROCEDURE|FUNCTION|EVENT)/.test(stmtHead) && delim === ';') {
        if (w === 'BEGIN' || w === 'CASE') blockDepth++;
        else if (w === 'END' && blockDepth > 0) blockDepth--;
      }
      i = e; continue;
    }
    // delimiter
    if (sql.startsWith(delim, i) && blockDepth === 0) {
      push(i, i + delim.length); i += delim.length; continue;
    }
    i++;
  }
  push(n, n);
  return out;
}

function lineAt(text, idx) {
  let line = 1; for (let k = 0; k < idx && k < text.length; k++) if (text.charCodeAt(k) === 10) line++;
  return line;
}

/** Removes comments before a statement (dump banners), keeping MySQL's /*!…*\/ and our COPY markers. */
function stripLeadingComments(sql) {
  return sql.replace(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*(?!!|IF_COPY_)[\s\S]*?\*\/)+/, '');
}

/** Statements that only make sense for a different server and are safe to skip on import. */
function isNoiseStatement(s, sourceDialect) {
  const t = s.replace(/^\s*(\/\*.*?\*\/\s*)+/s, '').trim();
  if (!t) return true;
  if (/^\/\*!\d*/.test(s.trim())) return true;                                 // MySQL conditional comments
  if (/^(LOCK|UNLOCK)\s+TABLES?/i.test(t)) return true;
  if (/^USE\s+/i.test(t)) return true;
  if (/^(CREATE|DROP)\s+(DATABASE|SCHEMA)\s+/i.test(t) && sourceDialect !== 'postgres') return true;
  if (sourceDialect === 'mysql' || sourceDialect === 'mariadb') {
    if (/^SET\s+(NAMES|CHARACTER|@|SQL_MODE|FOREIGN_KEY_CHECKS|UNIQUE_CHECKS|AUTOCOMMIT|TIME_ZONE|SESSION|GLOBAL)/i.test(t)) return true;
    if (/^(START\s+TRANSACTION|COMMIT|BEGIN)\s*$/i.test(t)) return true;
  }
  if (sourceDialect === 'tsql') {
    if (/^SET\s+(ANSI_NULLS|QUOTED_IDENTIFIER|NOCOUNT|ANSI_PADDING|IDENTITY_INSERT|XACT_ABORT|ARITHABORT)/i.test(t)) return true;
    if (/^(EXEC\s+sys\.|EXEC\s+sp_|ALTER\s+DATABASE|IF\s+NOT\s+EXISTS\s*\(\s*SELECT\s+\*\s+FROM\s+sys\.)/i.test(t)) return true;
    if (/^PRINT\s/i.test(t)) return true;
  }
  if (sourceDialect === 'sqlite') {
    if (/^PRAGMA\s/i.test(t)) return true;
    if (/^(BEGIN(\s+TRANSACTION)?|COMMIT|END(\s+TRANSACTION)?)\s*$/i.test(t)) return true;
  }
  if (sourceDialect === 'postgres') {
    if (/^ALTER\s+\S+(\s+\S+)?\s+.*\sOWNER\s+TO\s/is.test(t)) return true;
    if (/^(GRANT|REVOKE)\s/i.test(t)) return true;
    if (/^COMMENT\s+ON\s+EXTENSION/i.test(t)) return true;
    if (/^SELECT\s+pg_catalog\.set_config\('search_path'/i.test(t)) return true;
    if (/^SET\s+(default_table_access_method|transaction_timeout|idle_in_transaction_session_timeout|lock_timeout|row_security|xmloption|default_tablespace)\b/i.test(t)) return true;
  }
  return false;
}

/**
 * Pulls pg_dump "COPY table (cols) FROM stdin;" blocks out of a script.
 * Returns the script with those blocks replaced by markers, and the blocks.
 */
function extractCopyBlocks(sql) {
  const blocks = [];
  const re = /^COPY\s+([^\s(]+)\s*(\([^)]*\))?\s+FROM\s+stdin([^;]*);\r?\n/gim;
  let out = '', last = 0, m;
  while ((m = re.exec(sql))) {
    const dataStart = m.index + m[0].length;
    const endRe = /^\\\.\r?$/m; endRe.lastIndex = 0;
    const rest = sql.slice(dataStart);
    const em = /^\\\.\r?$/m.exec(rest);
    const dataEnd = em ? dataStart + em.index : sql.length;
    const after = em ? dataEnd + em[0].length : sql.length;
    out += sql.slice(last, m.index) + `/*IF_COPY_${blocks.length}*/ SELECT 'copy:${blocks.length}';\n`;
    blocks.push({ table: m[1], columns: m[2] || '', options: m[3] || '', data: sql.slice(dataStart, dataEnd) });
    last = after; re.lastIndex = after;
  }
  out += sql.slice(last);
  return { sql: out, blocks };
}

/** Guess which SQL dialect a script was written for. */
function detectDialect(sql) {
  const s = sql.slice(0, 200000);
  const score = { postgres: 0, mysql: 0, tsql: 0, sqlite: 0, oracle: 0 };
  // dumps usually say where they come from in the first lines
  const banner = /^(?:--|\/\*)[^\n]*?(PostgreSQL database dump|InsightFlow export of .*PostgreSQL|MySQL dump|MariaDB dump)/im.exec(s.slice(0, 2000));
  if (banner) score[/postgres/i.test(banner[1]) ? 'postgres' : 'mysql'] += 60;
  const hit = (d, re, w = 1) => { const m = s.match(re); if (m) score[d] += w * Math.min(m.length, 5); };
  hit('mysql', /`[^`\n]+`/g, 2); hit('mysql', /ENGINE\s*=\s*\w+/gi, 4); hit('mysql', /AUTO_INCREMENT/gi, 3);
  hit('mysql', /\/\*!\d+/g, 3); hit('mysql', /LOCK TABLES/gi, 3); hit('mysql', /UNSIGNED/gi, 2);
  hit('postgres', /\bSERIAL\b|\bBIGSERIAL\b/gi, 3); hit('postgres', /\$\$/g, 3); hit('postgres', /::\w+/g, 2);
  hit('postgres', /FROM stdin;/gi, 5); hit('postgres', /pg_catalog\./gi, 4); hit('postgres', /\bILIKE\b|\bJSONB\b|\bTIMESTAMPTZ\b/gi, 2);
  hit('postgres', /generate_series/gi, 2);
  hit('tsql', /^\s*GO\s*$/gim, 4); hit('tsql', /\[[A-Za-z_][\w ]*\]/g, 1); hit('tsql', /\bNVARCHAR\b|\bIDENTITY\s*\(/gi, 3);
  hit('tsql', /\bGETDATE\(\)|\bTOP\s+\d+/gi, 2); hit('tsql', /\bdbo\./gi, 3);
  hit('sqlite', /\bAUTOINCREMENT\b/gi, 4); hit('sqlite', /PRAGMA\s/gi, 3); hit('sqlite', /\bsqlite_/gi, 4);
  hit('oracle', /\bVARCHAR2\b|\bNUMBER\s*\(/gi, 4); hit('oracle', /\bSYSDATE\b|\bNVL\(/gi, 2); hit('oracle', /FROM\s+dual\b/gi, 2);
  let best = 'postgres', bv = 0;
  for (const [k, v] of Object.entries(score)) if (v > bv) { best = k; bv = v; }
  return { dialect: best, confident: bv >= 4, scores: score };
}

module.exports = { splitStatements, stripLeadingComments, isNoiseStatement, extractCopyBlocks, detectDialect, lineAt };
