import { createFileRoute } from '@tanstack/react-router'
import { readDashboard } from '../../server/functions/dashboard.ts'
import { DashboardPage } from '../../ui/dashboard.tsx'

// The agency side opens here.
export const Route = createFileRoute('/_staff/')({
  loader: () => readDashboard(),
  component: Dashboard,
})

function Dashboard() {
  return <DashboardPage dashboard={Route.useLoaderData()} />
}
