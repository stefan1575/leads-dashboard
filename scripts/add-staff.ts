// Makes a person staff of the agency and prints their one-time sign-in link; nothing is emailed.
// npm run add-staff -- <email> [--agency <id>] [--app <url>]
// The agency is the only one there is unless --agency names one. The link opens the app at --app, or
// at APP_URL. Reads the stack from SUPABASE_URL and SUPABASE_SECRET_KEY, which node scripts/serve.ts prints.
import { parseArgs } from 'node:util'
import { secretDb } from '../src/server/db.ts'
import { StaffRefused, addStaff } from '../src/server/staff.ts'

const usage =
  'usage: npm run add-staff -- <email> [--agency <id>] [--app <url>]'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { agency: { type: 'string' }, app: { type: 'string' } },
})
const [email] = positionals
const app = values.app ?? process.env['APP_URL']
if (!email || positionals.length > 1) throw new Error(usage)
if (!app)
  throw new Error(`give the app's address with --app or APP_URL\n${usage}`)

const db = secretDb()

async function theAgency(): Promise<string> {
  if (values.agency) return values.agency
  const { data, error } = await db.from('agencies').select('id').limit(2)
  if (error) throw new Error(error.message)
  const [only, another] = data
  if (!only) throw new Error('there is no agency yet')
  if (another)
    throw new Error(
      `there is more than one agency: name one with --agency\n${usage}`,
    )
  return only.id
}

try {
  const added = await addStaff(db, await theAgency(), email, app)
  console.log(added.link)
} catch (error) {
  if (!(error instanceof StaffRefused)) throw error
  console.error(error.message)
  process.exitCode = 1
}
