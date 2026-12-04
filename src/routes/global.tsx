import { createFileRoute } from '@tanstack/react-router'

import { getGlobal } from '#/server/functions/setup'
import { Recipients } from '#/ui/recipients'
import { History, Section } from '#/ui/setup'

export const Route = createFileRoute('/global')({
  loader: () => getGlobal(),
  component: Global,
})

/** The recipients who get every client's messages, set once for them all. */
function Global() {
  const global = Route.useLoaderData()
  return (
    <div className="max-w-6xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Global</h1>
        <p className="text-sm text-neutral-600">
          What is set once for every client. Every change is kept in the History
          below, with who made it and when.
        </p>
      </div>
      <Section
        title="Global recipients"
        intro="Who should get every client's messages, how, and which kinds. Each client's Setup shows them as from Global, and can switch one off for that client alone. A record only: the app sends nothing to anyone."
      >
        <Recipients clientId={null} recipients={global.recipients} />
      </Section>
      <History
        history={global.history}
        intro="Every change to the Global recipients, newest first. A Global recipient switched off for one client is in that client's History."
      />
    </div>
  )
}
