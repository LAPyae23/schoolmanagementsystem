import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { fmtDate, mmk, monthRange, thisMonth, today } from "@/lib/format";
import { PageHeader, Badge, Stat } from "@/components/ui";
import { addExpense, generateSalaries, markSalaryPaid } from "./actions";

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  await requireRole("admin", "accountant");
  const sp = await searchParams;
  const month = typeof sp.month === "string" ? sp.month : thisMonth();
  const { startStr, endStr } = monthRange(month);

  const [salaries, expenses] = await Promise.all([
    db.select({ sal: s.salaries, name: s.users.name }).from(s.salaries).innerJoin(s.users, eq(s.users.id, s.salaries.staffId)).where(eq(s.salaries.month, month)),
    db.select().from(s.expenses).where(and(gte(s.expenses.date, startStr), lt(s.expenses.date, endStr))).orderBy(desc(s.expenses.date)),
  ]);
  const salTotal = salaries.reduce((a, x) => a + x.sal.amount, 0);
  const expTotal = expenses.reduce((a, x) => a + x.amount, 0);

  return (
    <div>
      <PageHeader title="Salaries & Expenses" mm="စာရင်းမှတ်">
        <form className="flex gap-2"><input type="month" name="month" defaultValue={month} className="input" /><button className="btn-secondary">Show</button></form>
      </PageHeader>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Salaries" value={mmk(salTotal)} hint={`${salaries.filter((x) => !x.sal.paid).length} unpaid`} />
        <Stat label="Other expenses" value={mmk(expTotal)} />
        <Stat label="Total cost" value={mmk(salTotal + expTotal)} tone="warn" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="h2 mb-0">Salaries — {month}</h2>
            <form action={generateSalaries}><input type="hidden" name="month" value={month} /><button className="btn btn-sm">Calculate salaries</button></form>
          </div>
          <table className="table">
            <thead><tr><th>Staff</th><th>Hours (from)</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              {salaries.map(({ sal, name }) => (
                <tr key={sal.id}>
                  <td>{name}</td>
                  <td className="text-xs">
                    <span className="font-medium">{sal.hours} h</span>
                    <div className="text-zinc-500">
                      {[sal.teachingHours && `${sal.teachingHours} teaching`, sal.shiftHours && `${sal.shiftHours} page shifts`, sal.logHours && `${sal.logHours} work log`].filter(Boolean).join(" · ") || "base only"}
                    </div>
                  </td>
                  <td className="font-medium">{mmk(sal.amount)}</td>
                  <td>{sal.paid ? <Badge color="green">paid</Badge> : (
                    <form action={markSalaryPaid}><input type="hidden" name="id" value={sal.id} /><button className="btn-secondary btn-sm">Mark paid</button></form>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-zinc-500">
            Salary = monthly base + hours × hourly rate. Teacher hours come from roll call, page admin hours from the page shift schedule (morning 4 h, afternoon 5 h, evening 4 h), and accountant / payment verifier / content / report hours from approved Work Hours.
          </p>
        </div>

        <div className="card">
          <h2 className="h2">Expenses — {month}</h2>
          <table className="table">
            <thead><tr><th>Date</th><th>Category</th><th>Note</th><th>Amount</th></tr></thead>
            <tbody>
              {expenses.map((e) => <tr key={e.id}><td className="text-xs">{fmtDate(e.date)}</td><td>{e.category}</td><td className="text-xs">{e.note}</td><td>{mmk(e.amount)}</td></tr>)}
            </tbody>
          </table>
          <form action={addExpense} className="mt-4 grid gap-2 sm:grid-cols-2">
            <select name="category" className="input">{["Facebook Ads", "Zoom subscription", "Books & materials", "Internet", "Printing", "Other"].map((c) => <option key={c}>{c}</option>)}</select>
            <input name="amount" type="number" className="input" placeholder="Amount (Ks)" required />
            <input name="date" type="date" defaultValue={today()} className="input" />
            <input name="note" className="input" placeholder="Note" />
            <button className="btn sm:col-span-2">Add expense</button>
          </form>
        </div>
      </div>
    </div>
  );
}
