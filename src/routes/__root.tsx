import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useParams,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { useEffect, useState } from 'react'

import { listSwitcherClients } from '#/server/functions/clients'
import { isHealthFailing } from '#/server/functions/health'
import { whoIsSignedIn } from '#/server/functions/staff'
import { Layout } from '#/ui/layout'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'Leads Dashboard',
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
    ],
  }),
  // Every page but the sign-in page asks who is signed in, through the guard,
  // so a person signed out meanwhile is sent to sign in.
  beforeLoad: async ({ location }) => ({
    staff: location.pathname === '/sign-in' ? null : await whoIsSignedIn(),
  }),
  // The switcher's clients, read again whenever a page changes them, and
  // whether Health's red mark shows.
  loader: async ({ context }) => {
    if (context.staff === null) return { clients: [], healthFailing: false }
    const [clients, healthFailing] = await Promise.all([
      listSwitcherClients(),
      isHealthFailing(),
    ])
    return { clients, healthFailing }
  },
  component: Root,
  shellComponent: RootDocument,
})

/** How often an open page asks again whether Health's red mark shows. */
const healthMarkEveryMs = 10_000

/**
 * Whether Health's red mark shows: as the page loaded it, then asked again
 * on a timer while someone is signed in, so a page left open shows a failure
 * or a recovery without being reloaded.
 */
function useHealthFailing(loaded: boolean, signedIn: boolean): boolean {
  const [failing, setFailing] = useState(loaded)
  useEffect(() => {
    setFailing(loaded)
  }, [loaded])
  useEffect(() => {
    if (!signedIn) return
    let stale = false
    const timer = setInterval(() => {
      void isHealthFailing().then(
        (now) => {
          if (!stale) setFailing(now)
        },
        () => {
          // Asked again on the next tick; the mark stays as last known.
        },
      )
    }, healthMarkEveryMs)
    return () => {
      stale = true
      clearInterval(timer)
    }
  }, [signedIn])
  return failing
}

function Root() {
  const { staff } = Route.useRouteContext()
  const { clients, healthFailing: loaded } = Route.useLoaderData()
  const healthFailing = useHealthFailing(loaded, staff !== null)
  const { clientId } = useParams({ strict: false })
  return (
    <Layout
      staff={staff}
      clients={clients}
      healthFailing={healthFailing}
      clientId={clientId === undefined ? undefined : Number(clientId)}
    >
      <Outlet />
    </Layout>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
