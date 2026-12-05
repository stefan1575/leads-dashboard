import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router'
import {
  linkAgencyCompany,
  listAgencyCompanies,
} from '../../server/functions/clients.ts'
import { CallTrackerPage } from '../../ui/call-tracker.tsx'

const staffRoute = getRouteApi('/_staff')

export const Route = createFileRoute('/_staff/call-tracker')({
  loader: () => listAgencyCompanies(),
  component: CallTracker,
})

function CallTracker() {
  const companies = Route.useLoaderData()
  const clients = staffRoute.useLoaderData()
  const router = useRouter()
  return (
    <CallTrackerPage
      companies={companies}
      clients={clients}
      onLink={async (company, clientId) => {
        const result = await linkAgencyCompany({
          data: {
            connectionId: company.connectionId,
            companyId: company.companyId,
            clientId,
          },
        })
        await router.invalidate()
        return result
      }}
    />
  )
}
