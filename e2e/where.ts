// Where this checkout's browser tests run: ports of its own, so two checkouts
// can run them at once, and a folder for the app's database and first links.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const port =
  20000 +
  (createHash('sha256').update(process.cwd()).digest().readUInt16BE(0) % 20000)
export const fakePort = port + 1

/** Made fresh each run, before the app starts. */
export const e2eDir = join(tmpdir(), `leads-dashboard-e2e-${String(port)}`)
export const linksFile = join(e2eDir, 'links.json')

/** Each test signs in as a person of its own, from a link `npm run add-staff` printed. */
export const firstStaff = [
  'first@example.test',
  'deliveries@example.test',
  'dashboard@example.test',
  'clients@example.test',
  'unassigned@example.test',
  'past-the-end@example.test',
  'activity@example.test',
  'ready@example.test',
  'leads@example.test',
  'setup@example.test',
  'recipients@example.test',
  'health@example.test',
  'health-mark@example.test',
] as const

export function firstLink(email: (typeof firstStaff)[number]): string {
  const links: unknown = JSON.parse(readFileSync(linksFile, 'utf8'))
  if (typeof links !== 'object' || links === null || !(email in links))
    throw new Error(`No first link for ${email}`)
  const link: unknown = (links as Record<string, unknown>)[email]
  if (typeof link !== 'string') throw new Error(`No first link for ${email}`)
  return link
}
