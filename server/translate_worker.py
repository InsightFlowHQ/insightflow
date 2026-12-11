"""SQL dialect translator for InsightFlow (uses sqlglot).

Reads one JSON request per line on stdin and writes one JSON reply per line:
  {"id": 1, "op": "transpile", "sql": "...", "read": "mysql", "write": "postgres"}
  {"id": 2, "op": "transpile_many", "statements": ["...", "..."], "read": "tsql", "write": "sqlite"}
"""
import json
import re
import sys

try:
    import sqlglot
    from sqlglot import exp
    from sqlglot.errors import ErrorLevel
    AVAILABLE = True
    VERSION = sqlglot.__version__
    IMPORT_ERROR = ""
except Exception as exc:  # sqlglot missing
    AVAILABLE = False
    VERSION = None
    IMPORT_ERROR = str(exc)

LOCAL_ENGINES = ("postgres", "sqlite")


def pre_clean(sql, read):
    """Remove server-specific clauses that sqlglot cannot carry across."""
    if read == "tsql":
        sql = re.sub(r"\bWITH\s*\(\s*(PAD_INDEX|STATISTICS_NORECOMPUTE|IGNORE_DUP_KEY|ALLOW_ROW_LOCKS|ALLOW_PAGE_LOCKS|OPTIMIZE_FOR_SEQUENTIAL_KEY|FILLFACTOR|DATA_COMPRESSION)[^)]*\)", "", sql, flags=re.I)
        sql = re.sub(r"\b(TEXTIMAGE_ON|ON)\s+\[?PRIMARY\]?", "", sql, flags=re.I)
        sql = re.sub(r"\b(NON)?CLUSTERED\b", "", sql, flags=re.I)
        sql = re.sub(r"\[dbo\]\s*\.\s*|\bdbo\s*\.\s*", "", sql, flags=re.I)
        sql = re.sub(r"(?<![\w'])N'", "'", sql)   # N'unicode' literals

        def strip_order(m):
            return m.group(1) + re.sub(r"\s+(ASC|DESC)\b", "", m.group(2), flags=re.I) + ")"
        sql = re.sub(r"(PRIMARY\s+KEY\s*\(|UNIQUE\s*\()([^)]*)\)", strip_order, sql, flags=re.I)
    return sql


UNSIGNED = {
    "UTINYINT": "SMALLINT", "USMALLINT": "INT", "UMEDIUMINT": "INT", "UINT": "BIGINT", "UBIGINT": "DECIMAL(20,0)",
}


RESERVED = set("""
all analyse analyze and any array as asc asymmetric authorization between binary both case cast check collate column
concurrently constraint create cross current_catalog current_date current_role current_schema current_time
current_timestamp current_user default deferrable desc distinct do else end except exists false fetch for foreign
freeze from full grant group having ilike in index initially inner intersect into is isnull join key lateral leading
left like limit localtime localtimestamp natural not notnull null offset on only or order outer over overlaps partition
placing primary range references returning right rows select session_user set similar some symmetric table tablesample
then to trailing true union unique user using values variadic verbose view when where window with abort action add
after alter attach autoincrement before begin by cascade conflict database deferred delete detach drop each escape
exclusive explain fail glob if ignore immediate indexed insert instead match no nothing of plan pragma query raise
recursive regexp reindex release rename replace restrict rollback row savepoint temp temporary transaction trigger
update vacuum virtual
""".split())
SAFE_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def fix_tree(tree, read, write):
    if write not in LOCAL_ENGINES or tree is None:
        return tree
    # Bracketed / back-ticked names become plain names, so they work without quotes
    # (PostgreSQL folds them to lower case, as SQL Server and MySQL users expect).
    for ident in tree.find_all(exp.Identifier):
        name = ident.this
        if ident.quoted and isinstance(name, str) and SAFE_IDENT.match(name) and name.lower() not in RESERVED:
            ident.set("quoted", False)
    # Key constraints cannot carry ASC/DESC/NULLS ordering
    for key in list(tree.find_all(exp.PrimaryKey)) + list(tree.find_all(exp.UniqueColumnConstraint)):
        exprs = key.args.get("expressions") or []
        key.set("expressions", [e.this if isinstance(e, exp.Ordered) else e for e in exprs])
    # unsigned integer types do not exist in PostgreSQL / SQLite
    for dt in list(tree.find_all(exp.DataType)):
        name = dt.this.name if hasattr(dt.this, "name") else str(dt.this)
        if name in UNSIGNED:
            dt.replace(exp.DataType.build(UNSIGNED[name]))
    if isinstance(tree, exp.Create) and tree.kind == "TABLE":
        props = tree.args.get("properties")
        if props:
            keep = [p for p in props.expressions if isinstance(p, exp.TemporaryProperty)]
            tree.set("properties", exp.Properties(expressions=keep) if keep else None)
        schema = tree.this if isinstance(tree.this, exp.Schema) else None
        if schema is not None:
            # inline INDEX / KEY definitions (MySQL) are not valid in CREATE TABLE here
            schema.set("expressions", [e for e in schema.expressions
                                       if not isinstance(e, (exp.IndexColumnConstraint,)) and
                                       not (isinstance(e, exp.Constraint) and any(isinstance(x, exp.IndexColumnConstraint) for x in e.expressions))])
            if write == "sqlite":
                for col in schema.find_all(exp.ColumnDef):
                    cons = [c.args.get("kind") for c in col.args.get("constraints") or []]
                    if any(isinstance(k, (exp.AutoIncrementColumnConstraint, exp.GeneratedAsIdentityColumnConstraint)) for k in cons):
                        col.set("kind", exp.DataType.build("INTEGER"))
    if write == "sqlite":
        for table in tree.find_all(exp.Table):      # SQLite has no schemas
            if table.db.lower() in ("public", "dbo"):
                table.set("db", None)
                table.set("catalog", None)
        sqlite_dates(tree)
    return portable(tree, read, write)


