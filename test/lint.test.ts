// The folder boundaries are held by lint: each case is code that breaks one,
// linted as if it were a file in that folder.

import { ESLint } from 'eslint'
import tseslint from 'typescript-eslint'
import { beforeAll, describe, expect, test } from 'vitest'

const eslint = new ESLint({
  // The boundary rules need no type information, so files that don't exist can be linted.
  overrideConfig: [
    {
      ...tseslint.configs.disableTypeChecked,
      languageOptions: {
        parserOptions: { project: false, projectService: false },
      },
    },
  ],
})

// Loading the lint config and its plugins is done once, before the tests.
beforeAll(async () => {
  await eslint.calculateConfigForFile('src/domain/example.ts')
}, 30_000)

async function problems(
  filePath: string,
  code: string,
): Promise<Array<string>> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? [])
    .filter((m) =>
      [
        'no-restricted-imports',
        'no-restricted-globals',
        'no-restricted-properties',
        'no-restricted-syntax',
        'boundaries/import-paths',
        'boundaries/setup-writes',
      ].includes(m.ruleId ?? ''),
    )
    .map((m) => m.message)
}

describe('lint fails', () => {
  test.each([
    ['#/server/db/database'],
    ['#/server/intake/poll'],
    ['../server/app'],
    ['#/ui/layout'],
    ['#/routes/deliveries'],
    ['react'],
    ['node:crypto'],
  ])('an import of %s from the domain', async (from) => {
    expect(
      await problems(
        'src/domain/example.ts',
        `import * as x from '${from}'\nexport const y = x\n`,
      ),
    ).not.toEqual([])
  })

  test.each([
    ['src/routes/example.tsx', '#/server/db/database'],
    ['src/routes/example.tsx', '../server/db/schema'],
    ['src/ui/example.tsx', '#/server/db/schema'],
    ['src/ui/example.tsx', 'drizzle-orm'],
    ['src/ui/example.tsx', '../server/./db/database'],
    ['src/routes/example.tsx', '../ui/../server/db/schema'],
  ])(
    'an import of the database from the UI: %s imports %s',
    async (file, from) => {
      expect(
        await problems(
          file,
          `import * as x from '${from}'\nexport const y = x\n`,
        ),
      ).not.toEqual([])
    },
  )

  test.each([
    ['src/ui/example.tsx', '#/server/db/database'],
    ['src/routes/example.tsx', '../server/db/schema'],
    ['src/ui/example.tsx', '../server/./db/database'],
    ['src/ui/example.tsx', '../ui/../server/db/database'],
    ['src/ui/parts/example.tsx', '../.././server//db/database'],
    ['src/ui/example.tsx', 'drizzle-orm'],
  ])(
    'an import of the database on demand from the UI: %s imports %s',
    async (file, from) => {
      expect(
        await problems(
          file,
          `export const load = () => import('${from}')
`,
        ),
      ).not.toEqual([])
    },
  )

  test.each([
    ['src/domain/example.ts', '#/server/intake/poll'],
    ['src/server/intake/example.ts', '../../../fake/call-tracker/fake.ts'],
    ['src/server/intake/example.ts', 'node:http'],
  ])(
    'an import on demand that crosses a boundary: %s imports %s',
    async (file, from) => {
      expect(
        await problems(
          file,
          `export const load = () => import('${from}')
`,
        ),
      ).not.toEqual([])
    },
  )

  test('an import on demand whose name can only be known when it runs, from the UI', async () => {
    expect(
      await problems(
        'src/ui/example.tsx',
        `export const load = (name: string) => import(name)
`,
      ),
    ).not.toEqual([])
  })

  test.each([
    [
      'src/ui/example.tsx',
      `export const modules = import.meta.glob('../server/db/database.ts')`,
    ],
    [
      'src/routes/example.tsx',
      `export const modules = import.meta.glob(['../server/db/*.ts'], { eager: true })`,
    ],
    [
      'src/ui/example.tsx',
      `const meta = import.meta
export const modules = meta.glob('../server/db/database.ts')`,
    ],
    [
      'src/domain/example.ts',
      `export const modules = import.meta['glob']('../server/app.ts')`,
    ],
    [
      'src/server/call-tracker/example.ts',
      `export const modules = import.meta.glob('../../../fake/call-tracker/fake.ts')`,
    ],
    [
      'src/ui/example.tsx',
      `export const db = require('../server/db/database')`,
    ],
    [
      'src/ui/example.tsx',
      `import { createRequire } from 'node:module'
export const db = createRequire('/')('../server/db/database')`,
    ],
    [
      'src/server/intake/example.ts',
      `export const http = process.getBuiltinModule('node:http')`,
    ],
    [
      'src/ui/example.tsx',
      `export const load = () => eval("import('../server/db/database')")`,
    ],
    [
      'src/ui/example.tsx',
      `export const load = new Function("return import('../server/db/database')")`,
    ],
  ])(
    'a way to load a module that lint cannot follow: %s',
    async (file, code) => {
      expect(
        await problems(
          file,
          `${code}
`,
        ),
      ).not.toEqual([])
    },
  )

  test.each([
    [
      'src/server/intake/example.ts',
      `export const go = () => fetch('http://localhost:4010/v1/calls')`,
    ],
    [
      'src/routes/example.tsx',
      `export const go = () => globalThis.fetch('/v1/calls')`,
    ],
    [
      'src/server/app-example.ts',
      `import { request } from 'node:http'\nexport const go = request`,
    ],
    ['src/ui/example.tsx', `export const go = () => new XMLHttpRequest()`],
  ])(
    'a call to the call tracker from outside its module: %s',
    async (file, code) => {
      expect(await problems(file, `${code}\n`)).not.toEqual([])
    },
  )

  test.each([
    `export const change = () => fetch('/v1/calls/1', { method: 'POST' })`,
    `export const change = () => fetch('/v1/calls/1', { method: 'DELETE' })`,
    `const verb = 'PUT'\nexport const change = () => fetch('/v1/calls/1', { method: verb })`,
    `export const change = () => fetch('/v1/calls/1')`,
    `export const change = () => fetch(new Request('/v1/calls/1', { method: 'PATCH' }))`,
  ])(
    'a request that could change something at the call tracker: %s',
    async (code) => {
      expect(
        await problems('src/server/call-tracker/example.ts', `${code}\n`),
      ).not.toEqual([])
    },
  )
})

