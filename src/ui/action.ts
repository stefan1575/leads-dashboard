import { useState } from 'react'

/** A thing a control does on the server: whether it is running, and whether its last try failed to happen. */
export interface Action<Args extends unknown[]> {
  pending: boolean
  /** The request never got an answer, such as a dropped connection or a server error: the user can try again. */
  failed: boolean
  start: (...args: Args) => void
}

/**
 * Runs `run`, then `done` with its answer. Whatever happens, the control comes back: a request that
 * fails or never answers ends with `failed` set and `pending` cleared, so pressing it again retries,
 * instead of leaving the control waiting on an answer that will never come.
 */
export function useAction<Args extends unknown[], Result>(
  run: (...args: Args) => Promise<Result>,
  done: (result: Result) => void | Promise<void>,
): Action<Args> {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  return {
    pending,
    failed,
    start: (...args) => {
      if (pending) return
      setPending(true)
      setFailed(false)
      void run(...args)
        .then(done)
        .then(
          () => {
            setPending(false)
          },
          () => {
            setFailed(true)
            setPending(false)
          },
        )
    },
  }
}
