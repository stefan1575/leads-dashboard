import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState } from 'react'

import { agencyMatches, switcherGroups } from '#/domain/client'
import type { SwitcherClient } from '#/domain/client'

/** Where a pick goes: Agency, or one client. */
type Pick = { kind: 'agency' } | { kind: 'client'; client: SwitcherClient }

/**
 * The header's switcher: Agency, then the clients with a company linked, then
 * those without, then inactive ones. Typing finds one; Enter opens the first found.
 */
export function Switcher({
  clients,
  current,
}: {
  clients: Array<SwitcherClient>
  current: SwitcherClient | null
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (
        event.target instanceof Node &&
        box.current?.contains(event.target) !== true
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => {
      document.removeEventListener('mousedown', close)
    }
  }, [open])

  const groups = switcherGroups(clients, typed)
  const picks: Array<Pick> = [
    ...(agencyMatches(typed) ? [{ kind: 'agency' } as const] : []),
    ...groups.flatMap(({ clients: listed }) =>
      listed.map((client) => ({ kind: 'client', client }) as const),
    ),
  ]

  const done = () => {
    setOpen(false)
    setTyped('')
  }

  const go = (pick: Pick) => {
    done()
    void (pick.kind === 'agency'
      ? navigate({ to: '/' })
      : navigate({
          to: '/client/$clientId',
          params: { clientId: String(pick.client.id) },
        }))
  }

  const option =
    'flex items-center justify-between rounded px-3 py-1.5 text-sm hover:bg-neutral-100'

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={`Switch from ${current?.name ?? 'Agency'}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen(!open)
        }}
        className="flex min-w-56 items-center justify-between gap-3 rounded border border-neutral-300 bg-white px-3 py-1.5 text-sm hover:bg-neutral-50"
      >
        <span className="truncate font-medium">
          {current?.name ?? 'Agency'}
        </span>
        <span aria-hidden className="text-neutral-500">
          ▾
        </span>
      </button>
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Switch to"
          className="absolute left-0 top-full z-20 mt-1 w-80 rounded border border-neutral-200 bg-white p-2 shadow-lg"
          onKeyDown={(event) => {
            if (event.key === 'Escape') done()
          }}
        >
          <input
            autoFocus
            aria-label="Find a client"
            placeholder="Find a client…"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
            onKeyDown={(event) => {
              const first = picks[0]
              if (event.key === 'Enter' && first !== undefined) {
                event.preventDefault()
                go(first)
              }
            }}
            className="mb-2 w-full rounded border border-neutral-300 px-3 py-1.5 text-sm"
          />
          <nav
            aria-label="Agency and clients"
            className="max-h-96 overflow-y-auto"
          >
            {agencyMatches(typed) ? (
              <Link to="/" onClick={done} className={option}>
                <span className="font-medium">Agency</span>
                {current === null ? <Here /> : null}
              </Link>
            ) : null}
            {groups.map(({ group, clients: listed }) => (
              <section key={group} aria-label={group} className="mt-2">
                <h2 className="px-3 pb-1 text-xs uppercase text-neutral-500">
                  {group}
                </h2>
                {listed.map((client) => (
                  <Link
                    key={client.id}
                    to="/client/$clientId"
                    params={{ clientId: String(client.id) }}
                    onClick={done}
                    className={`${option} ${client.active ? '' : 'text-neutral-500'}`}
                  >
                    <span className="truncate">{client.name}</span>
                    {current?.id === client.id ? <Here /> : null}
                  </Link>
                ))}
              </section>
            ))}
            {picks.length === 0 ? (
              <p className="px-3 py-1.5 text-sm text-neutral-500">
                No client is called that.
              </p>
            ) : null}
          </nav>
        </div>
      ) : null}
    </div>
  )
}

function Here() {
  return <span className="text-xs text-neutral-500">here</span>
}
