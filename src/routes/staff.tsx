import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import {
  addStaffMember,
  listStaffMembers,
  removeStaffMember,
} from '#/server/functions/staff'
import { signInLinkHours } from '#/domain/staff'
import type { AddResult, StaffRow } from '#/server/functions/staff'

export const Route = createFileRoute('/staff')({
  loader: () => listStaffMembers(),
  component: Staff,
})

function Staff() {
  const members = Route.useLoaderData()
  const { staff: me } = Route.useRouteContext()

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Staff</h1>
        <p className="text-sm text-neutral-600">
          Everyone who can get in. Add a person to get a one-time sign-in link
          to hand them.
        </p>
      </div>
      <AddPerson />
      <table className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm">
        <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
          <tr>
            <th className="px-3 py-2 font-medium">Email</th>
            <th className="px-3 py-2 font-medium">Added</th>
            <th className="px-3 py-2 font-medium">By</th>
            <th className="w-40 px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <MemberLine
              key={member.id}
              member={member}
              isMe={member.id === me?.id}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AddPerson() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AddResult | null>(null)

  return (
    <div className="space-y-3 rounded border border-neutral-200 bg-white p-4 shadow-sm">
      <form
        className="flex items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          void addStaffMember({ data: { email } })
            .then(async (added) => {
              setResult(added)
              if (added.added) setEmail('')
              await router.invalidate()
            })
            .finally(() => {
              setBusy(false)
            })
        }}
      >
        <label className="flex-1 space-y-1 text-sm">
          <span className="block font-medium">Add a person</span>
          <input
            type="email"
            required
            placeholder="name@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
            }}
            className="w-full rounded border border-neutral-300 px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {result === null ? null : result.added ? (
        <NewLink email={result.email} path={result.link} />
      ) : (
        <p role="alert" className="text-sm text-red-800">
          {result.problem}
        </p>
      )}
    </div>
  )
}

function NewLink({ email, path }: { email: string; path: string }) {
  const link = `${window.location.origin}${path}`
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-2 rounded bg-emerald-50 p-3 text-sm">
      <p>
        Hand this link to <strong>{email}</strong>. It signs them in once,
        within {String(signInLinkHours)} hours, and isn&apos;t shown again.
      </p>
      <div className="flex gap-2">
        <input
          readOnly
          aria-label={`Sign-in link for ${email}`}
          value={link}
          onFocus={(event) => {
            event.target.select()
          }}
          className="flex-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs"
        />
        <button
          type="button"
          className="rounded border border-emerald-300 bg-white px-3 py-1 hover:bg-emerald-100"
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true)
            })
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

function MemberLine({ member, isMe }: { member: StaffRow; isMe: boolean }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  return (
    <tr className="border-b border-neutral-100 last:border-0">
      <td className="px-3 py-2">
        {member.email}
        {isMe ? <span className="ml-2 text-neutral-500">(you)</span> : null}
      </td>
      <td className="px-3 py-2 tabular-nums text-neutral-700">
        {new Date(member.addedAt).toLocaleDateString()}
      </td>
      <td className="px-3 py-2 text-neutral-700">
        {member.addedBy ?? 'the add-staff command'}
      </td>
      <td className="px-3 py-2 text-right">
        {isMe ? null : confirming ? (
          <span className="space-x-2">
            <button
              type="button"
              className="rounded bg-red-700 px-2 py-1 text-white hover:bg-red-800"
              onClick={() => {
                void removeStaffMember({ data: { id: member.id } }).then(() =>
                  router.invalidate(),
                )
              }}
            >
              Remove
            </button>
            <button
              type="button"
              className="rounded px-2 py-1 hover:bg-neutral-100"
              onClick={() => {
                setConfirming(false)
              }}
            >
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="rounded px-2 py-1 text-red-800 hover:bg-red-50"
            onClick={() => {
              setConfirming(true)
            }}
          >
            Remove…
          </button>
        )}
      </td>
    </tr>
  )
}
