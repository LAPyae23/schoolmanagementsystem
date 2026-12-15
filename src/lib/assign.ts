import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import type { Level, Shift } from "@/db/schema";

/**
 * Rule-based teacher assignment:
 *  1. keep only teachers who can teach the level
 *  2. remaining capacity = max_students - current active students
 *  3. rank by remaining capacity (desc), then lecture/exam planning ability
 */
export async function suggestTeachers(level: Level) {
  const teachers = await db
    .select({ id: s.users.id, name: s.users.name, levels: s.staffProfiles.teachableLevels, max: s.staffProfiles.maxStudents, plan: s.staffProfiles.canPlanLecture, exam: s.staffProfiles.canPlanExam })
    .from(s.users)
    .innerJoin(s.userRoles, and(eq(s.userRoles.userId, s.users.id), eq(s.userRoles.role, "teacher")))
    .innerJoin(s.staffProfiles, eq(s.staffProfiles.userId, s.users.id))
    .where(eq(s.users.active, true));

  const loads = await db
    .select({ teacherId: s.classes.teacherId, n: count() })
    .from(s.enrollments)
    .innerJoin(s.classes, eq(s.classes.id, s.enrollments.classId))
    .where(eq(s.enrollments.status, "active"))
    .groupBy(s.classes.teacherId);
  const load = new Map(loads.map((l) => [l.teacherId, l.n]));

  return teachers
    .map((t) => {
      const levels = t.levels.split(",").filter(Boolean);
      const current = load.get(t.id) ?? 0;
      return { ...t, levels, current, remaining: t.max - current, canTeach: levels.includes(level) };
    })
    .filter((t) => t.canTeach)
    .sort((a, b) => b.remaining - a.remaining || Number(b.plan) + Number(b.exam) - (Number(a.plan) + Number(a.exam)));
}

/**
 * Greedy shift scheduling for page admins: for each day and shift, choose an
 * available page admin with the fewest shifts so far (fair rotation).
 */
export async function planShifts(startDate: Date, days: number) {
  const staff = await db
    .select({ id: s.users.id, name: s.users.name })
    .from(s.users)
    .innerJoin(s.userRoles, and(eq(s.userRoles.userId, s.users.id), eq(s.userRoles.role, "page_admin")))
    .where(eq(s.users.active, true));
  const avail = await db.select().from(s.staffAvailability);
  const shifts: Shift[] = ["morning", "afternoon", "evening"];
  const countBy = new Map<number, number>(staff.map((x) => [x.id, 0]));
  const plan: { date: string; shift: Shift; staffId: number | null }[] = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + d);
    const dow = date.getDay();
    const iso = date.toISOString().slice(0, 10);
    for (const shift of shifts) {
      const candidates = staff.filter((p) => avail.some((a) => a.userId === p.id && a.dayOfWeek === dow && a.shift === shift));
      candidates.sort((a, b) => (countBy.get(a.id) ?? 0) - (countBy.get(b.id) ?? 0));
      const chosen = candidates[0];
      if (chosen) countBy.set(chosen.id, (countBy.get(chosen.id) ?? 0) + 1);
      plan.push({ date: iso, shift, staffId: chosen?.id ?? null });
    }
  }
  return plan;
}
