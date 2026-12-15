import { and, eq, gte, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { mmk, monthRange, pct, safeMonth } from "@/lib/format";
import { PageHeader, Stat, Bar } from "@/components/ui";
import { PrintButton } from "@/components/print-button";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requireRole("admin", "accountant", "report_staff");
  const sp = await searchParams;
  const month = safeMonth(sp.month);
  const { start, end, startStr, endStr } = monthRange(month);

  const [pays, exps, sals, att, asg, subs, inq, enr, classes] = await Promise.all([
    db.select().from(s.payments).where(and(eq(s.payments.status, "verified"), gte(s.payments.paidAt, startStr), lt(s.payments.paidAt, endStr))),
    db.select().from(s.expenses).where(and(gte(s.expenses.date, startStr), lt(s.expenses.date, endStr))),
    db.select().from(s.salaries).where(eq(s.salaries.month, month)),
    db.select({ status: s.attendance.status, classId: s.sessions.classId }).from(s.attendance).innerJoin(s.sessions, eq(s.sessions.id, s.attendance.sessionId)).where(and(gte(s.sessions.date, startStr), lt(s.sessions.date, endStr))),
    db.select().from(s.assignments).where(and(gte(s.assignments.deadline, start), lt(s.assignments.deadline, end))),
    db.select().from(s.submissions),
    db.select().from(s.inquiries).where(and(gte(s.inquiries.createdAt, start), lt(s.inquiries.createdAt, end))),
    db.select().from(s.enrollments),
    db.select({ id: s.classes.id, name: s.classes.name }).from(s.classes),
  ]);

  const income = pays.reduce((a, p) => a + p.amount, 0);
  const expense = exps.reduce((a, e) => a + e.amount, 0) + sals.reduce((a, x) => a + x.amount, 0);
  const attendRate = att.length ? att.filter((a) => a.status === "present" || a.status === "late").length / att.length : 0;
  const activeStudents = enr.filter((e) => e.status === "active").length;
  const now = new Date();
  const asgDue = asg.filter((a) => a.deadline <= now); // homework not due yet is not counted as missing
  const due = asgDue.reduce((a, x) => a + enr.filter((e) => e.classId === x.classId && e.status === "active").length, 0);
  const submitted = subs.filter((x) => asgDue.some((a) => a.id === x.assignmentId)).length;
  const channels = ["facebook", "viber", "tiktok", "telegram", "other"] as const;
  const byChannel = channels.map((c) => ({ c, n: inq.filter((i) => i.channel === c).length, reg: inq.filter((i) => i.channel === c && i.status === "registered").length }));
  const maxCh = Math.max(1, ...byChannel.map((x) => x.n));

  return (
    <div>
      <PageHeader title={`Monthly Report — ${month}`} mm="လချုပ် အစီရင်ခံစာ">
        <form className="flex gap-2 print:hidden"><input type="month" name="month" defaultValue={month} className="input" /><button className="btn-secondary">Show</button></form>
        <PrintButton />
      </PageHeader>

      <h2 className="h2">Money</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Income (verified fees)" value={mmk(income)} tone="good" hint={`${pays.length} payments`} />
        <Stat label="Expenses + salaries" value={mmk(expense)} tone="warn" />
        <Stat label="Profit" value={mmk(income - expense)} tone={income - expense >= 0 ? "good" : "bad"} />
        <Stat label="Active students (today)" value={activeStudents} />
      </div>

      {sals.length === 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Salaries for {month} are not calculated yet, so profit is higher than real. The accountant should press “Calculate salaries” on Salaries &amp; Expenses.
        </p>
      )}

      <h2 className="h2 mt-6">Learning</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Attendance rate" value={att.length ? pct(attendRate) : "-"} tone={attendRate < 0.75 ? "warn" : "good"} hint={`${att.length} marks`} />
        <Stat label="Homework completion" value={due ? pct(submitted / due) : "-"} hint={`${submitted}/${due} submissions`} />
        <Stat label="New inquiries" value={inq.length} hint={`${inq.filter((i) => i.status === "registered").length} registered`} />
        <Stat label="Conversion" value={inq.length ? pct(inq.filter((i) => i.status === "registered").length / inq.length) : "-"} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="h2">Inquiries by channel</h2>
          {byChannel.map(({ c, n, reg }) => (
            <div key={c} className="mb-3">
              <div className="flex justify-between text-sm capitalize"><span>{c}</span><span>{n} ({reg} registered)</span></div>
              <Bar value={n} max={maxCh} />
            </div>
          ))}
        </div>
        <div className="card">
          <h2 className="h2">Attendance by class</h2>
          {classes.map((c) => {
            const mine = att.filter((a) => a.classId === c.id);
            const r = mine.length ? mine.filter((a) => a.status === "present" || a.status === "late").length / mine.length : 0;
            return (
              <div key={c.id} className="mb-3">
                <div className="flex justify-between text-sm"><span>{c.name}</span><span>{mine.length ? pct(r) : "-"}</span></div>
                <Bar value={r} color={r < 0.7 ? "bg-amber-500" : "bg-emerald-500"} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
