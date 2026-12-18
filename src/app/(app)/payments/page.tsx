import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDate, mmk, today } from "@/lib/format";
import { PageHeader, Badge, statusColor, Stat } from "@/components/ui";
import { recordPayment, reviewPayment } from "./actions";

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const user = await requireRole("admin", "accountant", "payment_verifier");
  const { status } = await searchParams;
  const canVerify = hasRole(user, "admin", "payment_verifier");
  const recorder = alias(s.users, "recorder");

  const all = await db
    .select({ p: s.payments, student: s.users.name, cls: s.classes.name, recorder: recorder.name })
    .from(s.payments)
    .innerJoin(s.users, eq(s.users.id, s.payments.studentId))
    .leftJoin(s.classes, eq(s.classes.id, s.payments.classId))
    .leftJoin(recorder, eq(recorder.id, s.payments.recordedBy))
    .orderBy(desc(s.payments.paidAt), desc(s.payments.id));
  const list = typeof status === "string" ? all.filter((x) => x.p.status === status) : all;

  const students = await db
    .select({ id: s.users.id, name: s.users.name, classId: s.enrollments.classId, cls: s.classes.name })
    .from(s.enrollments)
    .innerJoin(s.users, eq(s.users.id, s.enrollments.studentId))
    .innerJoin(s.classes, eq(s.classes.id, s.enrollments.classId))
    .orderBy(s.users.name);

  const pending = all.filter((x) => x.p.status === "pending");
  return (
    <div>
      <PageHeader title="Payments" mm="ကျောင်းလခ လက်ခံခြင်းနှင့် ငွေစစ်ခြင်း">
        {[["", "All"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"]].map(([v, l]) => (
          <a key={l} href={v ? `/payments?status=${v}` : "/payments"} className={(status ?? "") === v ? "btn btn-sm" : "btn-secondary btn-sm"}>{l}</a>
        ))}
      </PageHeader>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Waiting to verify" value={pending.length} hint={mmk(pending.reduce((a, x) => a + x.p.amount, 0))} tone={pending.length ? "warn" : "good"} />
        <Stat label="Verified total" value={mmk(all.filter((x) => x.p.status === "verified").reduce((a, x) => a + x.p.amount, 0))} tone="good" />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card overflow-x-auto xl:col-span-2">
          <table className="table">
            <thead><tr><th>Date</th><th>Student</th><th>Amount</th><th>Method / Ref</th><th>Recorded by</th><th>Status</th></tr></thead>
            <tbody>
              {list.map(({ p, student, cls, recorder }) => (
                <tr key={p.id}>
                  <td className="text-xs">{fmtDate(p.paidAt)}</td>
                  <td>{student}<div className="text-xs text-zinc-500">{cls}</div></td>
                  <td className="font-medium">{mmk(p.amount)}</td>
                  <td className="text-xs">{p.method}<div className="text-zinc-500">{p.reference}</div></td>
                  <td className="text-xs">{recorder ?? "-"}</td>
                  <td>
                    {p.status === "pending" && canVerify && (p.recordedBy !== user.id || hasRole(user, "admin")) ? (
                      <form action={reviewPayment} className="flex gap-1">
                        <input type="hidden" name="paymentId" value={p.id} />
                        <button name="decision" value="verified" className="btn btn-sm">Verify</button>
                        <button name="decision" value="rejected" className="btn-secondary btn-sm">Reject</button>
                      </form>
                    ) : (
                      <Badge color={statusColor(p.status)}>{p.status}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form action={recordPayment} className="card h-fit space-y-3">
          <h2 className="h2">Record a payment</h2>
          <select name="studentId" className="input" required>
            {students.map((x) => <option key={`${x.id}-${x.classId}`} value={x.id}>{x.name} — {x.cls}</option>)}
          </select>
          <select name="classId" className="input">
            <option value="">(class)</option>
            {[...new Map(students.map((x) => [x.classId, x.cls]))].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input name="amount" type="number" min="1" max="1000000000" className="input" placeholder="Amount (Ks)" required />
            <select name="method" className="input">{["KPay", "WavePay", "AYA Pay", "CB Pay", "Bank transfer", "Cash"].map((m) => <option key={m}>{m}</option>)}</select>
          </div>
          <input name="reference" className="input" placeholder="Transaction ID / screenshot link" />
          <input name="paidAt" type="date" defaultValue={today()} max={today()} required className="input" />
          <button className="btn">Save (status: pending)</button>
          <p className="text-xs text-zinc-500">A different person (payment verifier) checks and verifies it.</p>
        </form>
      </div>
    </div>
  );
}
