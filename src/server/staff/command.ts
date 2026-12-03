// `npm run add-staff -- <email>`: puts a person on the staff and prints a
// one-time sign-in link to hand them. It's how the first staff member gets in.
//
//   DATA_DIR  the app's database (default .data/); the app must not be running on it
//   APP_URL   where the app is, for the link (default http://localhost:3000)

import { closeDatabase, openDatabase } from '#/server/db/database'
import { addStaff, signInPath } from './staff'

/** Adds the person and returns the link to print. */
export async function addStaffCommand(
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const [email, ...rest] = args
  if (email === undefined || rest.length > 0)
    throw new Error('usage: npm run add-staff -- <email>')
  const db = await openDatabase(env.DATA_DIR ?? '.data')
  try {
    const { token } = await addStaff(db, {
      email,
      addedBy: null,
      now: new Date(),
    })
    const appUrl = (env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '')
    return `${appUrl}${signInPath(token)}`
  } finally {
    await closeDatabase(db)
  }
}
