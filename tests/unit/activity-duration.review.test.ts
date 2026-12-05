import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ClientActivity } from '../../src/ui/activity.tsx'

test('Activity shows the duration supplied for a missed call', () => {
  const html = renderToStaticMarkup(
    createElement(ClientActivity, {
      client: {
        id: 'client',
        name: 'Example Plumbing',
        active: true,
        companies: [],
      },
      activity: {
        since: null,
        until: null,
        days: [
          {
            day: '2026-11-30',
            items: [
              {
                id: 'message',
                trackerId: 'call',
                companyId: 'company',
                companyName: 'Example Plumbing',
                trackingNumber: '+12025550100',
                customerNumber: '+12025550101',
                customerName: 'Morgan Example',
                direction: 'inbound',
                at: '2026-11-30T12:00:00Z',
                source: 'Example directory',
                kind: 'call',
                status: 'missed',
                durationSeconds: 75,
                recordingUrl: null,
                recording: 'none',
              },
            ],
          },
        ],
      },
    }),
  )
  const [row] = /<summary\b[^>]*>[\s\S]*?<\/summary>/.exec(html) ?? [html]
  const text = row.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  expect(text).toMatch(/Missed/i)
  expect(text).toMatch(
    /(?:\b(?:00:)?1:15\b|\b75\s*(?:s|seconds?)\b|\b1\s*(?:m|min|minute)\s+15\s*(?:s|secs?|seconds?)\b)/i,
  )
})
