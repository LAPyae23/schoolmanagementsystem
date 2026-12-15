"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SideNav({ items }: { items: { href: string; label: string; mm: string }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:pb-40">
      {items.map((i) => {
        const active = path === i.href || path.startsWith(i.href + "/");
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            <div>{i.label}</div>
            <div className="hidden text-[11px] text-zinc-500 md:block">{i.mm}</div>
          </Link>
        );
      })}
    </nav>
  );
}
