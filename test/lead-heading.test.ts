import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { leadState } from '#/domain/lead'
import { Route } from '#/routes/client/$clientId/lead/$leadId'
import type { ReactNode } from 'react'

import type { Conversation } from '#/server/functions/leads'

const fixture = vi.hoisted(() => ({ conversation: {} }))
vi.mock('#/server/functions/leads', () => ({ getLeadConversation: vi.fn() }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
  notFound: vi.fn(),
  getRouteApi: () => ({
    useLoaderData: () => ({ id: 1, name: 'Example Plumbing' }),
  }),
  createFileRoute: () => (options: unknown) => ({
    options,
    useLoaderData: () => fixture.conversation,
    useSearch: () => ({}),
  }),
}))

test("a Lead only the client has called reads as the client's first call or text, not as reaching them", () => {
  const at = '2026-12-01T12:00:00.000Z'
  const call = {
    id: 'outbound-missed',
    kind: 'call',
    direction: 'outbound',
    status: 'missed',
    occurredAt: at,
    contactNumber: '+12065550100',
    contactName: 'Example Person',
    source: 'Main Line',
    trackingNumber: '+12065550199',
    durationSeconds: 0,
    body: null,
    recording: 'none',
    companyId: 'co_1',
    companyName: 'Example Plumbing',
  } as const
  fixture.conversation = {
    lead: {
      id: 1,
      number: '+12065550100',
      name: 'Example Person',
      state: leadState([call]),
      source: call.source,
      firstAt: at,
      firstInAt: null,
      latestAt: at,
      isNew: false,
    },
    messages: [call],
  } satisfies Conversation
  const component = Route.options.component
  if (component === undefined) throw new Error('Missing conversation page')
  const html = renderToStaticMarkup(createElement(component))
  expect(html).toContain('Never reached')
  expect(html).not.toContain('first reached them')
  expect(html).toContain(
    'Example Plumbing first called or texted them through Main Line',
  )
})
