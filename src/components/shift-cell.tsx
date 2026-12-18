"use client";

import { useFormStatus } from "react-dom";

/** A submit button that says it is working, so a slow save does not look like a dead click. */
export function PendingButton({ children, busy, className = "btn" }: { children: React.ReactNode; busy: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending}>
      {pending ? busy : children}
    </button>
  );
}

/** The person picker inside one shift cell: changing it saves at once. */
export function ShiftSelect({ value, people }: { value: number | null; people: { id: number; name: string }[] }) {
  const { pending } = useFormStatus();
  return (
    <select
      key={value ?? "none"}
      name="staffId"
      defaultValue={value ?? ""}
      disabled={pending}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className={`w-full min-w-28 cursor-pointer rounded-md border border-transparent bg-transparent px-1 py-1 text-sm hover:border-zinc-300 focus:border-brand-400 focus:outline-none ${value ? "" : "text-red-500"} ${pending ? "opacity-50" : ""}`}
    >
      <option value="">— nobody</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  );
}
