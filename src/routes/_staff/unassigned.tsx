import { createFileRoute } from '@tanstack/react-router'
import { listUnassigned } from '../../server/functions/clients.ts'
import { UnassignedPage } from '../../ui/unassigned.tsx'

export const Route = createFileRoute('/_staff/unassigned')({
  loader: () => listUnassigned(),
  component: Unassigned,
})

function Unassigned() {
  return <UnassignedPage page={Route.useLoaderData()} />
}
