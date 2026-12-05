import { createFileRoute, getRouteApi, useRouter } from '@tanstack/react-router'
import {
  addAgencyClient,
  renameAgencyClient,
  setAgencyClientActive,
} from '../../../server/functions/clients.ts'
import { ClientsPage } from '../../../ui/clients.tsx'

const staffRoute = getRouteApi('/_staff')

export const Route = createFileRoute('/_staff/clients/')({
  component: Clients,
})

function Clients() {
  const clients = staffRoute.useLoaderData()
  const router = useRouter()
  const thenReload = async <T,>(changed: Promise<T>): Promise<T> => {
    const result = await changed
    await router.invalidate()
    return result
  }
  return (
    <ClientsPage
      clients={clients}
      onAdd={(name) => thenReload(addAgencyClient({ data: { name } }))}
      onRename={(clientId, name) =>
        thenReload(renameAgencyClient({ data: { clientId, name } }))
      }
      onSetActive={(clientId, active) =>
        thenReload(setAgencyClientActive({ data: { clientId, active } }))
      }
    />
  )
}
