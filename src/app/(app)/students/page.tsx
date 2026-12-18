import { eq, inArray } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { hasRole, requireRole } from "@/lib/auth";
import { fmtDate, mmk } from "@/lib/format";
import { PageHeader, Badge } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { createStudent } from "../people-actions";

export default async function StudentsPage() {
  const user = await requireRole("admin", "teacher", "accountant", "payment_verifier");
  const students = await db
    .select({ id: s.users.id, name: s.users.name, email: s.users.email, phone: s.users.phone, level: s.studentProfiles.level, joinDate: s.studentProfiles.joinDate })
    .from(s.users)
    .innerJoin(s.studentProfiles, eq(s.studentProfiles.userId, s.users.id))
    .orderBy(s.users.name);
  const ids = students.map((x) => x.id);
  const [enr, pays] = ids.length
    ? await Promise.all([
        db.select({ studentId: s.enrollments.studentId, cls: s.classes.name, fee: s.courses.fee, status: s.enrollments.status })
          .from(s.enrollments).innerJoin(s.classes, eq(s.classes.id, s.enrollments.classId)).innerJoin(s.courses, eq(s.courses.id, s.classes.courseId))
          .where(inArray(s.enrollments.studentId, ids)),
        db.select().from(s.payments).where(inArray(s.payments.studentId, ids)),
      ])
    : [[], []];
  const classes = await db.select({ id: s.classes.id, name: s.classes.name }).from(s.classes);
  const showMoney = hasRole(user, "admin", "accountant", "payment_verifier");

  return (
    <div>
      <PageHeader title="Students" mm={`ကျောင်းသား ${students.length} ယောက်`} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card overflow-x-auto xl:col-span-2">
          <table className="table">
            <thead><tr><th>Name</th><th>Level</th><th>Class</th><th>Contact</th><th>Joined</th>{showMoney && <th>Balance</th>}</tr></thead>
            <tbody>
              {students.map((st) => {
                const mine = enr.filter((e) => e.studentId === st.id);
                const fee = mine.filter((e) => e.status !== "dropped").reduce((a, e) => a + e.fee, 0);
                const paid = pays.filter((p) => p.studentId === st.id && p.status === "verified").reduce((a, p) => a + p.amount, 0);
                return (
                  <tr key={st.id}>
                    <td className="font-medium">{st.name}</td>
                    <td><Badge color="purple">{st.level}</Badge></td>
                    <td className="text-xs">{mine.map((e) => e.cls).join(", ") || "-"}</td>
                    <td className="text-xs">{st.phone}<div className="text-zinc-500">{st.email}</div></td>
                    <td className="text-xs">{fmtDate(st.joinDate)}</td>
                    {showMoney && <td className={fee - paid > 0 ? "font-medium text-amber-700" : "text-emerald-700"}>{mmk(Math.max(0, fee - paid))}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hasRole(user, "admin") && (
          <ActionForm action={createStudent} className="card h-fit space-y-3" submit="Create student account">
            <h2 className="h2">New student</h2>
            <input name="name" className="input" placeholder="Full name" required />
            <input name="email" type="email" className="input" placeholder="Email (login)" required />
            <input name="password" type="text" className="input" placeholder="First password (8-72)" required minLength={8} maxLength={72} />
            <div className="grid grid-cols-2 gap-2">
              <input name="phone" className="input" placeholder="Phone" />
              <input name="guardianPhone" className="input" placeholder="Guardian phone" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select name="level" className="input">{["N5", "N4", "N3", "N2", "N1"].map((l) => <option key={l}>{l}</option>)}</select>
              <select name="classId" className="input"><option value="">No class yet</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </div>
          </ActionForm>
        )}
      </div>
    </div>
  );
}
