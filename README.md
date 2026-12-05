# Leads Dashboard

A leads dashboard for an agency's staff, built on TanStack Start and Supabase. Every person, client, call and key in this repo is made up.

The first build is kept on the branch `v1` (tag `v1`), its screenshots on `v1-proof`.

## Work on it

Needs Node 24.2 or later, pnpm and Docker.

- `node scripts/check.ts` installs, then runs format, database types, types, lint, unit tests, build and browser tests against this checkout's own local Supabase stack, and deletes the stack when done.
- `node scripts/test-file.ts <file> <junit.xml>` runs one test file of either kind.
- `npm run dev` (`node scripts/serve.ts`) runs the app against a fresh local stack, with the fake call tracker and one agency, Demo Agency, connected to a made-up account on it. The fake sends its webhooks to the app, and the app reads its API every minute. It prints the app's and the fake's addresses, and a one-time sign-in link for a made-up staff member of Demo Agency. `node scripts/shoot.ts` and `node scripts/proof.ts` screenshot it and publish the screenshots to the `proof` branch.
- `npm run add-staff -- <email> [--agency <id>] [--app <url>]` makes a person staff of the agency (the only one, unless `--agency` names one) and prints their one-time sign-in link; nothing is emailed. It reads the stack from `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, and the app's address from `--app` or `APP_URL`. Signed-in staff add the rest on the Staff page.
- `node scripts/db-types.ts` rewrites `src/database.types.ts` after a change in `supabase/migrations`.
- `npm run fake` starts the fake call tracker with one made-up account (API key `demo-key`, webhook secret `demo-secret`; `--webhook <url>` sends its webhooks there). `npm run fake -- call --number <tracking number> --customer <number> [--missed] [--outbound]` and `npm run fake -- text ... --body <text>` add a call or a text to it.

## How it fits together

- `src/domain/` is plain TypeScript: what a Message is, and which version of one is shown. No I/O, no React, no clock.
- `src/server/call-tracker/` is the only code that talks to the call tracker, and it only reads. `src/server/intake/` stores every webhook and API answer in `deliveries` exactly as received, then derives Messages from it; the database refuses to change or delete a delivery.
- `src/routes/` and `src/ui/` are the screens. They reach data only through the server functions in `src/server/functions/`, which all go through the staff guard in `src/server/guard.ts`; only signing in and out, in `src/server/functions/session.ts`, are outside it. Every page but sign-in is under `src/routes/_staff.tsx`, which asks the guard who is signed in. A one-time link's token is spent only when its person presses Sign in, so a link preview can't use it up.
- A client's setup (`src/server/setup.ts`) is written only by the database function `change_client_setup`, which records every change it makes in `setup_changes` with who, when, before and after; the agency's Global recipients, who get every client's messages, only by `change_global_recipients`. No role, not even the secret key, may write `clients`, `number_setups`, `recipients`, `global_recipient_offs`, `domains`, `jobs_keys` or `setup_changes` another way. Its numbers are only what the call tracker lists. A client's jobs system key is kept in `jobs_keys`, which no staff member can read: the page only says whether one is set.
- Recipients are a record: the app sends nothing to anyone, no email and no text. Lint fails any code that imports a mail or text service, or calls a Supabase Auth method that emails or texts a person.
- Lint holds these boundaries; `tests/unit/lint.test.ts` shows each one.
