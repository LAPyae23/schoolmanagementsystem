import Link from "next/link";
import { count, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDate, mmk } from "@/lib/format";
import { suggestTeachers } from "@/lib/assign";
import { PageHeader, Badge } from "@/components/ui";
import { createClass, createCourse } from "./actions";

export default async function ClassesPage() {
  const user = await requireRole("admin", "teacher", "report_staff");
  const isAdmin = hasRole(user, "admin");
  const seeAll = isAdmin || hasRole(user, "report_staff");

  const rows = await db
    .select({
      id: s.classes.id,
      name: s.classes.name,
      schedule: s.classes.schedule,
      startDate: s.classes.startDate,
      level: s.courses.level,
      course: s.courses.name,
      teacher: s.users.name,
      students: sql<number>`(select count(*)::int from ${s.enrollments} e where e.class_id = ${s.classes.id} and e.status = 'active')`,
    })
    .from(s.classes)
    .innerJoin(s.courses, eq(s.courses.id, s.classes.courseId))
    .leftJoin(s.users, eq(s.users.id, s.classes.teacherId))
    .where(seeAll ? sql`true` : eq(s.classes.teacherId, user.id))
    .orderBy(s.classes.startDate);

  const courses = isAdmin ? await db.select().from(s.courses).orderBy(s.courses.level) : [];
  const suggestions = isAdmin
    ? await Promise.all((["N5", "N4", "N3"] as const).map(async (lv) => ({ lv, list: await suggestTeachers(lv) })))
    : [];
  const [{ n: courseCount }] = await db.select({ n: count() }).from(s.courses);

  return (
    <div>
      <PageHeader title="Classes" mm="အတန်းများ" />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Class</th><th>Level</th><th>Teacher</th><th>Schedule</th><th>Start</th><th>Students</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><Link className="font-medium text-brand-700 hover:underline" href={`/classes/${c.id}`}>{c.name}</Link><div className="text-xs text-zinc-500">{c.course}</div></td>
                <td><Badge color="purple">{c.level}</Badge></td>
                <td>{c.teacher ?? <span className="text-red-600">Not assigned</span>}</td>
                <td className="text-xs">{c.schedule}</td>
                <td>{fmtDate(c.startDate)}</td>
                <td>{c.students}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isAdmin && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <form action={createClass} className="card space-y-3 lg:col-span-2">
            <h2 className="h2">Open a new class</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Class name</label><input name="name" className="input" required placeholder="N5 Batch 8 (Evening)" /></div>
              <div>
                <label className="label">Course</label>
                <select name="courseId" className="input" required>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.level} · {c.name} · {mmk(c.fee)}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Teacher (best match first)</label>
                <select name="teacherId" className="input">
                  <option value="">— choose later —</option>
                  {suggestions.map(({ lv, list }) => (
                    <optgroup key={lv} label={`${lv} teachers`}>
                      {list.map((t, i) => (
                        <option key={`${lv}-${t.id}`} value={t.id}>
                          {i === 0 ? "★ " : ""}{t.name} — {t.remaining} seats left
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div><label className="label">Start date</label><input name="startDate" type="date" className="input" required /></div>
              <div><label className="label">Schedule</label><input name="schedule" className="input" placeholder="Mon / Wed 7-9 PM" /></div>
              <div><label className="label">Online class link</label><input name="meetLink" type="url" className="input" placeholder="https://meet.google.com/..." /></div>
            </div>
            <button className="btn">Create class</button>
          </form>

          <div className="space-y-6">
            <div className="card">
              <h2 className="h2">Teacher capacity</h2>
              <p className="mb-2 text-xs text-zinc-500">Rule-based assignment: teachers who can teach the level, ranked by seats left.</p>
              {suggestions.map(({ lv, list }) => (
                <div key={lv} className="mb-2">
                  <div className="text-xs font-semibold text-zinc-500">{lv}</div>
                  {list.length === 0 ? <div className="text-xs text-red-600">No teacher for this level</div> : list.map((t) => (
                    <div key={t.id} className="flex justify-between text-sm"><span>{t.name}</span><span className="text-zinc-500">{t.current}/{t.max}</span></div>
                  ))}
                </div>
              ))}
            </div>
            <form action={createCourse} className="card space-y-3">
              <h2 className="h2">Add course ({courseCount})</h2>
              <input name="name" className="input" placeholder="JLPT N2" required />
              <div className="grid grid-cols-3 gap-2">
                <select name="level" className="input">{["N5", "N4", "N3", "N2", "N1"].map((l) => <option key={l}>{l}</option>)}</select>
                <input name="fee" type="number" min={0} className="input" placeholder="Fee" required />
                <input name="weeks" type="number" min={1} max={104} className="input" placeholder="Weeks" />
              </div>
              <button className="btn-secondary">Add course</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
