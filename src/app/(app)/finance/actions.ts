"use server";

import { and, eq, gte, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { monthRange } from "@/lib/format";

export async function addExpense(formData: FormData) {
  const user = await requireRole("admin", "accountant");
  await db.insert(s.expenses).values({
    category: String(formData.get("category")),
    amount: Number(formData.get("amount")),
    note: String(formData.get("note") ?? "").trim() || null,
    date: String(formData.get("date")),
    recordedBy: user.id,
  });
  revalidatePath("/finance");
}

/**
 * Salary rule: monthly base + (teaching hours in the month x hourly rate).
 * Teaching hours come from the roll-call sessions of the teacher's classes.
 */
export async function generateSalaries(formData: FormData) {
  await requireRole("admin", "accountant");
  const month = String(formData.get("month"));
  const { startStr, endStr } = monthRange(month);
  const staff = await db.select().from(s.staffProfiles);
  const sess = await db
    .select({ teacherId: s.classes.teacherId, hours: s.sessions.hours })
    .from(s.sessions)
    .innerJoin(s.classes, eq(s.classes.id, s.sessions.classId))
    .where(and(gte(s.sessions.date, startStr), lt(s.sessions.date, endStr)));
  const existing = await db.select().from(s.salaries).where(eq(s.salaries.month, month));

  for (const p of staff) {
    const hours = sess.filter((x) => x.teacherId === p.userId).reduce((a, x) => a + x.hours, 0);
    const amount = Math.round(p.monthlyBase + hours * p.hourlyRate);
    if (amount <= 0) continue;
    const ex = existing.find((e) => e.staffId === p.userId);
    if (ex) {
      if (!ex.paid) await db.update(s.salaries).set({ hours, amount }).where(eq(s.salaries.id, ex.id));
    } else {
      await db.insert(s.salaries).values({ staffId: p.userId, month, hours, amount });
    }
  }
  revalidatePath("/finance");
}

export async function markSalaryPaid(formData: FormData) {
  await requireRole("admin", "accountant");
  await db.update(s.salaries).set({ paid: true, paidAt: new Date() }).where(eq(s.salaries.id, Number(formData.get("id"))));
  revalidatePath("/finance");
}
