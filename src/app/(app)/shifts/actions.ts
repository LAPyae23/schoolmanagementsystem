"use server";

import { and, eq, gte, lt } from "drizzle-orm";
import { oneOf } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireRole } from "@/lib/auth";
import { planShifts } from "@/lib/assign";

/** Builds the next 7 days of page shifts with the greedy fair-rotation algorithm. */
export async function autoSchedule(formData: FormData) {
  await requireRole("admin");
  const start = new Date(String(formData.get("start")));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const plan = await planShifts(start, 7);
  await db
    .delete(s.pageShifts)
    .where(and(gte(s.pageShifts.date, start.toISOString().slice(0, 10)), lt(s.pageShifts.date, end.toISOString().slice(0, 10))));
  const rows = plan.filter((p) => p.staffId != null).map((p) => ({ date: p.date, shift: p.shift, staffId: p.staffId! }));
  if (rows.length) await db.insert(s.pageShifts).values(rows);
  revalidatePath("/shifts");
}

/** Admin changes who works one shift (or leaves it empty) by picking from the cell. */
export async function setShift(formData: FormData) {
  await requireRole("admin");
  const date = String(formData.get("date") ?? "");
  const shift = oneOf(formData.get("shift"), ["morning", "afternoon", "evening"] as const);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !shift) return;
  const staffId = Number(formData.get("staffId") || 0);
  await db.delete(s.pageShifts).where(and(eq(s.pageShifts.date, date), eq(s.pageShifts.shift, shift)));
  if (staffId) {
    // only an active page admin can be put on a shift
    const [ok] = await db
      .select({ id: s.users.id })
      .from(s.users)
      .innerJoin(s.userRoles, and(eq(s.userRoles.userId, s.users.id), eq(s.userRoles.role, "page_admin")))
      .where(and(eq(s.users.id, staffId), eq(s.users.active, true)));
    if (ok) await db.insert(s.pageShifts).values({ date, shift, staffId });
  }
  revalidatePath("/shifts");
}
