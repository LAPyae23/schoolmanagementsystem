import { and, eq, gte, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { today } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { PendingButton, ShiftSelect } from "@/components/shift-cell";
import { autoSchedule, setShift } from "./actions";

const SHIFTS = [["morning", "Morning 8-12"], ["afternoon", "Afternoon 12-5"], ["evening", "Evening 5-9"]] as const;

export default async function ShiftsPage({ searchParams }: PageProps<"/shifts">) {
  const user = await requireRole("admin", "page_admin");
  const sp = await searchParams;
  const startStr = typeof sp.start === "string" ? sp.start : today();
  const start = new Date(startStr);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });
  const end = days[6].toISOString().slice(0, 10);
  const rows = await db
    .select({ sh: s.pageShifts, name: s.users.name })
    .from(s.pageShifts)
    .innerJoin(s.users, eq(s.users.id, s.pageShifts.staffId))
    .where(and(gte(s.pageShifts.date, startStr), lt(s.pageShifts.date, new Date(new Date(end).getTime() + 86400000).toISOString().slice(0, 10))));

  const isAdmin = hasRole(user, "admin");
  const pageAdmins = isAdmin
    ? await db
        .select({ id: s.users.id, name: s.users.name })
        .from(s.users)
        .innerJoin(s.userRoles, and(eq(s.userRoles.userId, s.users.id), eq(s.userRoles.role, "page_admin")))
        .where(eq(s.users.active, true))
        .orderBy(s.users.name)
    : [];

  return (
    <div>
      <PageHeader title="Page Shifts" mm="Page စာဖြေ အလှည့်ဇယား (အားတဲ့အချိန်အလိုက်)">
        <form className="flex gap-2"><input type="date" name="start" defaultValue={startStr} className="input" /><button className="btn-secondary">Show week</button></form>
        {isAdmin && (
          <form action={autoSchedule}><input type="hidden" name="start" value={startStr} /><PendingButton busy="Scheduling...">Auto-schedule this week</PendingButton></form>
        )}
      </PageHeader>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Shift</th>{days.map((d) => <th key={d.toISOString()}>{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</th>)}</tr></thead>
          <tbody>
            {SHIFTS.map(([key, label]) => (
              <tr key={key}>
                <td className="font-medium">{label}</td>
                {days.map((d) => {
                  const iso = d.toISOString().slice(0, 10);
                  const r = rows.find((x) => x.sh.date === iso && x.sh.shift === key);
                  return (
                    <td key={iso} className={r ? (r.sh.staffId === user.id ? "bg-brand-50 font-medium text-brand-700" : "") : "text-red-500"}>
                      {isAdmin ? (
                        <form action={setShift}>
                          <input type="hidden" name="date" value={iso} />
                          <input type="hidden" name="shift" value={key} />
                          <ShiftSelect value={r?.sh.staffId ?? null} people={pageAdmins} />
                        </form>
                      ) : r ? r.name : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-zinc-500">
          Algorithm: for each day and shift, pick a page admin who said they are free then, choosing the one with the fewest shifts so far (fair rotation). Red “—” means nobody is free; ask the team to update their free time.{isAdmin && " Admin: click a name to change who works that shift."}
        </p>
      </div>
    </div>
  );
}
