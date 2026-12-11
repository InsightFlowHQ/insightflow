'use strict';
// What InsightFlow remembers about the person using it: their Learn progress, in profile.json in their folder.
const fs = require('node:fs');
const path = require('node:path');

function createProfile(dataDir) {
  const file = path.join(dataDir, 'profile.json');
  let data = null;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* first time */ }
  if (!data || typeof data !== 'object') {
    data = { learn: {} };
    try {   // earlier versions had accounts: keep everything solved in any of them
      for (const u of JSON.parse(fs.readFileSync(path.join(dataDir, 'auth', 'users.json'), 'utf8')).users)
        for (const [id, t] of Object.entries(u.learn || {})) {
          const had = data.learn[id] || { solved: [] };
          data.learn[id] = { ...had, ...t, solved: [...new Set([...had.solved, ...(t.solved || [])])].sort((a, b) => a - b) };
        }
    } catch (_) { /* there were none */ }
  }
  return {
    get: () => data,
    save(patch) { data = { ...data, ...patch }; fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2)); fs.renameSync(file + '.tmp', file); },
  };
}
module.exports = { createProfile };
