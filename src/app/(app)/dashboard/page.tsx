import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, gte, inArray, isNull, lt, lte, ne, sql, sum } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireUser } from "@/lib/auth";
import { daysFromToday, fmtDate, mmk, monthRange, riskPct, thisMonth, today } from "@/lib/format";
import { SHIFT_INFO } from "@/lib/shifts";
import { PageHeader, Stat, Badge, statusColor } from "@/components/ui";
import { extractFeatures } from "@/lib/ml/features";
import { predictRisk } from "@/lib/ml/predict";

const OFFICE = ["accountant", "payment_verifier", "content_editor", "report_staff"] as const;

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const { denied } = await searchParams;
  if (user.roles.length === 1 && user.roles[0] === "student") redirect("/my");

  const isAdmin = hasRole(user, "admin");
  const isTeacher = hasRole(user, "teacher");
  const isPage = hasRole(user, "page_admin");
  const isContent = hasRole(user, "content_editor");
  const isAcc = hasRole(user, "accountant");
  const isPv = hasRole(user, "payment_verifier");
  const isReport = hasRole(user, "report_staff");
  const isOffice = hasRole(user, ...OFFICE);

  const month = thisMonth();
  const { start, startStr, endStr } = monthRange(month);
  const day = today();
  const weekEnd = daysFromToday(6);
  const monthName = start.toLocaleString("en", { month: "short" });

  /* ---------- numbers every role may need (only queried when shown) ---------- */
  const one = async <T,>(on: boolean, q: () => Promise<T>, empty: T) => (on ? q() : empty);
  const [profile] = await db.select().from(s.staffProfiles).where(eq(s.staffProfiles.userId, user.id));
  const rate = profile?.hourlyRate ?? 0;

  const [activeStudents, classCount, income, pendingPays, newInq, pendingLogs, unpaidSal] = await Promise.all([
    one(isAdmin || isReport, async () => (await db.select({ n: count() }).from(s.enrollments).where(eq(s.enrollments.status, "active")))[0].n, 0),
    one(isAdmin || isReport, async () => (await db.select({ n: count() }).from(s.classes))[0].n, 0),
    one(isAdmin || isAcc || isPv || isReport, async () =>
      Number((await db.select({ t: sum(s.payments.amount) }).from(s.payments).where(and(eq(s.payments.status, "verified"), gte(s.payments.paidAt, startStr), lt(s.payments.paidAt, endStr))))[0].t ?? 0), 0),
    one(isAdmin || isAcc || isPv, async () => (await db.select({ n: count() }).from(s.payments).where(eq(s.payments.status, "pending")))[0].n, 0),
    one(isAdmin || isPage, async () => (await db.select({ n: count() }).from(s.inquiries).where(eq(s.inquiries.status, "new")))[0].n, 0),
    one(isAdmin, async () => (await db.select({ n: count() }).from(s.workLogs).where(eq(s.workLogs.status, "pending")))[0].n, 0),
    one(isAdmin || isAcc, async () => (await db.select({ n: count(), t: sum(s.salaries.amount) }).from(s.salaries).where(and(eq(s.salaries.month, month), eq(s.salaries.paid, false))))[0], { n: 0, t: null as string | null }),
  ]);

  /* ---------- teacher ---------- */
  const myClasses = isAdmin || isTeacher
    ? await db.select({ id: s.classes.id, name: s.classes.name, schedule: s.classes.schedule }).from(s.classes).where(isAdmin ? sql`true` : eq(s.classes.teacherId, user.id))
    : [];
  const myClassIds = myClasses.map((c) => c.id);
  const [myStudents, toGrade, teachHours] = isTeacher && myClassIds.length
    ? await Promise.all([
        db.select({ n: count() }).from(s.enrollments).where(and(inArray(s.enrollments.classId, myClassIds), eq(s.enrollments.status, "active"))).then((r) => r[0].n),
        db.select({ n: count() }).from(s.submissions).innerJoin(s.assignments, eq(s.assignments.id, s.submissions.assignmentId)).where(and(inArray(s.assignments.classId, myClassIds), isNull(s.submissions.score))).then((r) => r[0].n),
        db.select({ t: sum(s.sessions.hours) }).from(s.sessions).where(and(inArray(s.sessions.classId, myClassIds), gte(s.sessions.date, startStr), lt(s.sessions.date, endStr))).then((r) => Number(r[0].t ?? 0)),
      ])
    : [0, 0, 0];
  const highRisk = isAdmin || isTeacher
    ? (await extractFeatures(isAdmin ? undefined : myClassIds))
        .map((f) => ({ f, r: predictRisk(f) }))
        .filter((x) => x.r.level === "high")
        .sort((a, b) => b.r.score - a.r.score)
    : [];
  const atRisk = highRisk.slice(0, 6); // the card lists the top 6; the count shows all

  /* ---------- page admin ---------- */
  const myShifts = isPage
    ? await db.select().from(s.pageShifts).where(and(eq(s.pageShifts.staffId, user.id), gte(s.pageShifts.date, day), lte(s.pageShifts.date, weekEnd))).orderBy(s.pageShifts.date)
    : [];
  const shiftHoursDone = isPage
    ? (await db.select().from(s.pageShifts).where(and(eq(s.pageShifts.staffId, user.id), gte(s.pageShifts.date, startStr), lte(s.pageShifts.date, day))))
        .reduce((a, x) => a + SHIFT_INFO[x.shift].hours, 0)
    : 0;

  /* ---------- content editor ---------- */
  const posts = isContent ? await db.select().from(s.contentPosts).where(ne(s.contentPosts.status, "posted")) : [];
  const dueSoon = posts.filter((p) => p.plannedDate && p.plannedDate <= weekEnd).sort((a, b) => String(a.plannedDate).localeCompare(String(b.plannedDate)));

  /* ---------- office staff: my work hours ---------- */
  const myLogs = isOffice
    ? await db.select().from(s.workLogs).where(and(eq(s.workLogs.staffId, user.id), gte(s.workLogs.date, startStr), lt(s.workLogs.date, endStr)))
    : [];
  const myApproved = myLogs.filter((w) => w.status === "approved").reduce((a, w) => a + w.hours, 0);
  const myWaiting = myLogs.filter((w) => w.status === "pending").length;

  const roleNote = isAdmin
    ? "Admin / Manager"
    : isTeacher ? "ဆရာမ — roll call, homework, test scores"
    : isPage ? "Page admin — Facebook / Viber / TikTok / Telegram"
    : isContent ? "Content editor — posts and videos"
    : isAcc ? "စာရင်းကိုင် — fees, salaries, expenses"
    : isPv ? "ငွေစစ် — check payments"
    : isReport ? "လချုပ် — monthly report" : "";

  return (
    <div>
      <PageHeader title={`Hello, ${user.name}`} mm={`ဒီနေ့ ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · ${roleNote}`} />
      {denied && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">ဒီစာမျက်နှာကို ဝင်ခွင့်မရှိပါ။ (You don&apos;t have permission for that page.)</div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {/* admin */}
        {isAdmin && <>
          <Stat label="Active students" value={activeStudents} hint="ကျောင်းသား" href="/students" />
          <Stat label={`Income (${monthName})`} value={mmk(income)} hint="Verified payments" tone="good" href="/reports" />
          <Stat label="Payments to verify" value={pendingPays} hint="ငွေစစ်ရန်" tone={pendingPays ? "warn" : "default"} href="/payments?status=pending" />
          <Stat label="Work hours to approve" value={pendingLogs} hint="အလုပ်ချိန် approve ရန်" tone={pendingLogs ? "warn" : "default"} href="/worklog" />
          <Stat label="New inquiries" value={newInq} hint="စာပြန်ရန်" tone={newInq ? "warn" : "default"} href="/inquiries?status=new" />
          <Stat label="Classes" value={classCount} hint="အတန်း" href="/classes" />
          <Stat label="Unpaid salaries" value={unpaidSal.n} hint={mmk(Number(unpaidSal.t ?? 0))} tone={unpaidSal.n ? "warn" : "default"} href="/finance" />
        </>}

        {/* teacher */}
        {isTeacher && <>
          <Stat label="My students" value={myStudents} hint={`${myClasses.length} class${myClasses.length === 1 ? "" : "es"}`} href="/classes" />
          <Stat label="Homework to grade" value={toGrade} hint="အမှတ်ပေးရန်" tone={toGrade ? "warn" : "default"} href={myClassIds[0] ? `/classes/${myClassIds[0]}?tab=homework` : "/classes"} />
          <Stat label={`Teaching hours (${monthName})`} value={teachHours} hint={`≈ ${mmk(teachHours * rate)} pay`} href="/classes" />
          <Stat label="High-risk students" value={highRisk.length} hint="AI alert" tone={highRisk.length ? "bad" : "good"} href="/risk" />
        </>}

        {/* page admin */}
        {isPage && <>
          <Stat label="New inquiries" value={newInq} hint="စာပြန်ရန်" tone={newInq ? "warn" : "default"} href="/inquiries?status=new" />
          <Stat label="My shifts (next 7 days)" value={myShifts.length} hint="အလှည့်" href="/shifts" />
          <Stat label={`Shift hours (${monthName})`} value={shiftHoursDone} hint={`≈ ${mmk(shiftHoursDone * rate)} pay`} href="/shifts" />
        </>}

        {/* content editor */}
        {isContent && <>
          <Stat label="Ideas" value={posts.filter((p) => p.status === "idea").length} href="/content" />
          <Stat label="Drafts" value={posts.filter((p) => p.status === "draft").length} href="/content" />
          <Stat label="In review" value={posts.filter((p) => p.status === "review").length} tone={posts.some((p) => p.status === "review") ? "warn" : "default"} href="/content" />
        </>}

        {/* accountant */}
        {isAcc && <>
          <Stat label={`Income (${monthName})`} value={mmk(income)} hint="Verified payments" tone="good" href="/reports" />
          <Stat label="Waiting for verifier" value={pendingPays} hint="ငွေစစ် စစ်နေဆဲ" tone={pendingPays ? "warn" : "default"} href="/payments?status=pending" />
          <Stat label={`Unpaid salaries (${monthName})`} value={unpaidSal.n} hint={mmk(Number(unpaidSal.t ?? 0))} tone={unpaidSal.n ? "warn" : "default"} href="/finance" />
        </>}

        {/* payment verifier */}
        {isPv && <>
          <Stat label="Payments to verify" value={pendingPays} hint="ငွေစစ်ရန်" tone={pendingPays ? "warn" : "good"} href="/payments?status=pending" />
          <Stat label={`Verified income (${monthName})`} value={mmk(income)} tone="good" href="/payments?status=verified" />
        </>}

        {/* report staff */}
        {isReport && <>
          <Stat label={`Income (${monthName})`} value={mmk(income)} hint="Verified payments" tone="good" href="/reports" />
          <Stat label="Active students" value={activeStudents} hint={`${classCount} classes`} href="/reports" />
        </>}

        {/* office staff: my hours and pay */}
        {isOffice && (
          <Stat label={`My approved hours (${monthName})`} value={myApproved} hint={`≈ ${mmk(myApproved * rate)} pay · ${myWaiting} waiting`} tone={myWaiting ? "warn" : "default"} href="/worklog" />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {(isAdmin || isTeacher) && (
          <div className="card">
            <h2 className="h2">{isAdmin ? "All classes" : "My classes"}</h2>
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
            {myClasses.length === 0 && <p className="muted">No class yet. Ask the admin to assign you a class.</p>}
          </div>
        )}
        {(isAdmin || isTeacher) && (
          <div className="card">
            <div className="flex items-center justify-between">
              <h2 className="h2">AI alert: students at high risk{highRisk.length > atRisk.length && ` (top ${atRisk.length} of ${highRisk.length})`}</h2>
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
                      <Badge color={statusColor(r.level)}>{riskPct(r.score)} risk</Badge>
                    </div>
                    <div className="text-xs text-zinc-500">{f.className} · {r.reasons.join(", ")}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {isPage && (
          <div className="card">
            <h2 className="h2">My shifts — next 7 days</h2>
            {myShifts.length === 0 ? <p className="muted">No shift this week.</p> : (
              <ul className="divide-y divide-zinc-100">
                {myShifts.map((x) => (
                  <li key={x.id} className="flex justify-between py-2 text-sm">
                    <span className="flex items-center gap-2">{fmtDate(x.date)}{x.date === day && <Badge color="green">today</Badge>}</span>
                    <span>{SHIFT_INFO[x.shift].mm} ({SHIFT_INFO[x.shift].hours} h)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {isContent && (
          <div className="card">
            <h2 className="h2">Planned for this week</h2>
            {dueSoon.length === 0 ? <p className="muted">Nothing planned in the next 7 days.</p> : (
              <ul className="divide-y divide-zinc-100">
                {dueSoon.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                    <span>{p.title} <Badge color="blue">{p.channel}</Badge></span>
                    <span className="flex items-center gap-2">
                      <span className={p.plannedDate! < day ? "text-red-600" : "text-zinc-500"}>{fmtDate(p.plannedDate)}</span>
                      <Badge color={statusColor(p.status)}>{p.status}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {(isAcc || isReport) && (
          <div className="card">
            <h2 className="h2">Quick links</h2>
            <div className="flex flex-wrap gap-2">
              <Link href="/reports" className="btn-secondary">Monthly report</Link>
              {isAcc && <Link href="/payments" className="btn-secondary">Record a payment</Link>}
              {isAcc && <Link href="/finance" className="btn-secondary">Salaries &amp; expenses</Link>}
              <Link href="/worklog" className="btn-secondary">Record my work hours</Link>
            </div>
          </div>
        )}
        {(isPv || isContent) && (
          <div className="card">
            <h2 className="h2">Quick links</h2>
            <div className="flex flex-wrap gap-2">
              {isPv && <Link href="/payments?status=pending" className="btn-secondary">Check payments</Link>}
              {isContent && <Link href="/content" className="btn-secondary">Content board</Link>}
              <Link href="/worklog" className="btn-secondary">Record my work hours</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
