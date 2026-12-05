// The folder boundaries are held by lint: each case is code that breaks one, linted as if it were a file there.
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ESLint } from 'eslint'
import ts from 'typescript'
import tseslint from 'typescript-eslint'
import { expect, test } from 'vitest'
import { boundedReads } from '../../eslint.config.js'

const boundaryRules = [
  'no-restricted-imports',
  'no-restricted-globals',
  'no-restricted-syntax',
]

type Problems = (filePath: string, code: string) => Promise<string[]>

/** A linter for this test: the boundary problems it finds in `code` as the file at `filePath`. */
function linter(): Problems {
  // The boundary rules need no type information, so files that don't exist can be linted.
  const eslint = new ESLint({
    overrideConfig: [
      {
        ...tseslint.configs.disableTypeChecked,
        languageOptions: {
          parserOptions: { project: false, projectService: false },
        },
      },
    ],
  })
  return async (filePath, code) => {
    const [result] = await eslint.lintText(code, { filePath })
    return (result?.messages ?? [])
      .filter((m) => boundaryRules.includes(m.ruleId ?? ''))
      .map((m) => m.message)
  }
}

const importing = (from: string): string =>
  `import * as x from '${from}'\nexport const y = x\n`

test('lint fails an import from the domain into the server or the UI', async () => {
  const problems = linter()
  for (const from of [
    '../server/db.ts',
    '../server/intake/read.ts',
    '#/server/guard.ts',
    '../ui/layout.tsx',
    '../routes/deliveries.tsx',
    '../domain/../server/db.ts',
    'react',
    '@supabase/supabase-js',
    'node:crypto',
  ])
    expect(
      await problems('src/domain/example.ts', importing(from)),
      from,
    ).not.toEqual([])
  expect(
    await problems('src/domain/example.ts', importing('./message.ts')),
  ).toEqual([])
})

test('lint fails an import of the database from the UI', async () => {
  const problems = linter()
  for (const [file, from] of [
    ['src/routes/example.tsx', '../server/db.ts'],
    ['src/routes/example.tsx', '../database.types.ts'],
    ['src/routes/example.tsx', '../lib/db.ts'],
    ['src/ui/example.tsx', '@supabase/supabase-js'],
    ['src/ui/example.tsx', '#/server/db.ts'],
    ['src/ui/example.tsx', '../ui/../server/./db'],
  ] as const)
    expect(
      await problems(file, importing(from)),
      `${file} ${from}`,
    ).not.toEqual([])
  expect(
    await problems(
      'src/routes/example.tsx',
      importing('../server/functions/deliveries.ts'),
    ),
  ).toEqual([])
})

test('lint fails any call to the call tracker from outside its module', async () => {
  const problems = linter()
  for (const [file, code] of [
    ['src/server/intake/example.ts', `export const r = fetch('http://x')\n`],
    [
      'src/server/intake/example.ts',
      `export const r = globalThis.fetch('http://x')\n`,
    ],
    [
      'src/server/example.ts',
      `const f = fetch\nexport const r = f('http://x')\n`,
    ],
    ['src/routes/example.tsx', `export const r = new XMLHttpRequest()\n`],
    ['src/server/example.ts', importing('node:http')],
    ['src/server/example.ts', importing('node:https')],
    ['src/domain/example.ts', `export const m = import('node:http')\n`],
  ] as const)
    expect(await problems(file, code), `${file}: ${code}`).not.toEqual([])
})

test('lint fails a request in the call tracker module that could change anything there', async () => {
  const problems = linter()
  const file = 'src/server/call-tracker/example.ts'
  for (const code of [
    `export const r = fetch('http://x', { method: 'POST' })\n`,
    `export const r = fetch('http://x', { body: 'x' })\n`,
    `const o = { method: 'DELETE' }\nexport const r = fetch('http://x', o)\n`,
    `const o = { method: 'PUT' }\nexport const r = fetch('http://x', { ...o })\n`,
    `export const r = fetch(new Request('http://x', { method: 'POST' }))\n`,
    `export const r = globalThis.fetch('http://x', { method: 'POST' })\n`,
    `export const r = fetch('http://x', { 'method': 'POST' })\n`,
    `export const r = fetch('http://x', { ['method']: 'POST' })\n`,
    `export const r = fetch('http://x', { [\`body\`]: 'x' })\n`,
    `const method = 'POST'\nexport const r = fetch('http://x', { method })\n`,
  ])
    expect(await problems(file, code), code).not.toEqual([])
  expect(
    await problems(
      file,
      `export const r = fetch('http://x', { headers: { authorization: 'k' } })\n`,
    ),
  ).toEqual([])
})

