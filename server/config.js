'use strict';
// Checks the Node version, loads .env and works out where everybody's files are. Loaded first.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 24 || (major === 24 && minor < 12)) {
  console.error(`\n  InsightFlow needs Node.js 24.12 or newer, and this is ${process.versions.node}.\n  Get the current version from https://nodejs.org and start InsightFlow again.\n`);
  process.exit(1);
}
// An optional .env file next to package.json. Real environment variables win over it.
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch (_) { /* there is none, which is fine */ }

const ROOT = path.join(__dirname, '..');
const HOME = process.env.INSIGHTFLOW_HOME || path.join(os.homedir(), '.insightflow');   // where the installer puts the program
const CONFIG = path.join(HOME, 'config.json');

/** The folder with the user's files, or null if they haven't been asked yet (start.js asks). */
function dataFolder() {
  if (process.env.INSIGHTFLOW_DATA) return path.resolve(process.env.INSIGHTFLOW_DATA);
  try { const d = JSON.parse(fs.readFileSync(CONFIG, 'utf8')).dataFolder; if (typeof d === 'string' && d) return d; } catch (_) { /* not set up yet */ }
  const old = path.join(ROOT, 'data');   // earlier versions kept everything here
  return fs.existsSync(path.join(old, 'datasets')) ? old : null;
}
function saveDataFolder(dir) {
  fs.mkdirSync(HOME, { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify({ dataFolder: dir }, null, 2) + '\n');
}
const DEFAULT_FOLDER = path.join(os.homedir(), 'InsightFlow');
const DATA_DIR = () => dataFolder() || DEFAULT_FOLDER;

module.exports = { ROOT, HOME, DEFAULT_FOLDER, DATA_DIR, dataFolder, saveDataFolder };
