import { useSyncExternalStore } from 'react'

const noChanges = () => () => undefined

/** False in the server's HTML and true once React runs in the browser, so a control works before it can be pressed. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  )
}
