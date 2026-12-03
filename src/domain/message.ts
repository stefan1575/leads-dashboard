// What a Message is: one call or one text, keyed by the call tracker's own id,
// so a call that arrives by webhook and again by API is one Message.

export type Channel = 'webhook' | 'api'

export interface Version {
  /** How this version came in. */
  channel: Channel
  /** The delivery it came from; a later delivery has a larger id. */
  deliveryId: number
}

const rank: Record<Channel, number> = { webhook: 0, api: 1 }

/**
 * Whether `incoming` replaces `current` as the version of a Message that is shown.
 * The API's version beats the webhook's; on the same channel, the later delivery wins.
 */
export function replaces(incoming: Version, current: Version): boolean {
  const byChannel = rank[incoming.channel] - rank[current.channel]
  if (byChannel !== 0) return byChannel > 0
  return incoming.deliveryId > current.deliveryId
}
