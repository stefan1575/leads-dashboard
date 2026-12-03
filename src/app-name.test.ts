import { expect, test } from 'vitest'

import { appName } from '#/app-name'

test('the app has its name', () => {
  expect(appName).toBe('Leads Dashboard')
})