test('lint fails a server function that doesn’t go through the staff guard', async () => {
  const problems = linter()
  const file = 'src/server/functions/example.ts'
  const head = `import { createServerFn } from '@tanstack/react-start'\nimport { staffOnly, other } from '../guard.ts'\n`
  for (const code of [
    `export const f = createServerFn().handler(() => 1)\n`,
    `export const f = createServerFn({ method: 'POST' }).validator((d: string) => d).handler(() => 1)\n`,
    `export const f = createServerFn().middleware([other]).handler(() => 1)\n`,
    `export const f = createServerFn().middleware([other, staffOnly]).handler(() => 1)\n`,
    `export const f = createServerFn().middleware([]).handler(() => 1)\n`,
    `const make = createServerFn\nexport const f = make().middleware([staffOnly]).handler(() => 1)\n`,
  ])
    expect(await problems(file, head + code), code).not.toEqual([])
  for (const code of [
    `import { createServerFn as make } from '@tanstack/react-start'\nexport const f = make().handler(() => 1)\n`,
    `import * as start from '@tanstack/react-start'\nexport const f = start.createServerFn().handler(() => 1)\n`,
  ])
    expect(await problems(file, code), code).not.toEqual([])
  expect(
    await problems(
      file,
      head +
        `export const f = createServerFn({ method: 'POST' }).middleware([staffOnly, other]).validator((d: string) => d).handler(() => 1)\n`,
    ),
  ).toEqual([])
  expect(
    await problems(
      'src/server/functions/session.ts',
      head + `export const f = createServerFn().handler(() => 1)\n`,
    ),
  ).toEqual([])
})

test('lint fails a server route that doesn’t go through the staff guard, but the webhook', async () => {
  const problems = linter()
  const file = 'src/routes/api/example/$id.ts'
  const head = `import { createFileRoute } from '@tanstack/react-router'
import { staffRequest, other } from '../../../server/guard.ts'
`
  const route = (server: string): string =>
    `${head}export const Route = createFileRoute('/api/example/$id')({ server: ${server} })
`
  const get = `handlers: { GET: () => new Response('x') }`
  for (const server of [
    `{ ${get} }`,
    `{ middleware: [], ${get} }`,
    `{ middleware: [other], ${get} }`,
    `{ middleware: [other, staffRequest], ${get} }`,
    `{ handlers: { GET: { middleware: [staffRequest], handler: () => new Response('x') } } }`,
    `server`,
  ])
    expect(await problems(file, route(server)), server).not.toEqual([])
  expect(
    await problems(
      file,
      route(`{ middleware: [staffRequest, other], ${get} }`),
    ),
  ).toEqual([])
  expect(
    await problems('src/routes/_staff/example.tsx', route(`{ ${get} }`)),
  ).not.toEqual([])
  expect(
    await problems(
      'src/routes/api/webhooks/example.$id.ts',
      route(`{ handlers: { POST: () => new Response('x') } }`),
    ),
  ).toEqual([])
})

test('lint fails a control in the UI that drops its request’s promise instead of going through useAction', async () => {
  const problems = linter()
  const code = `export const f = (save: () => Promise<void>) => () => void save()\n`
  for (const file of ['src/ui/example.tsx', 'src/routes/example.tsx'])
    expect(await problems(file, code), file).not.toEqual([])
  expect(
    await problems(
      'src/ui/example.tsx',
      `export const f = (save: () => Promise<void>) => () => void save().then(() => 1)\n`,
    ),
  ).not.toEqual([])
  expect(await problems('src/ui/action.ts', code)).toEqual([])
  expect(await problems('src/routes/api/example.ts', code)).toEqual([])
})

