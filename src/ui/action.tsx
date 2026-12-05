// The one way a control runs a request: disabled until the page is ready, and while its request runs,
// and given back with the error when the request fails, so a click is never lost or left waiting.
import { useHydrated } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

export interface Action {
  run: () => void;
  ready: boolean;
  pending: boolean;
  error: string | null;
}

export function useAction(request: () => Promise<unknown>): Action {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    if (!hydrated || pending) return;
    setPending(true);
    setError(null);
    request().then(
      () => {
        setPending(false);
      },
      (failure: unknown) => {
        setPending(false);
        setError(failure instanceof Error ? failure.message : String(failure));
      },
    );
  };
  return { run, ready: hydrated && !pending, pending, error };
}

export function ActionButton({
  request,
  children,
  className,
}: {
  request: () => Promise<unknown>;
  children: ReactNode;
  className?: string;
}) {
  const action = useAction(request);
  return (
    <span>
      <button type="button" className={className} disabled={!action.ready} onClick={action.run}>
        {children}
      </button>
      {action.error === null ? null : <span role="alert">{action.error}</span>}
    </span>
  );
}
