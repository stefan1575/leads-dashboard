import { Outlet, createFileRoute, notFound } from '@tanstack/react-router'

import { getClient } from '#/server/functions/clients'

/** Every page of one client: the client is read once, for them all. */
export const Route = createFileRoute('/client/$clientId')({
  loader: async ({ params }) => {
    const id = Number(params.clientId)
    if (!Number.isInteger(id)) throw notFound()
    return getClient({ data: { id } })
  },
  component: Outlet,
  notFoundComponent: () => (
    <p className="text-sm text-neutral-600">There is no such client.</p>
  ),
})
