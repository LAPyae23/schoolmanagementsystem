"use client";

import { useActionState, type ReactNode } from "react";

type Result = { ok?: string; error?: string } | undefined;

/** A form that shows the success / error message returned by its server action. */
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
  return (
    <form action={run} className={className}>
      {children}
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? "Saving..." : submit}</button>
    </form>
  );
}