test('lint fails a server read that can return a list without a bound, as the data API cuts it off', async ({
  onTestFinished,
}) => {
  const unbounded = [
    `await db.from('clients').select('id')`,
    `await db.from('clients').select('id').eq('active', true).order('id')`,
    `await db.rpc('my_agency_staff')`,
    `await db.from('clients').update({ active: true }).eq('active', false).select('id')`,
  ]
  const bounded = [
    `await db.from('clients').select('id').eq('id', 'x').maybeSingle()`,
    `await db.from('clients').select('id').order('id').limit(1)`,
    `await everyRow((from, to) => db.from('clients').select('id').order('id').range(from, to))`,
    `await db.rpc('user_id_by_email', { email: 'x' })`,
    `await db.from('clients').delete().eq('id', 'x')`,
  ]
  const queries = [...unbounded, ...bounded]
  // The rule reads types, so the code is linted with a program of its own: just it and what it imports.
  const src = resolve('src').replaceAll('\\', '/')
  const dir = await mkdtemp(join(tmpdir(), 'bounded-reads-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'example.ts')
  await writeFile(
    file,
    [
      `import type { Db } from '${src}/lib/db.ts'`,
      `import { everyRow } from '${src}/server/db.ts'`,
      ...queries.map(
        (query, i) =>
          `export async function f${String(i)}(db: Db): Promise<unknown> { return ${query} }`,
      ),
      '',
    ].join('\n'),
  )
  const config = ts.getParsedCommandLineOfConfigFile(
    resolve('tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined },
  )
  if (!config) throw new Error('tsconfig.json did not parse')
  const eslint = new ESLint({
    cwd: dir,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.ts'],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: {
            programs: [ts.createProgram([file], config.options)],
          },
        },
        plugins: { local: { rules: { 'bounded-reads': boundedReads } } },
        rules: { 'local/bounded-reads': 'error' },
      },
    ],
  })
  const [result] = await eslint.lintFiles([file])
  expect(
    result?.messages.filter((m) => m.ruleId !== 'local/bounded-reads'),
  ).toEqual([])
  const flagged = (result?.messages ?? []).map((m) => queries[m.line - 3])
  expect(flagged).toEqual(unbounded)
})

test('lint fails a test that reaches the database as its owner outside a database of its own', async () => {
  const problems = linter()
  // Built from parts, as this file is a test and lint would fail the words written out.
  const docker = 'dock' + 'er'
  const psql = 'ps' + 'ql'
  const dump = 'pg_' + 'dump'
  const exec = `import { execFile } from 'node:child_process'\nexecFile('${docker}', ['exec', '-i', 'db', '${psql}'])\n`
  for (const code of [exec, `export const d = \`${dump} -U postgres\`\n`])
    expect(
      await problems('tests/unit/example.test.ts', code),
      code,
    ).not.toEqual([])
  expect(await problems('tests/support/database.ts', exec)).toEqual([])
})

test('lint fails code that sends an email or a text, anywhere in the repo', async () => {
  const problems = linter()
  const files = [
    'src/server/example.ts',
    'src/server/call-tracker/example.ts',
    'src/ui/example.tsx',
    'src/fakes/call-tracker/example.ts',
    'scripts/example.ts',
    'tests/unit/example.test.ts',
  ]
  for (const file of files) {
    for (const from of [
      'nodemailer',
      'twilio',
      '@sendgrid/mail',
      'resend',
      '@aws-sdk/client-sns',
      '@vonage/server-sdk',
    ])
      expect(
        await problems(file, importing(from)),
        `${file} ${from}`,
      ).not.toEqual([])
    for (const code of [
      `export const r = db.auth.signInWithOtp({ email: 'a@b.test' })\n`,
      `export const r = db.auth.signInWithOtp({ phone: '+15550100100' })\n`,
      `export const r = db.auth.admin.inviteUserByEmail('a@b.test')\n`,
      `export const r = db.auth.resetPasswordForEmail('a@b.test')\n`,
      `export const r = db.auth.signUp({ email: 'a@b.test', password: 'x' })\n`,
      `export const r = db.auth.resend({ type: 'signup', email: 'a@b.test' })\n`,
    ])
      expect(await problems(file, code), `${file}: ${code}`).not.toEqual([])
  }
  // A one-time sign-in link is made, not sent: a person hands it over.
  expect(
    await problems(
      'src/server/example.ts',
      `export const r = db.auth.admin.generateLink({ type: 'magiclink', email: 'a@b.test' })\n`,
    ),
  ).toEqual([])
})
