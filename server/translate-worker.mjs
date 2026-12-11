// Runs translate_worker.py (sqlglot) in a worker thread, on Python compiled to WebAssembly, so nobody has to install Python.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { loadPyodide } from 'pyodide';

const here = path.dirname(fileURLToPath(import.meta.url));
const py = await loadPyodide();
const wheel = fs.readdirSync(path.join(here, 'vendor')).find((f) => /^sqlglot-.*\.whl$/.test(f));
py.unpackArchive(new Uint8Array(fs.readFileSync(path.join(here, 'vendor', wheel))), 'whl');
py.FS.writeFile('translate_worker.py', fs.readFileSync(path.join(here, 'translate_worker.py')));
const answer = py.runPython('import sys; sys.path.insert(0, "."); import translate_worker; translate_worker.answer');
parentPort.on('message', (line) => parentPort.postMessage(answer(line)));
