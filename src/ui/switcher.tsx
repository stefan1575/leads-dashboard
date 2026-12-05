import { Link, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { agencyChoice, switcherChoices } from '../domain/client.ts'
import type { ClientSummary } from '../domain/client.ts'
import { useHydrated } from './hydrated.ts'

function choiceClass(picked: boolean): string {
  return `block rounded px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-100${picked ? ' bg-neutral-100 font-medium' : ''}`
}

/** The header's switcher: picks the agency or one client, and the pages follow it. Type to find one. */
export function Switcher({
  clients,
  current,
}: {
  clients: ClientSummary[]
  /** The client whose pages are open, or null on the agency's side. */
  current: ClientSummary | null
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const choices = switcherChoices(clients, query)
  const close = (): void => {
    setOpen(false)
    setQuery('')
  }

  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent): void => {
      if (!box.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', outside)
    return () => {
      document.removeEventListener('mousedown', outside)
    }
  }, [open])

  const first = choices.agency
    ? null
    : (choices.linked[0] ?? choices.inactive[0])
  const nothing =
    !choices.agency &&
    choices.linked.length === 0 &&
    choices.inactive.length === 0

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!hydrated}
        className="flex items-center gap-2 rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100"
        onClick={() => {
          if (open) close()
          else setOpen(true)
        }}
      >
        <span className="text-neutral-500">Showing</span>
        <span className="font-medium">{current?.name ?? agencyChoice}</span>
        <span aria-hidden="true" className="text-neutral-400">
          ▾
        </span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Switch client"
          className="absolute top-full left-0 z-10 mt-1 w-72 rounded border border-neutral-200 bg-white p-2 shadow-lg"
          onKeyDown={(event) => {
            if (event.key === 'Escape') close()
          }}
        >
          <input
            type="search"
            aria-label="Find a client"
            placeholder="Find a client"
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || nothing) return
              event.preventDefault()
              close()
              // Enter opens the first choice shown.
              const going = first
                ? router.navigate({
                    to: '/clients/$clientId',
                    params: { clientId: first.id },
                  })
                : router.navigate({ to: '/' })
              going.catch((error: unknown) => {
                console.error('switching failed', error)
              })
            }}
            className="mb-2 w-full rounded border border-neutral-300 px-2 py-1 text-sm"
          />
          <nav aria-label="Clients" className="max-h-80 overflow-y-auto">
            {choices.agency && (
              <Link
                to="/"
                activeOptions={{ exact: true }}
                className={choiceClass(current === null)}
                onClick={close}
              >
                {agencyChoice}
              </Link>
            )}
            {choices.linked.length > 0 && (
              <Group label="Clients">
                {choices.linked.map((client) => (
                  <Choice
                    key={client.id}
                    client={client}
                    current={current}
                    onPick={close}
                  />
                ))}
              </Group>
            )}
            {choices.inactive.length > 0 && (
              <Group label="Inactive">
                {choices.inactive.map((client) => (
                  <Choice
                    key={client.id}
                    client={client}
                    current={current}
                    onPick={close}
                  />
                ))}
              </Group>
            )}
            {nothing && (
              <p className="px-3 py-1.5 text-sm text-neutral-500">
                No client is called that.
              </p>
            )}
          </nav>
        </div>
      )}
    </div>
  )
}

function Group({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div role="group" aria-label={label} className="mt-2">
      <p className="px-3 pb-1 text-xs font-medium tracking-wide text-neutral-500 uppercase">
        {label}
      </p>
      {children}
    </div>
  )
}

function Choice({
  client,
  current,
  onPick,
}: {
  client: ClientSummary
  current: ClientSummary | null
  onPick: () => void
}) {
  return (
    <Link
      to="/clients/$clientId"
      params={{ clientId: client.id }}
      className={choiceClass(current?.id === client.id)}
      onClick={onPick}
    >
      {client.name}
    </Link>
  )
}