describe('lint passes', () => {
  test('the domain importing only itself', async () => {
    expect(
      await problems(
        'src/domain/example.ts',
        `import { replaces } from './message'\nexport const y = replaces\n`,
      ),
    ).toEqual([])
  })

  test('a screen using a server function', async () => {
    expect(
      await problems(
        'src/routes/example.tsx',
        `import { listDeliveries } from '#/server/functions/deliveries'\nexport const y = listDeliveries\n`,
      ),
    ).toEqual([])
  })

  test('a screen importing a server function on demand', async () => {
    expect(
      await problems(
        'src/routes/example.tsx',
        `export const load = () => import('#/server/functions/deliveries')
`,
      ),
    ).toEqual([])
  })

  test('the call tracker module reading with GET', async () => {
    expect(
      await problems(
        'src/server/call-tracker/example.ts',
        `export const read = () => fetch('/v1/calls', { method: 'GET' })\n`,
      ),
    ).toEqual([])
  })
})

// Every change to a client's setup is in its history: only writeSetup writes its tables.
describe('lint fails a write to a client setup table outside writeSetup', () => {
  test.each([
    [
      'src/server/clients/example.ts',
      'db.insert(schema.clients).values({ name: "x" })',
    ],
    [
      'src/server/setup/setup.ts',
      'db.update(schema.clients).set({ trade: "x" })',
    ],
    [
      'src/server/example.ts',
      'tx.update(schema.numberSetup).set({ ringsTo: "" })',
    ],
    ['test/example.test.ts', 'db.delete(schema.setupHistory)'],
    ['tools/example.ts', 'insert(clients)'],
    [
      'src/server/example.ts',
      'db.execute(sql`UPDATE clients SET name = ${name}`)',
    ],
    [
      'src/server/example.ts',
      'db.execute(sql`UPDATE ${schema.clients} SET name = ${name}`)',
    ],
    [
      'src/server/example.ts',
      'db.execute(sql`delete from ${schema.setupHistory}`)',
    ],
    [
      'test/example.test.ts',
      'db.$client.query(\'insert into "public"."number_setup" values (1)\')',
    ],
    ['e2e/example.ts', "db.$client.exec('TRUNCATE setup_history')"],
    [
      'src/server/example.ts',
      'db.insert(schema.recipients).values({ name: "x" })',
    ],
    ['src/server/example.ts', 'db.delete(schema.globalRecipientsOff)'],
    ['src/server/example.ts', 'tx.update(schema.domains).set({ owner: "" })'],
    [
      'src/server/example.ts',
      'db.update(schema.jobsSystems).set({ key: "x" })',
    ],
    [
      'src/server/example.ts',
      "db.$client.query('update jobs_systems set key = 1')",
    ],
  ])('%s: %s', async (file, code) => {
    expect(
      await problems(
        file,
        `declare const db: any, tx: any, schema: any, sql: any, insert: any, clients: any, name: string
export const y = () => ${code}
`,
      ),
    ).not.toEqual([])
  })
})

