import { ESLint } from 'eslint'
import tseslint from 'typescript-eslint'
import { expect, test } from 'vitest'

test('lint rejects a tracker POST whether the method key is quoted or unquoted', async () => {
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
  const filePath = 'src/server/call-tracker/example.ts'
  for (const key of ['method', "'method'"]) {
    const [result] = await eslint.lintText(
      `export const reply = fetch('http://127.0.0.1:3000/v1/calls', { ${key}: 'POST' })\n`,
      { filePath },
    )
    expect(result?.errorCount, key).toBeGreaterThan(0)
  }
})
