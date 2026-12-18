"use server";

import { and, eq, gte, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { clip, isoDate, monthRange, numIn, oneOf, safeMonth, today } from "@/lib/format";
import { SHIFT_INFO } from "@/lib/shifts";

export async function addExpense(formData: FormData) {
  const user = await requireRole("admin", "accountant");
  const amount = numIn(formData.get("amount"), 1, 1_000_000_000); // a positive amount, at most 1,000,000,000 Ks
  const category = oneOf(formData.get("category"), ["Facebook Ads", "Zoom subscription", "Books & materials", "Internet", "Printing", "Other"] as const);
  const date = isoDate(formData.get("date")) ?? today();
  if (amount == null || !category) return;
  await db.insert(s.expenses).values({
    category,
    amount: Math.round(amount),
    note: clip(formData.get("note"), 500) || null,
    date,
    recordedBy: user.id,
  });
  revalidatePath("/finance");
}

/**
 * Salary = monthly base + paid hours x hourly rate, where paid hours depend on the role:
 *   teacher                      -> roll-call hours of their classes
 *   page admin                   -> scheduled page shifts x shift length (4 / 5 / 4 h)
 *   accountant, payment verifier,
 *   content editor, report staff -> approved work-log hours
 */
export async function generateSalaries(formData: FormData) {
  await requireRole("admin", "accountant");
  const month = safeMonth(formData.get("month"));
  const { startStr, endStr } = monthRange(month);
  const inMonth = <T extends { date: string }>(x: T) => x.date >= startStr && x.date < endStr;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [staff, roles, sess, shifts, logs, existing] = await Promise.all([
    db.select().from(s.staffProfiles),
    db.select().from(s.userRoles),
    db
      .select({ teacherId: s.classes.teacherId, hours: s.sessions.hours, date: s.sessions.date })
      .from(s.sessions)
      .innerJoin(s.classes, eq(s.classes.id, s.sessions.classId))
      .where(and(gte(s.sessions.date, startStr), lt(s.sessions.date, endStr))),
    db.select().from(s.pageShifts).where(and(gte(s.pageShifts.date, startStr), lt(s.pageShifts.date, endStr))),
    db.select().from(s.workLogs).where(and(eq(s.workLogs.status, "approved"), gte(s.workLogs.date, startStr), lt(s.workLogs.date, endStr))),
    db.select().from(s.salaries).where(eq(s.salaries.month, month)),
  ]);

  for (const p of staff) {
    const role = roles.find((r) => r.userId === p.userId)?.role;
    if (!role || role === "admin" || role === "student") continue;
    const teachingHours = role === "teacher" ? sess.filter((x) => x.teacherId === p.userId && inMonth(x)).reduce((a, x) => a + x.hours, 0) : 0;
    // only shifts that have already happened (the schedule can run into next week)
    const shiftHours = role === "page_admin" ? shifts.filter((x) => x.staffId === p.userId && x.date <= todayStr).reduce((a, x) => a + SHIFT_INFO[x.shift].hours, 0) : 0;
    const logHours = ["accountant", "payment_verifier", "content_editor", "report_staff"].includes(role)
      ? logs.filter((x) => x.staffId === p.userId).reduce((a, x) => a + x.hours, 0)
      : 0;
    const hours = teachingHours + shiftHours + logHours;
    const amount = Math.round(p.monthlyBase + hours * p.hourlyRate);
    if (amount <= 0) continue;
    const values = { hours, teachingHours, shiftHours, logHours, amount };
    const ex = existing.find((e) => e.staffId === p.userId);
    if (ex) {
      if (!ex.paid) await db.update(s.salaries).set(values).where(eq(s.salaries.id, ex.id));
    } else {
      await db.insert(s.salaries).values({ staffId: p.userId, month, ...values });
    }
  }
  revalidatePath("/finance");
}

export async function markSalaryPaid(formData: FormData) {
  await requireRole("admin", "accountant");
  await db.update(s.salaries).set({ paid: true, paidAt: new Date() }).where(eq(s.salaries.id, Number(formData.get("id"))));
  revalidatePath("/finance");
}