def build(sql, write):
    return sqlglot.parse_one(sql, read=write)


def portable(tree, read, write):
    """Common things other databases have and the dataset's engine does not."""
    def swap(node, sql):
        node.replace(build(sql, write))

    # Oracle: SELECT ... FROM dual, and WHERE ROWNUM <= n
    for table in list(tree.find_all(exp.Table)):
        if table.name.lower() == "dual" and not table.db and isinstance(table.parent, exp.From):
            table.parent.pop()
    for sel in list(tree.find_all(exp.Select)):
        where = sel.args.get("where")
        for cond in list(where.this.flatten() if where and isinstance(where.this, exp.And) else [where.this] if where else []):
            if not (isinstance(cond, (exp.LTE, exp.LT)) and isinstance(cond.this, exp.Column) and cond.this.name.upper() == "ROWNUM" and cond.expression.is_int):
                continue
            n = int(cond.expression.name) - (1 if isinstance(cond, exp.LT) else 0)
            if cond is where.this:
                where.pop()
            else:
                cond.replace(exp.true())
            sel.limit(max(n, 0), copy=False)
        # GROUP BY ALL: group by every column that is not an aggregate
        group = sel.args.get("group")
        if group and group.args.get("all"):
            keys = [exp.Literal.number(i) for i, e in enumerate(sel.expressions, 1) if not e.find(exp.AggFunc)]
            sel.set("group", exp.Group(expressions=keys) if keys else None)

    # inner nodes first, so nested calls are rewritten inside out
    for node in reversed(list(tree.find_all(exp.Func))):
        kind = type(node).__name__
        if node.parent is None:
            continue
        arg = node.this.sql(dialect=write) if isinstance(node.this, exp.Expression) else ""
        other = node.expression.sql(dialect=write) if isinstance(node.args.get("expression"), exp.Expression) else ""
        if write == "postgres":
            if kind == "AddMonths":
                swap(node, f"CAST({arg} + ({other}) * INTERVAL '1 month' AS DATE)")
            elif kind == "MonthsBetween":
                age = f"AGE({arg}, {other})"
                swap(node, f"(EXTRACT(YEAR FROM {age}) * 12 + EXTRACT(MONTH FROM {age}) + EXTRACT(DAY FROM {age}) / 31.0)")
            elif kind == "Pad" and not isinstance(node.this, (exp.Cast, exp.Literal)):
                node.set("this", exp.cast(node.this.copy(), "text"))
            elif kind == "SubstringIndex":
                count, delim = node.args["count"], node.args["delimiter"].sql(dialect=write)
                neg = isinstance(count, exp.Neg)
                n = (count.this if neg else count).sql(dialect=write)
                part = f"STRING_TO_ARRAY({arg}, {delim})"
                swap(node, f"ARRAY_TO_STRING(({part})[GREATEST(CARDINALITY({part}) - {n} + 1, 1):], {delim})" if neg else f"ARRAY_TO_STRING(({part})[1:{n}], {delim})")
            elif kind == "Anonymous" and read == "sqlite" and node.name.lower() in ("date", "datetime") and len(node.expressions) == 2:
                mod = re.match(r"^([+-]?\d+)\s+(day|month|year|hour|minute)s?$", node.expressions[1].name or "")
                if mod:
                    ts = f"CAST({node.expressions[0].sql(dialect=write)} AS TIMESTAMP) + INTERVAL '{mod.group(1)} {mod.group(2)}'"
                    swap(node, f"CAST({ts} AS DATE)" if node.name.lower() == "date" else ts)
            elif kind == "Anonymous" and read == "sqlite" and node.name.lower() == "julianday" and len(node.expressions) == 1:
                swap(node, f"(EXTRACT(JULIAN FROM CAST({node.expressions[0].sql(dialect=write)} AS TIMESTAMP)) - 0.5)")
        elif write == "sqlite":
            if kind == "TsOrDsAdd":
                swap(node, f"DATE({arg}, ({other}) || ' {_unit(node)}')")
            elif kind == "TsOrDsDiff" and _unit(node) in ("day", "week"):
                swap(node, f"CAST((JULIANDAY(DATE({arg})) - JULIANDAY(DATE({other}))) / {7 if _unit(node) == 'week' else 1} AS INTEGER)")
            elif kind == "LastDay":
                swap(node, f"DATE({arg}, 'start of month', '+1 month', '-1 day')")
            elif kind == "AddMonths":
                swap(node, f"ADD_MONTHS({arg}, {other})")
    if write == "sqlite" and isinstance(tree, exp.Create) and tree.kind == "INDEX":
        for o in list(tree.find_all(exp.Ordered)):
            o.set("nulls_first", None)
            if not o.args.get("desc"):
                o.replace(o.this)
    return tree


