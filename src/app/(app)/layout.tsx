import { requireUser, ROLE_LABELS } from "@/lib/auth";
import { navFor } from "@/lib/nav";
import { logout } from "../login/actions";
import { SideNav } from "@/components/side-nav";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const items = navFor(user.roles).map(({ href, label, mm }) => ({ href, label, mm }));
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex flex-col border-b border-zinc-200 bg-white md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 font-bold text-white">日</div>
          <div>
            <div className="text-sm font-semibold leading-tight">Nihongo School</div>
            <div className="text-xs text-zinc-500">Management System</div>
          </div>
        </div>
        <div className="md:min-h-0 md:flex-1 md:overflow-y-auto">
          <SideNav items={items} />
        </div>
        <div className="border-t border-zinc-100 px-5 py-4">
          <div className="text-sm font-medium">{user.name}</div>
          <div className="mb-2 text-xs text-zinc-500">{user.roles.map((r) => ROLE_LABELS[r]).join(" · ")}</div>
          <form action={logout}>
            <button className="btn-secondary btn-sm w-full">Log out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 md:p-8">{children}</main>
    </div>
  );
}
