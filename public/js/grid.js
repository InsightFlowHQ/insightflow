// Result grid (sortable, searchable, paged) and result exporters.
(function () {
  const { esc, fmtNum } = U;
  const PAGE = 200;

  function cellHtml(v, col) {
    if (v === null || v === undefined) return '<td class="null">NULL</td>';
    if (typeof v === 'boolean') return `<td class="bool">${v}</td>`;
    if (typeof v === 'object') { const s = JSON.stringify(v); return `<td title="${esc(s.slice(0, 2000))}">${esc(s.slice(0, 300))}</td>`; }
    if (col.cat === 'number') return `<td class="num">${esc(v)}</td>`;
    const s = String(v);
    return `<td${s.length > 60 ? ` title="${esc(s.slice(0, 2000))}"` : ''}>${esc(s.slice(0, 500))}</td>`;
  }

  // view state per rendered result
  class Grid {
    constructor(el, result, { onInfo } = {}) {
      this.el = el; this.r = result; this.page = 0; this.sort = null; this.filter = ''; this.onInfo = onInfo;
      this.view = result.rows.map((_, i) => i);
      el.innerHTML = '<table class="grid"><thead></thead><tbody></tbody></table>';
      this.table = el.firstChild;
      this.table.addEventListener('click', (e) => this.click(e));
      this.table.addEventListener('dblclick', (e) => this.dbl(e));
      this.renderHead(); this.renderBody();
    }
    renderHead() {
      const cols = this.r.columns;
      this.table.tHead.innerHTML = '<tr><th class="rn">#</th>' + cols.map((c, i) =>
        `<th data-c="${i}" title="Click to sort">${esc(c.name)}${this.sort && this.sort.c === i ? `<span class="sort">${this.sort.dir > 0 ? '▲' : '▼'}</span>` : ''}<span class="ty">${esc(c.type)}</span></th>`).join('') + '</tr>';
    }
    renderBody() {
      const { rows, columns } = this.r;
      const from = this.page * PAGE, to = Math.min(this.view.length, from + PAGE);
      let html = '';
      for (let k = from; k < to; k++) {
        const ri = this.view[k], row = rows[ri];
        html += `<tr><td class="rn">${ri + 1}</td>` + row.map((v, j) => cellHtml(v, columns[j])).join('') + '</tr>';
      }
      this.table.tBodies[0].innerHTML = html;
      this.onInfo && this.onInfo(this);
    }
    pages() { return Math.max(1, Math.ceil(this.view.length / PAGE)); }
    go(p) { this.page = Math.max(0, Math.min(this.pages() - 1, p)); this.renderBody(); this.el.scrollTop = 0; }
    setFilter(q) {
      this.filter = q.trim().toLowerCase();
      const rows = this.r.rows;
      this.view = rows.map((_, i) => i).filter((i) => !this.filter || rows[i].some((v) => v !== null && String(typeof v === 'object' ? JSON.stringify(v) : v).toLowerCase().includes(this.filter)));
      this.applySort(); this.page = 0; this.renderBody();
    }
    applySort() {
      if (!this.sort) return;
      const { c, dir } = this.sort, rows = this.r.rows, num = this.r.columns[c].cat === 'number';
      this.view.sort((a, b) => {
        const x = rows[a][c], y = rows[b][c];
        if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
        return (num ? Number(x) - Number(y) : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
      });
    }
    click(e) {
      const th = e.target.closest('th[data-c]');
      if (th) {
        const c = Number(th.dataset.c);
        this.sort = this.sort && this.sort.c === c ? (this.sort.dir > 0 ? { c, dir: -1 } : null) : { c, dir: 1 };
        if (!this.sort) this.view.sort((a, b) => a - b);
        this.applySort(); this.renderHead(); this.renderBody(); return;
      }
      const td = e.target.closest('td');
      if (td && !td.classList.contains('rn')) {
        this.table.querySelectorAll('td.sel').forEach((x) => x.classList.remove('sel'));
        td.classList.add('sel'); this.selected = td;
      }
    }
    dbl(e) {
      const td = e.target.closest('td'); if (!td || td.classList.contains('rn')) return;
      const tr = td.parentElement, ri = Number(tr.firstChild.textContent) - 1, ci = [...tr.children].indexOf(td) - 1;
      const v = this.r.rows[ri][ci];
      const text = v === null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v);
      U.modal(`${this.r.columns[ci].name} · row ${ri + 1}`, `<pre style="white-space:pre-wrap;background:var(--card2);padding:12px;border-radius:6px;max-height:60vh;overflow:auto">${esc(text)}</pre><div class="actions"><button class="btn" id="cpv">Copy</button></div>`);
      document.getElementById('cpv').onclick = () => U.copyText(text, 'Copied');
    }
    selectedText() {
      const td = this.selected; if (!td || !td.isConnected) return null;
      const tr = td.parentElement, ri = Number(tr.firstChild.textContent) - 1, ci = [...tr.children].indexOf(td) - 1;
      const v = this.r.rows[ri][ci]; return v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    visibleRows() { return this.view.map((i) => this.r.rows[i]); }
  }

  // ---------------- exporters ----------------
  const csvCell = (v) => { if (v === null || v === undefined) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const toObjects = (cols, rows) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c.name, jsonValue(r[i], c)])));
  function jsonValue(v, c) {
    if (v === null || v === undefined) return null;
    if (c.cat === 'number' && typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) && Math.abs(Number(v)) < 9007199254740991 && !/^-?0\d/.test(v)) return Number(v);
    return v;
  }
  const Export = {
    csv: (cols, rows, sep = ',') => '﻿' + [cols.map((c) => csvCell(c.name)).join(sep), ...rows.map((r) => r.map(csvCell).join(sep))].join('\r\n'),
    tsv: (cols, rows) => [cols.map((c) => c.name).join('\t'), ...rows.map((r) => r.map((v) => (v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/[\t\n]/g, ' ')).join('\t'))].join('\n'),
    json: (cols, rows) => JSON.stringify(toObjects(cols, rows), null, 2),
    ndjson: (cols, rows) => toObjects(cols, rows).map((o) => JSON.stringify(o)).join('\n') + '\n',
    sql: (cols, rows, table = 'query_result', quote = (n) => '"' + n.replace(/"/g, '""') + '"') => {
      const head = `INSERT INTO ${quote(table)} (${cols.map((c) => quote(c.name)).join(', ')}) VALUES\n`;
      const lit = (v, c) => v === null || v === undefined ? 'NULL' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : (c.cat === 'number' && isFinite(Number(v))) ? String(v) : "'" + (typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''") + "'";
      let out = '';
      for (let i = 0; i < rows.length; i += 500) out += head + rows.slice(i, i + 500).map((r) => '  (' + r.map((v, j) => lit(v, cols[j])).join(', ') + ')').join(',\n') + ';\n\n';
      return out || '-- no rows\n';
    },
    md: (cols, rows) => {
      const cell = (v) => (v === null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/\|/g, '\\|').replace(/\n/g, ' ');
      return `| ${cols.map((c) => cell(c.name)).join(' | ')} |\n| ${cols.map((c) => (c.cat === 'number' ? '---:' : '---')).join(' | ')} |\n` + rows.map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n') + '\n';
    },
    html: (cols, rows, title = 'Query result') => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Segoe UI,system-ui,sans-serif;margin:24px;color:#2b3138}table{border-collapse:collapse;font-size:13px}th,td{border:1px solid #dde2e7;padding:5px 10px;text-align:left}th{background:#f7f8fa}td.n{text-align:right}</style></head><body><h2>${esc(title)}</h2><table><thead><tr>${cols.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, j) => `<td${cols[j].cat === 'number' ? ' class="n"' : ''}>${v === null ? '' : esc(typeof v === 'object' ? JSON.stringify(v) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`,
    xlsx: (cols, rows, sheet) => window.writeXlsx(cols, rows, sheet),
  };

  window.Grid = Grid; window.Export = Export; window.jsonValue = jsonValue; Grid.PAGE = PAGE;
})();
