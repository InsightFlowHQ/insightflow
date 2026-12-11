# The InsightFlow guide

## What it does

**Datasets**
- Each dataset is its own database, using one of two engines:
  - embedded **PostgreSQL 18** (PGlite)
  - **SQLite**
- Create, rename and delete datasets, and download them as a `.sql` dump or a `.sqlite` file.
- Deleted datasets go to `.trash` for 30 days.

**Import**
- Drop files anywhere on the window, or use **Import data**.
- Supported files:
  - `.sql` scripts and dumps from PostgreSQL (including `COPY … FROM stdin`), MySQL/MariaDB, SQL Server/Azure SQL, SQLite and Oracle
  - `.csv`, `.tsv`, `.json` and `.ndjson`, which become tables with detected column types
  - `.sqlite` and `.db` files, which open as a new dataset
- Each import gives a report of what ran and what failed.

**Explorer**
- Tables and views with row counts.
- Click a table to see its columns, types and primary/foreign keys.
- The ▶ button previews the first 100 rows.
- Click a column to insert its name into the query.

**SQL languages**
- Supported: PostgreSQL, MySQL, MariaDB, SQL Server, Azure SQL, SQLite, Oracle, Snowflake, BigQuery, Redshift, DuckDB and Databricks/Spark.
- The selected language drives:
  - highlighting
  - keyword capitalisation as you type
  - suggestions: the language's keywords and functions, plus your tables and columns
  - formatting
- Queries in a language other than the dataset's engine are translated with sqlglot before they run.
- The **Translated SQL** tab shows the SQL that actually ran.

**Editor**
- Query tabs, with each tab's text saved.
- Query history.
- Find and go to line.
- Comment toggling.
- **Safe mode**, which rolls back every change.
- **Stop** cancels a running query.

**Results**
- A sortable, searchable, paged grid.
- Export to CSV, JSON, JSON Lines, Excel, SQL INSERT statements, Markdown or HTML, or copy to the clipboard.
- Big results are exported in full, straight from the database.

**Visualize Data** opens charts side by side with the editor. With **Live** on, the chart re-runs the SELECT under the cursor as you type. It runs in a read-only transaction and is capped by row count.
- Chart types:
  - Compare: column, bar, stacked, 100% stacked
  - Trend: line, area, stacked area
  - Part of whole: pie, donut, treemap, sunburst, funnel, waterfall
  - Relationship: scatter, bubble, heatmap
  - Distribution: histogram, box plot
  - Other: radar, gauge, KPI cards, calendar heatmap, Sankey, pivot table
- A chart type is suggested from your columns.
- Chart settings include the fields to plot, aggregation, date grouping, sorting, top N, labels, legend, number format and title.
- Downloads: PNG, high-resolution PNG, JPEG, SVG, PDF, interactive HTML, and the chart's data as CSV or JSON.

**Sessions**
- Tabs, queries, the latest results, charts and layout are saved in your browser and restored when you come back.
- Saves happen automatically every 5 minutes (you can change this in Settings), when you close the tab, and whenever you press **Save** or Ctrl+S.
- The session lives in the browser's local storage, because cookies only hold about 4 KB. A small `insightflow_session` cookie records when it was last saved.

**First-time tour**
- On first open, a guided tour shows each part of the app. The **?** button replays it.

**Dashboard**
- Pin charts to a per-dataset dashboard, refresh it, and download it as PDF or PNG.

## Learn (for students)

`/learn` has 12 SQL lessons with 258 questions, from SELECT basics to window functions, transactions, triggers and JSON. Each lesson has its own practice database: a fresh copy is made the first time you open it.

- **Instant checking**: an answer is compared with the model solution's result (same columns and rows; order matters only when the solution sorts). 187 questions are checked automatically; the other 71 (EXPLAIN plans, live statistics, explanation answers) say "compare with the solution".
- **Practice mode**: everything runs inside a transaction that is rolled back, so the practice data never changes. Earlier steps of a lesson are replayed first (question 12 sees the table question 11 created), `BEGIN`/`COMMIT`/`ROLLBACK` become savepoints, sequences are put back, and questions whose point is an error count as solved when the student gets that error.
- **Content**: `learn/NN-topic/` holds `exercises.md` (questions, `(hint: …)`), `setup.sql` (practice data) and `solutions.sql` (`-- N` before each answer). After editing, run `npm run test:learn`: it loads every lesson and checks every model answer passes its own check.

## Shortcuts

| Keys | Action |
|---|---|
| Ctrl+Enter | Run the statement under the cursor (or the selection) |
| Ctrl+S | Save the session |
| Ctrl+Shift+Enter, F5 | Run everything |
| Shift+Alt+F | Format |
| Ctrl+Space | Suggestions |
| Ctrl+/ | Comment lines |
| Alt+N | New tab |
| Alt+V | Visualize Data |
| Alt+B | Show or hide the sidebar |

## Good to know

- SQL is translated by [sqlglot](https://github.com/tobymao/sqlglot), which covers almost everything people write. A few dialect-only features have no equal elsewhere, such as DuckDB's `SELECT * EXCLUDE`, and PostgreSQL's `age()` on a SQLite dataset.
- Your files are in the folder you chose. Copy it to back up or move everything; `npm run folder` (or `start.cmd --choose-folder`) points InsightFlow at another one. Avoid folders that sync to a cloud: syncing a database while it is open can damage it.
- While InsightFlow runs, a copy of your datasets is made every night in `backups` inside that folder, and the last 3 are kept.
- There is no password, because only your computer can reach it. Anyone using your computer account can open your data.
- The port is 8790. To change it, set `PORT`; Test connection on the website expects 8790.

## Tested limits

Measured on a laptop with a 58 MB, 700,000-row CSV (`npm run loadtest -- http://localhost:8791 file.csv`):

| | PostgreSQL | SQLite |
|---|---|---|
| Import | 16 s, about 450 MB peak memory | 6 s |
| Group-by over all rows | 0.4-0.9 s | 0.8 s |
| 200,000-row result | 10.7 s (18 MB response) | 2.3 s |

Imports stream in batches, engines close after 5 idle minutes or when memory passes `MEMORY_LIMIT_MB`, and the limits were set from these numbers (300 MB files, 100,000 rows on screen).
