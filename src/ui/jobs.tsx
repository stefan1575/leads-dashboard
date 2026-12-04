// A client's jobs system: which one it uses, how its jobs can be read, and
// its key. A key can be set and replaced, and is never shown again: the page
// only knows whether there is one and since when.

import { useState } from 'react'

import { changedParts, jobsAccesses, jobsFields, oneLine } from '#/domain/setup'
import { saveClientJobs, setClientJobsKey } from '#/server/functions/setup'
import {
  Problem,
  Section,
  Shown,
  input,
  saveButton,
  smallButton,
  useSave,
  when,
} from '#/ui/setup'
import type { JobsField, JobsSystem } from '#/domain/setup'
import type { JobsItem } from '#/server/functions/setup'

const row =
  'grid grid-cols-[14rem_1fr] gap-3 border-b border-neutral-100 px-4 py-3 last:border-0'

export function Jobs({ clientId, jobs }: { clientId: number; jobs: JobsItem }) {
  const stored: JobsSystem = { system: jobs.system, access: jobs.access }
  const [editing, setEditing] = useState<{
    from: JobsSystem
    typed: JobsSystem
  } | null>(null)
  const saving = useSave<JobsSystem>()
  return (
    <Section
      title="Jobs system"
      intro="Which jobs system this client uses, and how its jobs can be read."
    >
      <div className="rounded border border-neutral-200 bg-white shadow-sm">
        {editing === null ? (
          <dl>
            <div className={row}>
              <dt className="text-sm font-medium">System</dt>
              <dd className="flex items-start justify-between gap-3 text-sm">
                <Shown value={jobs.system} />
                <button
                  type="button"
                  aria-label="Edit jobs system"
                  className={smallButton}
                  onClick={() => {
                    saving.clear()
                    setEditing({ from: stored, typed: stored })
                  }}
                >
                  Edit
                </button>
              </dd>
            </div>
            <div className={row}>
              <dt className="text-sm font-medium">How its jobs can be read</dt>
              <dd className="text-sm">
                <Shown value={jobs.access} />
              </dd>
            </div>
          </dl>
        ) : (
          <form
            aria-label="Jobs system"
            className="space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault()
              const { from, typed } = editing
              saving.run(
                () => saveClientJobs({ data: { id: clientId, from, typed } }),
                {
                  saved: () => {
                    setEditing(null)
                  },
                  stale: (now) => {
                    const changed = changedParts<JobsSystem, JobsField>(
                      jobsFields,
                      from,
                      { system: oneLine(typed.system), access: typed.access },
                    )
                    setEditing({
                      from: now,
                      typed: {
                        system: 'system' in changed ? typed.system : now.system,
                        access: 'access' in changed ? typed.access : now.access,
                      },
                    })
                  },
                },
              )
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="block font-medium">System</span>
                <input
                  value={editing.typed.system}
                  placeholder="e.g. FieldDesk"
                  onChange={(event) => {
                    setEditing({
                      ...editing,
                      typed: { ...editing.typed, system: event.target.value },
                    })
                  }}
                  className={input}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="block font-medium">
                  How its jobs can be read
                </span>
                <select
                  value={editing.typed.access}
                  onChange={(event) => {
                    const value = event.target.value
                    const access =
                      value === '' ? '' : jobsAccesses.find((a) => a === value)
                    if (access !== undefined)
                      setEditing({
                        ...editing,
                        typed: { ...editing.typed, access },
                      })
                  }}
                  className={input}
                >
                  <option value="">Not given</option>
                  {jobsAccesses.map((access) => (
                    <option key={access} value={access}>
                      {access}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving.busy}
                aria-label="Save jobs system"
                className={saveButton}
              >
                Save
              </button>
              <button
                type="button"
                className={smallButton}
                onClick={() => {
                  saving.clear()
                  setEditing(null)
                }}
              >
                Cancel
              </button>
            </div>
            <Problem problem={saving.problem} />
          </form>
        )}
        <Key clientId={clientId} keySetAt={jobs.keySetAt} />
      </div>
    </Section>
  )
}

/** The key: whether there is one and since when, and a way to set or replace it. Never the key. */
function Key({
  clientId,
  keySetAt,
}: {
  clientId: number
  keySetAt: string | null
}) {
  const [key, setKey] = useState('')
  const saving = useSave<never>()
  return (
    <div className={`${row} border-t`}>
      <div className="text-sm font-medium">Key</div>
      <div className="space-y-2 text-sm">
        <p>
          {keySetAt === null
            ? 'No key yet.'
            : `A key was set ${when(keySetAt)}. It is kept, and never shown again.`}
        </p>
        <form
          aria-label="Jobs system key"
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            saving.run(
              () => setClientJobsKey({ data: { id: clientId, key } }),
              {
                saved: () => {
                  setKey('')
                },
                stale: () => undefined,
              },
            )
          }}
        >
          <input
            type="password"
            autoComplete="off"
            aria-label={keySetAt === null ? 'Key' : 'New key'}
            placeholder={
              keySetAt === null ? 'The key' : 'A new key to replace it'
            }
            value={key}
            onChange={(event) => {
              setKey(event.target.value)
            }}
            className={input}
          />
          <button
            type="submit"
            disabled={saving.busy}
            className={`${saveButton} whitespace-nowrap`}
          >
            {keySetAt === null ? 'Set key' : 'Replace key'}
          </button>
        </form>
        <Problem problem={saving.problem} />
      </div>
    </div>
  )
}
