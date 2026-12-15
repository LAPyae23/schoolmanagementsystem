import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, mm, children }: { title: string; mm?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {mm && <p className="muted">{mm}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone = "default", href }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "good" | "warn" | "bad"; href?: string }) {
  const tones = { default: "text-zinc-900", good: "text-emerald-700", warn: "text-amber-700", bad: "text-red-700" };
  const body = (
    <>
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${tones[tone]}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="card block transition hover:ring-2 hover:ring-brand-200">{body}</Link>
  ) : (
    <div className="card">{body}</div>
  );
}

const BADGE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  gray: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({ children, color = "gray" }: { children: ReactNode; color?: keyof typeof BADGE }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE[color]}`}>{children}</span>;
}

export const statusColor = (s: string): keyof typeof BADGE =>
  ({
    present: "green", verified: "green", registered: "green", posted: "green", low: "green", active: "green",
    late: "amber", pending: "amber", contacted: "amber", medium: "amber", draft: "amber", review: "blue",
    absent: "red", rejected: "red", lost: "red", high: "red", dropped: "red",
    leave: "blue", new: "blue", idea: "gray", completed: "purple",
  })[s] ?? "gray";

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-zinc-500">{children}</p>;
}

export function Bar({ value, max = 1, color = "bg-brand-500" }: { value: number; max?: number; color?: string }) {
  const w = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div className="h-2 w-full rounded-full bg-zinc-100">
      <div className={`h-2 rounded-full ${color}`} style={{ width: `${w}%` }} />
    </div>
  );
}
