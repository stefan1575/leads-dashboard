import { createFileRoute, useRouter } from '@tanstack/react-router'
import { checkHealthNow, readHealth } from '../../server/functions/health.ts'
import { HealthPage } from '../../ui/health.tsx'

export const Route = createFileRoute('/_staff/health')({
  loader: () => readHealth(),
  component: Health,
})

function Health() {
  const health = Route.useLoaderData()
  const router = useRouter()
  return (
    <HealthPage
      health={health}
      onCheckNow={async () => {
        await checkHealthNow()
        // Loads the page and the menu's mark again.
        await router.invalidate()
      }}
    />
  )
}
