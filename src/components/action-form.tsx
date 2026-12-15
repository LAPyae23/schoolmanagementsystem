"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";

type Result = { ok?: string; error?: string } | undefined;

/**
 * A form that shows the success / error message returned by its server action.
 * On an error the typed values stay, so the admin only fixes the wrong field; on success the form is cleared.
 */
export function ActionForm({
  action,
  children,
  className,
  submit,
}: {
  action: (prev: Result, fd: FormData) => Promise<Result>;
  children: ReactNode;
  className?: string;
  submit: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault(); // submitting this way keeps the typed values if the server says no
        const fd = new FormData(e.currentTarget);
        startTransition(() => run(fd));
      }}
    >
      {children}
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving..." : submit}</button>
    </form>
  );
}