def _unit(node):
    u = node.args.get("unit") if hasattr(node, "args") else None
    name = u.name if hasattr(u, "name") else str(u or "")
    return name.strip("'\"").lower() or "day"


def sqlite_dates(tree):
    """SQLite has no EXTRACT or DATE_TRUNC. Rewrite them into functions that InsightFlow
    registers on every SQLite dataset (IF_EXTRACT, DATE_TRUNC)."""
    for node in list(tree.find_all(exp.Extract)):
        unit = node.this.name if hasattr(node.this, "name") else str(node.this)
        node.replace(exp.Anonymous(this="IF_EXTRACT", expressions=[exp.Literal.string(unit.lower()), node.expression]))
    for cls in [getattr(exp, n) for n in ("TimestampTrunc", "DateTrunc", "DatetimeTrunc", "TimeTrunc") if hasattr(exp, n)]:
        for node in list(tree.find_all(cls)):
            node.replace(exp.Anonymous(this="DATE_TRUNC", expressions=[exp.Literal.string(_unit(node)), node.this]))


def translate_one(sql, read, write, strict):
    sql = pre_clean(sql, read)
    try:
        trees = sqlglot.parse(sql, read=read)
    except Exception:
        if strict:
            raise
        trees = sqlglot.parse(sql, read=read, error_level=ErrorLevel.IGNORE)
    out = []
    for t in trees:
        if t is None:
            continue
        t = fix_tree(t, read, write)
        out.append(t.sql(dialect=write, unsupported_level=ErrorLevel.IGNORE))
    return out


def handle(req):
    op = req.get("op")
    if op == "hello":
        return {"available": AVAILABLE, "version": VERSION}
    if not AVAILABLE:
        raise RuntimeError("sqlglot is not installed: " + IMPORT_ERROR)
    read, write = req.get("read") or None, req.get("write") or None
    if op == "transpile":
        return {"statements": translate_one(req.get("sql") or "", read, write, strict=True), "warnings": []}
    if op == "transpile_many":
        out, warnings, failed = [], [], 0
        for s in req.get("statements") or []:
            try:
                out.extend(translate_one(s, read, write, strict=False))
            except Exception as exc:
                failed += 1
                warnings.append(str(exc).split("\n")[0][:300])
        return {"statements": out, "warnings": warnings, "failed": failed}
    raise ValueError("unknown op " + str(op))


def answer(line):
    """One JSON request in, one JSON reply out."""
    req = json.loads(line)
    reply = {"id": req.get("id")}
    try:
        reply.update(handle(req))
        reply["ok"] = True
    except Exception as exc:
        reply["ok"] = False
        reply["error"] = str(exc)[:2000]
    return json.dumps(reply)
