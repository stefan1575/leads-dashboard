import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'

import { ActivityList } from '#/ui/activity'
import type { MessageItem } from '#/server/functions/clients'

const call = (
  status: 'answered' | 'missed',
  durationSeconds: number,
): MessageItem => ({
  id: `call-${status}`,
  kind: 'call',
  occurredAt: '2026-12-03T12:00:00Z',
  companyId: 'co_1',
  companyName: 'Fake Company',
  trackingNumber: '+15550101001',
  source: 'Website',
  contactNumber: '+15550101002',
  contactName: null,
  direction: 'inbound',
  status,
  durationSeconds,
  body: null,
  recording: 'none',
})

test('each call shows its status and length, missed or answered', () => {
  const html = renderToStaticMarkup(
    <ActivityList
      list={{
        total: 2,
        page: 1,
        pageSize: 200,
        messages: [call('missed', 17), call('answered', 125)],
      }}
      pageLink={() => null}
    />,
  )
  expect(html).toContain('Missed · 0:17')
  expect(html).toContain('Answered · 2:05')
})
