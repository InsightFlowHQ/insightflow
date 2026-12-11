# Security

**Found a problem?** Please [report it privately](https://github.com/InsightFlowHQ/insightflow/security/advisories/new), not in a public issue.

- InsightFlow listens on `127.0.0.1` only, so other computers cannot reach it.
- It refuses requests meant for other hostnames, or sent by other websites. The one exception is the InsightFlow website, which may ask whether it is running and nothing else.
- There is no password. Anyone who can use your computer account can open your data.
- SQL you import runs on your own database. Only import files you trust.
