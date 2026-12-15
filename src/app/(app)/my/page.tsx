import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, mmk, pct } from "@/lib/format";
import { PageHeader, Stat, Badge, statusColor, Empty } from "@/components/ui";
import { submitHomework } from "./actions";

export default async function MyPage() {
  const user = await requireRole("student");
  const myClasses = await db
    .select({ id: s.classes.id, name: s.classes.name, schedule: s.classes.schedule, meetLink: s.classes.meetLink, level: s.courses.level, fee: s.courses.fee, teacher: s.users.name })
    .from(s.enrollments)
    .innerJoin(s.classes, eq(s.classes.id, s.enrollments.classId))
    .innerJoin(s.courses, eq(s.courses.id, s.classes.courseId))
    .leftJoin(s.users, eq(s.users.id, s.classes.teacherId))
    .where(and(eq(s.enrollments.studentId, user.id), eq(s.enrollments.status, "active")));
  const classIds = myClasses.map((c) => c.id);
  if (!classIds.length) {
    return (<div><PageHeader title="My Classes" mm="ကျွန်ုပ်၏အတန်း" /><div className="card"><Empty>You are not in a class yet.</Empty></div></div>);
  }

  const [hw, subs, lessons, att, results, pays] = await Promise.all([
    db.select().from(s.assignments).where(inArray(s.assignments.classId, classIds)).orderBy(desc(s.assignments.deadline)),
    db.select().from(s.submissions).where(eq(s.submissions.studentId, user.id)),
    db.select().from(s.lessons).where(inArray(s.lessons.classId, classIds)).orderBy(desc(s.lessons.createdAt)).limit(10),
    db.select({ status: s.attendance.status }).from(s.attendance).where(eq(s.attendance.studentId, user.id)),
    db.select({ title: s.tests.title, date: s.tests.date, max: s.tests.maxScore, score: s.testResults.score }).from(s.testResults).innerJoin(s.tests, eq(s.tests.id, s.testResults.testId)).where(eq(s.testResults.studentId, user.id)).orderBy(s.tests.date),
    db.select().from(s.payments).where(eq(s.payments.studentId, user.id)).orderBy(desc(s.payments.paidAt)),
  ]);

  const attended = att.filter((a) => a.status === "present" || a.status === "late").length;
  const now = new Date();
  const open = hw.filter((h) => !subs.some((x) => x.assignmentId === h.id));
  const paid = pays.filter((p) => p.status === "verified").reduce((a, p) => a + p.amount, 0);
  const fees = myClasses.reduce((a, c) => a + c.fee, 0);

  return (
    <div>
      <PageHeader title={`こんにちは, ${user.name}`} mm="ကျွန်ုပ်၏အတန်း" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Attendance" value={att.length ? pct(attended / att.length) : "-"} tone={att.length && attended / att.length < 0.7 ? "bad" : "good"} />
        <Stat label="Homework to do" value={open.length} tone={open.length ? "warn" : "good"} />
        <Stat label="Last test" value={results.length ? `${results[results.length - 1].score}/${results[results.length - 1].max}` : "-"} />
        <Stat label="Fee balance" value={mmk(Math.max(0, fees - paid))} tone={fees - paid > 0 ? "warn" : "good"} hint={`Paid ${mmk(paid)} of ${mmk(fees)}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="h2">Homework</h2>
          {hw.map((h) => {
            const sub = subs.find((x) => x.assignmentId === h.id);
            const overdue = !sub && h.deadline < now;
            return (
              <div key={h.id} className="card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{h.title}</span>
                  <span className="flex gap-2">
                    <Badge color={overdue ? "red" : "blue"}>Due {fmtDateTime(h.deadline)}</Badge>
                    {sub ? (sub.score != null ? <Badge color="green">{sub.score}/{h.maxScore}</Badge> : <Badge color="amber">Waiting for grade</Badge>) : null}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-600">{h.description}</p>
                {sub?.feedback && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Teacher: {sub.feedback}</p>}
                {sub?.score != null ? (
                  <p className="mt-2 text-sm text-zinc-600"><span className="font-medium">My answer:</span> {sub.answer}</p>
                ) : (
                <form action={submitHomework} className="mt-3 space-y-2">
                  <input type="hidden" name="assignmentId" value={h.id} />
                  <textarea name="answer" rows={2} className="input" defaultValue={sub?.answer ?? ""} placeholder="Your answer" required />
                  <div className="flex gap-2">
                    <input name="link" className="input" defaultValue={sub?.link ?? ""} placeholder="Photo / file link (Google Drive etc.)" />
                    <button className="btn shrink-0">{sub ? "Resubmit" : "Submit"}</button>
                  </div>
                </form>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-6">
          <div className="card">
            <h2 className="h2">My classes</h2>
            {myClasses.map((c) => (
              <div key={c.id} className="mb-3">
                <div className="font-medium">{c.name} <Badge color="purple">{c.level}</Badge></div>
                <div className="text-xs text-zinc-500">{c.schedule} · {c.teacher}</div>
                {c.meetLink && <a href={c.meetLink} target="_blank" rel="noreferrer" className="btn btn-sm mt-1">Join class</a>}
              </div>
            ))}
          </div>
          <div className="card">
            <h2 className="h2">Lessons</h2>
            {lessons.length === 0 ? <p className="muted">No lessons yet.</p> : lessons.map((l) => (
              <div key={l.id} className="mb-2 text-sm">
                <div className="font-medium">{l.title}</div>
                {l.link && <a href={l.link} className="text-brand-600 underline" target="_blank" rel="noreferrer">Open</a>}
              </div>
            ))}
          </div>
          <div className="card">
            <h2 className="h2">Test results</h2>
            {results.map((r, i) => (
              <div key={i} className="flex justify-between text-sm"><span>{r.title} <span className="text-xs text-zinc-500">{fmtDate(r.date)}</span></span><span>{r.score}/{r.max}</span></div>
            ))}
          </div>
          <div className="card">
            <h2 className="h2">Payments</h2>
            {pays.map((p) => (
              <div key={p.id} className="flex justify-between text-sm"><span>{fmtDate(p.paidAt)} · {p.method}</span><span>{mmk(p.amount)} <Badge color={statusColor(p.status)}>{p.status}</Badge></span></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
