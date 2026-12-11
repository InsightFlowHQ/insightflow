// Load test: big import, big queries, live preview and memory, on both engines.
// Usage: node tests/load.mjs <baseUrl> <csvFile> [serverPid]
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const [base = 'http://localhost:8791', csv, pid] = process.argv.slice(2);
const origin = base;
async function call(path, { method = 'POST', json, body, headers = {} } = {}) {
  const r = await fetch(base + path, { method, headers: { Origin: origin, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: json ? JSON.stringify(json) : body });
  const text = await r.text();
  try { return { status: r.status, data: JSON.parse(text), bytes: text.length }; } catch { return { status: r.status, data: text, bytes: text.length }; }
}
const mem = () => { if (!pid) return '?'; try { return execSync(`powershell -NoProfile -Command "[int]((Get-Process -Id ${pid}).WorkingSet64/1MB)"`).toString().trim() + ' MB'; } catch { return '?'; } };
const time = async (label, fn) => { const t0 = performance.now(); const r = await fn(); console.log(`  ${label}: ${((performance.now() - t0) / 1000).toFixed(1)}s`); return r; };

console.log('memory idle:', mem());
const data = fs.readFileSync(csv);
console.log(`file: ${(data.length / 1048576).toFixed(1)} MB`);

const ids = [];
for (const engine of ['postgres', 'sqlite']) {
  console.log(`\n== ${engine}`);
  const { data: d } = await call('/api/datasets', { json: { name: 'big ' + engine, engine } });
  const id = d.dataset.id; ids.push(id);
  const imp = await time('import', () => call(`/api/datasets/${id}/import`, { body: data, headers: { 'X-File-Name': 'big_sales.csv' } }));
  console.log('   ', imp.status, imp.data.rows ? `${imp.data.rows} rows` : JSON.stringify(imp.data).slice(0, 200), '| memory:', mem());
  const agg = await time('group-by over all rows', () => call(`/api/datasets/${id}/query`, { json: { sql: 'select region, category, count(*), sum(quantity*unit_price) from big_sales group by 1,2 order by 4 desc' } }));
  console.log('   ', agg.data.error ? agg.data.error.message : `${agg.data.results[0].rowCount} groups`);
  const big = await time('100,000-row result', () => call(`/api/datasets/${id}/query`, { json: { sql: 'select * from big_sales order by order_id', maxRows: 100000 } }));
  console.log('   ', big.data.error ? big.data.error.message : `${big.data.results[0].rows.length} rows, ${(big.bytes / 1048576).toFixed(1)} MB response`, '| memory:', mem());
  const prev = await time('live preview, 50,000 rows', () => call(`/api/datasets/${id}/preview`, { json: { sql: 'select * from big_sales', maxRows: 50000 } }));
  console.log('   ', prev.data.error ? prev.data.error.message : `${prev.data.result.rows.length} rows`);
}
console.log('\n== 4 datasets open at once (sample data)');
for (let i = 0; i < 3; i++) { const { data: d } = await call('/api/datasets', { json: { name: 'sample ' + i, engine: 'postgres', sample: true } }); ids.push(d.dataset.id); }
await Promise.all(ids.slice(-4).map((id) => call(`/api/datasets/${id}/query`, { json: { sql: 'select 1' } })));
console.log('  memory with 4 engines open:', mem());
