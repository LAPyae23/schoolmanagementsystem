import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, gte, sql, sum } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireUser } from "@/lib/auth";
import { mmk, monthRange, thisMonth } from "@/lib/format";
import { PageHeader, Stat, Badge, statusColor } from "@/components/ui";
import { extractFeatures } from "@/lib/ml/features";
import { predictRisk } from "@/lib/ml/predict";

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const { denied } = await searchParams;
  if (user.roles.length === 1 && user.roles[0] === "student") redirect("/my");
  const { start, startStr } = monthRange(thisMonth());

  const isFinance = hasRole(user, "admin", "accountant", "payment_verifier", "report_staff");
  const isTeacher = hasRole(user, "admin", "teacher");
  const isPage = hasRole(user, "admin", "page_admin");

  const [[students], [classCount], income, pending, newInq] = await Promise.all([
    db.select({ n: count() }).from(s.enrollments).where(eq(s.enrollments.status, "active")),
    db.select({ n: count() }).from(s.classes),
    isFinance
      ? db.select({ total: sum(s.payments.amount) }).from(s.payments).where(and(eq(s.payments.status, "verified"), gte(s.payments.paidAt, startStr)))
      : Promise.resolve([{ total: null }]),
    isFinance ? db.select({ n: count() }).from(s.payments).where(eq(s.payments.status, "pending")) : Promise.resolve([{ n: 0 }]),
    isPage ? db.select({ n: count() }).from(s.inquiries).where(eq(s.inquiries.status, "new")) : Promise.resolve([{ n: 0 }]),
  ]);

  // classes for this teacher (admin sees all)
  const myClasses = isTeacher
    ? await db
        .select({ id: s.classes.id, name: s.classes.name, schedule: s.classes.schedule })
        .from(s.classes)
        .where(hasRole(user, "admin") ? sql`true` : eq(s.classes.teacherId, user.id))
    : [];

  const atRisk = isTeacher
    ? (await extractFeatures(hasRole(user, "admin") ? undefined : myClasses.map((c) => c.id)))
        .map((f) => ({ f, r: predictRisk(f) }))
        .filter((x) => x.r.level === "high")
        .sort((a, b) => b.r.score - a.r.score)
        .slice(0, 6)
    : [];

  return (
    <div>
      <PageHeader title={`Hello, ${user.name}`} mm={`ဒီနေ့ ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`} />
      {denied && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">ဒီစာမျက်နှာကို ဝင်ခွင့်မရှိပါ။ (You don&apos;t have permission for that page.)</div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active students" value={students.n} hint="ကျောင်းသား" />
        <Stat label="Classes" value={classCount.n} hint="အတန်း" />
        {isFinance && <Stat label={`Income (${start.toLocaleString("en", { month: "short" })})`} value={mmk(Number(income[0].total ?? 0))} hint="Verified payments" tone="good" />}
        {isFinance && <Stat label="Payments to verify" value={pending[0].n} hint="ငွေစစ်ရန်" tone={pending[0].n ? "warn" : "default"} />}
        {isPage && <Stat label="New inquiries" value={newInq[0].n} hint="စာပြန်ရန်" tone={newInq[0].n ? "warn" : "default"} />}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {isTeacher && (
          <div className="card">
            <h2 className="h2">{hasRole(user, "admin") ? "All classes" : "My classes"}</h2>
            <ul className="divide-y divide-zinc-100">
              {myClasses.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2">
                  <div>
                    <Link href={`/classes/${c.id}`} className="font-medium hover:text-brand-600">{c.name}</Link>
                    <div className="text-xs text-zinc-500">{c.schedule}</div>
                  </div>
                  <Link href={`/classes/${c.id}?tab=attendance`} className="btn-secondary btn-sm">Roll call</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {isTeacher && (
          <div className="card">
            <div className="flex items-center justify-between">
              <h2 className="h2">AI alert: students at high risk</h2>
              <Link href="/risk" className="text-sm text-brand-600 hover:underline">See all →</Link>
            </div>
            {atRisk.length === 0 ? (
              <p className="muted">No high-risk students right now. 🎉</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {atRisk.map(({ f, r }) => (
                  <li key={`${f.studentId}-${f.className}`} className="py-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{f.name}</span>
                      <Badge color={statusColor(r.level)}>{Math.round(r.score * 100)}% risk</Badge>
                    </div>
                    <div className="text-xs text-zinc-500">{f.className} · {r.reasons.join(", ")}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
