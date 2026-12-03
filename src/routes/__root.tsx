import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useParams,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'

import { listSwitcherClients } from '#/server/functions/clients'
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
  // The switcher's clients, read again whenever a page changes them.
  loader: ({ context }) =>
    context.staff === null ? [] : listSwitcherClients(),
  component: Root,
  shellComponent: RootDocument,
})

function Root() {
  const { staff } = Route.useRouteContext()
  const clients = Route.useLoaderData()
  const { clientId } = useParams({ strict: false })
  return (
    <Layout
      staff={staff}
      clients={clients}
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
