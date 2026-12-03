# Leads Dashboard

Every lead of every client in one place, for the agency's staff: who reached out, whether they were reached, and what came of it.

- `npm run dev` starts the app on port 3000 and the fake call tracker on port 4010 together. The app takes each webhook the fake sends and reads its API every few minutes; the Deliveries page lists what has come in. The app's settings are listed at the top of `src/server/app.ts`.
- The database is Postgres run in-process by PGlite, in `.data/` (or in memory with `DATA_DIR=memory`). Its tables are in `src/server/db/schema.ts`; after changing them, `npm run db:generate` writes the migration into `drizzle/`.
- `node check.mjs` is the one check: install, format, types, lint, unit tests, build and browser tests, stopping at the first failure. CI runs the same command.
- `npm run proof -- <label> <png files...>` publishes screenshots for a PR.
- `npm run fake` starts a fake call tracker on port 4010 that makes up companies, numbers, calls, texts and recordings. Its settings and its switches for breaking one part at a time are listed at the top of `fake/call-tracker/main.ts`.
