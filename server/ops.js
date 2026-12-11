'use strict';
// Running InsightFlow in production: error logs, nightly backups and housekeeping.
//   logs/errors-YYYY-MM-DD.log   one JSON line per error (server and browser), kept 30 days
//   backups/YYYY-MM-DD/          copies of your datasets, newest BACKUP_KEEP kept (default 3)
//   .trash                         emptied after 30 days
// Run a backup by hand with: npm run backup
const fs = require('node:fs');
const path = require('node:path');

const DAY = 86400000;

function createOps(dataDir) {
  const logs = path.join(dataDir, 'logs');
  const backups = path.join(dataDir, 'backups');

  function logError(where, err, extra = {}) {
    try {
      fs.mkdirSync(logs, { recursive: true });
      const line = JSON.stringify({ at: new Date().toISOString(), where, message: String(err && err.message || err).slice(0, 2000),
        stack: err && err.stack ? String(err.stack).split('\n').slice(0, 8).join('\n') : undefined, ...extra });
      fs.appendFileSync(path.join(logs, `errors-${new Date().toISOString().slice(0, 10)}.log`), line + '\n');
    } catch (_) { /* logging must never crash the server */ }
  }

  function removeOlderThan(dir, ms, match = () => true) {
    let n = 0;
    try {
      for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (!match(name)) continue;
        const st = fs.statSync(p);
        if (Date.now() - st.mtimeMs > ms) { fs.rmSync(p, { recursive: true, force: true }); n++; }
      }
    } catch (_) {}
    return n;
  }

  // practice databases from Learn can always be made again, so they aren't worth the space
  function isPractice(dir) { try { return !!JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).learn; } catch { return false; } }
  function backup({ keep = Number(process.env.BACKUP_KEEP || 3) } = {}) {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const dest = path.join(backups, stamp);
    fs.mkdirSync(dest, { recursive: true });
    for (const part of ['datasets', 'profile.json']) {
      const src = path.join(dataDir, part);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(dest, part), { recursive: true, filter: (s) => !/\.tmp$/.test(s) && !isPractice(s) });
    }
    fs.writeFileSync(path.join(dest, 'BACKUP.txt'), `InsightFlow backup ${new Date().toISOString()}\nRestore: stop the server, copy these folders back into the data folder, start it again.\n`);
    // keep the newest N
    const all = fs.readdirSync(backups).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(backups, old), { recursive: true, force: true });
    return dest;
  }

  function housekeeping() {
    removeOlderThan(logs, 30 * DAY, (n) => /^errors-.*\.log$/.test(n));
    removeOlderThan(path.join(dataDir, '.trash'), 30 * DAY);
  }

  /** Nightly backup at BACKUP_HOUR (server time, default 3 am) plus housekeeping. BACKUP_HOUR=off disables it. */
  function schedule() {
    housekeeping();
    if (String(process.env.BACKUP_HOUR).toLowerCase() === 'off') return;
    const hour = Number(process.env.BACKUP_HOUR ?? 3);
    const next = () => { const d = new Date(); d.setHours(hour, 0, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1); return d - new Date(); };
    const run = () => {
      try { const p = backup(); console.log(`  [backup] saved ${p}`); } catch (e) { logError('backup', e); console.error('  [backup] failed:', e.message); }
      housekeeping();
      setTimeout(run, next()).unref();
    };
    setTimeout(run, next()).unref();
  }

  return { logError, backup, housekeeping, schedule };
}

module.exports = { createOps };

// npm run backup
if (require.main === module) {
  const dataDir = require('./config').DATA_DIR();
  const p = createOps(dataDir).backup();
  console.log('Backup saved to', p);
}