// The app contacts nobody: a recipient is a record, and no code sends an email or a text.
describe('lint fails code that could send an email or a text', () => {
  test.each([
    ['src/server/setup/example.ts', 'nodemailer'],
    ['src/server/example.ts', 'twilio'],
    ['src/server/example.ts', '@sendgrid/mail'],
    ['src/server/example.ts', 'resend'],
    ['src/server/example.ts', '@aws-sdk/client-ses'],
    ['src/server/example.ts', 'node:net'],
    ['src/server/example.ts', 'tls'],
    ['src/server/example.ts', 'node:child_process'],
    ['src/server/call-tracker/example.ts', 'node:net'],
    ['src/ui/example.tsx', 'nodemailer'],
    ['src/domain/example.ts', 'twilio'],
  ])('%s imports %s', async (file, from) => {
    expect(
      await problems(
        file,
        `import * as x from '${from}'
export const y = x
`,
      ),
    ).not.toEqual([])
    expect(
      await problems(
        file,
        `export const load = () => import('${from}')
`,
      ),
    ).not.toEqual([])
  })

  test('a fetch to a mail service, from the server', async () => {
    expect(
      await problems(
        'src/server/setup/example.ts',
        `export const send = () => fetch('https://mail.example.test/send', { method: 'POST' })
`,
      ),
    ).not.toEqual([])
  })
})

describe('lint fails a write to a client setup table under another name', () => {
  test.each([
    [
      'an imported table renamed',
      `import { clients as clientTable } from '#/server/db/schema'
export const y = (db: any) => db.update(clientTable).set({ trade: 'x' })`,
    ],
    [
      'an alias of a table',
      `declare const schema: any
const history = schema.setupHistory
export const y = (db: any) => db.delete(history)`,
    ],
    [
      'a table taken out of the schema under another name',
      `declare const schema: any
const { numberSetup: settings } = schema
export const y = (db: any) => db.insert(settings).values({})`,
    ],
  ])('%s', async (_, code) => {
    expect(await problems('src/server/clients/example.ts', code)).not.toEqual(
      [],
    )
  })
})

describe('lint passes a client setup table', () => {
  test.each([
    [
      'src/server/setup/write.ts',
      'db.insert(schema.clients).values({ name: "x" })',
    ],
    [
      'src/server/setup/write.ts',
      'tx.update(schema.numberSetup).set({ ringsTo: "" })',
    ],
    ['src/server/example.ts', 'db.select().from(schema.clients)'],
    ['src/server/example.ts', 'db.insert(schema.companyLinks).values({})'],
    ['src/server/example.ts', "db.$client.query('SELECT name FROM clients')"],
  ])('%s: %s', async (file, code) => {
    expect(
      await problems(
        file,
        `declare const db: any, tx: any, schema: any
export const y = () => ${code}
`,
      ),
    ).toEqual([])
  })
})

describe('lint skips', () => {
  test.each([
    ['test/test-results/review.test.ts'],
    ['e2e/test-results/a.ts'],
    ['playwright-report/index.ts'],
    ['dist/a.js'],
    ['.output/server/index.mjs'],
  ])('%s, which git ignores', async (filePath) => {
    expect(await eslint.isPathIgnored(filePath)).toBe(true)
  })
})
