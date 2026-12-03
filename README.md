# Leads Dashboard

Every lead of every client in one place, for the agency's staff: who reached out, whether they were reached, and what came of it.

- `npm run dev` starts the app.
- `node check.mjs` is the one check: install, format, types, lint, unit tests, build and browser tests, stopping at the first failure. CI runs the same command.
- `npm run proof -- <label> <png files...>` publishes screenshots for a PR.
- `npm run fake` starts a fake call tracker on port 4010 that makes up companies, numbers, calls, texts and recordings. Its settings and its switches for breaking one part at a time are listed at the top of `fake/call-tracker/main.ts`.
