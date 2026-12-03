// `npm run add-staff -- <email>`: puts a person on the staff and prints their
// one-time sign-in link, alone on the last line. The work is in
// src/server/staff/command.ts, loaded through Vite so the app's own code runs.
import { runnerImport } from 'vite'

/** @typedef {typeof import('../src/server/staff/command.ts')} Command */

try {
  const { module } = /** @type {{ module: Command }} */ (
    await runnerImport('./src/server/staff/command.ts', {
      configFile: false,
      logLevel: 'silent',
      resolve: { tsconfigPaths: true },
    })
  )
  const link = await module.addStaffCommand(process.argv.slice(2), process.env)
  console.log(
    'Hand this one-time sign-in link to its person. It works once, within a day:',
  )
  console.log(link)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
