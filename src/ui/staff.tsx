import { useState } from 'react'
import type {
  AddResult,
  RemoveResult,
  StaffMember,
} from '../server/functions/staff.ts'
import { useAction } from './action.ts'
import { useHydrated } from './hydrated.ts'

/** The agency's staff: who they are, adding a person with a one-time link, and removing one. */
export function StaffPage({
  members,
  you,
  onAdd,
  onRemove,
}: {
  members: StaffMember[]
  you: string
  onAdd: (email: string) => Promise<AddResult>
  onRemove: (userId: string) => Promise<RemoveResult>
}) {
  const hydrated = useHydrated()
  const [email, setEmail] = useState('')
  const [added, setAdded] = useState<AddResult | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const adding = useAction(onAdd, (result) => {
    setAdded(result)
    if (result.added) setEmail('')
  })
  const removal = useAction(onRemove, (result) => {
    setRemoving(null)
    if (!result.removed) setRefused(result.refusedBecause)
  })

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Staff</h1>

      <section className="mb-8 max-w-2xl rounded border border-neutral-200 bg-white p-4">
        <h2 className="font-medium">Add a person</h2>
        <p className="mt-1 text-sm text-neutral-600">
          They get a one-time link to sign in. Nothing is emailed: copy the link
          and hand it to them. A staff member who lost their link gets a new one
          the same way.
        </p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setAdded(null)
            adding.start(email)
          }}
        >
          <label className="sr-only" htmlFor="new-staff-email">
            Email
          </label>
          <input
            id="new-staff-email"
            type="email"
            required
            placeholder="name@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
            }}
            className="min-w-0 flex-1 rounded border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={!hydrated || adding.pending}
            className="rounded bg-neutral-900 px-4 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            Make a link
          </button>
        </form>
        {added?.added === true && (
          <div className="mt-4 rounded bg-neutral-100 p-3 text-sm">
            <p>
              Hand this one-time link to{' '}
              <span className="font-medium">{added.email}</span>:
            </p>
            <input
              aria-label={`Sign-in link for ${added.email}`}
              readOnly
              value={added.link}
              onFocus={(event) => {
                event.target.select()
              }}
              className="mt-2 w-full rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs"
            />
          </div>
        )}
        {adding.failed && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            Couldn’t reach Leads Dashboard to make the link. Try again.
          </p>
        )}
        {added?.added === false && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {added.refusedBecause}
          </p>
        )}
      </section>

      {refused && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {refused}
        </p>
      )}
      {removal.failed && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          Couldn’t reach Leads Dashboard to remove them. Try again.
        </p>
      )}
      <table className="w-full max-w-2xl border-collapse bg-white text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-neutral-500">
            <th className="px-3 py-2 font-medium">Email</th>
            <th className="px-3 py-2 font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.userId} className="border-b border-neutral-100">
              <td className="px-3 py-2">
                {member.email}
                {member.userId === you && (
                  <span className="ml-2 text-neutral-500">(you)</span>
                )}
              </td>
              <td className="px-3 py-2 text-right">
                {member.userId !== you &&
                  (removing === member.userId ? (
                    <span className="inline-flex items-center gap-2">
                      <span>Remove {member.email}?</span>
                      <button
                        type="button"
                        disabled={removal.pending}
                        className="rounded bg-red-700 px-3 py-1 text-white hover:bg-red-600 disabled:opacity-50"
                        onClick={() => {
                          setRefused(null)
                          removal.start(member.userId)
                        }}
                      >
                        Yes, remove
                      </button>
                      <button
                        type="button"
                        className="rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-100"
                        onClick={() => {
                          setRemoving(null)
                        }}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="rounded border border-neutral-300 px-3 py-1 hover:bg-neutral-100"
                      onClick={() => {
                        setRemoving(member.userId)
                      }}
                    >
                      Remove
                    </button>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
