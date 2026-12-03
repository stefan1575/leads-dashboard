// A client's Activity: its calls and texts, newest first, under a heading per day.

/**
 * Calls and texts under a heading per day, in the order given. `dayOf` names
 * the day an item falls on, in the time zone it is shown in.
 */
export function byDay<T extends { occurredAt: string }>(
  items: ReadonlyArray<T>,
  dayOf: (when: Date) => string,
): Array<{ day: string; items: Array<T> }> {
  const days: Array<{ day: string; items: Array<T> }> = []
  for (const item of items) {
    const day = dayOf(new Date(item.occurredAt))
    const last = days.at(-1)
    if (last?.day === day) last.items.push(item)
    else days.push({ day, items: [item] })
  }
  return days
}
