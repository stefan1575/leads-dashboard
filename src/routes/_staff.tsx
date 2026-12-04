import { Outlet, createFileRoute, useRouter } from '@tanstack/react-router'
import { currentStaff } from '../server/functions/staff.ts'
import { signOut } from '../server/functions/session.ts'
import { Layout } from '../ui/layout.tsx'

// Every page but sign-in is under this route, so nobody sees one without being signed-in staff.
export const Route = createFileRoute('/_staff')({
  beforeLoad: async () => ({ staff: await currentStaff() }),
  component: StaffPages,
})

function StaffPages() {
  const { staff } = Route.useRouteContext()
  const router = useRouter()
  return (
    <Layout
      staff={staff}
      onSignOut={async () => {
        await signOut()
        await router.navigate({ to: '/sign-in' })
      }}
    >
      <Outlet />
    </Layout>
  )
}
