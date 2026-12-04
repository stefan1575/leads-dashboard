# Leads Dashboard

A leads dashboard for an agency's staff, built on TanStack Start and Supabase. Every person, client, call and key in this repo is made up.

The first build is kept on the branch `v1` (tag `v1`), its screenshots on `v1-proof`.

## Work on it

Needs Node 24.2 or later, pnpm and Docker.

- `node scripts/check.ts` installs, then runs format, database types, types, lint, unit tests, build and browser tests against this checkout's own local Supabase stack, and deletes the stack when done.
- `node scripts/test-file.ts <file> <junit.xml>` runs one test file of either kind.
- `node scripts/serve.ts` runs the app against a fresh local stack. `node scripts/shoot.ts` and `node scripts/proof.ts` screenshot it and publish the screenshots to the `proof` branch.
- `node scripts/db-types.ts` rewrites `src/database.types.ts` after a change in `supabase/migrations`.
- `npm run fake` starts the fake call tracker with one made-up account (API key `demo-key`, webhook secret `demo-secret`; `--webhook <url>` sends its webhooks there). `npm run fake -- call --number <tracking number> --customer <number> [--missed] [--outbound]` and `npm run fake -- text ... --body <text>` add a call or a text to it.
