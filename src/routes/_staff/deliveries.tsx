import { createFileRoute } from '@tanstack/react-router'
import { listDeliveries } from '../../server/functions/deliveries.ts'
import { DeliveriesTable } from '../../ui/deliveries.tsx'

export const Route = createFileRoute('/_staff/deliveries')({
  loader: () => listDeliveries(),
  component: DeliveriesPage,
})

function DeliveriesPage() {
  const deliveries = Route.useLoaderData()
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Deliveries</h1>
      <DeliveriesTable deliveries={deliveries} />
    </>
  )
}
