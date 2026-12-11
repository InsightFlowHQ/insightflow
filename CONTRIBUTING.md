# Working on InsightFlow

There is no build step. Start it with `npm start`, edit, and reload the page (restart after changing `server/`). Set `INSIGHTFLOW_DATA` to another folder to keep your own data out of it.

```
npm test              everything below, about a minute
npm run test:learn    loads every lesson and checks each model answer
npm run loadtest -- http://localhost:8790 file.csv
```

`npm test` starts its own servers with temporary folders.

## Where things are

```
start.js                asks where files go the first time, then starts server/
server/
  index.js              HTTP server and API
  config.js             checks Node.js, and finds the folder with your files
  engines.js            datasets, and one worker thread per open dataset (time limits, Stop)
  engine-worker.mjs     runs PGlite or SQLite inside that thread
  importer.js           SQL, CSV and JSON import
  sqlsplit.js           splits scripts into statements, cleans dumps, detects dialects
  translator.js         runs translate_worker.py (sqlglot) with Python compiled to WebAssembly
  learn.js              lessons and answer checking
  profile.js            Learn progress
public/                 the pages: app.html is the workspace, index.html the homepage, connect.html the setup page,
                        install.ps1 and install.sh the one-command setup
learn/                  lesson content: questions, practice data, model answers
tests/                  server tests
scripts/build-site.mjs  the public website (docs/WEBSITE.md)
```

Please add a test when you fix a bug, and keep changes small.

There are no accounts: anyone who can reach the server can open every dataset. So it only ever listens on `127.0.0.1`, refuses other host names and other websites, and the website may only ask `/api/ping`. Please keep it that way.
