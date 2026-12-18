import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDate, fmtDateTime, isoDate, pct, today } from "@/lib/format";
import { PageHeader, Badge, statusColor, Empty } from "@/components/ui";
import {
  createAssignment, createLesson, createTest, enrollStudent, gradeSubmission, saveAttendance, setEnrollmentStatus,
} from "../actions";

const TABS = [
  ["students", "Students"],
  ["attendance", "Roll call"],
  ["homework", "Homework"],
  ["lessons", "Lessons"],
  ["tests", "Tests"],
] as const;

export default async function ClassPage({ params, searchParams }: PageProps<"/classes/[id]">) {
  const user = await requireRole("admin", "teacher", "report_staff");
  const { id } = await params;
  const sp = await searchParams;
  const tab = (typeof sp.tab === "string" ? sp.tab : "students") as (typeof TABS)[number][0];
  const classId = Number(id);
  if (!Number.isInteger(classId) || classId <= 0) notFound();

  const [cls] = await db
    .select({ c: s.classes, course: s.courses, teacher: s.users.name })
    .from(s.classes)
    .innerJoin(s.courses, eq(s.courses.id, s.classes.courseId))
    .leftJoin(s.users, eq(s.users.id, s.classes.teacherId))
    .where(eq(s.classes.id, classId));
  if (!cls) notFound();
  const canEdit = hasRole(user, "admin") || cls.c.teacherId === user.id;
  if (!canEdit && !hasRole(user, "report_staff")) redirect("/dashboard?denied=1");

  const members = await db
    .select({ id: s.users.id, name: s.users.name, phone: s.users.phone, status: s.enrollments.status })
    .from(s.enrollments)
    .innerJoin(s.users, eq(s.users.id, s.enrollments.studentId))
    .where(eq(s.enrollments.classId, classId))
    .orderBy(s.users.name);
  const active = members.filter((m) => m.status === "active");

  return (
    <div>
      <PageHeader title={cls.c.name} mm={`${cls.course.level} · ${cls.course.name} · Teacher: ${cls.teacher ?? "-"} · ${cls.c.schedule}`}>
        {cls.c.meetLink && <a className="btn" href={cls.c.meetLink} target="_blank" rel="noreferrer">Join online class</a>}
        <Link href="/classes" className="btn-secondary">All classes</Link>
      </PageHeader>

      <div className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-zinc-200">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/classes/${classId}?tab=${key}`}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === key ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-zinc-600 hover:text-zinc-900"}`}>
            {label}
          </Link>
        ))}
      </div>

      {tab === "students" && <StudentsTab classId={classId} members={members} canEdit={canEdit} />}
      {tab === "attendance" && <AttendanceTab classId={classId} students={active} canEdit={canEdit} date={isoDate(sp.date) ?? today()} saved={isoDate(sp.saved) ?? undefined} error={typeof sp.error === "string" ? sp.error.slice(0, 200) : undefined} />}
      {tab === "homework" && <HomeworkTab classId={classId} canEdit={canEdit} />}
      {tab === "lessons" && <LessonsTab classId={classId} canEdit={canEdit} />}
      {tab === "tests" && <TestsTab classId={classId} students={active} canEdit={canEdit} />}
    </div>
  );
}

/* ---------------- Students ---------------- */

async function StudentsTab({ classId, members, canEdit }: { classId: number; members: { id: number; name: string; phone: string | null; status: string }[]; canEdit: boolean }) {
  const ids = members.map((m) => m.id);
  const others = canEdit
    ? await db
        .select({ id: s.users.id, name: s.users.name })
        .from(s.users)
        .innerJoin(s.userRoles, and(eq(s.userRoles.userId, s.users.id), eq(s.userRoles.role, "student")))
        .where(ids.length ? notInArray(s.users.id, ids) : undefined)
        .orderBy(s.users.name)
    : [];
  const att = ids.length
    ? await db
        .select({ studentId: s.attendance.studentId, status: s.attendance.status })
        .from(s.attendance)
        .innerJoin(s.sessions, eq(s.sessions.id, s.attendance.sessionId))
        .where(and(eq(s.sessions.classId, classId), inArray(s.attendance.studentId, ids)))
    : [];
  const rate = (sid: number) => {
    const mine = att.filter((a) => a.studentId === sid);
    return mine.length ? mine.filter((a) => a.status === "present" || a.status === "late").length / mine.length : null;
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="card overflow-x-auto lg:col-span-2">
        <table className="table">
          <thead><tr><th>Name</th><th>Phone</th><th>Attendance</th><th>Status</th>{canEdit && <th></th>}</tr></thead>
          <tbody>
            {members.map((m) => {
              const r = rate(m.id);
              return (
                <tr key={m.id}>
                  <td className="font-medium">{m.name}</td>
                  <td className="text-xs">{m.phone}</td>
                  <td>{r == null ? "-" : <span className={r < 0.6 ? "font-medium text-red-600" : ""}>{pct(r)}</span>}</td>
                  <td><Badge color={statusColor(m.status)}>{m.status}</Badge></td>
                  {canEdit && (
                    <td>
                      <form action={setEnrollmentStatus} className="flex gap-1">
                        <input type="hidden" name="classId" value={classId} />
                        <input type="hidden" name="studentId" value={m.id} />
                        <select key={m.status} name="status" defaultValue={m.status} style={{ minWidth: "7rem" }} className="input py-1 text-xs">
                          <option value="active">active</option><option value="completed">completed</option><option value="dropped">dropped</option>
                        </select>
                        <button className="btn-secondary btn-sm">Save</button>
                      </form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {members.length === 0 && <Empty>No students yet.</Empty>}
      </div>
      {canEdit && (
        <form action={enrollStudent} className="card space-y-3">
          <h2 className="h2">Add student to class</h2>
          <input type="hidden" name="classId" value={classId} />
          <select name="studentId" className="input">
            {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <button className="btn">Enroll</button>
          <p className="text-xs text-zinc-500">New student accounts are created on the Students page.</p>
        </form>
      )}
    </div>
  );
}

/* ---------------- Roll call ---------------- */

async function AttendanceTab({ classId, students, canEdit, date, saved, error }: { classId: number; students: { id: number; name: string }[]; canEdit: boolean; date: string; saved?: string; error?: string }) {
  const sessions = await db.select().from(s.sessions).where(eq(s.sessions.classId, classId)).orderBy(desc(s.sessions.date));
  const current = sessions.find((x) => x.date === date);
  const marks = current ? await db.select().from(s.attendance).where(eq(s.attendance.sessionId, current.id)) : [];
  const recent = sessions.slice(0, 8).reverse();
  const recentMarks = recent.length
    ? await db.select().from(s.attendance).where(inArray(s.attendance.sessionId, recent.map((r) => r.id)))
    : [];
  const symbol = { present: "✓", late: "L", absent: "✗", leave: "—" } as const;

  return (
    <div className="space-y-6">
      {canEdit && (
        <form action={saveAttendance} className="card">
          <input type="hidden" name="classId" value={classId} />
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div><label className="label">Date</label><input type="date" name="date" defaultValue={date} required max={today()} className="input" /></div>
            <div className="min-w-48 flex-1"><label className="label">Topic</label><input name="topic" defaultValue={current?.topic ?? ""} className="input" placeholder="Lesson 12 — て-form" /></div>
            <div className="w-24"><label className="label">Hours</label><input name="hours" type="number" step="0.5" min={0.5} max={12} required defaultValue={current?.hours ?? 2} className="input" /></div>
            <Link className="btn-secondary" href={`/classes/${classId}?tab=attendance&date=${date}`}>Load date</Link>
          </div>
          {saved && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Roll call saved for {fmtDate(saved)}.</p>}
          {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <table className="table">
            <thead><tr><th>Student</th><th>Present</th><th>Late</th><th>Absent</th><th>Leave</th></tr></thead>
            <tbody>
              {students.map((st) => {
                const cur = marks.find((m) => m.studentId === st.id)?.status ?? "present";
                return (
                  <tr key={st.id}>
                    <td className="font-medium">{st.name}</td>
                    {(["present", "late", "absent", "leave"] as const).map((v) => (
                      <td key={v}><input type="radio" name={`st_${st.id}`} value={v} defaultChecked={cur === v} className="h-4 w-4 accent-brand-600" /></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="btn mt-4">Save roll call</button>
        </form>
      )}

      <div className="card overflow-x-auto">
        <h2 className="h2">Last {recent.length} sessions</h2>
        <table className="table">
          <thead><tr><th>Student</th>{recent.map((r) => <th key={r.id} className="text-center">{r.date.slice(5)}</th>)}</tr></thead>
          <tbody>
            {students.map((st) => (
              <tr key={st.id}>
                <td>{st.name}</td>
                {recent.map((r) => {
                  const m = recentMarks.find((x) => x.sessionId === r.id && x.studentId === st.id);
                  return (
                    <td key={r.id} className={`text-center ${m?.status === "absent" ? "text-red-600" : m?.status === "late" ? "text-amber-600" : "text-emerald-600"}`}>
                      {m ? symbol[m.status] : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Homework ---------------- */

async function HomeworkTab({ classId, canEdit }: { classId: number; canEdit: boolean }) {
  const list = await db.select().from(s.assignments).where(eq(s.assignments.classId, classId)).orderBy(desc(s.assignments.deadline));
  const subs = list.length
    ? await db
        .select({ sub: s.submissions, name: s.users.name })
        .from(s.submissions)
        .innerJoin(s.users, eq(s.users.id, s.submissions.studentId))
        .where(inArray(s.submissions.assignmentId, list.map((a) => a.id)))
    : [];
  const [{ n: classSize }] = await db
    .select({ n: s.enrollments.id })
    .from(s.enrollments)
    .where(and(eq(s.enrollments.classId, classId), eq(s.enrollments.status, "active")))
    .then((r) => [{ n: r.length }]);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {list.length === 0 && <div className="card"><Empty>No homework yet.</Empty></div>}
        {list.map((a) => {
          const mine = subs.filter((x) => x.sub.assignmentId === a.id);
          const toGrade = mine.filter((x) => x.sub.score == null);
          return (
            <details key={a.id} className="card" open={toGrade.length > 0}>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{a.title}</span>
                <span className="flex gap-2 text-xs">
                  <Badge color="blue">Due {fmtDateTime(a.deadline)}</Badge>
                  <Badge>{mine.length}/{classSize} submitted</Badge>
                  {toGrade.length > 0 && <Badge color="amber">{toGrade.length} to grade</Badge>}
                </span>
              </summary>
              <p className="mt-2 text-sm text-zinc-600">{a.description}</p>
              <table className="table mt-3">
                <thead><tr><th>Student</th><th>Submitted</th><th>Answer</th><th>Score / Feedback</th></tr></thead>
                <tbody>
                  {mine.map(({ sub, name }) => (
                    <tr key={sub.id}>
                      <td>{name}</td>
                      <td className="text-xs">{fmtDateTime(sub.submittedAt)} {sub.isLate && <Badge color="red">late</Badge>}</td>
                      <td className="max-w-56 text-xs">{sub.answer}{sub.link && <> · <a className="text-brand-600 underline" href={sub.link} target="_blank" rel="noreferrer">file</a></>}</td>
                      <td>
                        {canEdit ? (
                          <form action={gradeSubmission} className="flex gap-1">
                            <input type="hidden" name="classId" value={classId} />
                            <input type="hidden" name="submissionId" value={sub.id} />
                            <input key={`s${sub.score}`} name="score" type="number" min={0} max={a.maxScore} defaultValue={sub.score ?? ""} className="input w-16 py-1" required />
                            <input key={`f${sub.feedback}`} name="feedback" defaultValue={sub.feedback ?? ""} className="input py-1" placeholder="Feedback" />
                            <button className="btn btn-sm">Save</button>
                          </form>
                        ) : (
                          <span>{sub.score ?? "-"} {sub.feedback}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          );
        })}
      </div>
      {canEdit && (
        <form action={createAssignment} className="card h-fit space-y-3">
          <h2 className="h2">Give homework</h2>
          <input type="hidden" name="classId" value={classId} />
          <input name="title" className="input" placeholder="Kanji practice: 日 月 火" required />
          <textarea name="description" className="input" rows={3} placeholder="Instructions" />
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Deadline</label><input name="deadline" type="datetime-local" className="input" required /></div>
            <div><label className="label">Max score</label><input name="maxScore" type="number" min={1} max={1000} required defaultValue={100} className="input" /></div>
          </div>
          <button className="btn">Post homework</button>
        </form>
      )}
    </div>
  );
}

/* ---------------- Lessons ---------------- */

async function LessonsTab({ classId, canEdit }: { classId: number; canEdit: boolean }) {
  const list = await db.select().from(s.lessons).where(eq(s.lessons.classId, classId)).orderBy(desc(s.lessons.createdAt));
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        {list.length === 0 && <div className="card"><Empty>No lessons posted yet.</Empty></div>}
        {list.map((l) => (
          <div key={l.id} className="card">
            <div className="flex justify-between"><h3 className="font-medium">{l.title}</h3><span className="text-xs text-zinc-500">{fmtDate(l.createdAt)}</span></div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">{l.content}</p>
            {l.link && <a href={l.link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-brand-600 underline">Open material</a>}
          </div>
        ))}
      </div>
      {canEdit && (
        <form action={createLesson} className="card h-fit space-y-3">
          <h2 className="h2">Post lesson</h2>
          <input type="hidden" name="classId" value={classId} />
          <input name="title" className="input" placeholder="Lesson 5: は vs が" required />
          <textarea name="content" className="input" rows={4} placeholder="Notes for students" />
          <input name="link" type="url" className="input" placeholder="https://... PDF / video link (optional)" />
          <button className="btn">Post</button>
        </form>
      )}
    </div>
  );
}

/* ---------------- Tests ---------------- */

async function TestsTab({ classId, students, canEdit }: { classId: number; students: { id: number; name: string }[]; canEdit: boolean }) {
  const list = await db.select().from(s.tests).where(eq(s.tests.classId, classId)).orderBy(s.tests.date);
  const results = list.length ? await db.select().from(s.testResults).where(inArray(s.testResults.testId, list.map((t) => t.id))) : [];
  return (
    <div className="space-y-6">
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Student</th>{list.map((t) => <th key={t.id}>{t.title}<div className="font-normal normal-case">{fmtDate(t.date)}</div></th>)}</tr></thead>
          <tbody>
            {students.map((st) => (
              <tr key={st.id}>
                <td>{st.name}</td>
                {list.map((t) => {
                  const r = results.find((x) => x.testId === t.id && x.studentId === st.id);
                  const low = r && r.score / t.maxScore < 0.5;
                  return <td key={t.id} className={low ? "font-medium text-red-600" : ""}>{r ? `${r.score}/${t.maxScore}` : "-"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <form action={createTest} className="card space-y-3">
          <h2 className="h2">Record a test</h2>
          <input type="hidden" name="classId" value={classId} />
          <div className="grid gap-2 sm:grid-cols-3">
            <input name="title" className="input" placeholder="Unit test 4" required />
            <input name="date" type="date" defaultValue={today()} className="input" required />
            <input name="maxScore" type="number" min={1} max={1000} required defaultValue={100} className="input" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {students.map((st) => (
              <label key={st.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">{st.name}</span>
                <input name={`score_${st.id}`} type="number" min={0} step="any" className="input w-20 py-1" />
              </label>
            ))}
          </div>
          <button className="btn">Save scores</button>
        </form>
      )}
    </div>
  );
}
