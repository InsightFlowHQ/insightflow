'use strict';
// Starts InsightFlow. The first time, it asks where to keep the files.
//   node start.js                   start, and open it in the browser
//   node start.js --choose-folder   ask for the folder again
//   node start.js --setup           used by the installer: asks for the folder, and leaves the browser alone
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline/promises');
const { HOME, DEFAULT_FOLDER, dataFolder, saveDataFolder } = require('./server/config');

const args = process.argv.slice(2);

/** Turns what somebody typed into a folder that can be written to, or throws a message they can act on. */
function useFolder(typed, fallback) {
  let dir = typed.trim().replace(/^["']|["']$/g, '').trim();
  if (!dir) dir = fallback;
  if (/^~(?=$|[\\/])/.test(dir)) dir = os.homedir() + dir.slice(1);
  if (process.platform === 'win32' && /^[a-z]:$/i.test(dir)) dir += '\\';
  dir = path.resolve(os.homedir(), dir);
  const rel = path.relative(path.resolve(HOME), dir);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('That is where the program lives, and updating it would delete your files.');
  if (fs.existsSync(dir)) {
    if (!fs.statSync(dir).isDirectory()) throw new Error('That is a file, not a folder.');
    // a folder with other things in it: keep InsightFlow's files together in their own folder inside
    const inside = fs.readdirSync(dir);
    if (inside.length && !inside.includes('datasets')) dir = path.join(dir, 'InsightFlow');
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.insightflow-check'); fs.writeFileSync(probe, ''); fs.unlinkSync(probe);
  } catch (e) { throw new Error(`Files can't be saved there (${e.code || e.message}).`); }
  return dir;
}

async function ask(fallback) {
  if (!process.stdin.isTTY) return useFolder('', fallback);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => process.exit(130));
  console.log('\n  Where should InsightFlow save your files?\n  Type a folder, or just press Enter to use the one in [brackets].\n');
  for (;;) {
    const typed = await rl.question(`  [${fallback}] `);
    try { const dir = useFolder(typed, fallback); rl.close(); return dir; } catch (e) { console.log(`  ${e.message} Try another one.`); }
  }
}

(async () => {
  let dir = dataFolder();
  const fixed = !!process.env.INSIGHTFLOW_DATA;
  // never quietly start empty because a USB drive is unplugged or a folder was moved
  if (dir && !fixed && !fs.existsSync(dir)) {
    console.log(`\n  Your files were in ${dir}, but that folder isn't there now.\n  If it is on another drive, connect it and start InsightFlow again (Ctrl+C to stop).`);
    if (!process.stdin.isTTY) process.exit(1);
    dir = await ask(dir); saveDataFolder(dir);
  } else if (!fixed && (!dir || args.includes('--setup') || args.includes('--choose-folder'))) {
    dir = await ask(dir || DEFAULT_FOLDER); saveDataFolder(dir);
  }
  process.env.INSIGHTFLOW_DATA = dir;
  if (args.includes('--setup')) process.env.NO_BROWSER = '1';
  require('./server/index.js');
})();
