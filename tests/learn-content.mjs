// Checks every Learn question: its practice database loads, and its model answer passes its own check.
// Usage: node tests/learn-content.mjs   (starts its own temporary server)
import { startServer } from './helpers.mjs';

// With a dialect (node tests/learn-content.mjs tsql) each model answer is translated to it first, then run in it.
const dialect = process.argv[2] || 'postgres';
const srv = await startServer();
const c = srv.client();
const { data } = await c.call('/api/learn');
let total = 0, passed = 0, eye = 0; const problems = [];
for (const t of data.tracks) {
  const t0 = Date.now();
  const tr = await c.call(`/api/learn/${t.id}`);
  if (tr.status !== 200) { problems.push(`${t.id}: could not open (${JSON.stringify(tr.data).slice(0, 120)})`); continue; }
  let ok = 0, byEye = 0;
  for (const q of tr.data.questions) {
    total++;
    const sol = await c.call(`/api/learn/${t.id}/solution/${q.n}?dialect=${dialect}`);
    if (sol.status !== 200) { problems.push(`${t.id} #${q.n}: no solution`); continue; }
    const r = await c.call(`/api/learn/${t.id}/run`, { json: { n: q.n, sql: sol.data.text, dialect: sol.data.translated ? dialect : 'postgres' } });
    const ch = r.data.check;
    if (r.status !== 200) { problems.push(`${t.id} #${q.n}: server said ${r.status}: ${JSON.stringify(r.data).slice(0, 150)}`); continue; }
    if (ch && ch.ok) { ok++; continue; }
    if (r.data.error && sol.data.checkable) problems.push(`${t.id} #${q.n}: solution errors: ${r.data.error.message.slice(0, 100)}`);
    else if (ch && ch.checkable === false) { byEye++; }
    else if (ch && ch.ok) ok++;
    else problems.push(`${t.id} #${q.n}: ${ch ? ch.reason || ch.why : 'no check'}`);
  }
  passed += ok; eye += byEye;
  console.log(`${t.id.padEnd(30)} ${String(ok).padStart(3)} auto-checked ok, ${String(byEye).padStart(2)} compare-by-eye, of ${tr.data.questions.length}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
console.log(`\n${passed} auto-checked, ${eye} by eye, ${problems.length} problem(s), ${total} questions`);
for (const p of problems) console.log('  - ' + p);
const warn = srv.log().split('\n').filter((l) => /\[learn\]/.test(l));
if (warn.length) console.log('\nsetup warnings:\n' + warn.join('\n'));
await srv.stop();
