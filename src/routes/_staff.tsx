import {
  Outlet,
  createFileRoute,
  useParams,
  useRouter,
} from '@tanstack/react-router'
import { listAgencyClients } from '../server/functions/clients.ts'
import { healthFailing } from '../server/functions/health.ts'
import { currentStaff } from '../server/functions/staff.ts'
import { signOut } from '../server/functions/session.ts'
import { Layout } from '../ui/layout.tsx'

// Every page but sign-in is under this route, so nobody sees one without being signed-in staff.
export const Route = createFileRoute('/_staff')({
  // Whether a part on Health is failing, for its mark in the menu, is asked again on every page.
  beforeLoad: async () => {
    const [staff, failing] = await Promise.all([
      currentStaff(),
      healthFailing(),
    ])
    return { staff, healthFailing: failing }
  },
  // The switcher's clients, loaded again whenever a page changes one.
  loader: () => listAgencyClients(),
  component: StaffPages,
})

function StaffPages() {
  const { staff, healthFailing: failing } = Route.useRouteContext()
  const clients = Route.useLoaderData()
  // A client's pages name it in their path; every other page is the agency's.
  const { clientId } = useParams({ strict: false })
  const router = useRouter()
  return (
    <Layout
      staff={staff}
      clients={clients}
      clientId={clientId}
      healthFailing={failing}
      onSignOut={async () => {
        await signOut()
        await router.navigate({ to: '/sign-in' })
      }}
    >
      <Outlet />
    </Layout>
  )
}
