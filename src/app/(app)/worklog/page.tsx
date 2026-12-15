import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDate, monthRange, safeMonth, today } from "@/lib/format";
import { SHIFT_INFO } from "@/lib/shifts";
import { PageHeader, Badge, statusColor, Stat, Empty } from "@/components/ui";
import { addWorkLog, deleteWorkLog, reviewWorkLog } from "./actions";

export default async function WorkLogPage({ searchParams }: PageProps<"/worklog">) {
  const user = await requireRole("admin", "accountant", "payment_verifier", "content_editor", "report_staff");
  const isAdmin = hasRole(user, "admin");
  const sp = await searchParams;
  const month = safeMonth(sp.month);
  const { startStr, endStr } = monthRange(month);

  const rows = await db
    .select({ w: s.workLogs, name: s.users.name })
    .from(s.workLogs)
    .innerJoin(s.users, eq(s.users.id, s.workLogs.staffId))
    .where(and(gte(s.workLogs.date, startStr), lt(s.workLogs.date, endStr), isAdmin ? undefined : eq(s.workLogs.staffId, user.id)))
    .orderBy(desc(s.workLogs.date));

  const approved = rows.filter((r) => r.w.status === "approved").reduce((a, r) => a + r.w.hours, 0);
  const pending = rows.filter((r) => r.w.status === "pending");

  return (
    <div>
      <PageHeader title="Work Hours" mm="အလုပ်ချိန် မှတ်တမ်း (စာရင်းကိုင် / ငွေစစ် / Content / လချုပ်)">
        <form className="flex gap-2"><input type="month" name="month" defaultValue={month} className="input" /><button className="btn-secondary">Show</button></form>
      </PageHeader>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Approved hours" value={approved} tone="good" hint="These hours are paid" />
        <Stat label="Waiting for approval" value={pending.length} tone={pending.length ? "warn" : "default"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card overflow-x-auto xl:col-span-2">
          <table className="table">
            <thead><tr><th>Date</th>{isAdmin && <th>Staff</th>}<th>Shift</th><th>Hours</th><th>Note</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map(({ w, name }) => (
                <tr key={w.id}>
                  <td className="text-xs">{fmtDate(w.date)}</td>
                  {isAdmin && <td>{name}</td>}
                  <td className="text-xs">{w.shift ? SHIFT_INFO[w.shift].label : "-"}</td>
                  <td className="font-medium">{w.hours}</td>
                  <td className="text-xs">{w.note}</td>
                  <td>
                    {isAdmin && w.status === "pending" ? (
                      <form action={reviewWorkLog} className="flex gap-1">
                        <input type="hidden" name="id" value={w.id} />
                        <button name="decision" value="approved" className="btn btn-sm">Approve</button>
                        <button name="decision" value="rejected" className="btn-secondary btn-sm">Reject</button>
                      </form>
                    ) : !isAdmin && w.status === "pending" ? (
                      <form action={deleteWorkLog} className="flex items-center gap-1">
                        <Badge color="amber">pending</Badge>
                        <input type="hidden" name="id" value={w.id} />
                        <button className="btn-secondary btn-sm">Delete</button>
                      </form>
                    ) : (
                      <Badge color={statusColor(w.status === "approved" ? "verified" : w.status)}>{w.status}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty>No work hours this month.</Empty>}
        </div>

        {!isAdmin && (
          <form action={addWorkLog} className="card h-fit space-y-3">
            <h2 className="h2">Record my work</h2>
            {typeof sp.error === "string" && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{sp.error}</p>}
            {sp.saved && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">Saved. Waiting for admin approval.</p>}
            <div><label className="label">Date</label><input name="date" type="date" defaultValue={today()} max={today()} className="input" required /></div>
            <div>
              <label className="label">Shift</label>
              <select name="shift" className="input">
                <option value="">— custom hours —</option>
                {Object.entries(SHIFT_INFO).map(([k, v]) => <option key={k} value={k}>{v.mm} ({v.hours} h)</option>)}
              </select>
            </div>
            <div><label className="label">Hours (only if not a full shift)</label><input name="hours" type="number" step="0.5" min="0" max="12" className="input" placeholder="e.g. 2.5" /></div>
            <input name="note" className="input" placeholder="What did you do? (verified 12 payments...)" />
            <button className="btn">Save</button>
            <p className="text-xs text-zinc-500">Admin approves your hours. Approved hours × your hourly rate = your pay.</p>
          </form>
        )}
        {isAdmin && (
          <div className="card h-fit text-sm text-zinc-600">
            <h2 className="h2">How pay is calculated</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><b>Teacher:</b> roll-call hours × rate</li>
              <li><b>Page admin:</b> scheduled page shifts × shift hours × rate</li>
              <li><b>Accountant / payment verifier / content / report:</b> approved work hours × rate</li>
              <li>Everyone: + monthly base (if any)</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
