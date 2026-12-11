<div align="center">

<a href="https://insightflowhq.github.io/"><img src=".github/assets/hero.gif" width="860" alt="InsightFlow redrawing a chart while a SQL query is typed"></a>

<h1>InsightFlow</h1>

**SQL and live charts, on your own computer.**

Drop in a file, write SQL the way you already know it,<br>
and watch the chart redraw while you type.

[![Tests](https://img.shields.io/github/actions/workflow/status/InsightFlowHQ/insightflow/test.yml?branch=main&style=for-the-badge&label=tests&labelColor=14161b)](https://github.com/InsightFlowHQ/insightflow/actions/workflows/test.yml)
[![Stars](https://img.shields.io/github/stars/InsightFlowHQ/insightflow?style=for-the-badge&color=ff6a2b&labelColor=14161b)](https://github.com/InsightFlowHQ/insightflow/stargazers)
[![Licence](https://img.shields.io/badge/licence-MIT-1baf7a?style=for-the-badge&labelColor=14161b)](LICENSE)

[**Website**](https://insightflowhq.github.io/) · [**Install**](#install) · [**Guide**](docs/GUIDE.md) · [**Report a bug**](https://github.com/InsightFlowHQ/insightflow/issues/new?template=bug.yml) · [**Suggest an idea**](https://github.com/InsightFlowHQ/insightflow/issues/new?template=idea.yml) · [**Contribute**](CONTRIBUTING.md)

<a href="https://buymeacoffee.com/haaardikkk"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-ffdd00?style=for-the-badge&logo=buymeacoffee&logoColor=black" height="42" alt="Buy me a coffee"></a>

</div>

## Install

**Windows**, in PowerShell:

```powershell
irm https://insightflowhq.github.io/install.ps1 | iex
```

**Mac or Linux**, in Terminal:

```sh
curl -fsSL https://insightflowhq.github.io/install.sh | sh
```

That is all. It asks where to save your files, then opens at http://localhost:8790/app. No account, no database to install, no administrator rights.

**Next time**, start it with this. It works without internet:

| Windows | Mac or Linux |
|---|---|
| `& "$HOME\.insightflow\start.cmd"` | `sh ~/.insightflow/start.sh` |

<details>
<summary><b>Update, remove, or run it from the code</b></summary>

- **Update:** run the install command again.
- **Remove:** delete the `.insightflow` folder in your user folder. Your own files stay where you put them.
- **Run the code** (needs [Node.js](https://nodejs.org) 24.12 or newer):

  ```
  git clone https://github.com/InsightFlowHQ/insightflow.git
  cd insightflow
  npm ci --ignore-scripts
  npm start
  ```

</details>

## From a file to an answer

| 📂 Drop it in | ⌨️ Ask it something | 📊 See the answer |
|---|---|---|
| SQL dumps, CSV, JSON or SQLite files. Each becomes a real database. | Write SQL. Suggestions come from your own tables and columns. | The chart follows your query. Pin the good ones to a dashboard. |

<div align="center">
<img src=".github/assets/live-charts.gif" width="860" alt="Typing a query, changing the chart type and pinning it to a dashboard">
<p><sub>The real app, with the sample shop data it comes with.</sub></p>
</div>

## Write the SQL you know

Learned on SQL Server? Type `TOP 5`. InsightFlow translates it and shows you what actually ran.

<div align="center">
<img src=".github/assets/translate.gif" width="860" alt="A SQL Server query being translated to PostgreSQL">
</div>

Works with PostgreSQL, MySQL, MariaDB, SQL Server, Azure SQL, SQLite, Oracle, Snowflake, BigQuery, Redshift, DuckDB and Databricks SQL.

## New to SQL? Learn it here

12 lessons and 258 questions, each with practice data you cannot break. Most answers are checked the moment you run them.

<div align="center">
<img src=".github/assets/learn.gif" width="860" alt="A practice question being answered and marked correct">
</div>

## And the rest

- **24 chart types:** lines, bars, donuts, treemaps, heatmaps, Sankey, pivot tables and more
- **Dashboards:** pin your charts, refresh them together, save them as PDF or PNG
- **Exports:** Excel, CSV, JSON, SQL, Markdown or HTML
- **Safe mode:** every change is undone, so you can try that `DELETE`
- **Stop:** cancels a slow query
- **Backups:** a copy of your data every night it is running, the last 3 kept

The [guide](docs/GUIDE.md) covers everything, with shortcuts and tested limits.

## Your data stays yours

InsightFlow runs on your computer and only your computer can reach it. Your files are never uploaded, and it works offline. More in [SECURITY.md](SECURITY.md).

## Help it grow

- 🐛 **Something broke?** [Report a bug](https://github.com/InsightFlowHQ/insightflow/issues/new?template=bug.yml)
- 💡 **Have an idea?** [Suggest it](https://github.com/InsightFlowHQ/insightflow/issues/new?template=idea.yml)
- 💬 **Have a question?** [Ask in Discussions](https://github.com/InsightFlowHQ/insightflow/discussions)
- 🛠️ **Want to code?** Start with [CONTRIBUTING.md](CONTRIBUTING.md)
- ⭐ **Short on time?** A star helps other people find it

## Support it

InsightFlow is free and open source. If it saved you an afternoon, a small coffee keeps it going.

<div align="center">
<a href="https://buymeacoffee.com/haaardikkk"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-ffdd00?style=for-the-badge&logo=buymeacoffee&logoColor=black" height="48" alt="Buy me a coffee"></a>
</div>

## People

<a href="https://github.com/haaardikkk"><img src="https://github.com/haaardikkk.png?size=96" width="64" height="64" alt="haaardikkk"></a> <a href="https://github.com/claude"><img src="https://github.com/claude.png?size=96" width="64" height="64" alt="claude"></a>

[@haaardikkk](https://github.com/haaardikkk) · [@claude](https://github.com/claude) · and maybe you next

<div align="center">
<a href="https://insightflowhq.github.io/"><img src="public/brand/social.png" width="860" alt="InsightFlow: SQL and live charts, on your computer"></a>
<p><sub>MIT licence. SQL translation by <a href="https://github.com/tobymao/sqlglot">sqlglot</a>.</sub></p>
</div>
