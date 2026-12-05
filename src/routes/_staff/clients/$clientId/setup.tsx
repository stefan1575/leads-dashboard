import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  changeClientSetup,
  readClientSetup,
} from '../../../../server/functions/setup.ts'
import { SetupPage } from '../../../../ui/setup.tsx'

export const Route = createFileRoute('/_staff/clients/$clientId/setup')({
  loader: ({ params }) =>
    readClientSetup({ data: { clientId: params.clientId } }),
  component: Setup,
})

function Setup() {
  const setup = Route.useLoaderData()
  const { clientId } = Route.useParams()
  const router = useRouter()
  return (
    <SetupPage
      setup={setup}
      onChange={async (changes) => {
        const result = await changeClientSetup({ data: { clientId, changes } })
        // The client's name and status show in the header and switcher too.
        await router.invalidate()
        return result
      }}
    />
  )
}
