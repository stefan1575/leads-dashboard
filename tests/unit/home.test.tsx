import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Route } from '../../src/routes/index.tsx'

test('the home page welcomes the user', () => {
  const Home = Route.options.component
  if (!Home) throw new Error('the home route has no component')
  expect(renderToStaticMarkup(<Home />)).toContain('Welcome to TanStack Start')
})
