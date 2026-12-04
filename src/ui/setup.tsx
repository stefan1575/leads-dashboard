// What every part of a setup page shares: its sections, how a save runs and
// says what went wrong, how a value is shown, and the History table.

import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import { fieldLabel, valueText } from '#/domain/setup'
import type { SetupValue } from '#/domain/setup'
import type { HistoryItem, SetupSave } from '#/server/functions/setup'
import type { ReactNode } from 'react'

/**
 * The server renders this first and the browser then takes it over, so both
 * must write the same text: one locale and one time zone, named on screen.
 */
export const when = (iso: string): string =>
  `${new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`

export const input =
  'w-full rounded border border-neutral-300 px-3 py-2 text-sm'
export const saveButton =
  'rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50'
export const smallButton =
  'rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50'

export function Section({
  title,
  intro,
  children,
}: {
  title: string
  intro?: ReactNode
  children: ReactNode
}) {
  const id = `section-${title.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {intro === undefined ? null : (
          <p className="text-sm text-neutral-600">{intro}</p>
        )}
      </div>
      {children}
    </section>
  )
}

/**
 * Runs a save, then reloads the page's data either way, so every part not
 * being edited shows what is saved now. What is being edited stays as typed.
 */
export function useSave<TNow>(): {
  busy: boolean
  problem: string | null
  run: (
    save: () => Promise<SetupSave<TNow>>,
    handle: { saved: () => void; stale: (now: TNow) => void },
  ) => void
  clear: () => void
} {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return {
    busy,
    problem,
    clear: () => {
      setProblem(null)
    },
    run: (save, handle) => {
      setBusy(true)
      void save()
        .then(async (result) => {
          await router.invalidate()
          if (result.done) {
            setProblem(null)
            handle.saved()
            return
          }
          setProblem(result.problem)
          if ('now' in result) handle.stale(result.now)
        })
        .finally(() => {
          setBusy(false)
        })
    },
  }
}

export function Problem({ problem }: { problem: string | null }) {
  return problem === null ? null : (
    <p role="alert" className="pt-1 text-sm text-red-800">
      {problem}
    </p>
  )
}

/** A value as the page shows it, or that it is empty. */
export function Shown({ value }: { value: SetupValue }) {
  const text = valueText(value)
  return text === '' ? (
    <span className="text-neutral-400">Not given</span>
  ) : (
    <span className="whitespace-pre-line">
      {Array.isArray(value) ? value.join('\n') : text}
    </span>
  )
}

/** Every change, newest first: when, who, what, and the value before and after. */
export function History({
  history,
  intro,
}: {
  history: Array<HistoryItem>
  intro: string
}) {
  return (
    <Section title="History" intro={intro}>
      {history.length === 0 ? (
        <p className="text-sm text-neutral-600">No changes yet.</p>
      ) : (
        <table
          aria-label="History"
          className="w-full border-collapse rounded bg-white text-left text-sm shadow-sm"
        >
          <thead className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
            <tr>
              <th className="w-52 px-3 py-2 font-medium">When</th>
              <th className="w-56 px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">What</th>
              <th className="px-3 py-2 font-medium">Before</th>
              <th className="px-3 py-2 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {history.map((entry) => (
              <tr
                key={entry.id}
                className="border-b border-neutral-100 align-top last:border-0"
              >
                <td className="px-3 py-2 tabular-nums">{when(entry.at)}</td>
                <td className="px-3 py-2">
                  {entry.by ?? (
                    <span className="text-neutral-500">Outside the app</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {fieldLabel[entry.field]}
                  {entry.number === null ? null : (
                    <span className="text-neutral-500"> of {entry.number}</span>
                  )}
                  {entry.item === null ? null : (
                    <span className="text-neutral-500">: {entry.item}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-neutral-600">
                  {valueText(entry.before) || (
                    <span className="text-neutral-400">(empty)</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {valueText(entry.after) || (
                    <span className="text-neutral-400">(empty)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
