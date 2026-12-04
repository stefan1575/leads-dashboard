# Leads Dashboard

Every lead of every client in one place, for the agency's staff: who reached out, whether they were reached, and what came of it.

- `npm run dev` starts the app on port 3000 and the fake call tracker on port 4010 together. The app takes each webhook the fake sends and reads its API every few minutes; the Deliveries page lists what has come in. The app's settings are listed at the top of `src/server/app.ts`.
- Only staff get in, with one-time sign-in links: no passwords, no email. `npm run add-staff -- <email>` makes the first staff member and prints their link (run it while the app is stopped: it opens the same database; `APP_URL` sets the link's address, default http://localhost:3000). After that, staff add staff on the Staff page. Every page and server function goes through one guard, in `src/start.ts`; only the sign-in page and the webhook are outside it.
- The database is Postgres run in-process by PGlite, in `.data/` (or in memory with `DATA_DIR=memory`). Its tables are in `src/server/db/schema.ts`; after changing them, `npm run db:generate` writes the migration into `drizzle/`.
- The browser tests run the app on a fresh database in a temporary folder, not in memory, so `npm run add-staff` can make their first staff members before the app starts (`tools/e2e-app.mjs`).
- `node check.mjs` is the one check: install, format, types, lint, unit tests, build and browser tests, stopping at the first failure. CI runs the same command.
- `npm run proof -- <label> <png files...>` publishes screenshots for a PR.
- `npm run fake` starts a fake call tracker on port 4010 that makes up companies, numbers, calls, texts and recordings. Its settings and its switches for breaking one part at a time are listed at the top of `fake/call-tracker/main.ts`.
- A client's setup (its business details, and where each of its numbers is shown and what it rings) is written only by `writeSetup` in `src/server/setup/write.ts`, which records every change in the client's History; lint fails any other code that writes those tables, and the database refuses to rewrite the History. Its numbers are the call tracker's newest list and are never typed in.
