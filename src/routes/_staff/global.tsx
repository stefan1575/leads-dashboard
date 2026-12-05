import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  changeGlobalRecipient,
  readGlobalRecipients,
} from '../../server/functions/setup.ts'
import { GlobalPage } from '../../ui/global.tsx'

export const Route = createFileRoute('/_staff/global')({
  loader: () => readGlobalRecipients(),
  component: Global,
})

function Global() {
  const setup = Route.useLoaderData()
  const router = useRouter()
  return (
    <GlobalPage
      setup={setup}
      onChange={async (recipients) => {
        const result = await changeGlobalRecipient({ data: { recipients } })
        await router.invalidate()
        return result
      }}
    />
  )
}
