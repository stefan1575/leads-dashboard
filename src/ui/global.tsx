import type { GlobalSetup, RecipientChange } from '../domain/setup.ts'
import type { Changed } from '../server/functions/clients.ts'
import { HistoryTable, RecipientsEditor } from './setup-parts.tsx'

/**
 * The agency's Global recipients: people who get every client's messages, unless switched off for a client
 * on its Setup. This is a record: Leads Dashboard sends nothing to anyone.
 */
export function GlobalPage({
  setup,
  onChange,
}: {
  setup: GlobalSetup
  onChange: (changes: RecipientChange[]) => Promise<Changed>
}) {
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold">Global</h1>
      <p className="mb-6 max-w-2xl text-sm text-neutral-600">
        Recipients here get every client’s messages. Each client’s Setup shows
        them as from Global, where one can be switched off for that client
        alone. This is a record: Leads Dashboard sends nothing to anyone.
      </p>
      <section aria-labelledby="global-recipients-heading" className="mb-8">
        <h2 id="global-recipients-heading" className="mb-2 font-medium">
          Global recipients
        </h2>
        <RecipientsEditor
          recipients={setup.recipients}
          addLabel="Add Global recipient"
          onChange={onChange}
        />
      </section>
      <HistoryTable history={setup.history} />
    </>
  )
}
